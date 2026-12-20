import { randomUUID } from "node:crypto";

import { ABILITY_CATALOG, ABILITY_REWORK_VERSION, GOLDEN_DOMINION_RULES_VERSION, PRECISION_VALUES, SPECIAL_CHOICE, SPECIAL_CHOICE_CANDIDATES, SPECIAL_CHOICE_RULES_VERSION } from "../../shared/abilities.js";
import { fusionPreview } from "../../shared/scoring.js";
import { appendCard, beginChoice, discardCard, publicCards, realPublicCards } from "./abilityEffects.js";
import { isRealCard } from "./cards.js";
import { BUST_STRENGTH, handStrength, hasCardRoom, scoreHand } from "./roundRules.js";

const nullifyCards = (hand) => publicCards(hand).filter((card) => !card.nullified);
const stealCards = (round, own, other) => other.cards.length > 2 && hasCardRoom(round, own)
    ? realPublicCards(other) : [];
const reserve = (round, playerId, targetId, type, cardId) => {
    (round.safeEffects ??= []).push({ playerId, targetId, type, cardId });
    return { sourceId: cardId, pending: true };
};

export const specialAvailableFor = (type, round) => {
    const min = ABILITY_CATALOG[type].minRules ?? (type === SPECIAL_CHOICE ? SPECIAL_CHOICE_RULES_VERSION
        : ["surgicalRemoval", "steal"].includes(type) ? ABILITY_REWORK_VERSION : 0);
    return (round.rulesVersion ?? 0) >= min;
};

const attackTargets = (cards, empty) => {
    const otherCardIds = cards.filter((card) => !card.shielded).map(({ id }) => id);
    return otherCardIds.length ? { otherCardIds } : { reason: cards.length ? "대상 카드가 모두 보호막으로 보호 중입니다." : empty };
};

export const specialEffects = {
    shield: {
        availability: ({ own }) => {
            const cardIds = publicCards(own.hand).map(({ id }) => id);
            return cardIds.length ? { cardIds } : { reason: "보호할 내 공개 카드가 필요합니다." };
        },
        apply: ({ own }, { cardId }) => {
            own.hand.cards = own.hand.cards.map((card) => card.id === cardId ? { ...card, shielded: true } : card);
            return { affected: [own], selectedIds: [cardId] };
        }
    },
    reorder: {
        availability: ({ round }) => round.deck.length >= 3 ? {} : { reason: "덱에 다음 카드 세 장이 필요합니다." },
        apply: ({ round, own }) => {
            round.choice = { playerId: own.id, ability: "reorder", options: round.deck.slice(-3).reverse() };
            return {};
        }
    },
    goldenGrace: {
        availability: ({ round }) => round.rulesVersion >= GOLDEN_DOMINION_RULES_VERSION && round.goldenDominion
            ? { reason: "이번 라운드에는 이미 황금의 권능 효과가 적용되어 있습니다." } : {},
        apply: ({ round, own }) => {
            if (round.rulesVersion >= GOLDEN_DOMINION_RULES_VERSION) {
                round.goldenDominion = true;
                return {};
            }
            (round.goldenGrace ??= {})[own.id] = true;
            return { pending: true };
        }
    },
    fusion: {
        availability: ({ own }) => {
            const cardIds = publicCards(own.hand).map(({ id }) => id);
            return cardIds.length >= 2 ? { cardIds } : { reason: "융합할 내 공개 카드 두 장이 필요합니다." };
        },
        apply: ({ round, own, target }, { cardIds }, { prepare }) => {
            const { hand } = own;
            const { fusionValue } = fusionPreview(hand.cards, cardIds, target, round.event, hand.precision);
            const removed = hand.cards.filter(({ id }) => cardIds.includes(id));
            for (const card of removed) discardCard(round, hand, card);
            const fused = { id: prepare(randomUUID), fusionValue };
            appendCard(hand, fused);
            return { affected: [own], selectedIds: [fused.id], fusionSources: cardIds, removedCount: removed.filter(isRealCard).length };
        }
    },
    failSafe: {
        apply: ({ round, own }) => {
            (round.failSafe ??= {})[own.id] = true;
            return { pending: true };
        }
    },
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
        availability: ({ opponents }) => attackTargets(opponents.flatMap(({ hand }) => nullifyCards(hand)), "무효화할 수 있는 상대 공개 카드가 없습니다."),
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
        availability: ({ round, own, opponents: [other] }) =>
            attackTargets(stealCards(round, own.hand, other.hand), "강탈할 실제 공개 카드와 양쪽 핸드의 카드 수를 확인해 주세요."),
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
        const { playerId, targetId, type, cardId } = effect;
        if (folded || round.players?.[playerId]?.folded || round.players?.[targetId]?.folded) return { ...effect, status: "skipped" };
        const [own] = round.hands[playerId];
        const [other] = round.hands[targetId];
        const protectedCard = publicCards(other).find(({ id, shielded }) => id === cardId && shielded);
        if (protectedCard) return { ...effect, status: "returned", blocked: true, card: protectedCard };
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
