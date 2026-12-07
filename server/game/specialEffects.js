import { ABILITY_REWORK_VERSION, PRECISION_VALUES, SPECIAL_CHOICE, SPECIAL_CHOICE_CANDIDATES, SPECIAL_CHOICE_RULES_VERSION } from "../../shared/abilities.js";
import { appendCard, beginChoice, discardCard, publicCards } from "./abilityEffects.js";
import { BUST_STRENGTH, handStrength, hasCardRoom, scoreHand } from "./roundRules.js";

const nullifyCards = (hand) => publicCards(hand).filter((card) => !card.nullified);
const stealCards = (round, own, other) => other.cards.length > 2 && hasCardRoom(round, own)
    ? publicCards(other).filter((card) => !card.copy) : [];
const reserve = (round, playerId, targetId, type, cardId) => {
    (round.safeEffects ??= []).push({ playerId, targetId, type, cardId });
    return { sourceId: cardId, pending: true };
};

export const specialAvailableFor = (type, round) => type === SPECIAL_CHOICE ? round.rulesVersion >= SPECIAL_CHOICE_RULES_VERSION
    : round.rulesVersion >= ABILITY_REWORK_VERSION || !["surgicalRemoval", "steal"].includes(type);

export const specialEffects = {
    [SPECIAL_CHOICE]: {
        availability: ({ round, own }) => {
            if (!hasCardRoom(round, own.hand)) return { reason: "내 핸드에 카드 한 장을 추가할 수 있어야 합니다." };
            return round.deck.length >= SPECIAL_CHOICE_CANDIDATES ? {} : { reason: "덱에 후보 카드 세 장이 필요합니다." };
        },
        apply: (context) => beginChoice(context, SPECIAL_CHOICE_CANDIDATES, SPECIAL_CHOICE)
    },
    precision: {
        validate: ({ adjustment }) => PRECISION_VALUES.includes(adjustment) ? null : "0을 제외한 -3~+3 사이의 정수 보정값을 골라 주세요.",
        apply: ({ own }, { adjustment }) => {
            own.hand.precision = adjustment;
            return { affected: [own] };
        }
    },
    nullify: {
        availability: ({ opponents }) => {
            const otherCardIds = opponents.flatMap(({ hand }) => nullifyCards(hand).map(({ id }) => id));
            return otherCardIds.length ? { otherCardIds } : { reason: "무효화할 수 있는 상대 공개 카드가 없습니다." };
        },
        apply: ({ round, own, opponents }, { otherCardId }) => {
            const target = opponents.find(({ hand }) => hand.cards.some(({ id }) => id === otherCardId));
            if (round.rulesVersion >= ABILITY_REWORK_VERSION) return reserve(round, own.id, target.id, "nullify", otherCardId);
            const index = target.hand.cards.findIndex(({ id }) => id === otherCardId);
            const card = { ...target.hand.cards[index], nullified: true };
            target.hand.cards[index] = card;
            (round.nullified ??= {})[own.id] = card;
            return { affected: [target], sourceId: otherCardId };
        },
        simulate: (_round, own, other, cardId) => {
            const card = nullifyCards(other).find(({ id }) => id === cardId);
            if (!card) return null;
            const changed = { ...card, nullified: true };
            return { own, other: { ...other, cards: other.cards.map((entry) => entry === card ? changed : entry) }, card: changed };
        }
    },
    surgicalRemoval: {
        availability: ({ own: { hand } }) => {
            const cardIds = hand.cards.length > 2 ? publicCards(hand).map(({ id }) => id) : [];
            return cardIds.length ? { cardIds } : { reason: "내 공개 카드를 제거한 뒤 두 장 이상 남아야 합니다." };
        },
        apply: ({ round, own }, { cardId }) => {
            const card = own.hand.cards.find(({ id }) => id === cardId);
            discardCard(round, own.hand, card);
            own.hand.extraDrawn = true;
            return { affected: [own], removedCard: card, sourceId: cardId };
        }
    },
    steal: {
        availability: ({ round, own, opponents: [other] }) => {
            const otherCardIds = stealCards(round, own.hand, other.hand).map(({ id }) => id);
            return otherCardIds.length ? { otherCardIds } : { reason: "강탈할 실제 공개 카드와 양쪽 핸드의 카드 수를 확인해 주세요." };
        },
        apply: ({ round, own, opponents: [other] }, { otherCardId }) => reserve(round, own.id, other.id, "steal", otherCardId),
        simulate: (round, own, other, cardId) => {
            const card = stealCards(round, own, other).find(({ id }) => id === cardId);
            if (!card) return null;
            const received = { ...own, cards: [...own.cards] };
            appendCard(received, card);
            return { own: received, other: { ...other, cards: other.cards.filter((entry) => entry !== card) }, card };
        }
    },
    insurance: {
        apply: () => ({}),
        refund: (result, bet) => ["LOSE", "BUST"].includes(result) ? Math.floor(bet / 2) : 0
    }
};

export const specialRefund = (type, result, bet) => specialEffects[type]?.refund?.(result, bet) ?? 0;

export const resolveSafeEffects = (round, targetScore, folded) => {
    if (!round.safeEffects?.length) return;
    const strength = (hand) => handStrength(hand, targetScore, round.event);
    round.safeResults = round.safeEffects.map((effect) => {
        if (folded) return { ...effect, status: "skipped" };
        const { playerId, targetId, type, cardId } = effect;
        const [own] = round.hands[playerId];
        const [other] = round.hands[targetId];
        const preview = specialEffects[type].simulate(round, own, other, cardId);
        if (!preview) return { ...effect, status: "returned" };
        const ownBefore = strength(own);
        const otherBefore = strength(other);
        const ownAfter = strength(preview.own);
        const otherAfter = strength(preview.other);
        if (ownAfter < ownBefore || otherAfter > otherBefore || (ownAfter === ownBefore && otherAfter === otherBefore)) {
            return { ...effect, status: "returned", card: other.cards.find(({ id }) => id === cardId) };
        }
        round.hands[playerId][0] = { ...preview.own, bust: ownAfter === BUST_STRENGTH };
        round.hands[targetId][0] = { ...preview.other, bust: otherAfter === BUST_STRENGTH };
        if (type === "nullify") (round.nullified ??= {})[playerId] = preview.card;
        const total = (hand) => scoreHand(hand, targetScore, round.event).total;
        return { ...effect, status: "applied", card: preview.card, scores: [
            { playerId, before: total(own), after: total(preview.own) },
            { playerId: targetId, before: total(other), after: total(preview.other) }
        ] };
    });
    delete round.safeEffects;
};
