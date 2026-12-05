import { BLACKJACK_TARGET } from "./settings.js";
import { GOLDEN_POINTS, NEGATIVE_MULTIPLIER } from "./strategy.js";

export const baseCardPoints = ({ rank }) => rank === "A" ? 1 : ["J", "Q", "K"].includes(rank) ? 10 : Number(rank);

export const cardPoints = (card, event) => {
    if (card.nullified) return 0;
    let points = baseCardPoints(card);
    if (event?.type === "negativeDay" && points < 0) points *= NEGATIVE_MULTIPLIER;
    if (event?.type === "goldenCard" && card.rank === "7") points = GOLDEN_POINTS;
    return card.reversed ? -points : points;
};

export const score = (cards, targetScore = BLACKJACK_TARGET, event, adjustment = 0) => {
    const base = cards.reduce((sum, card) => sum + cardPoints(card, event), adjustment);
    const aces = cards.filter(({ rank, nullified }) => rank === "A" && !nullified).length;
    const highAces = Math.max(0, Math.min(aces, Math.floor((targetScore - base) / 10)));
    return { total: base + highAces * 10, soft: highAces > 0 };
};
