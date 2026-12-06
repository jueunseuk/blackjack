import { randomUUID } from "node:crypto";
import { expect, it } from "vitest";

import { CHIP_ACCRUAL_INTERVAL } from "../../shared/economy.js";
import { achievementFixture as fixture } from "../fixtures/achievements.js";
import { withApi } from "../fixtures/http.js";
import { memoryRepository } from "../fixtures/memory.js";

const order = (id, requestId = randomUUID()) => ({ id, requestId });
const item = (listing, id) => listing.data.items.find((entry) => entry.id === id);
const chips = (ranks) => () => ranks.map((rank) => ({ rank, suit: "♠" })).reverse();
const players = ["PLAYER_ONE", "PLAYER_TWO"];

const dealFor = async ({ request, start, command }) => {
    const { a, b, started } = await start();
    await request("achievements", a.cookie);
    const offered = (await command("game/bet/propose", a.cookie, started.data, { amount: 100 })).data;
    const dealt = (await command("game/bet/accept", b.cookie, offered)).data;
    return { a, b, dealt };
};

it("운영 목록은 비어 있고 로그인 없이 과거 데이터에 접근할 수 없다", () => withApi(async ({ request, join }) => {
    expect((await request("achievements")).status).toBe(401);
    const a = await join("PLAYER_ONE");
    expect((await request("achievements", a.cookie)).data).toEqual({
        items: [], summary: { total: 0, completed: 0, claimed: 0, unclaimed: 0, percent: 0 }, backfillPending: false
    });
}));

it("조작·미달성·비활성 보상 요청을 거부하고 등록된 활성 업적을 공개한다", () => withApi(async ({ request, join }) => {
    const a = await join("PLAYER_ONE");
    const claim = (body, cookie = a.cookie, origin) => request("achievements/claim", cookie, "POST", body, origin);
    expect((await claim(order("ACTIVE"), null)).status).toBe(401);
    expect((await claim(order("ACTIVE"), a.cookie, "http://invalid.example")).status).toBe(403);
    expect((await claim({ ...order("ACTIVE"), chips: 1000 })).status).toBe(400);
    expect((await claim({ ...order("ACTIVE"), playerId: "PLAYER_TWO" })).status).toBe(400);
    expect((await claim(order("ACTIVE"))).error.code).toBe("ACHIEVEMENT_IN_PROGRESS");
    expect((await claim(order("DISABLED"))).status).toBe(404);
    expect((await claim(order("MISSING"))).status).toBe(404);
    expect((await request("achievements", a.cookie)).data.items.map(({ id }) => id)).toEqual(["ACTIVE"]);
    expect((await request("shop/inventory", a.cookie)).data.chips).toBe(1200);
}, { achievementDefinitions: [fixture({ id: "ACTIVE" }), fixture({ id: "DISABLED", enabled: false })] }));

