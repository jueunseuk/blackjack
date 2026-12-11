import { randomUUID } from "node:crypto";
import { expect, it, vi } from "vitest";

import { NORMAL_ABILITIES } from "../../shared/abilities.js";
import { ABILITY_REROLL_COST, CHIP_ACCRUAL_INTERVAL } from "../../shared/economy.js";
import { achievementFixture } from "../fixtures/achievements.js";
import { withApi } from "../fixtures/http.js";
import { memoryRepository } from "../fixtures/memory.js";

const [one, two] = ["PLAYER_ONE", "PLAYER_TWO"];
const path = "game/ability/reroll";
const player = (data, id) => data.players.find((player) => player.id === id);
const items = (data) => data.game.abilities.items.map(({ id, type }) => ({ id, type }));
const payload = (context, view, values) => context.commandBody(view, { gameId: view.game.id, ...values });
const use = (context, actor, view, values) => context.request(path, actor.cookie, "POST", payload(context, view, values));

it("각자의 목록을 한 번씩 교체하고 확정 영수증과 비공개 상태를 새 세션에서도 유지한다", () => withApi(async (context) => {
    const { a, b, started } = await context.start();
    const { request, repository, command, join } = context;
    const before = JSON.parse(await repository.read());
    const spec = (await request("spectate/auth", null, "POST", { password: "test-room" })).cookie;
    const snapshot = started.data;
    const original = items(snapshot);
    const body = payload(context, snapshot);
    const send = () => request(path, a.cookie, "POST", body);
    const competing = use(context, a, snapshot);
    const results = await Promise.all([send(), send(), competing]);
    const successful = results.find(({ status }) => status === 200);
    expect(successful).toBeDefined();
    const ledger = await repository.readSnapshot({ id: one, requestId: successful.data.abilityRerollReceipt.requestId, scope: "game" });
    const after = JSON.parse(ledger.before);
    expect(after.game.round).toEqual(before.game.round);
    expect(after.game.settings).toEqual(before.game.settings);
    expect(after.game.inventories[two]).toEqual(before.game.inventories[two]);
    expect(after.achievements.live.players[one]).toEqual(before.achievements.live.players[one]);
    expect(after.players[one]).toMatchObject({ chips: 1150, abilitiesUsed: 0, specialAbilitiesUsed: 0 });
    expect(after.game.abilityRerolls).toEqual({ [one]: ledger.receipt.requestId });
    expect(after.broadcast).toEqual(before.broadcast);
    const replacement = items(successful.data);
    expect(replacement).toEqual(ledger.receipt.items);
    expect(replacement).toHaveLength(original.length);
    expect(replacement.every(({ id, type }) => !original.some((item) => item.id === id) && NORMAL_ABILITIES[type]?.enabled)).toBe(true);
    expect(replacement.map(({ type }) => type)).toEqual(original.map(({ type }) => type));
    expect(successful.data.specialAbilities).toEqual({ insurance: 2 });
    expect(ledger.receipt).toMatchObject({ cost: 50, balance: 1150, gameId: snapshot.game.id, roundId: snapshot.game.round.id });
    const winningBody = { ...body, requestId: ledger.receipt.requestId };
    const replay = await request(path, a.cookie, "POST", { ...winningBody, requestId: winningBody.requestId.toUpperCase() });
    expect(replay.data.abilityRerollReceipt).toEqual(ledger.receipt);
    expect((await use(context, a, replay.data)).error.code).toBe("REROLL_USED");

    const opponent = await request("game/state", b.cookie);
    const spectator = await request("spectate/state", spec);
    for (const data of [opponent.data, spectator.data]) {
        expect(data).not.toHaveProperty("abilityRerollReceipt");
        const json = JSON.stringify(data);
        for (const { id } of [...original, ...replacement]) expect(json).not.toContain(id);
        expect(json).not.toContain(ledger.receipt.requestId);
    }
    expect(opponent.data.game.abilityReroll.remaining).toBe(1);
    expect((await request(path, spec, "POST", winningBody)).status).toBe(401);
    expect((await request(path, a.cookie, "POST", winningBody, "https://different.invalid")).status).toBe(403);
    for (const injection of [{ playerId: two }, { cost: 0 }, { items: original }]) {
        expect((await use(context, b, opponent.data, injection)).error.code).toBe("INVALID_BODY");
    }
    const rival = await request(path, b.cookie, "POST", { ...winningBody, expectedVersion: opponent.data.version });
    expect(rival.status).toBe(200);
    expect(rival.data.abilityRerollReceipt.items).not.toEqual(replacement);
    expect(player(rival.data, two).chips).toBe(1150);
    expect((await command("auth/logout", a.cookie, rival.data)).status).toBe(200);
    const restored = await join(one);
    expect(restored.data.game.abilityReroll.remaining).toBe(0);
    expect(items(restored.data)).toEqual(replacement);
    const ended = await command("game/end", restored.cookie, restored.data, { gameId: snapshot.game.id });
    expect(ended.status).toBe(200);
    expect(ended.data.players.map(({ chips }) => chips)).toEqual([1150, 1150]);
    expect((await request(path, restored.cookie, "POST", winningBody)).data.abilityRerollReceipt).toEqual(ledger.receipt);
    const r1 = await command("room/ready", restored.cookie, ended.data, { ready: true });
    const r2 = await command("room/ready", b.cookie, r1.data, { ready: true });
    const fresh = await command("room/start", restored.cookie, r2.data);
    expect(fresh.data.game.id).not.toBe(snapshot.game.id);
    expect(fresh.data.game.abilityReroll.remaining).toBe(1);
    expect((await use(context, restored, fresh.data, { requestId: winningBody.requestId })).error.code).toBe("REQUEST_CONFLICT");
}, { randomAbility: () => 0, repository: memoryRepository({}, { [one]: { specialAbilities: { insurance: 2 } } }) }));

