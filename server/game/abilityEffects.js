import { randomUUID } from "node:crypto";

import { CHAIN_SWAP, TURN_RULES_VERSION } from "../../shared/abilities.js";
import { HAND_LIMIT } from "../../shared/strategy.js";
import { clearShield, drawCard, isRealCard } from "./cards.js";
import { hasCardRoom } from "./roundRules.js";

const lastPublic = (hand) => hand.cards.findLast((card) => !card.initial);
const realPublicIds = (hand) => hand.cards.filter((card) => !card.initial && isRealCard(card)).map(({ id }) => id);
const missingLast = "마지막으로 획득한 공개 카드가 필요합니다.";
const roomForCard = ({ round, own }) => hasCardRoom(round, own.hand) ? {} : { reason: `핸드당 최대 ${HAND_LIMIT}장까지 보유할 수 있습니다.` };

export const beginChoice = ({ round, own }, count, ability) => {
    round.choice = { playerId: own.id, options: Array.from({ length: count }, () => drawCard(round)),
        ...(round.turn.index != null && { handIndex: own.index }), ...(ability && { ability }) };
    return {};
};

const replaceLast = (round, hand, card) => {
    const last = lastPublic(hand);
    if (round.rulesVersion >= TURN_RULES_VERSION) discardCard(round, hand, last);
    else round.discard.push(...hand.cards.splice(hand.cards.indexOf(last), 1));
    if (card) hand.cards.push(card);
};

const eraseTargets = (opponents) => opponents.flatMap((target) => target.hand.cards.length > 2
    ? target.hand.cards.filter((card) => !card.initial).map((card) => ({ target, card })) : []);

export const legacyNormalEffects = {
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
        apply: (context) => beginChoice(context, 2)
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
            own.hand.cards.push(clearShield(take));
            other.hand.cards.push(clearShield(give));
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
            hand.cards.push({ ...clearShield(card), id: randomUUID(), copy: true });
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
            if (card.shielded) return { blockedCard: card, selectedIds: [card.id] };
            discardCard(round, target.hand, card);
            (round.erased ??= {})[own.id] = card;
            return { affected: [target], removedCard: card, targetIds: targets.map((entry) => entry.card.id), selectedIds: [card.id] };
        }
    }
};

export const publicCards = (hand) => hand.cards.filter((card) => !card.initial);
export const realPublicCards = (hand) => publicCards(hand).filter(isRealCard);
export const discardCard = (round, hand, card) => {
    hand.cards.splice(hand.cards.indexOf(card), 1);
    if (isRealCard(card)) round.discard.push(clearShield(card));
};
export const appendCard = (hand, card) => {
    hand.cards.push(card);
    hand.extraDrawn = true;
};

const pickTargets = (pools, apply, reason) => ({
    availability: (context) => {
        const candidates = pools(context);
        return candidates.every((group) => group.length)
            ? { targetIds: candidates.flat().map(({ id }) => id) } : { reason };
    },
    apply: (context, _body, { random, prepare }) => {
        const candidates = pools(context);
        const selectedIds = prepare(() => candidates.map((group) => group[random(group.length)].id));
        const targets = selectedIds.map((id, index) => candidates[index].find((card) => card.id === id));
        if (targets.some((card) => !card)) return { error: "공개 카드의 상태가 바뀌었습니다. 다시 확인해 주세요." };
        return { ...apply(context, targets), targetIds: candidates.flat().map(({ id }) => id), selectedIds };
    }
});

const receivingCards = ({ round, opponents }) => hasCardRoom(round, opponents[0].hand);