it("정산 뒤에 비공개 점수·복구를 평가하고 공동 라운드는 한 번만 집계한다", () => withApi(async (context) => {
    const { request, command, commandBody, repository, advance } = context;
    const { a, b, dealt } = await dealFor(context);
    const hit = commandBody(dealt, { action: "hit" });
    const sendHit = () => request("game/action", a.cookie, "POST", hit);
    let next = (await sendHit()).data;
    expect((await sendHit()).data.version).toBe(next.version);
    next = (await command("game/action", a.cookie, next, { action: "hit" })).data;
    const pending = await request("achievements", b.cookie);
    expect(item(pending, "RECOVER").value).toBe(0);
    expect(item(pending, "LOWEST")).toMatchObject({ status: "IN_PROGRESS", value: null });
    expect(next.game.round).not.toHaveProperty("achievementFacts");
    expect(next.achievementNotices).toEqual([]);
    next = (await command("game/action", a.cookie, next, { action: "stand" })).data;
    advance(1000);
    const stand = commandBody(next, { action: "stand" });
    const settled = await request("game/action", b.cookie, "POST", stand);
    expect((await request("game/action", b.cookie, "POST", stand)).data.version).toBe(settled.data.version);
    const one = await request("achievements", a.cookie);
    const two = await request("achievements", b.cookie);
    expect(item(one, "RECOVER")).toMatchObject({ status: "COMPLETED", value: 1, completedAt: 2000 });
    expect(item(two, "RECOVER")).toMatchObject({ status: "IN_PROGRESS", value: 0 });
    expect(item(one, "LOWEST")).toMatchObject({ status: "COMPLETED", value: 19, target: 19, percent: 100 });
    expect(item(one, "GROUP")).toMatchObject({ value: 1, groupId: "PLAYER_ONE:PLAYER_TWO", status: "COMPLETED" });
    expect(item(two, "JOINT")).toMatchObject({ value: 1, status: "COMPLETED", members: [{ value: 1 }, { value: 1 }] });
    expect(item(one, "BOTH")).toMatchObject({ value: 2, status: "COMPLETED" });
    expect(item(one, "BROKEN").status).toBe("IN_PROGRESS");
    expect(settled.data.achievementNotices.map(({ id }) => id)).not.toContain("RECOVER");
    expect((await request("room", a.cookie)).data.achievementNotices.map(({ id }) => id)).toContain("RECOVER");
    const { live } = JSON.parse(await repository.read()).achievements;
    expect(live.players.PLAYER_ONE).toMatchObject({ "cards.hits": 2, "negative.gained": 1, "score.exceeded": 1, "score.recovered": 1 });
    expect(settled.data.players.map(({ chips: balance, gold }) => [balance, gold])).toEqual([[1300, 1], [1100, 0]]);
}, {
    deckFactory: chips(["K", "9", "8", "8", "4", "-3"]),
    achievementDefinitions: [
        fixture({ id: "RECOVER", metric: "negative.recovered" }),
        fixture({ id: "LOWEST", scope: "COOPERATIVE", metric: "score.lowest", source: "EACH", operator: "LTE", target: 19 }),
        fixture({ id: "GROUP", scope: "COOPERATIVE" }),
        fixture({ id: "JOINT", scope: "COOPERATIVE", source: "EACH" }),
        fixture({ id: "BOTH", scope: "COOPERATIVE", source: "SUM", target: 2 }),
        fixture({ id: "BROKEN", evaluate: () => { throw new Error("test"); } })
    ]
}));

it("미정산 취소의 베팅과 공개 동작을 수집하고 비공개 점수와 완료 실적은 유출하지 않는다", () => withApi(async (context) => {
    const { request, command, repository } = context;
    const { a, dealt } = await dealFor(context);
    const bet = (await command("game/action", a.cookie, dealt, { action: "bet", amount: 140 })).data;
    expect((await command("game/action", a.cookie, bet, { action: "hit" })).status).toBe(409);
    const end = (await command("game/end", a.cookie, bet, { gameId: bet.game.id })).data;
    expect(end.players.map(({ chips: balance }) => balance)).toEqual([1200, 1200]);
    expect((await request("statistics/history", a.cookie)).data.rows).toHaveLength(0);
    const { live } = JSON.parse(await repository.read()).achievements;
    expect(live.group).toMatchObject({ "play.gamesCancelled": 1, "play.roundsCancelled": 1 });
    expect(live.group).not.toHaveProperty(["play.roundsCompleted"]);
    expect(live.players.PLAYER_ONE).toMatchObject({ "bet.initialAccepted": 1, "bet.additionalOffers": 1,
        "bet.cancelledConfirmedRefundChips": 100, "bet.unmatchedRefundChips": 40, "cards.gained": 2 });
    expect(live.players.PLAYER_ONE).not.toHaveProperty(["score.highest"]);
    expect(live.players.PLAYER_ONE).not.toHaveProperty(["cards.hits"]);
}));