it.each([49, 50])("%i칩 잔액에서 재추첨 자격을 판정한다", (balance) => withApi(async (context) => {
    const { a } = await context.start();
    await context.seed((state) => { state.players[one].chips = balance; });
    const { data } = await context.request("game/state", a.cookie);
    const result = await use(context, a, data);
    if (balance === 49) {
        expect(result.error.code).toBe("INSUFFICIENT_CHIPS");
        expect((await context.request("game/state", a.cookie)).data.game.abilityReroll).toMatchObject({ remaining: 1, reason: expect.stringContaining("50칩") });
    } else {
        expect(result.data.abilityRerollReceipt).toMatchObject({ cost: ABILITY_REROLL_COST, balance: 0 });
        expect(result.data.game.canContinue).toBe(false);
    }
}));

it.each(["disabled", "ungranted", "legacy"])("%s 상태에서는 교체하거나 요금을 차감하지 않는다", (mode) => withApi(async (context) => {
    const { a } = await context.start();
    await context.seed((state) => {
        if (mode === "disabled") state.game.settings.abilities = false;
        if (mode === "ungranted") state.game.inventories[one] = [];
        if (mode === "legacy") state.game.round.rulesVersion = 9;
    });
    const { data } = await context.request("game/state", a.cookie);
    expect((await use(context, a, data)).error.code).toBe("REROLL_UNAVAILABLE");
    expect(player((await context.request("game/state", a.cookie)).data, one).chips).toBe(1200);
}));

it("최초 베팅 확정과 경합을 조정하고 첫 카드 배분 및 후속 라운드에서 잠근다", () => withApi(async (context) => {
    const { a, b, started } = await context.start();
    const { request, command } = context;
    const proposed = await command("game/bet/propose", a.cookie, started.data, { amount: 100 });
    const accept = (view) => command("game/bet/accept", b.cookie, view);
    const [purchase, acceptance] = await Promise.all([use(context, a, proposed.data), accept(proposed.data)]);
    expect([purchase, acceptance].filter(({ status }) => status === 200)).toHaveLength(1);
    let { data } = await request("game/state", a.cookie);
    if (data.game.round.phase === "BETTING") ({ data } = await accept(data));
    expect(data.game.round.phase).toBe("PLAYER_TURN");
    expect(player(data, one).chips).toBe(purchase.status === 200 ? 1050 : 1100);
    expect((await use(context, b, data)).error.code).toBe("REROLL_UNAVAILABLE");
    expect((await use(context, a, data)).error.code).toBe(purchase.status === 200 ? "REROLL_USED" : "REROLL_UNAVAILABLE");
    const folded = await command("game/action", a.cookie, data, { action: "fold" });
    const agreed = await command("game/next", a.cookie, folded.data);
    const next = await command("game/next", b.cookie, agreed.data);
    expect(next.data.game.round).toMatchObject({ number: 2, phase: "BETTING" });
    expect((await use(context, b, next.data)).error.code).toBe("REROLL_UNAVAILABLE");
    expect(next.data.game.abilityReroll.remaining).toBe(1);
    const current = await request("game/state", a.cookie);
    expect(current.data.game.abilityReroll.remaining).toBe(purchase.status === 200 ? 0 : 1);
}));

