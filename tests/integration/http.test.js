import { randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { expect, it } from "vitest";

import { createHandler } from "../../server/controllers/http.js";
import { DEFAULTS } from "../../server/game/engine.js";
import { SPECIAL_ABILITIES } from "../../shared/abilities.js";
import { memoryRepository } from "../fixtures/memory.js";

const withApi = async (exercise, { repository = memoryRepository(), ...overrides } = {}) => {
    let now = 1000;
    const env = { ROOM_PASSWORD: "test-room", SESSION_SECRET: "test-key".repeat(5), INITIAL_CHIPS: "1200" };
    const deckFactory = () => ["5", "8", "-2", "K", "-3", "7"].map((rank) => ({ id: `raw-${rank}`, rank, suit: "♠" })).reverse();
    const server = createServer(createHandler({ env, repository, clock: () => now, deckFactory, randomStarter: () => 0, randomRound: (max) => max === 21 ? 6 : max - 1, ...overrides }));
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    const origin = `http://127.0.0.1:${server.address().port}`;
    const request = async (path, cookie, method = "GET", body, source = origin) => {
        const headers = { Origin: source, "Content-Type": "application/json", "X-Blackjack-Request": "1" };
        if (cookie) headers.Cookie = cookie;
        const response = await fetch(`${origin}/api/${path}`, { method, headers, body: JSON.stringify(body) });
        return { status: response.status, cookie: response.headers.get("set-cookie")?.split(";")[0], ...(await response.json()) };
    };
    const join = (playerId) => request("auth/join", null, "POST", { playerId, password: env.ROOM_PASSWORD });
    const commandBody = (snapshot, values = {}) => ({ requestId: randomUUID(), expectedVersion: snapshot.version, roundId: snapshot.game?.round.id ?? snapshot.roundId ?? null, ...values });
    const command = (path, cookie, snapshot, values, method = "POST") => request(path, cookie, method, commandBody(snapshot, values));
    const start = async () => {
        const a = await join("PLAYER_ONE");
        const b = await join("PLAYER_TWO");
        const ready = await command("room/ready", a.cookie, b.data, { ready: true });
        const both = await command("room/ready", b.cookie, ready.data, { ready: true });
        const started = await command("room/start", a.cookie, both.data);
        return { a, b, started };
    };
    try {
        await exercise({ repository, request, join, start, command, commandBody, advance: (ms) => { now += ms; } });
    } finally {
        await new Promise((resolve) => server.close(resolve));
    }
};


it("상점 공개 카탈로그와 프로필별 보관함의 인증 및 출처를 검증한다", () => withApi(async ({ request, join }) => {
    const catalog = await request("shop/catalog");
    expect(catalog).toMatchObject({ status: 200, data: { products: [
        { id: "precision", price: 5, rarity: "rare" }, { id: "nullify", price: 8, rarity: "epic" }, { id: "insurance", price: 4, rarity: "rare" }
    ] } });
    expect((await request("shop/inventory")).status).toBe(401);
    const a = await join("PLAYER_ONE");
    const b = await join("PLAYER_TWO");
    const purchase = { productId: "precision", quantity: 1, unitPrice: 5, requestId: randomUUID() };
    expect((await request("shop/purchase", null, "POST", purchase)).status).toBe(401);
    expect((await request("shop/purchase", a.cookie, "POST", purchase, "http://invalid.example")).status).toBe(403);
    expect(await request("shop/inventory", a.cookie)).toMatchObject({ status: 200, data: { id: "PLAYER_ONE", gold: 40, specialAbilities: {} } });
    expect(await request("shop/inventory", b.cookie)).toMatchObject({ status: 200, data: { id: "PLAYER_TWO", gold: 3, specialAbilities: { insurance: 2 } } });
}, { repository: memoryRepository({ PLAYER_ONE: 40, PLAYER_TWO: 3 }, { PLAYER_TWO: { specialAbilities: { insurance: 2 } } }) }));

it.each([["precision", 5], ["nullify", 8], ["insurance", 4]])("%s 두 개를 원자적으로 구매하고 앱 재접속 및 구매 내역 삭제 뒤에도 요청을 재생한다", (productId, unitPrice) => withApi(async ({ repository, request, join }) => {
    const a = await join("PLAYER_ONE");
    const b = await join("PLAYER_TWO");
    const body = { productId, quantity: 2, unitPrice, requestId: randomUUID() };
    const buy = (cookie = a.cookie, changes = {}) => request("shop/purchase", cookie, "POST", { ...body, ...changes });
    const first = await buy();
    expect(first).toMatchObject({ status: 200, data: {
        receipt: { productId, quantity: 2, unitPrice, total: unitPrice * 2, gold: 40 - unitPrice * 2, owned: 2 },
        wallet: { id: "PLAYER_ONE", gold: 40 - unitPrice * 2, specialAbilities: { [productId]: 2 } }
    } });
    expect(await buy(a.cookie, { quantity: 3 })).toMatchObject({ status: 409, error: { code: "PURCHASE_CONFLICT" } });
    expect(await buy(a.cookie, { productId: productId === "nullify" ? "precision" : "nullify" })).toMatchObject({ status: 409, error: { code: "PURCHASE_CONFLICT" } });
    expect((await request("shop/inventory", b.cookie)).data).toMatchObject({ gold: 19, specialAbilities: {} });
    const second = await buy(a.cookie, { requestId: randomUUID() });
    expect(second.data.wallet).toMatchObject({ gold: 40 - unitPrice * 4, specialAbilities: { [productId]: 4 } });
    repository.clearPurchases();
    repository.clearHistory();
    const session = await request("auth/session", a.cookie);
    await request("auth/logout", a.cookie, "POST", { requestId: randomUUID(), expectedVersion: session.data.version, roundId: null });
    const again = await join("PLAYER_ONE");
    const replay = await buy(again.cookie);
    expect(replay.data.receipt).toEqual(first.data.receipt);
    expect(replay.data.wallet).toMatchObject({ gold: 40 - unitPrice * 4, specialAbilities: { [productId]: 4 } });
}, { repository: memoryRepository({ PLAYER_ONE: 40, PLAYER_TWO: 19 }) }));

it("판매가 확인, 수량 검증, 다른 프로필 지정 및 미판매 상품 요청 거부는 재화를 변경하지 않는다", () => withApi(async ({ repository, request, join }) => {
    const a = await join("PLAYER_ONE");
    const buy = (changes) => request("shop/purchase", a.cookie, "POST", {
        productId: "precision", quantity: 1, unitPrice: 5, requestId: randomUUID(), ...changes
    });
    const before = await repository.readSnapshot();
    for (const quantity of [0, -1, 2.5, "1", Number.MAX_SAFE_INTEGER, Number.MAX_SAFE_INTEGER + 1]) {
        expect(await buy({ quantity })).toMatchObject({ status: 400, error: { code: "INVALID_PURCHASE" } });
    }
    for (const changes of [{ id: "PLAYER_TWO" }, { playerId: "PLAYER_TWO" }, { total: 0 }, { gold: 2000 }, { owned: 7 }, { requestId: "bad" }]) {
        expect((await buy(changes)).status).toBe(400);
    }
    expect(await buy({ unitPrice: 1 })).toMatchObject({ status: 409, error: { code: "PRICE_CHANGED" } });
    expect(await buy({ quantity: 9 })).toMatchObject({ status: 409, error: { code: "INSUFFICIENT_GOLD" } });
    for (const productId of ["undo", "nonexistent", "__proto__"]) {
        expect(await buy({ productId })).toMatchObject({ status: 404, error: { code: "PRODUCT_UNAVAILABLE" } });
    }
    const item = SPECIAL_ABILITIES.precision;
    item.purchasable = false;
    try {
        expect(await buy({})).toMatchObject({ status: 404, error: { code: "PRODUCT_UNAVAILABLE" } });
        expect((await request("shop/catalog")).data.products.map(({ id }) => id)).not.toContain("precision");
    } finally {
        item.purchasable = true;
    }
    expect(await repository.readSnapshot()).toEqual(before);
}, { repository: memoryRepository({ PLAYER_ONE: 40 }) }));

it("같은 주문의 동시 전송과 여러 탭의 주문 경합에서도 잔액을 초과하지 않는다", () => withApi(async ({ request, join }) => {
    const { cookie } = await join("PLAYER_ONE");
    const buy = (requestId) => request("shop/purchase", cookie, "POST", { productId: "insurance", quantity: 3, unitPrice: 4, requestId });
    const first = randomUUID();
    const another = randomUUID();
    const responses = await Promise.all([buy(first), buy(first), buy(another), buy(another)]);
    const confirmed = responses.filter(({ status }) => status === 200);
    expect(confirmed).toHaveLength(2);
    expect(confirmed[0].data.receipt).toEqual(confirmed[1].data.receipt);
    expect(responses.filter(({ status }) => status === 409)).toHaveLength(2);
    expect((await request("shop/inventory", cookie)).data).toMatchObject({ gold: 8, specialAbilities: { insurance: 3 } });
}, { repository: memoryRepository({ PLAYER_ONE: 20 }) }));

it("구매 저장 전 실패는 차감하지 않으며 응답 유실 이후 재시도에서 한 번만 결제한다", () => withApi(async ({ repository, request, join }) => {
    const a = await join("PLAYER_ONE");
    const buy = () => request("shop/purchase", a.cookie, "POST", { productId: "nullify", quantity: 1, unitPrice: 8, requestId });
    const requestId = randomUUID();
    const commit = repository.commit;
    const before = await repository.readSnapshot();
    repository.commit = async () => { throw new Error("failed before writing"); };
    expect((await buy()).status).toBe(503);
    expect(await repository.readSnapshot()).toEqual(before);
    repository.commit = async (...args) => { await commit(...args); throw new Error("lost response"); };
    expect((await buy()).status).toBe(503);
    repository.commit = commit;
    expect(await buy()).toMatchObject({ status: 200, data: { wallet: { gold: 12, specialAbilities: { nullify: 1 } } } });
}, { repository: memoryRepository({ PLAYER_ONE: 20 }) }));

it("진행 중 구매가 현재 라운드를 바꾸지 않고 승리 보상·전체 초기화와 경합해도 각 거래를 보존한다", () => withApi(async ({ repository, request, start, command }) => {
    const { a, b, started } = await start();
    const offer = await command("game/bet/propose", a.cookie, started.data, { amount: 100 });
    const active = (await command("game/bet/accept", b.cookie, offer.data)).data;
    const buy = (id, cost, quantity = 1) => request("shop/purchase", b.cookie, "POST", { productId: id, quantity, unitPrice: cost, requestId: randomUUID() });
    expect((await buy("insurance", 4, 2)).status).toBe(200);
    const restored = (await request("game/state", b.cookie)).data;
    const beforePurchase = JSON.parse((await repository.readSnapshot()).before);
    expect(restored.game.round.id).toBe(active.game.round.id);
    expect(restored.version).toBe(active.version);
    expect(restored.game.round.turn).toEqual(active.game.round.turn);
    const second = await command("game/action", a.cookie, active, { action: "stand" });
    const [final, purchase] = await Promise.all([command("game/action", b.cookie, second.data, { action: "stand" }), buy("precision", 5)]);
    expect(final.data.game.round.goldReward).toEqual({ playerId: "PLAYER_TWO", amount: 1 });
    expect(purchase.status).toBe(200);
    expect((await request("shop/inventory", b.cookie)).data).toMatchObject({ gold: 8, specialAbilities: { insurance: 2, precision: 1 } });
    const ended = await command("game/lobby", b.cookie, final.data);
    expect(ended.data.game).toBeNull();
    expect((await request("statistics/history", b.cookie)).data.rows).toHaveLength(2);
    const [reset, last] = await Promise.all([command("settings/reset/all", b.cookie, ended.data, { password: "test-room" }), buy("nullify", 8)]);
    expect(reset.status).toBe(200);
    expect(last.status).toBe(200);
    expect((await request("shop/inventory", b.cookie)).data).toMatchObject({ gold: 0, specialAbilities: { insurance: 2, precision: 1, nullify: 1 } });
    expect((await request("statistics/history", b.cookie)).data.rows).toEqual([]);
    expect(JSON.parse((await repository.readSnapshot()).before).players.PLAYER_TWO.registeredAt).toBe(beforePurchase.players.PLAYER_TWO.registeredAt);
}, { repository: memoryRepository({ PLAYER_TWO: 20 }) }));

it("스페셜 구매·사용·추가 구매가 같은 라운드 제한을 보존하고 정밀 보정은 재접속과 정산을 거친다", () => withApi(async ({ repository, request, start, command, commandBody }) => {
    const { a, b, started } = await start();
    const buy = () => request("shop/purchase", a.cookie, "POST", { productId: "precision", quantity: 1, unitPrice: 5, requestId: randomUUID() });
    const offer = (await command("game/bet/propose", a.cookie, started.data, { amount: 100 })).data;
    const dealt = (await command("game/bet/accept", b.cookie, offer)).data;
    const values = { gameId: dealt.game.id, specialId: "precision", adjustment: -3 };
    expect((await command("game/ability/use", a.cookie, dealt, values)).status).toBe(409);
    expect((await buy()).status).toBe(200);
    expect((await command("game/ability/use", a.cookie, dealt, { ...values, adjustment: "3" })).status).toBe(409);
    const body = commandBody(dealt, values);
    const commit = repository.commit;
    repository.commit = async (...args) => { await commit(...args); throw new Error("lost response"); };
    expect((await request("game/ability/use", a.cookie, "POST", body)).status).toBe(503);
    repository.commit = commit;
    const [used, replay] = await Promise.all(Array.from({ length: 2 }, () => request("game/ability/use", a.cookie, "POST", body)));
    expect(used.data).toEqual(replay.data);
    expect(used.data.game.round.hands.PLAYER_ONE[0]).toMatchObject({ precision: -3, score: 0 });
    expect((await request("shop/inventory", a.cookie)).data).toMatchObject({ gold: 15, specialAbilities: { precision: 0 } });
    const bystander = (await request("game/state", b.cookie)).data;
    expect(bystander.specialAbilities).toEqual({});
    expect(bystander.game.abilities.special).toEqual({ used: { PLAYER_ONE: "precision" }, items: [] });
    expect(bystander.game.round.hands.PLAYER_ONE[0]).not.toHaveProperty("score");
    expect(bystander.game.round.events.at(-1).changes[0]).not.toHaveProperty("precision");
    expect((await buy()).status).toBe(200);
    const reconnect = (await request("auth/session", a.cookie)).data;
    expect(reconnect.game.round.hands.PLAYER_ONE[0].precision).toBe(-3);
    expect(reconnect.game.abilities.special.items[0]).toMatchObject({ type: "precision", count: 1, reason: expect.stringMatching(/이미 사용/) });
    expect((await command("game/ability/use", a.cookie, reconnect, values)).status).toBe(409);
    const second = (await command("game/action", a.cookie, reconnect, { action: "stand" })).data;
    const settled = (await command("game/action", b.cookie, second, { action: "stand" })).data;
    expect(settled.game.round.hands.PLAYER_ONE[0]).toMatchObject({ precision: -3, score: 0, result: "LOSE" });
    const allowed = (await command("game/next", a.cookie, settled)).data;
    const next = (await command("game/next", b.cookie, allowed)).data;
    expect(next.game.abilities.special.used).toEqual({});
    expect((await request("game/ability/use", a.cookie, "POST", body)).error.code).toBe("STALE_ROUND");
    expect((await request("statistics/history", a.cookie)).data.rows.find(({ playerId }) => playerId === "PLAYER_ONE")).toMatchObject({ specialAbility: "precision" });
}, { repository: memoryRepository({ PLAYER_ONE: 20 }) }));

it.each(["hit", "stand", "fold"])("스페셜 차감과 %s 경합에서 수량과 게임이 같은 결과로 기록된다", (action) => withApi(async ({ request, start, command }) => {
    const { a, b, started } = await start();
    const offer = (await command("game/bet/propose", a.cookie, started.data, { amount: 100 })).data;
    const active = (await command("game/bet/accept", b.cookie, offer)).data;
    const contenders = await Promise.all([
        command("game/ability/use", a.cookie, active, { gameId: active.game.id, specialId: "insurance" }),
        command("game/action", a.cookie, active, { action })
    ]);
    expect(contenders.map(({ status }) => status).sort()).toEqual([200, 409]);
    const wallet = (await request("shop/inventory", a.cookie)).data;
    const updated = (await request("game/state", a.cookie)).data;
    expect(wallet.specialAbilities.insurance).toBe(contenders[0].status === 200 ? 0 : 1);
    expect(updated.game.abilities.special.used.PLAYER_ONE).toBe(contenders[0].status === 200 ? "insurance" : undefined);
}, { repository: memoryRepository({}, { PLAYER_ONE: { specialAbilities: { insurance: 1 } } }) }));

it("구매와 사용이 경합해도 인벤토리가 합산되고 미정산 종료와 초기화에서 아이템을 반환하지 않는다", () => withApi(async ({ repository, request, start, command }) => {
    const { a, b, started } = await start();
    const offer = (await command("game/bet/propose", a.cookie, started.data, { amount: 100 })).data;
    const active = (await command("game/bet/accept", b.cookie, offer)).data;
    const body = { gameId: active.game.id, specialId: "insurance" };
    const buy = () => request("shop/purchase", a.cookie, "POST", { productId: "insurance", quantity: 2, unitPrice: 4, requestId: randomUUID() });
    const [used, bought] = await Promise.all([command("game/ability/use", a.cookie, active, body), buy()]);
    expect(used.status).toBe(200);
    expect(bought.status).toBe(200);
    const restored = (await request("game/state", a.cookie)).data;
    expect(restored.game.abilities.special.used.PLAYER_ONE).toBe("insurance");
    expect(restored.specialAbilities.insurance).toBe(2);
    const earlyReset = await command("settings/reset/all", a.cookie, restored, { password: "test-room" });
    expect(earlyReset.error.code).toBe("ACTIVE_GAME");
    const ended = (await command("game/end", a.cookie, restored, { gameId: active.game.id })).data;
    expect(ended.players.map(({ chips }) => chips)).toEqual([1200, 1200]);
    expect((await command("game/ability/use", a.cookie, restored, body)).error.code).toBe("STALE_GAME");
    const reset = await command("settings/reset/statistics", a.cookie, ended, { password: "test-room" });
    expect(reset.status).toBe(200);
    expect((await request("shop/inventory", a.cookie)).data).toMatchObject({ gold: 4, specialAbilities: { insurance: 2 } });
    expect(await repository.readGold()).toEqual({ PLAYER_ONE: 4, PLAYER_TWO: 0 });
}, { repository: memoryRepository({ PLAYER_ONE: 12 }, { PLAYER_ONE: { specialAbilities: { insurance: 1 } } }) }));

it("일반 능력이 꺼져 있어도 보관함을 반영해 능력 봉쇄를 추첨하고 두 카드 턴을 보호한다", () => withApi(async ({ request, command, join }) => {
    const a = await join("PLAYER_ONE");
    const b = await join("PLAYER_TWO");
    const settings = await command("room/settings", a.cookie, b.data, { settings: { ...DEFAULTS, eventChance: 100, abilities: false } }, "PATCH");
    const ready = await command("room/ready", a.cookie, settings.data, { ready: true });
    const both = await command("room/ready", b.cookie, ready.data, { ready: true });
    const started = (await command("room/start", a.cookie, both.data)).data;
    expect(started.game.round.event).toEqual({ type: "abilityLock" });
    const offer = (await command("game/bet/propose", a.cookie, started, { amount: 100 })).data;
    const active = (await command("game/bet/accept", b.cookie, offer)).data;
    const use = await command("game/ability/use", a.cookie, active, { gameId: active.game.id, specialId: "precision", adjustment: 3 });
    expect(use).toMatchObject({ status: 409, error: { message: expect.stringMatching(/봉쇄/) } });
    expect((await request("shop/inventory", a.cookie)).data.specialAbilities).toEqual({ precision: 2 });
    expect(active.game.abilities.items).toEqual([]);
}, { repository: memoryRepository({}, { PLAYER_ONE: { specialAbilities: { precision: 2 } } }) }));

it("게임 종료 API가 인증, Origin, 게임·라운드 ID를 검증하고 응답 유실 뒤 같은 결과를 반환", () => withApi(async ({ repository, request, start, command, commandBody }) => {
    const { a, b, started } = await start();
    const first = await command("game/bet/propose", a.cookie, started.data, { amount: 100 });
    const dealt = (await command("game/bet/accept", b.cookie, first.data)).data;
    const body = commandBody(dealt, { gameId: dealt.game.id });
    const end = (changes = {}, cookie = a.cookie, source) => request("game/end", cookie, "POST", { ...body, ...changes }, source);

    expect((await end({}, null)).status).toBe(401);
    expect(await end({}, a.cookie, "http://another.invalid")).toMatchObject({ status: 403, error: { code: "ORIGIN" } });
    expect(await end({ gameId: "invalid" })).toMatchObject({ status: 400, error: { code: "INVALID_BODY" } });
    expect(await end({ gameId: randomUUID() })).toMatchObject({ status: 409, error: { code: "STALE_GAME" } });
    expect(await end({ roundId: randomUUID() })).toMatchObject({ status: 409, error: { code: "STALE_ROUND" } });
    expect(await end({ expectedVersion: dealt.version + 1 })).toMatchObject({ status: 409, error: { code: "STALE_STATE" } });

    const commit = repository.commit;
    repository.commit = async (...args) => {
        await commit(...args);
        throw new Error("response lost");
    };
    expect((await end()).status).toBe(503);
    repository.commit = commit;
    const retry = await end();
    expect(retry).toMatchObject({ status: 200, data: { game: null, notice: "게임이 종료되었습니다." } });
    expect(retry.cookie).toBeUndefined();
    expect(retry.data.players.map(({ chips }) => chips)).toEqual([1200, 1200]);
    expect((await request("game/state", b.cookie)).data).toMatchObject({ game: null, notice: "상대방이 게임을 종료했습니다." });
    expect((await request("auth/session", a.cookie)).status).toBe(200);
}));

it("입장 암호, Origin, 쿠키, 인증된 세션 및 저장소 장애", async () => {
    const repository = memoryRepository();
    const env = { ROOM_PASSWORD: "test-room", SESSION_SECRET: "test-key".repeat(5) };
    const server = createServer(createHandler({ env, repository }));
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    const origin = `http://127.0.0.1:${server.address().port}`;
    const login = (password, source = origin) => fetch(origin + "/api/auth/join", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Blackjack-Request": "1", Origin: source },
        body: JSON.stringify({ playerId: "PLAYER_ONE", password })
    });
    try {
        expect((await fetch(origin + "/api/statistics")).status).toBe(401);
        expect((await login("test-room", "http://different.invalid")).status).toBe(403);
        expect((await (await login("bad")).json()).error.code).toBe("BAD_PASSWORD");
        const joined = await login("test-room");
        expect(joined.status).toBe(200);
        const cookie = joined.headers.get("set-cookie");
        expect(cookie).toContain("HttpOnly");
        expect(cookie).toContain("SameSite=Strict");
        const headers = { Cookie: cookie.split(";")[0] };
        expect((await fetch(origin + "/api/auth/session", { headers })).status).toBe(200);
        expect((await login("test-room")).status).toBe(409);
        for (let index = 0; index < 7; index++) await login("bad");
        expect((await login("bad")).status).toBe(429);
        repository.readSnapshot = async () => { throw new Error("private detail"); };
        const failed = await fetch(origin + "/api/auth/session", { headers });
        expect(failed.status).toBe(503);
        expect(await failed.text()).not.toContain("private detail");
    } finally {
        await new Promise((resolve) => server.close(resolve));
    }
});