it("개인·공동 업적 보상을 각자 한 번씩 받고 전체 초기화 이후 영수증을 복구한다", () => withApi(async ({ request, join, command, advance, repository }) => {
    const a = await join("PLAYER_ONE");
    const b = await join("PLAYER_TWO");
    const buy = { productId: "PUPPY", unitPrice: 1, requestId: randomUUID() };
    const purchase = () => request("shop/animal", a.cookie, "POST", buy);
    const paid = await Promise.all([purchase(), purchase()]);
    expect(paid[0].data.receipt).toEqual(paid[1].data.receipt);
    const list = (who) => request("achievements", who.cookie);
    expect(item(await list(a), "ANIMAL")).toMatchObject({ status: "COMPLETED", value: 1 });
    expect(item(await list(b), "ANIMAL").status).toBe("IN_PROGRESS");
    const claim = (who, body) => request("achievements/claim", who.cookie, "POST", body);
    expect((await claim(a, order("ANIMAL", buy.requestId))).error.code).toBe("TRANSACTION_CONFLICT");
    const personal = order("ANIMAL");
    const first = await claim(a, personal);
    expect(first.data).toMatchObject({ receipt: { chips: 7 }, wallet: { chips: 1207, gold: 2, cosmetics: { ownedAnimals: ["PUPPY"] } } });
    const group = order("GROUP_GOLD");
    advance(CHIP_ACCRUAL_INTERVAL - 1000);
    const responses = await Promise.all([claim(a, group), claim(a, group), claim(a, order("GROUP_GOLD"))]);
    const success = responses.filter(({ success: ok }) => ok);
    expect(success[0].data.wallet.chips).toBe(1221);
    const actualBody = order("GROUP_GOLD", success[0].data.receipt.requestId);
    const rejected = responses.filter(({ status }) => status === 409);
    expect(rejected.length).toBeGreaterThan(0);
    expect(rejected.every(({ error }) => error.code === "ACHIEVEMENT_CLAIMED")).toBe(true);
    expect(item(await list(b), "GROUP_GOLD")).toMatchObject({ status: "COMPLETED", partnerClaimed: true });
    expect((await claim(b, group)).data.wallet.chips).toBe(1214);
    expect(item(await list(a), "GROUP_GOLD")).toMatchObject({ status: "CLAIMED", partnerClaimed: true });
    await request("room/heartbeat", a.cookie, "POST", {});
    const snapshot = (await request("room", a.cookie)).data;
    expect((await command("settings/reset/all", a.cookie, snapshot, { password: "test-room" })).status).toBe(200);
    expect((await claim(a, order("GROUP_GOLD"))).error.code).toBe("ACHIEVEMENT_CLAIMED");
    expect((await claim(a, actualBody)).data.receipt).toEqual(success[0].data.receipt);
    expect((await claim(a, personal)).data.receipt).toEqual(first.data.receipt);
    const state = JSON.parse(await repository.read());
    expect(state.achievements.live.players.PLAYER_ONE).toMatchObject({ "shop.animalPurchases": 1, "wallet.achievementClaims": 2, "wallet.achievementChips": 18 });
    expect(state.players.PLAYER_ONE.lastChipHour).toBe(1);
    expect(item(await list(a), "UNCLAIMED").status).toBe("COMPLETED");
}, {
    repository: memoryRepository({ PLAYER_ONE: 3, PLAYER_TWO: 2 }),
    achievementDefinitions: [
        fixture({ id: "ANIMAL", metric: "shop.animalPurchases" }),
        fixture({ id: "GROUP_GOLD", scope: "COOPERATIVE", metric: "wallet.gold", target: 5, source: "SUM", amount: 11 }),
        fixture({ id: "UNCLAIMED", metric: "shop.animalPurchased.PUPPY" })
    ]
}));

