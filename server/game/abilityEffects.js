import { randomUUID } from "node:crypto";

import { HAND_LIMIT } from "../../shared/strategy.js";
import { drawCard } from "./cards.js";
import { hasCardRoom } from "./roundRules.js";

const lastPublic = (hand) => hand.cards.findLast((card) => !card.initial);
const realPublicIds = (hand) => hand.cards.filter((card) => !card.initial && !card.copy).map(({ id }) => id);
const missingLast = "마지막으로 획득한 공개 카드가 필요합니다.";
const roomForCard = ({ round, own }) => hasCardRoom(round, own.hand) ? {} : { reason: `핸드당 최대 ${HAND_LIMIT}장까지 보유할 수 있습니다.` };

const replaceLast = (round, hand, card) => {
    const [removed] = hand.cards.splice(hand.cards.indexOf(lastPublic(hand)), 1);
    round.discard.push(removed);
    if (card) hand.cards.push(card);
};

const eraseTargets = (opponents) => opponents.flatMap((target) => target.hand.cards.length > 2
    ? target.hand.cards.filter((card) => !card.initial).map((card) => ({ target, card })) : []);

export const normalEffects = {
    undo: {
        availability: ({ own: { hand } }) => {
            if (!lastPublic(hand)) return { reason: missingLast };
            return hand.cards.length > 2 ? {} : { reason: "카드를 제거한 후 최소 두 장이 남아야 합니다." };
        },
        apply: ({ round, own }) => {
            replaceLast(round, own.hand);
            return { affected: [own] };
        }
    },
    redraw: {
        availability: ({ round, own }) => {
            if (!lastPublic(own.hand)) return { reason: missingLast };
            return round.deck.length ? {} : { reason: "덱에 새 카드가 남아 있지 않습니다." };
        },
        apply: ({ round, own }) => {
            replaceLast(round, own.hand, drawCard(round));
            return { affected: [own] };
        }
    },
    choice: {
        availability: (context) => {
            const room = roomForCard(context);
            return room.reason || context.round.deck.length >= 2 ? room : { reason: "덱에 후보 카드 두 장이 필요합니다." };
        },
        apply: ({ round, own }) => {
            round.choice = { playerId: own.id, options: [drawCard(round), drawCard(round)], ...(round.turn.index != null && { handIndex: own.index }) };
            return {};
        }
    },
    reverse: {
        availability: ({ own }) => {
            const card = lastPublic(own.hand);
            if (!card) return { reason: missingLast };
            return card.rank !== "A" ? {} : { reason: "마지막 공개 카드가 에이스라서 반전할 수 없습니다." };
        },
        apply: ({ own }) => {
            const { hand } = own;
            const card = lastPublic(hand);
            hand.cards[hand.cards.indexOf(card)] = { ...card, reversed: !card.reversed };
            return { affected: [own] };
        }
    },
    swap: {
        availability: ({ own, opponents }) => {
            const cardIds = realPublicIds(own.hand);
            if (!cardIds.length) return { reason: "활성 핸드에 선택할 수 있는 실제 공개 카드가 없습니다." };
            const otherCardIds = opponents.flatMap(({ hand }) => realPublicIds(hand));
            return otherCardIds.length ? { cardIds, otherCardIds } : { reason: "상대 핸드에 교환할 수 있는 실제 공개 카드가 없습니다." };
        },
        apply: ({ own, opponents }, { cardId, otherCardId }) => {
            const other = opponents.find(({ hand }) => hand.cards.some((card) => card.id === otherCardId));
            const [give] = own.hand.cards.splice(own.hand.cards.findIndex((card) => card.id === cardId), 1);
            const [take] = other.hand.cards.splice(other.hand.cards.findIndex((card) => card.id === otherCardId), 1);
            own.hand.cards.push(take);
            other.hand.cards.push(give);
            return { affected: [own, other] };
        }
    },
    copy: {
        availability: (context) => {
            const room = roomForCard(context);
            if (room.reason) return room;
            const cardIds = realPublicIds(context.own.hand);
            return cardIds.length ? { cardIds } : { reason: "활성 핸드에 선택할 수 있는 실제 공개 카드가 없습니다." };
        },
        apply: ({ own }, { cardId }) => {
            const { hand } = own;
            const card = hand.cards.find(({ id }) => id === cardId);
            hand.cards.push({ ...card, id: randomUUID(), copy: true });
            hand.extraDrawn = true;
            return { affected: [own], sourceId: cardId };
        }
    },
    goldenBlessing: {
        availability: ({ round }) => round.goldenBlessing ? { reason: "이번 라운드에 황금의 축복이 이미 적용되었습니다." } : {},
        apply: ({ round }) => {
            round.goldenBlessing = true;
            return {};
        }
    },
    erase: {
        availability: ({ opponents }) => {
            const targetIds = eraseTargets(opponents).map(({ card }) => card.id);
            return targetIds.length ? { targetIds } : { reason: "제거할 수 있는 상대 공개 카드가 없습니다." };
        },
        apply: ({ round, own, opponents }, _body, { random, prepare }) => {
            const targets = eraseTargets(opponents);
            const selected = prepare(() => targets[random(targets.length)].card.id);
            const { target, card } = targets.find((candidate) => candidate.card.id === selected);
            target.hand.cards.splice(target.hand.cards.indexOf(card), 1);
            if (!card.copy) round.discard.push(card);
            (round.erased ??= {})[own.id] = card;
            return { affected: [target], removedCard: card, targetIds: targets.map((entry) => entry.card.id) };
        }
    }
};
