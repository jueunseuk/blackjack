import { expect, it } from "vitest";

import { accrueChips } from "../../server/services/economy.js";
import { CHIP_ACCRUAL_INTERVAL } from "../../shared/economy.js";

it.each([undefined, null, -5, 2.5, Number.NaN, Number.MAX_SAFE_INTEGER, "5"])("잘못된 지급 기준 %s는 소급 지급 없이 교체한다", (previous) => {
    const player = { chips: 8500, peak: 9000, lastChipAccrualAt: previous, freeChipsReceived: 72 };
    const state = { players: { PLAYER_ONE: player }, game: null };
    const now = 10 * CHIP_ACCRUAL_INTERVAL;
    expect(accrueChips(state, -now, "PLAYER_ONE")).toBe(false);
    expect(accrueChips(state, now, "PLAYER_ONE")).toBe(true);
    expect(player).toMatchObject({ chips: 8500, peak: 9000, lastChipAccrualAt: now, freeChipsReceived: 72 });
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
