import { BLACKJACK_TARGET } from "./settings.js";
import { GOLDEN_POINTS, NEGATIVE_MULTIPLIER } from "./strategy.js";

export const cardLabel = (card, separator = "") => card.fusionValue == null ? `${card.rank}${separator}${card.suit}` : `융합 ${card.points ?? card.fusionValue}점`;

export const baseCardPoints = ({ rank, fusionValue }) => fusionValue ?? (rank === "A" ? 1 : ["J", "Q", "K"].includes(rank) ? 10 : Number(rank));

export const cardPoints = (card, event) => {
    if (card.nullified) return 0;
    let points = baseCardPoints(card);
    if (card.fusionValue == null && event?.type === "negativeDay" && points < 0) points *= NEGATIVE_MULTIPLIER;
    if (event?.type === "goldenCard" && card.rank === "7") points = GOLDEN_POINTS;
    return card.reversed ? -points : points;
};

export const score = (cards, targetScore = BLACKJACK_TARGET, event, adjustment = 0) => {
    const base = cards.reduce((sum, card) => sum + cardPoints(card, event), adjustment);
    const aces = cards.filter(({ rank, nullified }) => rank === "A" && !nullified).length;
    const highAces = Math.max(0, Math.min(aces, Math.floor((targetScore - base) / 10)));
    return { total: base + highAces * 10, soft: highAces > 0 };
};

export const fusionPreview = (cards, cardIds, target, event, adjustment = 0) => {
    const selected = new Set(cardIds);
    const { total } = score(cards, target, event, adjustment);
    const base = cards.reduce((sum, card) => sum + cardPoints(card, event), adjustment);
    let highAces = (total - base) / 10;
    const contributions = new Map(cards.map((card) => {
        const aceBonus = card.rank === "A" && !card.nullified && highAces > 0 ? 10 : 0;
        if (aceBonus) highAces--;
        return [card.id, cardPoints(card, event) + aceBonus];
    }));
    const points = cardIds.map((id) => contributions.get(id));
    const fusionValue = Math.trunc((points[0] + points[1]) / 2) || 0;
    const after = score([...cards.filter(({ id }) => !selected.has(id)), { fusionValue }], target, event, adjustment);
    return { points, fusionValue, total: after.total };
};
