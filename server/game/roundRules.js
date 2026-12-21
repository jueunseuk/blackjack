import { randomInt } from "node:crypto";

import { GOLDEN_DOMINION_RULES_VERSION } from "../../shared/abilities.js";
import { RANKED_GOLDEN_CARD_RULES_VERSION } from "../../shared/multiplayer.js";
import { baseCardPoints, score } from "../../shared/scoring.js";
import { BLACKJACK_TARGET, deckComposition, NEGATIVE_RANKS, TARGET_SCORE_RANGE } from "../../shared/settings.js";
import { EVENTS, HAND_LIMIT, LUCKY_CAP, LUCKY_PERCENT, LUCKY_RANGE } from "../../shared/strategy.js";
import { RANKS } from "./cards.js";

export { baseCardPoints, cardPoints, score } from "../../shared/scoring.js";
export const STRATEGY_RULES_VERSION = 5;
export const SINGLE_HAND_RULES_VERSION = 6;
export const RULES_VERSION = GOLDEN_DOMINION_RULES_VERSION;

const chooseInteger = ({ min, max }, random) => min + random(max - min + 1);

export const eventCandidates = (settings, inventories, specialAvailable = false) => Object.keys(EVENTS).filter((type) => {
    if (type === "negativeDay") return deckComposition(settings).negative > 0;
    if (type === "abilityLock") return specialAvailable || (settings.abilities && Object.values(inventories).some((abilities) => abilities.length > 0));
    return true;
});

export const chooseRoundRules = (settings, inventories = {}, random = randomInt, specialAvailable = false, rulesVersion = RULES_VERSION) => {
    const targetScore = chooseInteger(TARGET_SCORE_RANGE, random);
    if (!settings.eventChance || random(100) >= settings.eventChance) return { targetScore, event: null };
    const candidates = eventCandidates(settings, inventories, specialAvailable);
    if (!candidates.length) return { targetScore, event: null, eventSkipped: "NO_ELIGIBLE_EVENT" };
    const type = candidates[random(candidates.length)];
    if (type === "goldenCard" && rulesVersion >= RANKED_GOLDEN_CARD_RULES_VERSION) {
        const { byRank } = deckComposition(settings);
        const ranks = [...RANKS, ...NEGATIVE_RANKS.filter((rank) => byRank[rank] > 0)];
        return { targetScore, event: { type, goldenRank: ranks[random(ranks.length)] } };
    }
    const event = type === "luckyNumber" ? { type, luckyNumber: chooseInteger(LUCKY_RANGE, random) } : { type };
    return { targetScore, event };
};

export const roundTarget = ({ round, settings }) => round.targetScore ?? settings.targetScore ?? BLACKJACK_TARGET;
export const hasCardRoom = (round, hand, added = 1) => round.event?.type !== "limitedChoice" || hand.cards.length + added <= HAND_LIMIT;

export const scoreHand = (hand, targetScore, event) => score(hand.cards, targetScore, event, hand.precision);
export const natural = (cards, targetScore = BLACKJACK_TARGET, event) => {
    if (cards.length !== 2) return false;
    if (targetScore === BLACKJACK_TARGET) return cards.some(({ rank }) => rank === "A") && cards.some((card) => baseCardPoints(card) === 10) &&
        (event?.type !== "goldenCard" || event.goldenRank === undefined || score(cards, targetScore, event).total === targetScore);
    return score(cards, targetScore, event).total === targetScore;
};
export const handNatural = (hand, targetScore, event) => !hand.split && !hand.extraDrawn && !hand.precision &&
    hand.cards.every(({ initial }) => initial) && natural(hand.cards, targetScore, event);

export const NATURAL_STRENGTH = Infinity;
export const BUST_STRENGTH = -Infinity;
export const handStrength = (hand, targetScore, event) => {
    const total = scoreHand(hand, targetScore, event).total;
    if (total > targetScore) return BUST_STRENGTH;
    return handNatural(hand, targetScore, event) ? NATURAL_STRENGTH : total;
};

export const luckyBonus = (cards, bet, event) => {
    if (event?.type !== "luckyNumber") return 0;
    const rank = String(event.luckyNumber);
    const count = new Set(cards.filter((card) => !card.copy && card.rank === rank).map(({ id }) => id)).size;
    return Math.floor(bet * Math.min(count * LUCKY_PERCENT, LUCKY_CAP) / 100);
};
