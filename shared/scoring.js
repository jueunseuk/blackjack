import { BLACKJACK_TARGET } from "./settings.js";
import { GOLDEN_CARD_MULTIPLIER, GOLDEN_POINTS, NEGATIVE_MULTIPLIER, rankPoints } from "./strategy.js";

export const cardLabel = (card, separator = "") => card.fusionValue == null ? `${card.rank}${separator}${card.suit}` : `융합 ${card.points ?? card.fusionValue}점`;

export const baseCardPoints = ({ rank, fusionValue }) => fusionValue ?? rankPoints(rank);

export const cardPoints = (card, event) => {
    if (card.nullified) return 0;
    let points = baseCardPoints(card);
    if (card.fusionValue == null && event?.type === "negativeDay" && points < 0) points *= NEGATIVE_MULTIPLIER;
    if (event?.type === "goldenCard" && card.fusionValue == null) {
        if (event.goldenRank === card.rank) points *= GOLDEN_CARD_MULTIPLIER;
        else if (event.goldenRank === undefined && card.rank === "7") points = GOLDEN_POINTS;
    }
    return card.reversed ? -points : points;
};

const aceBonusFor = (event) => event?.type === "goldenCard" && event.goldenRank === "A" ? 10 * GOLDEN_CARD_MULTIPLIER : 10;

export const score = (cards, targetScore = BLACKJACK_TARGET, event, adjustment = 0) => {
    const base = cards.reduce((sum, card) => sum + cardPoints(card, event), adjustment);
    const aces = cards.filter(({ rank, nullified }) => rank === "A" && !nullified).length;
    const aceBonus = aceBonusFor(event);
    const highAces = Math.max(0, Math.min(aces, Math.floor((targetScore - base) / aceBonus)));
    return { total: base + highAces * aceBonus, soft: highAces > 0 };
};

export const fusionPreview = (cards, cardIds, target, event, adjustment = 0) => {
    const selected = new Set(cardIds);
    const { total } = score(cards, target, event, adjustment);
    const base = cards.reduce((sum, card) => sum + cardPoints(card, event), adjustment);
    const bonus = aceBonusFor(event);
    let highAces = (total - base) / bonus;
    const contributions = new Map(cards.map((card) => {
        const aceBonus = card.rank === "A" && !card.nullified && highAces > 0 ? bonus : 0;
        if (aceBonus) highAces--;
        return [card.id, cardPoints(card, event) + aceBonus];
    }));
    const points = cardIds.map((id) => contributions.get(id));
    const fusionValue = Math.trunc((points[0] + points[1]) / 2) || 0;
    const after = score([...cards.filter(({ id }) => !selected.has(id)), { fusionValue }], target, event, adjustment);
    return { points, fusionValue, total: after.total };
};