it("설정 API 인증, 공통 입력 제한, 두 프로필 변경 권한, 암호 및 만료 세션", () => withApi(async ({ request, join, command, commandBody, advance }) => {
    const denied = await request("settings");
    expect(denied).toMatchObject({ status: 401, error: { code: "UNAUTHORIZED" } });
    const a = await join("PLAYER_ONE");
    const b = await join("PLAYER_TWO");
    const config = await request("settings", a.cookie);
    expect(config.data).toMatchObject({ initialChips: 1200, canModify: true, roundId: null, players: [{ chips: 1200 }, { chips: 1200 }] });
    const candidate = (amount) => ({ chips: { PLAYER_ONE: amount, PLAYER_TWO: 0 } });
    expect((await request("settings/chips", a.cookie, "PATCH", commandBody(config.data, candidate(5)), "http://another.invalid")).status).toBe(403);
    expect((await request("settings/chips", null, "PATCH", commandBody(config.data, candidate(5)))).status).toBe(401);
    for (const amount of [null, -1, 1.1, "100", 1000000001]) {
        expect(await command("settings/chips", b.cookie, config.data, candidate(amount), "PATCH")).toMatchObject({ status: 400, error: { code: "INVALID_CHIPS" } });
    }
    const saved = await command("settings/chips", b.cookie, config.data, candidate(1000000000), "PATCH");
    expect(saved.data.players.map(({ chips, peak }) => [chips, peak])).toEqual([[1000000000, 1200], [0, 1200]]);
    expect((await request("settings", a.cookie)).data.players.map(({ chips }) => chips)).toEqual([1000000000, 0]);
    expect(await command("settings/chips", a.cookie, config.data, candidate(1), "PATCH")).toMatchObject({ status: 409, error: { code: "STALE_STATE" } });
    for (let index = 0; index < 10; index++) {
        expect(await command("settings/reset/statistics", a.cookie, saved.data, { password: "wrong" })).toMatchObject({ status: 403, error: { code: "BAD_PASSWORD" } });
    }
    expect(await command("settings/reset/all", a.cookie, saved.data, { password: "test-room" })).toMatchObject({ status: 429, error: { code: "RATE_LIMIT" } });
    const reset = await command("settings/reset/all", b.cookie, saved.data, { password: "test-room" });
    expect(reset.data.players.map(({ chips }) => chips)).toEqual([1200, 1200]);
    expect(reset.data.historyGeneration).toBe(1);
    advance(7 * 24 * 60 * 60 * 1000);
    expect((await request("settings", b.cookie)).status).toBe(401);
    expect((await command("settings/reset/statistics", b.cookie, reset.data, { password: "test-room" })).status).toBe(401);
}));

