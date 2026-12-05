import { randomInt } from "node:crypto";

import { BLACKJACK_TARGET, deckComposition, TARGET_SCORE_RANGE } from "../../shared/settings.js";
import { EVENTS, GOLDEN_POINTS, HAND_LIMIT, LUCKY_CAP, LUCKY_PERCENT, LUCKY_RANGE, NEGATIVE_MULTIPLIER } from "../../shared/strategy.js";

export const STRATEGY_RULES_VERSION = 5;
export const RULES_VERSION = 6;

const chooseInteger = ({ min, max }, random) => min + random(max - min + 1);

export const eventCandidates = (settings, inventories) => Object.keys(EVENTS).filter((type) => {
    if (type === "negativeDay") return deckComposition(settings).negative > 0;
    if (type === "abilityLock") return settings.abilities && Object.values(inventories).some((abilities) => abilities.length > 0);
    return true;
});

export const chooseRoundRules = (settings, inventories = {}, random = randomInt) => {
    const targetScore = chooseInteger(TARGET_SCORE_RANGE, random);
    if (!settings.eventChance || random(100) >= settings.eventChance) return { targetScore, event: null };
    const candidates = eventCandidates(settings, inventories);
    if (!candidates.length) return { targetScore, event: null, eventSkipped: "NO_ELIGIBLE_EVENT" };
    const type = candidates[random(candidates.length)];
    const event = type === "luckyNumber" ? { type, luckyNumber: chooseInteger(LUCKY_RANGE, random) } : { type };
    return { targetScore, event };
};

export const roundTarget = ({ round, settings }) => round.targetScore ?? settings.targetScore ?? BLACKJACK_TARGET;
export const hasCardRoom = (round, hand, added = 1) => round.event?.type !== "limitedChoice" || hand.cards.length + added <= HAND_LIMIT;

export const baseCardPoints = ({ rank }) => rank === "A" ? 1 : ["J", "Q", "K"].includes(rank) ? 10 : Number(rank);
export const cardPoints = (card, event) => {
    let points = baseCardPoints(card);
    if (event?.type === "negativeDay" && points < 0) points *= NEGATIVE_MULTIPLIER;
    if (event?.type === "goldenCard" && card.rank === "7") points = GOLDEN_POINTS;
    return card.reversed ? -points : points;
};

export const score = (cards, targetScore = BLACKJACK_TARGET, event) => {
    const base = cards.reduce((sum, card) => sum + cardPoints(card, event), 0);
    const aces = cards.filter(({ rank }) => rank === "A").length;
    const highAces = Math.max(0, Math.min(aces, Math.floor((targetScore - base) / 10)));
    return { total: base + highAces * 10, soft: highAces > 0 };
};

export const natural = (cards, targetScore = BLACKJACK_TARGET, event) => {
    if (cards.length !== 2) return false;
    if (targetScore === BLACKJACK_TARGET) return cards.some(({ rank }) => rank === "A") && cards.some((card) => baseCardPoints(card) === 10);
    return score(cards, targetScore, event).total === targetScore;
};
export const handNatural = (hand, targetScore, event) => !hand.split && !hand.extraDrawn &&
    hand.cards.every(({ initial }) => initial) && natural(hand.cards, targetScore, event);

export const luckyBonus = (cards, bet, event) => {
    if (event?.type !== "luckyNumber") return 0;
    const rank = String(event.luckyNumber);
    const count = new Set(cards.filter((card) => !card.copy && card.rank === rank).map(({ id }) => id)).size;
    return Math.floor(bet * Math.min(count * LUCKY_PERCENT, LUCKY_CAP) / 100);
};
