import { CHIP_ACCRUAL_INTERVAL, CHIP_RESCUE_MIN, CHIPS_PER_INTERVAL } from "../../shared/economy.js";
import { MAX_PAYOUT_FACTOR } from "../game/betting.js";
import { usesLegacyHands } from "../game/legacyHands.js";

const validTime = (value) => Number.isSafeInteger(value) && value >= 0 && value <= Number.MAX_SAFE_INTEGER - CHIP_ACCRUAL_INTERVAL;

export const balancesCanRescue = (game) => !game || game.round.phase === "ROUND_RESULT";

// Reserve enough integer range for the maximum base payout and lucky bonus of the active wagers.
export const chipCreditLimit = (game) => !balancesCanRescue(game)
    ? Number.MAX_SAFE_INTEGER - game.settings.max * MAX_PAYOUT_FACTOR * (usesLegacyHands(game.round) ? 4 : 1) : Number.MAX_SAFE_INTEGER;

export const creditChips = (player, amount) => {
    const balance = player.chips + amount;
    if (!Number.isSafeInteger(balance)) throw new RangeError("CHIP_OVERFLOW");
    player.chips = balance;
    player.peak = Math.max(player.peak, balance - (player.chipAdjustment ?? 0));
};

export const accrueChips = (state, now, profileId) => {
    if (!state || !validTime(now)) return false;
    let changed = false;
    for (const [id, player] of Object.entries(state.players)) {
        const previous = player.lastChipAccrualAt;
        if (!validTime(previous)) {
            if (profileId === id) {
                player.lastChipAccrualAt = now;
                changed = true;
            }
            continue;
        }
        if (now <= previous || !Number.isSafeInteger(player.chips) || player.chips < 0) continue;
        const elapsed = Math.floor((now - previous) / CHIP_ACCRUAL_INTERVAL);
        const capacity = Math.floor((chipCreditLimit(state.game) - player.chips) / CHIPS_PER_INTERVAL);
        const intervals = Math.min(elapsed, capacity);
        if (intervals <= 0) continue;
        const grant = intervals * CHIPS_PER_INTERVAL;
        const total = (player.freeChipsReceived ?? 0) + grant;
        if (!Number.isSafeInteger(total)) continue;
        creditChips(player, grant);
        player.lastChipAccrualAt = previous + intervals * CHIP_ACCRUAL_INTERVAL;
        player.freeChipsReceived = total;
        changed = true;
    }
    return changed;
};

export const economyView = (state, id) => {
    const player = state.players[id];
    return {
        nextAccrualAt: validTime(player.lastChipAccrualAt) ? player.lastChipAccrualAt + CHIP_ACCRUAL_INTERVAL : null,
        freeChipsReceived: player.freeChipsReceived ?? 0,
        rescueAllowed: balancesCanRescue(state.game),
        rescueEligible: balancesCanRescue(state.game) && player.chips < CHIP_RESCUE_MIN
    };
};