it("쓰기 실패는 부분 반영되지 않고 저장 후 응답 유실은 같은 명령으로 복구", () => withApi(async ({ repository, join, request, commandBody }) => {
    const a = await join("PLAYER_ONE");
    const settings = (await request("settings", a.cookie)).data;
    const commit = repository.commit;
    const chips = commandBody(settings, { chips: { PLAYER_ONE: 12, PLAYER_TWO: 34 } });
    repository.commit = async () => { throw new Error("private service failure"); };
    const failed = await request("settings/chips", a.cookie, "PATCH", chips);
    expect(failed).toMatchObject({ status: 503, error: { code: "SERVICE_UNAVAILABLE" } });
    expect(JSON.stringify(failed)).not.toContain("private service failure");
    expect((await request("settings", a.cookie)).data).toEqual(settings);
    repository.commit = commit;
    const saved = await request("settings/chips", a.cookie, "PATCH", chips);
    expect(saved.data.players.map(({ chips }) => chips)).toEqual([12, 34]);
    const reset = commandBody(saved.data, { password: "test-room" });
    repository.commit = async (...args) => {
        await commit(...args);
        throw new Error("timeout after commit");
    };
    expect((await request("settings/reset/all", a.cookie, "POST", reset)).status).toBe(503);
    repository.commit = commit;
    const retry = await request("settings/reset/all", a.cookie, "POST", reset);
    expect(retry.data.historyGeneration).toBe(1);
    expect(retry.data.players.map(({ chips }) => chips)).toEqual([1200, 1200]);
}));

