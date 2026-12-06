import { GAME_DEFAULTS } from "./settings.js";

export const CHIP_ACCRUAL_INTERVAL = 60 * 60 * 1000;
export const MIN_FREE_CHIPS = 1;
export const MAX_FREE_CHIPS = 3;
export const FREE_CHIP_TIME_ZONE = "Asia/Seoul";
export const CHIP_RESCUE_MIN = GAME_DEFAULTS.min;
export const CHIP_RESCUE_TARGET = Math.max(100, CHIP_RESCUE_MIN);
export const CHIPS_PER_GOLD = 100;
export const GOLD_EXCHANGE_PRESETS = [1, 5, 10, 20, 50, 100];
export const EXCHANGE_TIERS = [{ min: 1, percent: 0 }, { min: 10, percent: 10 }, { min: 20, percent: 15 }, { min: 50, percent: 20 }];

export const exchangeQuote = (quantity) => {
    if (!Number.isSafeInteger(quantity) || quantity < 1) return null;
    const { percent } = EXCHANGE_TIERS.findLast(({ min }) => quantity >= min);
    const base = quantity * CHIPS_PER_GOLD;
    const chips = quantity * (CHIPS_PER_GOLD + percent);
    return Number.isSafeInteger(chips) ? { quantity, base, bonus: chips - base, percent, chips } : null;
};
