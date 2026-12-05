import { randomInt, randomUUID } from "node:crypto";

import { ABILITIES, HAND_LIMIT } from "../../shared/strategy.js";
import { IDS, opponentOf } from "./betting.js";
import { drawCard } from "./cards.js";
import { publicCard, recordEvent } from "./events.js";
import { legacyCardHandIndex, usesLegacyHands } from "./legacyHands.js";
import { handNatural, hasCardRoom, roundTarget, score } from "./roundRules.js";

const types = Object.keys(ABILITIES);
export const dealAbilities = ({ abilities, abilityCount }, random = randomInt) => Object.fromEntries(IDS.map((id) => [
    id, abilities ? Array.from({ length: abilityCount }, () => ({ id: randomUUID(), type: types[random(types.length)] })) : []
]));

const activeHand = (round, id) => round.turn?.id === id ? round.hands[id][round.turn.index ?? 0] : null;
const lastPublic = (hand) => hand.cards.findLast((card) => !card.initial);
const realPublic = (cards) => cards.filter((card) => !card.initial && !card.copy).map(({ id }) => id);

const restriction = ({ round, settings }, id, paused) => {
    if (!settings.abilities) return "이 게임에서는 특수 능력을 사용하지 않습니다.";
    if (paused) return "두 플레이어가 다시 연결되면 사용할 수 있습니다.";
    if (round.event?.type === "abilityLock") return "능력 봉쇄가 적용된 라운드입니다.";
    if (round.choice) return "선택 능력의 카드 선택을 먼저 완료해 주세요.";
    if (round.abilityUsed[id]) return "이번 라운드의 특수 능력을 이미 사용했습니다. 다음 라운드에 다시 사용할 수 있습니다.";
    if (round.phase !== "PLAYER_TURN") return "카드 배분이 끝난 뒤 자신의 카드 조작 차례에 사용할 수 있습니다.";
    if (!activeHand(round, id)) return "자신의 카드 조작 차례에 사용할 수 있습니다.";
    return null;
};

const eligibility = (game, id, type) => {
    const { round } = game;
    const hand = activeHand(round, id);
    const last = lastPublic(hand);
    if (["undo", "redraw", "reverse"].includes(type)) {
        if (!last) return { reason: "마지막으로 획득한 공개 카드가 필요합니다." };
        if (type === "undo" && hand.cards.length <= 2) return { reason: "카드를 제거한 후 최소 두 장이 남아야 합니다." };
        if (type === "redraw" && !round.deck.length) return { reason: "덱에 새 카드가 남아 있지 않습니다." };
        if (type === "reverse" && last.rank === "A") return { reason: "마지막 공개 카드가 에이스라서 반전할 수 없습니다." };
        return {};
    }
    if (["choice", "copy"].includes(type) && !hasCardRoom(round, hand)) return { reason: `핸드당 최대 ${HAND_LIMIT}장까지 보유할 수 있습니다.` };
    if (type === "choice" && round.deck.length < 2) return { reason: "덱에 후보 카드 두 장이 필요합니다." };
    if (type === "goldenBlessing" && round.goldenBlessing) return { reason: "이번 라운드에 황금의 축복이 이미 적용되었습니다." };
    if (type === "copy" || type === "swap") {
        const cardIds = realPublic(hand.cards);
        if (!cardIds.length) return { reason: "활성 핸드에 선택할 수 있는 실제 공개 카드가 없습니다." };
        if (type === "copy") return { cardIds };
        const otherHands = round.hands[opponentOf(id)];
        const otherCardIds = usesLegacyHands(round) ? otherHands.flatMap(({ cards }) => realPublic(cards)) : realPublic(otherHands[0].cards);
        if (!otherCardIds.length) return { reason: "상대 핸드에 교환할 수 있는 실제 공개 카드가 없습니다." };
        return { cardIds, otherCardIds };
    }
    return {};
};

export const abilityView = (game, id, paused) => {
    if (!game.inventories) return null;
    const { round, inventories } = game;
    const reason = restriction(game, id, paused);
    return {
        items: inventories[id].map((item) => ({ ...item, ...(reason ? { reason } : eligibility(game, id, item.type)) })),
        remaining: Object.fromEntries(IDS.map((player) => [player, inventories[player].length])),
        used: round.abilityUsed,
        goldenBlessing: round.goldenBlessing,
        choice: round.choice ? {
            playerId: round.choice.playerId,
            ...(round.choice.playerId === id && { options: round.choice.options.map((card) => publicCard(card, true, round.event)) })
        } : null
    };
};