it("골드 잔액은 공개 프로필에 읽기 전용으로 표시하고 수정 경로는 거절한다", () => withApi(async ({ join, request, command }) => {
    const a = await join("PLAYER_ONE");
    expect((await request("auth/profiles")).data).toEqual([
        { id: "PLAYER_ONE", name: "Player 1", gold: 0 }, { id: "PLAYER_TWO", name: "Player 2", gold: 0 }
    ]);
    const settings = (await request("settings", a.cookie)).data;
    const chips = { PLAYER_ONE: 300, PLAYER_TWO: 1200 };
    const invalid = await command("settings/chips", a.cookie, settings, { chips, gold: 100 }, "PATCH");
    expect(invalid).toMatchObject({ status: 400, error: { code: "INVALID_BODY" } });
    expect((await command("settings/chips", a.cookie, settings, { chips: { ...chips, gold: 100 } }, "PATCH")).status).toBe(400);
    expect((await command("settings/reset/all", a.cookie, settings, { password: "test-room", goldReward: { amount: 500 } })).status).toBe(400);
    expect((await command("settings/gold", a.cookie, settings, { gold: -20 }, "PATCH")).status).toBe(404);
    expect((await request("settings", a.cookie)).data.players.map(({ chips, gold }) => [chips, gold])).toEqual([[1200, 0], [1200, 0]]);
}));

