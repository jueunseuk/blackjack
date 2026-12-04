export const MAX_CHIPS = 1_000_000_000;
export const isChipAmount = (value) => Number.isSafeInteger(value) && value >= 0 && value <= MAX_CHIPS;
export const BET_STEP = 10;
export const GAME_DEFAULTS = { decks: 6, negativeCards: true, min: 10, max: 500, payout: "3:2", double: true, split: true };
