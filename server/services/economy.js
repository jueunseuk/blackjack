import { createHmac, randomBytes } from "node:crypto";

import { CHIP_ACCRUAL_INTERVAL, CHIP_RESCUE_MIN, MAX_FREE_CHIPS } from "../../shared/economy.js";
import { MAX_PAYOUT_FACTOR } from "../game/betting.js";
import { usesLegacyHands } from "../game/legacyHands.js";

const validTime = (value) => Number.isSafeInteger(value) && value >= 0 && value <= Number.MAX_SAFE_INTEGER - CHIP_ACCRUAL_INTERVAL;
const hour = (time) => Math.floor(time / CHIP_ACCRUAL_INTERVAL);
const LEGACY_CHIPS_PER_HOUR = 3;
const BATCH_SIZE = 2048;
export const paidChipSlots = (player) => player.accruedChipSlots ?? Math.floor((player.freeChipsReceived ?? 0) / LEGACY_CHIPS_PER_HOUR);

// KST is UTC+09:00 throughout the year, so every epoch hour is also a Seoul hour boundary.
export const hourlyChipAmount = (id, slot, seed) => {
    for (let counter = 0; ; counter++) {
        const bytes = createHmac("sha256", Buffer.from(seed, "hex")).update(`${id}:${slot}:${counter}`).digest();
        const value = bytes.find((byte) => byte < 255);
        if (value !== undefined) return 1 + value % MAX_FREE_CHIPS;
    }
};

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

const settlePlayer = (player, id, now, { cutoverAt, seed }, capacity, roll) => {
    const cutoff = Math.min(now, cutoverAt);
    const previous = player.lastChipAccrualAt;
    const hasLegacyClock = player.lastChipHour === undefined && validTime(previous);
    let count = 0;
    let total = 0;
    let amount;
    let at;
    let changed = false;
    const lifetime = player.freeChipsReceived ?? 0;
    const paidSlots = paidChipSlots(player);
    const limit = Math.min(capacity, Number.MAX_SAFE_INTEGER - lifetime);

    if (hasLegacyClock) {
        const due = Math.max(0, hour(cutoff - previous));
        count = Math.min(due, Math.floor(limit / LEGACY_CHIPS_PER_HOUR));
        if (count > 0) {
            amount = LEGACY_CHIPS_PER_HOUR;
            total = count * amount;
            at = previous + count * CHIP_ACCRUAL_INTERVAL;
            player.lastChipAccrualAt = at;
        }
        if (count === due && now >= cutoverAt) {
            player.lastChipHour = hour(Math.max(cutoverAt, previous));
            changed = true;
        }
    }

    // Keep any unpaid suffix, including a slot too large for the current balance to accept.
    const lastHour = player.lastChipHour;
    const boundary = Math.min(hour(now), lastHour + BATCH_SIZE);
    for (let slot = lastHour + 1; slot <= boundary; slot++) {
        const chips = roll(id, slot, seed);
        if (total + chips > limit) break;
        player.lastChipHour = slot;
        count++;
        total += chips;
        amount = chips;
        at = slot * CHIP_ACCRUAL_INTERVAL;
    }
    if (count > 0) {
        creditChips(player, total);
        player.freeChipsReceived = lifetime + total;
        player.accruedChipSlots = paidSlots + count;
        player.recentChipAccrual = { at, amount, total, count, processedAt: now };
    }
    return changed || count > 0;
};

export const accrueChips = (state, now, profileId, roll = hourlyChipAmount) => {
    if (!state || !validTime(now)) return false;
    let changed = false;
    if (!state.chipAccrualPolicy) {
        state.chipAccrualPolicy = { cutoverAt: now, seed: randomBytes(32).toString("hex") };
        changed = true;
    }
    const creditLimit = chipCreditLimit(state.game);
    for (const [id, player] of Object.entries(state.players)) {
        if (player.lastChipHour === undefined && !validTime(player.lastChipAccrualAt)) {
            if (profileId !== id) continue;
            player.lastChipHour = hour(now);
            changed = true;
            continue;
        }
        if (!Number.isSafeInteger(player.chips) || player.chips < 0 || player.chips > creditLimit) continue;
        const paid = settlePlayer(player, id, now, state.chipAccrualPolicy, creditLimit - player.chips, roll);
        changed ||= paid;
    }
    return changed;
};

export const economyView = (state, id, now) => {
    const player = state.players[id];
    return {
        nextAccrualAt: validTime(now) ? (hour(now) + 1) * CHIP_ACCRUAL_INTERVAL : null,
        freeChipsReceived: player.freeChipsReceived ?? 0,
        accruedChipSlots: paidChipSlots(player),
        recentChipAccrual: player.recentChipAccrual ?? null,
        rescueAllowed: balancesCanRescue(state.game),
        rescueEligible: balancesCanRescue(state.game) && player.chips < CHIP_RESCUE_MIN
    };
};