it("구버전 설정과 직접 보낸 더블 다운·스플릿은 게임에 영향을 주지 않는다", () => withApi(async ({ repository, request, join, command }) => {
    const a = await join("PLAYER_ONE");
    const b = await join("PLAYER_TWO");
    const saved = await command("room/settings", a.cookie, b.data, { settings: { ...DEFAULTS, double: true, split: true } }, "PATCH");
    expect(saved.data.settings).toEqual(DEFAULTS);
    const first = await command("room/ready", a.cookie, saved.data, { ready: true });
    const both = await command("room/ready", b.cookie, first.data, { ready: true });
    const started = await command("room/start", a.cookie, both.data);
    const offer = await command("game/bet/propose", a.cookie, started.data, { amount: 100 });
    const dealt = (await command("game/bet/accept", b.cookie, offer.data)).data;
    const before = await repository.read();
    const gold = await repository.readGold();
    for (const action of ["double", "split"]) {
        const rejected = await command("game/action", a.cookie, dealt, { action, amount: 500 });
        expect(rejected).toMatchObject({ status: 400, error: { code: "UNSUPPORTED_ACTION" } });
    }
    expect(await repository.read()).toBe(before);
    expect(await repository.readGold()).toEqual(gold);
    const round = JSON.parse(before).game.round;
    expect(round.turn).toEqual({ id: a.data.id });
    expect(Object.values(round.hands).map((hands) => hands.length)).toEqual([1, 1]);
    expect(round).not.toHaveProperty("individualBets");
    expect((await request("game/state", a.cookie)).data.game.actions).toEqual(["stand", "fold", "hit", "bet"]);
}));