it("보상 저장 실패와 응답 유실을 복구하고 무료 칩·라운드 정산과 동시 처리한다", () => withApi(async (context) => {
    const { repository, request, command, commandBody, advance } = context;
    const { a, b, dealt } = await dealFor(context);
    const stood = (await command("game/action", a.cookie, dealt, { action: "stand" })).data;
    const body = order("REWARD");
    const claim = () => request("achievements/claim", a.cookie, "POST", body);
    const commit = repository.commit;
    repository.commit = async () => { throw new Error("not written"); };
    expect((await claim()).status).toBe(503);
    repository.commit = commit;
    expect((await request("shop/inventory", a.cookie)).data.chips).toBe(1100);
    expect(item(await request("achievements", a.cookie), "REWARD").status).toBe("COMPLETED");
    advance(1000);
    repository.commit = async (...args) => {
        const saved = await commit(...args);
        if (saved && args[4]?.transaction?.receipt.kind === "achievement") throw new Error("response lost");
        return saved;
    };
    const stand = commandBody(stood, { action: "stand" });
    const [lost, result] = await Promise.all([claim(), request("game/action", b.cookie, "POST", stand)]);
    repository.commit = commit;
    expect([lost.status, result.status]).toEqual([503, 200]);
    expect((await claim()).data.wallet).toMatchObject({ chips: 1310, gold: 1, economy: { freeChipsReceived: 3 } });
    expect((await request("statistics/history", a.cookie)).data.rows).toHaveLength(2);
}, {
    startTime: CHIP_ACCRUAL_INTERVAL - 1000,
    achievementDefinitions: [fixture({ id: "REWARD", metric: "wallet.chips", target: 1150 })],
    deckFactory: chips(["K", "6", "Q", "7"])
}));

it("이전 전적·통계·영수증을 초기화와 실시간 구매 사이에 이어 합치고 중복 집계를 막는다", () => withApi(async ({ request, join, command, repository }) => {
    const a = await join("PLAYER_ONE");
    const before = await repository.read();
    const legacy = JSON.parse(before);
    delete legacy.achievements;
    legacy.historyGeneration = 1;
    legacy.historyCount = 42;
    Object.assign(legacy.players.PLAYER_ONE, { rounds: 21, wins: 21, abilitiesUsed: 4 });
    const rows = (generation, count) => Array.from({ length: count }, (_, round) => players.map((playerId, index) => ({
        generation, index: round * 2 + index, record: {
            playerId, roundId: `r${generation}:${round}`, gameId: `g${generation}`, time: 200, initialBet: 10, totalBet: 10, targetScore: 21,
            hands: [{ score: index === 0 ? 20 : 16, result: index === 0 ? "WIN" : "LOSE", paid: index === 0 ? 20 : 0 }],
            ...(index === 0 && round === 0 && { ability: "swap" })
        }
    }))).flat();
    const dealer = { generation: 0, index: 4, record: { playerId: "PLAYER_TWO", gameId: "dealer", roundId: "solo", hands: [{ result: "WIN" }] } };
    const older = [...rows(0, 2), dealer, ...rows(1, 21)];
    const olderReceipt = { kind: "purchase", productId: "precision", quantity: 3, total: 30, requestId: randomUUID(), time: 200 };
    expect(await repository.commit(before, JSON.stringify(legacy), older, null, { transaction: { id: "PLAYER_ONE", receipt: olderReceipt } })).toBe(true);
    const receiptPage = repository.achievementReceiptPage;
    repository.achievementReceiptPage = async (cursor, count) => {
        const key = `shop:receipt:PLAYER_ONE:${olderReceipt.requestId}`;
        if (cursor !== "0") return { cursor: "0", keys: [key] };
        const page = await receiptPage(cursor, count);
        return { cursor: "repeat", keys: [...page.keys, key] };
    };
    const list = () => request("achievements", a.cookie);
    const original = await repository.achievementHistory(1, 0, 42);
    expect((await list()).data.backfillPending).toBe(true);
    const room = (await request("room", a.cookie)).data;
    const reset = await command("settings/reset/all", a.cookie, room, { password: "test-room" });
    expect(reset.data.historyCount).toBe(0);
    const bought = await request("shop/purchase", a.cookie, "POST", { productId: "precision", quantity: 1, unitPrice: 10, requestId: randomUUID() });
    expect(bought.status).toBe(200);
    const [second, third] = await Promise.all([list(), list()]);
    expect([second, third].some(({ data }) => !data.backfillPending)).toBe(true);
    const done = await list();
    expect(item(done, "OLD_PLAY")).toMatchObject({ value: 23, status: "COMPLETED", completedAt: null, confirmedAt: 1000 });
    expect(item(done, "OLD_GROUP")).toMatchObject({ value: 23, status: "COMPLETED" });
    expect(item(done, "OLD_USE")).toMatchObject({ value: 5, status: "COMPLETED" });
    expect(item(done, "PURCHASES")).toMatchObject({ value: 4, status: "COMPLETED" });
    expect(item(done, "LIVE_ONLY")).toMatchObject({ value: 1, status: "IN_PROGRESS" });
    expect(item(done, "NO_HIT_HISTORY")).toMatchObject({ value: 0, status: "IN_PROGRESS" });
    expect((await list()).data).toEqual(done.data);
    expect(await repository.achievementHistory(1, 0, 42)).toEqual(original);
    expect((await request("shop/inventory", a.cookie)).data).toMatchObject({ chips: 1200, gold: 20 });
    const raw = JSON.parse(await repository.read());
    expect(raw.achievements.backfill.history).toMatchObject({ targetGeneration: 1, targetCount: 42, done: true });
}, {
    repository: memoryRepository({ PLAYER_ONE: 30 }),
    achievementDefinitions: [
        fixture({ id: "OLD_PLAY", target: 23 }), fixture({ id: "OLD_GROUP", target: 23, scope: "COOPERATIVE" }),
        fixture({ id: "OLD_USE", metric: "ability.used", target: 5 }),
        fixture({ id: "PURCHASES", metric: "shop.specialQuantity", target: 4 }),
        fixture({ id: "LIVE_ONLY", metric: "shop.specialQuantity", target: 2, retroactive: false }),
        fixture({ id: "NO_HIT_HISTORY", metric: "cards.hits", target: 1 })
    ]
}));

