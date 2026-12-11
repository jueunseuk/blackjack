import { expect, it } from "vitest";

import { accrueChips, economyView, hourlyChipAmount } from "../../server/services/economy.js";
import { CHIP_ACCRUAL_INTERVAL, MAX_FREE_CHIPS, MIN_FREE_CHIPS, settlementFee } from "../../shared/economy.js";

it.each([
    [0, 0], [1, 1], [5, 1], [10, 1], [19, 1], [20, 1], [21, 1], [39, 1], [40, 2], [50, 2],
    [99, 4], [100, 5], [500, 25], [1000, 50], [4500, 225], [10000, 500], [Number.MAX_SAFE_INTEGER, 450359962737049]
])("승리 배당 %i에 수수료 %i칩을 부과한다", (profit, expected) => {
    const fee = settlementFee(profit);
    expect(fee).toBe(expected);
    expect(fee).toBeLessThanOrEqual(profit);
});

it.each([undefined, null, -5, 2.5, Number.NaN, Number.MAX_SAFE_INTEGER, "5"])("잘못된 지급 기준 %s는 소급 지급 없이 교체한다", (previous) => {
    const player = { chips: 8500, peak: 9000, lastChipAccrualAt: previous, freeChipsReceived: 72 };
    const state = { players: { PLAYER_ONE: player }, game: null };
    const now = 10 * CHIP_ACCRUAL_INTERVAL;
    expect(accrueChips(state, -now, "PLAYER_ONE")).toBe(false);
    expect(accrueChips(state, now, "PLAYER_ONE")).toBe(true);
    expect(player).toMatchObject({ chips: 8500, peak: 9000, lastChipHour: 10, freeChipsReceived: 72 });
    expect(accrueChips(state, now - 1, "PLAYER_ONE")).toBe(false);
});

it("안전한 정수 범위에 지급할 수 없는 시간은 기준에서 차감하지 않는다", () => {
    const player = { chips: Number.MAX_SAFE_INTEGER - 3, peak: Number.MAX_SAFE_INTEGER - 3, lastChipAccrualAt: 1 };
    const state = { players: { PLAYER_ONE: player }, game: null };
    const now = 2 * CHIP_ACCRUAL_INTERVAL + 1;
    expect(accrueChips(state, now, "PLAYER_ONE")).toBe(true);
    expect(player).toMatchObject({ chips: Number.MAX_SAFE_INTEGER, lastChipAccrualAt: CHIP_ACCRUAL_INTERVAL + 1, freeChipsReceived: 3 });
    expect(accrueChips(state, now, "PLAYER_ONE")).toBe(false);
    player.chips -= 3;
    expect(accrueChips(state, now, "PLAYER_ONE")).toBe(true);
    expect(player).toMatchObject({ chips: Number.MAX_SAFE_INTEGER, lastChipAccrualAt: now, freeChipsReceived: 6 });
});

it.each(Array.from({ length: 24 }, (_, hour) => hour))("한국 시간 %i시의 경계에서만 다음 슬롯을 지급한다", (hour) => {
    const boundary = Date.parse("2026-01-01T00:00:00+09:00") + hour * CHIP_ACCRUAL_INTERVAL;
    const player = { chips: 100, peak: 100 };
    const state = { players: { PLAYER_ONE: player }, game: null };
    const settle = (time) => accrueChips(state, time, "PLAYER_ONE", () => 5);
    settle(boundary - 1);
    expect(economyView(state, "PLAYER_ONE", boundary - 1).nextAccrualAt).toBe(boundary);
    expect(player.chips).toBe(100);
    expect(settle(boundary)).toBe(true);
    expect(player).toMatchObject({ chips: 105, recentChipAccrual: { at: boundary, amount: 5, total: 5, count: 1 } });
    expect(settle(boundary + 1)).toBe(false);
});

it("두 기존 프로필에 같은 시각으로 전환하며 고정 지급분과 정각별 무작위 지급을 합친다", () => {
    const h = CHIP_ACCRUAL_INTERVAL;
    const state = {
        players: {
            PLAYER_ONE: { chips: 100, peak: 100, lastChipAccrualAt: h / 2, freeChipsReceived: 12 },
            PLAYER_TWO: { chips: 100, peak: 100, lastChipAccrualAt: h * 2 }
        }, game: null
    };
    const first = state.players.PLAYER_ONE;
    const second = state.players.PLAYER_TWO;
    const roll = (id, slot) => (id === "PLAYER_ONE" ? [3, 2, 5, 1] : [1, 3, 3, 2])[slot - 4];
    accrueChips(state, h * 3 + h / 4, "PLAYER_ONE", roll);
    expect(state.chipAccrualPolicy.cutoverAt).toBe(h * 3 + h / 4);
    expect(first).toMatchObject({ chips: 106, freeChipsReceived: 18, lastChipHour: 3 });
    expect(second).toMatchObject({ chips: 103, freeChipsReceived: 3, lastChipHour: 3 });
    accrueChips(state, h * 7 + 1000, "PLAYER_TWO", roll);
    expect(first).toMatchObject({ chips: 117, freeChipsReceived: 29, accruedChipSlots: 10, lastChipHour: 7, recentChipAccrual: { amount: 1, total: 11, count: 4 } });
    expect(second).toMatchObject({ chips: 112, lastChipHour: 7, recentChipAccrual: { amount: 2, total: 9, count: 4 } });
    expect(accrueChips(state, h * 7 + 1000, "PLAYER_TWO", roll)).toBe(false);
});

it("장기 미접속은 다음 요청에서 잘린 구간부터 이어 지급하며 지급 불가능한 슬롯을 보존한다", () => {
    const h = CHIP_ACCRUAL_INTERVAL;
    const player = { chips: Number.MAX_SAFE_INTEGER - 1, peak: 100, lastChipHour: 0 };
    const state = { players: { PLAYER_ONE: player }, game: null };
    const settle = () => accrueChips(state, 4100 * h, "PLAYER_ONE", () => 2);
    settle();
    expect(player.lastChipHour).toBe(0);
    player.chips = 100;
    expect(settle()).toBe(true);
    expect(player.lastChipHour).toBe(2048);
    expect(settle()).toBe(true);
    expect(settle()).toBe(true);
    expect(settle()).toBe(false);
    expect(player).toMatchObject({ chips: 8300, freeChipsReceived: 8200, accruedChipSlots: 4100, lastChipHour: 4100 });
});

it("키를 같은 프로필과 슬롯에 재사용하면 같은 결과를 내며 각 수량이 고르게 분포한다", () => {
    const seed = "abcd".repeat(16);
    const counts = Array(MAX_FREE_CHIPS - MIN_FREE_CHIPS + 1).fill(0);
    let different = 0;
    for (let slot = 0; slot < 4000; slot++) {
        const a = hourlyChipAmount("PLAYER_ONE", slot, seed);
        const b = hourlyChipAmount("PLAYER_TWO", slot, seed);
        expect(hourlyChipAmount("PLAYER_ONE", slot, seed)).toBe(a);
        counts[a - MIN_FREE_CHIPS]++;
        if (a !== b) different++;
    }
    const expected = 4000 / counts.length;
    expect(counts.every((n) => Math.abs(n - expected) < expected * .15)).toBe(true);
    expect(different).toBeGreaterThan(4000 * (1 - 1 / counts.length) * .9);
});
