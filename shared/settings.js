export const MAX_CHIPS = 1_000_000_000;
export const isChipAmount = (value) => Number.isSafeInteger(value) && value >= 0 && value <= MAX_CHIPS;
export const BET_STEP = 10;
export const BLACKJACK_TARGET = 21;
export const MAX_NATURAL_TARGET = 22;
export const TARGET_SCORE_RANGE = { min: 15, max: 30 };
export const NEGATIVE_CARD_RANGE = { min: 0, max: 6 };
export const NEGATIVE_RANKS = ["-1", "-2", "-3"];
export const GAME_DEFAULTS = {
    decks: 6, negativeCards: true, negativeCardCounts: Object.freeze({ "-1": 4, "-2": 4, "-3": 4 }), targetScore: BLACKJACK_TARGET,
    min: 10, max: 500, payout: "3:2", double: true, split: true
};

export const deckComposition = ({ decks, negativeCards, negativeCardCounts }) => {
    const standard = decks * 52;
    const byRank = Object.fromEntries(NEGATIVE_RANKS.map((rank) => [rank, negativeCards ? negativeCardCounts[rank] * decks : 0]));
    const negative = Object.values(byRank).reduce((sum, count) => sum + count, 0);
    return { standard, byRank, negative, total: standard + negative, tenPoint: decks * 16 };
};
