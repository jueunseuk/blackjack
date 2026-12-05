export const MAX_CHIPS = 1_000_000_000;
export const isChipAmount = (value) => Number.isSafeInteger(value) && value >= 0 && value <= MAX_CHIPS;
export const BET_STEP = 10;
export const BLACKJACK_TARGET = 21;
export const TARGET_SCORE_RANGE = { min: 15, max: 35 };
export const NEGATIVE_CARD_RANGE = { min: 0, max: 6 };
export const NEGATIVE_RANKS = ["-1", "-2", "-3"];
export const EVENT_PROBABILITIES = { 0: "사용 안 함", 10: "낮음", 30: "보통", 50: "높음", 100: "항상 발생" };
export const ABILITY_COUNT_RANGE = { min: 1, max: 10 };
export const GAME_DEFAULTS = {
    decks: 6, negativeCards: true, negativeCardCounts: Object.freeze({ "-1": 4, "-2": 4, "-3": 4 }),
    eventChance: 30, abilities: true, abilityCount: 3,
    min: 10, max: 500, payout: "3:2", double: true, split: true
};

export const deckComposition = ({ decks, negativeCards, negativeCardCounts }) => {
    const standard = decks * 52;
    const byRank = Object.fromEntries(NEGATIVE_RANKS.map((rank) => [rank, negativeCards ? negativeCardCounts[rank] * decks : 0]));
    const negative = Object.values(byRank).reduce((sum, count) => sum + count, 0);
    return { standard, byRank, negative, total: standard + negative, tenPoint: decks * 16 };
};