it("Choice HTTP 요청은 게임·라운드와 참여자를 검증하고 상대의 조회·로그에 후보나 미사용 능력을 싣지 않는다", () => withApi(async ({ request, start, command, commandBody }) => {
    const { a, b, started } = await start();
    const requestBet = await command("game/bet/propose", a.cookie, started.data, { amount: 100 });
    const dealt = (await command("game/bet/accept", b.cookie, requestBet.data)).data;
    const own = (await request("game/state", a.cookie)).data;
    const [item, unused] = own.game.abilities.items;
    const detail = { gameId: own.game.id, abilityId: item.id };
    const body = commandBody(own, detail);
    expect((await request("game/ability/use", null, "POST", body)).status).toBe(401);
    expect((await request("game/ability/use", a.cookie, "POST", body, "https://different.invalid")).status).toBe(403);
    expect(await command("game/ability/use", a.cookie, own, { ...detail, gameId: randomUUID() })).toMatchObject({ error: { code: "STALE_GAME" } });
    expect(await command("game/ability/use", a.cookie, own, { ...detail, roundId: randomUUID() })).toMatchObject({ error: { code: "STALE_ROUND" } });
    expect(await command("game/ability/use", b.cookie, dealt, detail)).toMatchObject({ error: { code: "INVALID_ABILITY" } });
    const pending = (await request("game/ability/use", a.cookie, "POST", body)).data;
    const { options } = pending.game.abilities.choice;
    expect(options.map(({ rank }) => rank)).toEqual(["-3", "7"]);
    expect((await request("game/ability/use", a.cookie, "POST", body)).data.game.abilities).toEqual(pending.game.abilities);
    for (const route of ["room", "game/state", "statistics", "auth/session"]) {
        const response = await request(route, b.cookie);
        expect(response.data.game.abilities.choice).toEqual({ playerId: a.data.id });
        for (const id of [item.id, unused.id, ...options.map(({ id }) => id)]) expect(JSON.stringify(response)).not.toContain(id);
    }
    const picked = (await command("game/ability/choose", a.cookie, pending, { gameId: own.game.id, cardId: options[0].id })).data;
    expect(picked.game.abilities.choice).toBeNull();
    const opponent = (await request("game/state", b.cookie)).data;
    expect(JSON.stringify(opponent)).not.toContain(options[1].id);
    expect(opponent.game.round.events.at(-1).changes[0]).not.toHaveProperty("score");
    expect(opponent.game.round.hands[a.data.id][0].cards.at(-1)).toEqual(options[0]);
}, { randomAbility: () => 2 }));