it("정각 적립·교환·업적 수령의 경합에서 현재 잔액을 사용하고 진행 중 구제는 거부한다", () => withApi(async (context) => {
    const { a, started } = await context.start();
    context.advance(12_000);
    const { request } = context;
    const [rerolled, exchange, accrued, claimed, rescue] = await Promise.all([
        use(context, a, started.data),
        request("shop/exchange", a.cookie, "POST", { quantity: 1, requestId: randomUUID() }),
        request("game/state", a.cookie),
        request("achievements/claim", a.cookie, "POST", { id: "CHIP_REWARD", requestId: randomUUID() }),
        request("shop/rescue", a.cookie, "POST", { requestId: randomUUID() })
    ]);
    expect([rerolled, exchange, accrued, claimed].map(({ status }) => status)).toEqual([200, 200, 200, 200]);
    expect(rescue.error.code).toBe("RESCUE_ACTIVE_ROUND");
    const { data } = await request("game/state", a.cookie);
    expect(player(data, one)).toMatchObject({ chips: 1260, gold: 1 });
    expect([1153, 1160, 1253, 1260]).toContain(rerolled.data.abilityRerollReceipt.balance);
    expect(data.economy.recentChipAccrual.amount).toBe(3);
}, { startTime: CHIP_ACCRUAL_INTERVAL - 10_000, repository: memoryRepository({ [one]: 2 }),
    achievementDefinitions: [achievementFixture({ id: "CHIP_REWARD", metric: "wallet.chips", target: 1150 })] }));

it("CAS 경합으로 다시 시도해도 한 번만 추첨하고 저장 실패는 칩이나 인벤토리를 소비하지 않는다", () => {
    const repository = memoryRepository();
    const commit = repository.commit;
    const rolls = vi.fn(() => 1);
    let fail = true;
    let clash = true;
    repository.commit = async (before, after, entries, reward, assets) => {
        if (assets?.transaction?.scope !== "game") return commit(before, after, entries, reward, assets);
        if (fail) throw new Error("STORE_FAILURE");
        if (clash) {
            clash = false;
            return false;
        }
        if (await commit(before, after, entries, reward, assets)) throw new Error("LOST_RESPONSE");
        return false;
    };
    return withApi(async (context) => {
        const { a, started } = await context.start();
        const { request } = context;
        const initial = items(started.data);
        rolls.mockClear();
        const body = payload(context, started.data);
        const purchase = () => request(path, a.cookie, "POST", body);
        expect((await purchase()).status).toBe(503);
        const afterFailure = await request("game/state", a.cookie);
        expect(player(afterFailure.data, one).chips).toBe(1200);
        expect(items(afterFailure.data)).toEqual(initial);
        expect(afterFailure.data.game.abilityReroll.remaining).toBe(1);
        expect((await repository.readSnapshot({ id: one, requestId: body.requestId, scope: "game" })).receipt).toBeNull();
        fail = false;
        rolls.mockClear();
        expect((await purchase()).status).toBe(503);
        expect(rolls).toHaveBeenCalledTimes(initial.length);
        expect(rolls.mock.calls.every(([size]) => size === 10)).toBe(true);
        const saved = await repository.readSnapshot({ id: one, requestId: body.requestId, scope: "game" });
        const replay = await purchase();
        expect(replay.status).toBe(200);
        expect(replay.data.abilityRerollReceipt).toEqual(saved.receipt);
        expect(player(replay.data, one).chips).toBe(1150);
        expect(items(replay.data)).toEqual(saved.receipt.items);
        expect(rolls).toHaveBeenCalledTimes(initial.length);
    }, { repository, randomAbility: rolls });
});
