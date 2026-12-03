export const MAX_CHIPS = 1_000_000_000;
export const isChipAmount = (value) => Number.isSafeInteger(value) && value >= 0 && value <= MAX_CHIPS;