export const normalEffects = {
    ...legacyNormalEffects,
    reroll: {
        availability: ({ round, own }) => {
            const count = publicCards(own.hand).length;
            if (!count) return { reason: "교체할 내 공개 카드가 없습니다." };
            return round.deck.length >= count ? {} : { reason: "덱에 공개 카드 수만큼 새 카드가 필요합니다." };
        },
        apply: ({ round, own }) => {
            const removed = publicCards(own.hand);
            for (const card of removed) discardCard(round, own.hand, card);
            for (let index = 0; index < removed.length; index++) appendCard(own.hand, drawCard(round));
            return { affected: [own], replacedIds: removed.map(({ id }) => id), removedCount: removed.filter(isRealCard).length };
        }
    },
    undo: pickTargets(({ own: { hand } }) => [hand.cards.length > 2 ? publicCards(hand) : []], ({ round, own }, [card]) => {
        discardCard(round, own.hand, card);
        return { affected: [own], removedCard: card };
    }, "내 공개 카드를 제거한 뒤 두 장 이상 남아야 합니다."),
    choice: {
        ...legacyNormalEffects.choice,
        availability: (context) => receivingCards(context) ? legacyNormalEffects.choice.availability(context)
            : { reason: "상대 핸드에 카드를 추가할 수 없습니다." }
    },
    reverse: pickTargets(({ own }) => [publicCards(own.hand).filter(({ rank, nullified }) => rank !== "A" && !nullified)], ({ own }, [card]) => {
        own.hand.cards[own.hand.cards.indexOf(card)] = { ...card, reversed: !card.reversed };
        return { affected: [own] };
    }, "부호를 반전할 수 있는 공개 카드가 없습니다."),
    swap: pickTargets(({ own, opponents }) => [realPublicCards(own.hand), realPublicCards(opponents[0].hand)], (context, [give, take]) =>
        take.shielded ? { blockedCard: take } : legacyNormalEffects.swap.apply(context, { cardId: give.id, otherCardId: take.id }),
    "양쪽에 교환할 수 있는 실제 공개 카드가 필요합니다."),
    [CHAIN_SWAP]: pickTargets(({ own, opponents }) => [own, ...opponents].map(({ hand }) => realPublicCards(hand)), ({ own, opponents }, cards) => {
        const blocked = cards.findIndex((card, index) => index > 0 && card.shielded);
        if (blocked !== -1) return { blockedCard: cards[blocked], blockedPlayerId: opponents[blocked - 1].id };
        const seats = [own, ...opponents];
        seats.forEach(({ hand }, index) => hand.cards.splice(hand.cards.indexOf(cards[index]), 1));
        const moves = seats.map((from, index) => {
            const to = seats[(index + 1) % seats.length];
            const card = clearShield(cards[index]);
            to.hand.cards.push(card);
            return { fromId: from.id, toId: to.id, card };
        });
        return { affected: seats, moves };
    }, "교환할 세 사람 모두 실제 공개 카드가 한 장 이상 필요합니다."),
    copy: pickTargets(({ round, own }) => [hasCardRoom(round, own.hand) ? realPublicCards(own.hand) : []], (context, [original]) =>
        legacyNormalEffects.copy.apply(context, { cardId: original.id }), "실제 공개 카드와 카드를 추가할 자리가 필요합니다."),
    forcedDraw: {
        availability: (context) => {
            if (!context.round.deck.length) return { reason: "덱에 새 카드가 남아 있지 않습니다." };
            return receivingCards(context) ? {} : { reason: "상대 핸드에 카드를 추가할 수 없습니다." };
        },
        apply: ({ round, opponents: [other] }) => {
            const card = drawCard(round);
            appendCard(other.hand, card);
            return { affected: [other], selectedIds: [card.id] };
        }
    },
    donate: pickTargets((context) => {
        const { hand } = context.own;
        return [hand.cards.length > 2 && receivingCards(context) ? realPublicCards(hand) : []];
    }, ({ own, opponents: [other] }, [card]) => {
        own.hand.cards.splice(own.hand.cards.indexOf(card), 1);
        appendCard(other.hand, clearShield(card));
        return { affected: [own, other] };
    }, "내 실제 공개 카드를 넘긴 뒤 두 장 이상 남아야 하며 상대 핸드에 자리가 필요합니다.")
};