it("Registry가 비어 있을 때 수집한 활동도 나중에 등록한 업적에 반영하며 정의 버전을 올려도 중복 지급하지 않는다", async () => {
    const repository = memoryRepository({ PLAYER_ONE: 10 });
    let cookie;
    await withApi(async ({ request, join }) => {
        cookie = (await join("PLAYER_ONE")).cookie;
        const buy = { productId: "PUPPY", unitPrice: 1, requestId: randomUUID() };
        expect((await request("shop/animal", cookie, "POST", buy)).status).toBe(200);
        expect((await request("achievements", cookie)).data.items).toEqual([]);
    }, { repository });
    const definition = fixture({ id: "LATER", metric: "shop.animalPurchases" });
    const first = order(definition.id);
    await withApi(async ({ request }) => {
        expect(item(await request("achievements", cookie), definition.id)).toMatchObject({ value: 1, completedAt: null, status: "COMPLETED" });
        expect((await request("achievements/claim", cookie, "POST", first)).data.receipt.chips).toBe(7);
    }, { repository, achievementDefinitions: [definition] });
    await withApi(async ({ request }) => {
        expect(item(await request("achievements", cookie), definition.id)).toMatchObject({ status: "CLAIMED", reward: { amount: 7 } });
        expect((await request("achievements/claim", cookie, "POST", order(definition.id))).error.code).toBe("ACHIEVEMENT_CLAIMED");
        expect((await request("achievements/claim", cookie, "POST", first)).data.wallet.chips).toBe(1207);
    }, { repository, achievementDefinitions: [{ ...definition, version: 2, reward: { type: "CHIPS", amount: 100 } }] });
});