it("게임과 베팅 HTTP 응답, 폴링, 재접속, 기록과 오류에서 미공개 마이너스 카드를 전달하지 않음", () => withApi(async ({ request, join, start, command }) => {
    const { a, b, started } = await start();
    const first = await command("game/bet/propose", a.cookie, started.data, { amount: 100 });
    const second = await command("game/bet/accept", b.cookie, first.data);
    const own = await request("game/state", a.cookie);
    const ownCards = own.data.game.round.hands.PLAYER_ONE[0].cards;
    expect(ownCards.map(({ rank }) => rank)).toEqual(["5", "-2"]);
    const verifyHidden = ({ data }) => {
        const hand = data.game.round.hands.PLAYER_ONE[0];
        const hidden = ownCards.map(({ id }) => ({ id, isHidden: true }));
        expect(hand.cards.slice(0, 2)).toEqual(hidden);
        expect(Object.keys(hand).sort()).toEqual(["bet", "cards", "done"]);
        const deals = data.game.round.events.filter(({ playerId, type }) => playerId === "PLAYER_ONE" && type === "CARD_DEALT");
        expect(deals.map(({ card }) => card)).toEqual(hidden);
        expect(deals.every((event) => !Object.hasOwn(event, "score"))).toBe(true);
        expect(data.game).not.toHaveProperty("dealer");
        expect(data.game.round).not.toHaveProperty("dealer");
        expect(data.game.round).not.toHaveProperty("deck");
        expect(JSON.stringify(data)).not.toContain('"rank":"-2"');
        return hand;
    };
    verifyHidden(second);
    verifyHidden(await request("room", b.cookie));
    verifyHidden(await request("auth/session", b.cookie));
    verifyHidden(await request("room/heartbeat", b.cookie, "POST", {}));
    verifyHidden(await request("statistics", b.cookie));
    expect((await request("statistics/history", b.cookie)).data.rows).toEqual([]);
    expect((await request(`game/state?revision=${second.data.revision}&presence=11`, b.cookie)).data).toMatchObject({ unchanged: true });
    const invalid = await command("game/action", b.cookie, second.data, { action: "hit" });
    expect(Object.keys(invalid.error).sort()).toEqual(["code", "message"]);
    expect(invalid.error.code).toBe("INVALID_ACTION");
    const afterHit = await command("game/action", a.cookie, own.data, { action: "hit" });
    expect(verifyHidden(await request("game/state", b.cookie)).cards[2]).toMatchObject({ rank: "-3" });
    const offered = await command("game/action", a.cookie, afterHit.data, { action: "bet", amount: 130 });
    const received = await request("game/state", b.cookie);
    expect(verifyHidden(received).bet).toBe(100);
    expect(received.data.game.round.offer).toMatchObject({ amount: 130, responderId: "PLAYER_TWO" });
    await command("game/leave", b.cookie, offered.data);
    const reconnect = await join("PLAYER_TWO");
    verifyHidden(reconnect);
    const called = await command("game/action", reconnect.cookie, reconnect.data, { action: "call" });
    expect(verifyHidden(called).bet).toBe(130);
    const afterStand = await command("game/action", a.cookie, called.data, { action: "stand" });
    const result = await command("game/action", reconnect.cookie, afterStand.data, { action: "stand" });
    expect(result.data.game.round.hands.PLAYER_ONE[0].cards.slice(0, 2)).toEqual(ownCards);
    expect((await request("statistics/history", reconnect.cookie)).data.rows).toHaveLength(2);
}));