const handChange = (game, id, handIndex) => {
    const { round } = game;
    const hand = round.hands[id][handIndex];
    const targetScore = roundTarget(game);
    const total = score(hand.cards, targetScore, round.event).total;
    hand.bust = hand.done && total > targetScore;
    return { playerId: id, handIndex, cards: [...hand.cards], score: total, bust: hand.bust, natural: handNatural(hand, targetScore, round.event) };
};

const replaceLast = (round, hand, previous, card) => {
    hand.cards.splice(hand.cards.indexOf(previous), 1);
    round.discard.push(previous);
    if (card) hand.cards.push(card);
};

const exchange = (game, id, own, cardId, otherCardId) => {
    const { round } = game;
    const opponent = opponentOf(id);
    const otherIndex = usesLegacyHands(round) ? legacyCardHandIndex(round, opponent, otherCardId) : 0;
    const other = round.hands[opponent][otherIndex];
    const [give] = own.cards.splice(own.cards.findIndex((card) => card.id === cardId), 1);
    const [take] = other.cards.splice(other.cards.findIndex((card) => card.id === otherCardId), 1);
    own.cards.push(take);
    other.cards.push(give);
    return handChange(game, opponent, otherIndex);
};

export const useAbility = (game, id, { abilityId, cardId, otherCardId }, now) => {
    const item = game.inventories?.[id]?.find((ability) => ability.id === abilityId);
    if (!item) return "보유 중인 특수 능력을 선택해 주세요.";
    const blocked = restriction(game, id, false);
    if (blocked) return blocked;
    const { type } = item;
    const availability = eligibility(game, id, type);
    if (availability.reason) return availability.reason;
    if ((availability.cardIds && !availability.cardIds.includes(cardId)) ||
        (availability.otherCardIds && !availability.otherCardIds.includes(otherCardId))) return "현재 화면에서 사용할 수 있는 공개 카드를 다시 선택해 주세요.";

    const { round } = game;
    const index = round.turn.index ?? 0;
    const hand = activeHand(round, id);
    const last = lastPublic(hand);
    const changes = [];
    switch (type) {
        case "undo": replaceLast(round, hand, last); break;
        case "redraw": replaceLast(round, hand, last, drawCard(round)); break;
        case "choice":
            round.choice = { playerId: id, options: [drawCard(round), drawCard(round)], ...(usesLegacyHands(round) && { handIndex: index }) };
            break;
        case "reverse": hand.cards[hand.cards.indexOf(last)] = { ...last, reversed: !last.reversed }; break;
        case "swap": changes.push(exchange(game, id, hand, cardId, otherCardId)); break;
        case "copy": {
            const original = hand.cards.find((card) => card.id === cardId);
            hand.cards.push({ ...original, id: randomUUID(), copy: true });
            hand.extraDrawn = true;
            break;
        }
        case "goldenBlessing": round.goldenBlessing = true; break;
    }
    if (type !== "choice" && type !== "goldenBlessing") changes.unshift(handChange(game, id, index));
    game.inventories[id] = game.inventories[id].filter((ability) => ability !== item);
    round.abilityUsed[id] = type;
    recordEvent(round, "ABILITY_USED", now, { playerId: id, ability: type, handIndex: index, changes, ...(type === "copy" && { sourceId: cardId }) });
    return null;
};

export const chooseCard = (game, id, cardId, now) => {
    const { round } = game;
    const pending = round.choice;
    const hand = activeHand(round, id);
    const index = round.turn?.index ?? 0;
    if (round.phase !== "PLAYER_TURN" || pending?.playerId !== id || !hand || index !== (pending.handIndex ?? 0)) {
        return "본인이 선택 중인 카드가 없습니다.";
    }
    const selected = pending.options.find((option) => option.id === cardId);
    if (!selected || !hasCardRoom(round, hand)) return "지금 확인한 두 카드 중 한 장을 선택해 주세요.";
    hand.cards.push(selected);
    hand.extraDrawn = true;
    round.discard.push(pending.options.find((card) => card.id !== cardId));
    round.choice = null;
    recordEvent(round, "CHOICE_SELECTED", now, { playerId: id, ability: "choice", handIndex: index, changes: [handChange(game, id, index)] });
    return null;
};