it("콜 저장 실패는 차감을 남기지 않고 저장 후 응답 유실도 같은 요청으로 복구", () => withApi(async ({ repository, request, start, command, commandBody }) => {
    const { a, b, started } = await start();
    const proposed = await command("game/bet/propose", a.cookie, started.data, { amount: 100 });
    const dealt = await command("game/bet/accept", b.cookie, proposed.data);
    const offered = await command("game/action", a.cookie, dealt.data, { action: "bet", amount: 150 });
    const body = commandBody(offered.data, { action: "call" });
    const sendCall = () => request("game/action", b.cookie, "POST", body);
    const commit = repository.commit;
    repository.commit = async () => { throw new Error("write rejected"); };
    expect((await sendCall()).status).toBe(503);
    const unmodified = (await request("game/state", b.cookie)).data;
    expect(unmodified.players.map(({ chips }) => chips)).toEqual([1050, 1100]);
    expect(unmodified.game.round.phase).toBe("WAGER_TURN");
    repository.commit = async (...args) => {
        await commit(...args);
        throw new Error("response lost");
    };
    expect((await sendCall()).status).toBe(503);
    repository.commit = commit;
    const retry = (await sendCall()).data;
    expect(retry.players.map(({ chips }) => chips)).toEqual([1050, 1050]);
    expect(retry.game.round.events.filter(({ type }) => type === "WAGER_CALLED")).toHaveLength(1);
    expect(retry.game.round.phase).toBe("PLAYER_TURN");
}));
