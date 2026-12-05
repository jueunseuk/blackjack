import { randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { expect, it } from "vitest";

import { createHandler } from "../../server/controllers/http.js";
import { DEFAULTS } from "../../server/game/engine.js";
import { SPECIAL_ABILITIES } from "../../shared/abilities.js";
import { ANIMALS, DEFAULT_CARD_STYLES, STYLE_SLOTS } from "../../shared/cosmetics.js";
import { CHIP_ACCRUAL_INTERVAL } from "../../shared/economy.js";
import { memoryRepository } from "../fixtures/memory.js";

const animalOrder = (productId, extra = {}) => ({ productId, unitPrice: 15, requestId: randomUUID(), ...extra });
const styleOrder = (styles, expectedStyleVersion = 0) => ({ styles, expectedStyleVersion, requestId: randomUUID() });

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
    const seed = async (change) => {
        const before = await repository.read();
        const state = JSON.parse(before);
        change(state, now);
        expect(await repository.commit(before, JSON.stringify(state), [])).toBe(true);
    };
    try {
        await exercise({ repository, request, join, start, command, commandBody, seed, advance: (ms) => { now += ms; } });
    } finally {
        await new Promise((resolve) => server.close(resolve));
    }
};

it("공개 동물 카탈로그는 여섯 종을 순서대로 제공하고 기존 프로필은 기본 스타일로 읽는다", () => withApi(async ({ request, join }) => {
    const { data } = await request("shop/cosmetics");
    expect(data.products.map(({ id }) => id)).toEqual(Object.keys(ANIMALS));
    expect(new Set(data.products.map(({ id }) => id)).size).toBe(6);
    const a = await join("PLAYER_ONE");
    expect(a.data.cosmetics).toEqual({ ownedAnimals: [], equippedCardStyles: DEFAULT_CARD_STYLES, styleVersion: 0 });
    expect((await request("shop/inventory", a.cookie)).data.cosmetics).toEqual(a.data.cosmetics);
}));

it.each(Object.keys(ANIMALS))("%s 개별 구매는 골드 15개를 한 번 차감하고 기존 장착·능력을 보존한다", (animal) => withApi(async ({ request, join }) => {
    const a = await join("PLAYER_ONE");
    const order = animalOrder(animal);
    const buy = (value) => request("shop/animal", a.cookie, "POST", value);
    const first = await buy(order);
    expect(first.data.wallet).toMatchObject({ gold: 25, specialAbilities: { precision: 1 },
        cosmetics: { ownedAnimals: [animal], equippedCardStyles: DEFAULT_CARD_STYLES, styleVersion: 0 } });
    expect((await buy(order)).data).toEqual(first.data);
    expect((await buy(animalOrder(animal))).error.code).toBe("ANIMAL_OWNED");
}, { repository: memoryRepository({ PLAYER_ONE: 40 }, { PLAYER_ONE: { specialAbilities: { precision: 1 } } }) }));

it("같은 동물의 두 탭 구매, 스페셜 구매와 교환이 겹쳐도 골드와 소유권이 일치한다", () => withApi(async ({ request, join }) => {
    const a = await join("PLAYER_ONE");
    const b = await join("PLAYER_TWO");
    const first = animalOrder("RABBIT");
    const purchase = (order) => request("shop/animal", a.cookie, "POST", order);
    const responses = await Promise.all([
        purchase(first), purchase(first), purchase(animalOrder("RABBIT")), purchase(animalOrder("OTTER")),
        request("shop/purchase", a.cookie, "POST", { productId: "insurance", quantity: 1, unitPrice: 1, requestId: randomUUID() }),
        request("shop/exchange", a.cookie, "POST", { quantity: 2, requestId: randomUUID() })
    ]);
    expect(responses.filter(({ success }) => success)).toHaveLength(5);
    expect(responses.find(({ success }) => !success).error.code).toBe("ANIMAL_OWNED");
    const wallet = (await request("shop/inventory", a.cookie)).data;
    expect(wallet).toMatchObject({ gold: 7, chips: 1400, specialAbilities: { insurance: 1 } });
    expect(wallet.cosmetics.ownedAnimals.toSorted()).toEqual(["OTTER", "RABBIT"]);
    expect((await request("shop/inventory", b.cookie)).data.cosmetics.ownedAnimals).toEqual([]);
}, { repository: memoryRepository({ PLAYER_ONE: 40 }) }));

it("비인가 구매 및 저장, 가격 조작, 상대 소유권과 잘못된 슬롯은 거부한다", () => withApi(async ({ request, join }) => {
    const a = await join("PLAYER_ONE");
    const b = await join("PLAYER_TWO");
    const order = animalOrder("RABBIT");
    expect((await request("shop/animal", null, "POST", order)).status).toBe(401);
    expect((await request("shop/animal", a.cookie, "POST", order, "http://invalid.example")).status).toBe(403);
    expect((await request("shop/animal", a.cookie, "POST", { ...order, playerId: "PLAYER_TWO" })).status).toBe(400);
    expect((await request("shop/animal", a.cookie, "POST", { ...order, unitPrice: 1 })).error.code).toBe("PRICE_CHANGED");
    expect((await request("shop/animal", a.cookie, "POST", animalOrder("toString"))).status).toBe(404);
    expect((await request("shop/animal", b.cookie, "POST", order)).error.code).toBe("INSUFFICIENT_GOLD");
    const equip = (who, styles) => request("shop/equip", who.cookie, "POST", styleOrder(styles));
    const rabbit = { ...DEFAULT_CARD_STYLES, HEART: "RABBIT" };
    expect((await equip(a, rabbit)).error.code).toBe("ANIMAL_NOT_OWNED");
    expect((await request("shop/animal", a.cookie, "POST", order)).status).toBe(200);
    expect((await equip(b, rabbit)).error.code).toBe("ANIMAL_NOT_OWNED");
    for (const styles of [{ ...rabbit, DIAMOND: "UNKNOWN" }, { ...rabbit, OTHER: "RABBIT" }, { HEART: "RABBIT" }, []]) {
        expect((await equip(a, styles)).error.code).toBe("INVALID_CARD_STYLES");
    }
    expect((await request("shop/inventory", a.cookie)).data).toMatchObject({ gold: 5, cosmetics: { ownedAnimals: ["RABBIT"], equippedCardStyles: DEFAULT_CARD_STYLES } });
}, { repository: memoryRepository({ PLAYER_ONE: 20 }) }));

it("장착은 다섯 문양을 한 번에 저장하고 다른 탭의 오래된 편집을 보호한다", () => withApi(async ({ request, join }) => {
    const a = await join("PLAYER_ONE");
    for (const animal of ["RABBIT", "KITTEN"]) expect((await request("shop/animal", a.cookie, "POST", animalOrder(animal))).status).toBe(200);
    const rabbit = Object.fromEntries(STYLE_SLOTS.map((slot) => [slot, "RABBIT"]));
    const mixed = { ...rabbit, HEART: "KITTEN", SPADE: "DEFAULT", NEGATIVE: "KITTEN" };
    const order = styleOrder(rabbit);
    const save = (value) => request("shop/equip", a.cookie, "POST", value);
    expect((await save(order)).data.wallet.cosmetics.equippedCardStyles).toEqual(rabbit);
    expect((await save({ ...order, styles: Object.fromEntries(Object.entries(rabbit).reverse()) })).status).toBe(200);
    expect((await save({ ...order, styles: mixed })).error.code).toBe("TRANSACTION_CONFLICT");
    const outcomes = await Promise.all([save(styleOrder(mixed, 1)), save(styleOrder(DEFAULT_CARD_STYLES, 1))]);
    expect(outcomes.filter(({ success }) => success)).toHaveLength(1);
    expect(outcomes.find(({ success }) => !success).error.code).toBe("STALE_CARD_STYLES");
    const restored = await save(styleOrder(DEFAULT_CARD_STYLES, 2));
    expect(restored.data.wallet).toMatchObject({ gold: 20, cosmetics: { ownedAnimals: ["RABBIT", "KITTEN"],
        equippedCardStyles: DEFAULT_CARD_STYLES, styleVersion: 3 } });
}, { repository: memoryRepository({ PLAYER_ONE: 50 }) }));

it("응답 유실과 전체 초기화 뒤에도 거래 영수증, 장착과 소유권을 유지한다", () => withApi(async ({ request, join, command, repository }) => {
    const a = await join("PLAYER_ONE");
    const persist = repository.commit;
    const order = animalOrder("KITTEN");
    repository.commit = async (...args) => {
        const committed = await persist(...args);
        if (committed && args[4]?.transaction?.receipt.kind === "animal") throw new Error("response lost");
        return committed;
    };
    expect((await request("shop/animal", a.cookie, "POST", order)).status).toBe(503);
    repository.commit = persist;
    const styles = { ...DEFAULT_CARD_STYLES, HEART: "KITTEN" };
    const equip = await request("shop/equip", a.cookie, "POST", styleOrder(styles));
    expect(equip.status).toBe(200);
    const [reset] = await Promise.all([
        command("settings/reset/all", a.cookie, a.data, { password: "test-room" }),
        request("shop/animal", a.cookie, "POST", animalOrder("CHICK"))
    ]);
    expect(reset.status).toBe(200);
    const recovered = await request("shop/animal", a.cookie, "POST", order);
    expect(recovered.data.receipt.gold).toBe(25);
    expect(recovered.data.wallet).toMatchObject({ gold: 10, specialAbilities: { nullify: 2 }, cosmetics: { ownedAnimals: ["KITTEN", "CHICK"], equippedCardStyles: styles } });
    const current = (await request("room", a.cookie)).data;
    await command("room/leave", a.cookie, current);
    expect((await join("PLAYER_ONE")).data.cosmetics.equippedCardStyles).toEqual(styles);
}, { repository: memoryRepository({ PLAYER_ONE: 40 }, { PLAYER_ONE: { specialAbilities: { nullify: 2 } } }) }));

it("라운드 생성 때 장착을 확정하고 변경·재조회·정산에도 비공개 카드와 카드 규칙을 보존한다", () => withApi(async ({ request, start, command, advance }) => {
    const { a, b, started } = await start();
    const first = { ...DEFAULT_CARD_STYLES, SPADE: "RABBIT" };
    const changed = { ...DEFAULT_CARD_STYLES, HEART: "KITTEN" };
    expect(started.data.game.round.cardStyles.PLAYER_ONE).toEqual(first);
    const offer = (await command("game/bet/propose", a.cookie, started.data, { amount: 100 })).data;
    const dealt = (await command("game/bet/accept", b.cookie, offer)).data;
    const concealed = dealt.game.round.hands.PLAYER_ONE[0];
    expect(concealed.cards).toHaveLength(2);
    for (const card of concealed.cards) expect(card).toEqual({ id: expect.any(String), isHidden: true });
    for (const field of ["score", "bust", "natural", "soft"]) expect(concealed).not.toHaveProperty(field);
    const own = (await request("game/state", a.cookie)).data;
    expect(own.game.round.hands.PLAYER_ONE[0]).toMatchObject({ score: 20, cards: [{ rank: "K", suit: "♠" }, { rank: "Q", suit: "♠" }] });
    expect((await request("shop/equip", a.cookie, "POST", styleOrder(changed))).status).toBe(200);
    advance(31_000);
    await request("room/heartbeat", a.cookie, "POST", {});
    const rejoined = await request("room/heartbeat", b.cookie, "POST", {});
    expect(rejoined.data.game.round.cardStyles.PLAYER_ONE).toEqual(first);
    expect(rejoined.data.game.round.hands.PLAYER_ONE[0].cards).toEqual(concealed.cards);
    const stood = (await command("game/action", a.cookie, rejoined.data, { action: "stand" })).data;
    const settled = (await command("game/action", b.cookie, stood, { action: "stand" })).data;
    expect(settled.players.map(({ chips, gold }) => [chips, gold])).toEqual([[1300, 1], [1100, 0]]);
    expect(settled.game.round.hands.PLAYER_ONE[0].cards.map(({ id }) => id)).toEqual(concealed.cards.map(({ id }) => id));
    const history = (await request("statistics/history", a.cookie)).data;
    expect(history.rows.find(({ playerId }) => playerId === a.data.id)).toMatchObject({ cardStyles: first, hands: [{ score: 20, result: "WIN", paid: 200 }] });
    const agreed = (await command("game/next", a.cookie, settled)).data;
    const next = (await command("game/next", b.cookie, agreed)).data;
    expect(next.game.round.cardStyles.PLAYER_ONE).toEqual(changed);
}, {
    repository: memoryRepository({}, { PLAYER_ONE: { specialAbilities: {}, cosmetics: {
        ownedAnimals: ["RABBIT", "KITTEN"], equippedCardStyles: { SPADE: "RABBIT" }
    } } }),
    deckFactory: () => ["K", "8", "Q", "9"].map((rank) => ({ rank, suit: "♠" })).reverse()
}));

it("승리 골드와 동물 구매가 경합해도 각각 한 번 반영된다", () => withApi(async ({ request, start, command, commandBody }) => {
    const { a, b, started } = await start();
    const proposed = (await command("game/bet/propose", a.cookie, started.data, { amount: 100 })).data;
    const dealt = (await command("game/bet/accept", b.cookie, proposed)).data;
    const stood = (await command("game/action", a.cookie, dealt, { action: "stand" })).data;
    const order = animalOrder("HAMSTER");
    const stand = commandBody(stood, { action: "stand" });
    const results = await Promise.all([
        request("shop/animal", a.cookie, "POST", order),
        request("game/action", b.cookie, "POST", stand),
        request("game/action", b.cookie, "POST", stand)
    ]);
    expect(results.every(({ success }) => success)).toBe(true);
    expect((await request("shop/inventory", a.cookie)).data).toMatchObject({ gold: 1, chips: 1300, cosmetics: { ownedAnimals: ["HAMSTER"] } });
    expect((await request("statistics/history", b.cookie)).data.rows).toHaveLength(2);
}, {
    repository: memoryRepository({ PLAYER_ONE: 15 }),
    deckFactory: () => ["K", "8", "Q", "9"].map((rank) => ({ rank, suit: "♠" })).reverse()
}));

it("장착 저장 자체가 실패하면 골드와 기존 스타일을 보존하고 같은 요청을 재시도할 수 있다", () => withApi(async ({ repository, request, join }) => {
    const a = await join("PLAYER_ONE");
    await request("shop/animal", a.cookie, "POST", animalOrder("PUPPY"));
    const commit = repository.commit;
    repository.commit = async () => { throw new Error("unavailable"); };
    const order = styleOrder({ ...DEFAULT_CARD_STYLES, HEART: "PUPPY", NEGATIVE: "PUPPY" });
    expect((await request("shop/equip", a.cookie, "POST", order)).status).toBe(503);
    repository.commit = commit;
    expect((await request("shop/inventory", a.cookie)).data).toMatchObject({ gold: 5, cosmetics: { equippedCardStyles: DEFAULT_CARD_STYLES, styleVersion: 0 } });
    expect((await request("shop/equip", a.cookie, "POST", order)).data.wallet).toMatchObject({ gold: 5, cosmetics: { equippedCardStyles: order.styles } });
}, { repository: memoryRepository({ PLAYER_ONE: 20 }) }));

it("안전 발동 예약은 상태 판정을 일찍 공개하지 않고 동시 최종 정산 및 구매 중에도 한 개만 반환한다", () => withApi(async ({ request, start, command, commandBody }) => {
    const { a, b, started } = await start();
    const offer = (await command("game/bet/propose", a.cookie, started.data, { amount: 100 })).data;
    let active = (await command("game/bet/accept", b.cookie, offer)).data;
    active = (await command("game/action", a.cookie, active, { action: "hit" })).data;
    const card = active.game.round.hands.PLAYER_ONE[0].cards.at(-1);
    active = (await command("game/action", a.cookie, active, { action: "stand" })).data;
    const ability = commandBody(active, { gameId: active.game.id, specialId: "nullify", otherCardId: card.id });
    const pending = (await request("game/ability/use", b.cookie, "POST", ability)).data;
    expect(pending.game.abilities.pending[0]).toMatchObject({ type: "nullify", cardId: card.id });
    expect(pending.game.round).not.toHaveProperty("safeEffects");
    expect(pending.game.round.hands.PLAYER_ONE[0]).not.toHaveProperty("score");
    expect(pending.game.round.hands.PLAYER_ONE[0].cards.at(-1)).not.toHaveProperty("nullified");
    expect((await request("shop/inventory", b.cookie)).data.specialAbilities).toEqual({ nullify: 0 });
    const conflict = await request("game/ability/use", b.cookie, "POST", { ...ability, specialId: "steal" });
    expect(conflict.error.code).toBe("REQUEST_CONFLICT");
    const stand = commandBody(pending, { action: "stand" });
    const [left, right, purchased] = await Promise.all([
        request("game/action", b.cookie, "POST", stand), request("game/action", b.cookie, "POST", stand),
        request("shop/purchase", b.cookie, "POST", { productId: "nullify", quantity: 1, unitPrice: 5, requestId: randomUUID() })
    ]);
    expect([left.status, right.status, purchased.status]).toEqual([200, 200, 200]);
    expect(left.data.game.round.safeEffects).toEqual(right.data.game.round.safeEffects);
    expect(left.data.game.round.safeEffects[0]).toMatchObject({ status: "returned", cardId: card.id });
    expect((await request("shop/inventory", b.cookie)).data).toMatchObject({ specialAbilities: { nullify: 2 }, gold: 16 });
    const history = (await request("statistics/history", b.cookie)).data.rows;
    expect(history).toHaveLength(2);
    expect(history[0].safeEffects[0]).toMatchObject({ status: "returned" });
}, {
    repository: memoryRepository({ PLAYER_TWO: 20 }, { PLAYER_TWO: { specialAbilities: { nullify: 1 } } }),
    deckFactory: () => ["K", "5", "Q", "8", "4"].map((rank) => ({ rank, suit: "♠" })).reverse()
}));

it("양쪽 미발동 수량을 한 정산에 기록하고 취소 시에는 기존 소모 정책을 적용한다", () => withApi(async ({ request, start, command }) => {
    const { a, b, started } = await start();
    const offer = (await command("game/bet/propose", a.cookie, started.data, { amount: 100 })).data;
    const dealt = (await command("game/bet/accept", b.cookie, offer)).data;
    const gameId = dealt.game.id;
    const aView = (await request("game/state", a.cookie)).data;
    let active = (await command("game/ability/use", a.cookie, dealt, { gameId, abilityId: aView.game.abilities.items[0].id })).data;
    const [mine, theirs] = active.game.abilities.choice.options;
    active = (await command("game/ability/choose", a.cookie, active, { gameId, cardId: mine.id })).data;
    active = (await command("game/ability/use", a.cookie, active, { gameId, specialId: "nullify", otherCardId: theirs.id })).data;
    active = (await command("game/action", a.cookie, active, { action: "stand" })).data;
    active = (await command("game/ability/use", b.cookie, active, { gameId, specialId: "nullify", otherCardId: mine.id })).data;
    const settled = (await command("game/action", b.cookie, active, { action: "stand" })).data;
    expect(settled.game.round.safeEffects.map(({ status }) => status)).toEqual(["returned", "returned"]);
    for (const player of [a, b]) expect((await request("shop/inventory", player.cookie)).data.specialAbilities).toEqual({ nullify: 1 });
    const first = (await command("game/next", a.cookie, settled)).data;
    const next = (await command("game/next", b.cookie, first)).data;
    const proposed = (await command("game/bet/propose", b.cookie, next, { amount: 100 })).data;
    const newActive = (await command("game/bet/accept", a.cookie, proposed)).data;
    const bView = (await request("game/state", b.cookie)).data;
    const choosing = (await command("game/ability/use", b.cookie, newActive, { gameId, abilityId: bView.game.abilities.items[0].id })).data;
    const [keep, give] = choosing.game.abilities.choice.options;
    const distributed = (await command("game/ability/choose", b.cookie, choosing, { gameId, cardId: keep.id })).data;
    const reserved = (await command("game/ability/use", b.cookie, distributed, { gameId, specialId: "nullify", otherCardId: give.id })).data;
    expect((await command("game/end", a.cookie, reserved, { gameId })).status).toBe(200);
    expect((await request("shop/inventory", b.cookie)).data.specialAbilities).toEqual({ nullify: 0 });
}, {
    repository: memoryRepository({}, { PLAYER_ONE: { specialAbilities: { nullify: 1 } }, PLAYER_TWO: { specialAbilities: { nullify: 1 } } }),
    randomAbility: () => 2,
    deckFactory: () => ["7", "8", "8", "7", "-1", "-2"].map((rank) => ({ rank, suit: "♠" })).reverse()
}));

it("가격 변경 전 영수증을 복구해도 기존 보유량을 다시 지급하거나 차감하지 않는다", () => withApi(async ({ repository, request, join }) => {
    const actor = await join("PLAYER_ONE");
    const before = await repository.read();
    const state = JSON.parse(before);
    const receipt = { productId: "precision", quantity: 2, unitPrice: 5, total: 10, gold: 20, owned: 2, requestId: randomUUID(), time: 123 };
    await repository.commit(before, JSON.stringify({ ...state, revision: state.revision + 1 }), [], null,
        { transaction: { id: "PLAYER_ONE", gold: 20, receipt } });
    const original = { productId: "precision", quantity: 2, unitPrice: 5, requestId: receipt.requestId };
    const replay = await request("shop/purchase", actor.cookie, "POST", original);
    expect(replay.data).toMatchObject({ receipt, wallet: { gold: 20, specialAbilities: { precision: 2 } } });
    const changed = await request("shop/purchase", actor.cookie, "POST", { ...original, requestId: randomUUID() });
    expect(changed.error.code).toBe("PRICE_CHANGED");
}, { repository: memoryRepository({ PLAYER_ONE: 20 }, { PLAYER_ONE: { specialAbilities: { precision: 2 } } }) }));

it("상점 공개 카탈로그와 프로필별 보관함의 인증 및 출처를 검증한다", () => withApi(async ({ request, join }) => {
    const catalog = await request("shop/catalog");
    expect(catalog).toMatchObject({ status: 200, data: { products: [
        { id: "insurance", price: 1, rarity: "rare" }, { id: "nullify", price: 5, rarity: "epic" },
        { id: "surgicalRemoval", price: 7, rarity: "epic" }, { id: "precision", price: 10, rarity: "legendary" }, { id: "steal", price: 12, rarity: "legendary" }
    ] } });
    expect((await request("shop/inventory")).status).toBe(401);
    const a = await join("PLAYER_ONE");
    const b = await join("PLAYER_TWO");
    const purchase = { productId: "precision", quantity: 1, unitPrice: 10, requestId: randomUUID() };
    expect((await request("shop/purchase", null, "POST", purchase)).status).toBe(401);
    expect((await request("shop/purchase", a.cookie, "POST", purchase, "http://invalid.example")).status).toBe(403);
    expect(await request("shop/inventory", a.cookie)).toMatchObject({ status: 200, data: { id: "PLAYER_ONE", gold: 40, specialAbilities: {} } });
    expect(await request("shop/inventory", b.cookie)).toMatchObject({ status: 200, data: { id: "PLAYER_TWO", gold: 3, specialAbilities: { insurance: 2 } } });
}, { repository: memoryRepository({ PLAYER_ONE: 40, PLAYER_TWO: 3 }, { PLAYER_TWO: { specialAbilities: { insurance: 2 } } }) }));

it.each([["precision", 10], ["nullify", 5], ["insurance", 1], ["surgicalRemoval", 7], ["steal", 12]])("%s 두 개를 원자적으로 구매하고 앱 재접속 및 구매 내역 삭제 뒤에도 요청을 재생한다", (productId, unitPrice) => withApi(async ({ repository, request, join }) => {
    const a = await join("PLAYER_ONE");
    const b = await join("PLAYER_TWO");
    const body = { productId, quantity: 2, unitPrice, requestId: randomUUID() };
    const buy = (cookie = a.cookie, changes = {}) => request("shop/purchase", cookie, "POST", { ...body, ...changes });
    const first = await buy();
    expect(first).toMatchObject({ status: 200, data: {
        receipt: { productId, quantity: 2, unitPrice, total: unitPrice * 2, gold: 50 - unitPrice * 2, owned: 2 },
        wallet: { id: "PLAYER_ONE", gold: 50 - unitPrice * 2, specialAbilities: { [productId]: 2 } }
    } });
    expect(await buy(a.cookie, { quantity: 3 })).toMatchObject({ status: 409, error: { code: "PURCHASE_CONFLICT" } });
    expect(await buy(a.cookie, { productId: productId === "nullify" ? "precision" : "nullify" })).toMatchObject({ status: 409, error: { code: "PURCHASE_CONFLICT" } });
    expect((await request("shop/inventory", b.cookie)).data).toMatchObject({ gold: 19, specialAbilities: {} });
    const second = await buy(a.cookie, { requestId: randomUUID() });
    expect(second.data.wallet).toMatchObject({ gold: 50 - unitPrice * 4, specialAbilities: { [productId]: 4 } });
    repository.clearPurchases();
    repository.clearHistory();
    const session = await request("auth/session", a.cookie);
    await request("auth/logout", a.cookie, "POST", { requestId: randomUUID(), expectedVersion: session.data.version, roundId: null });
    const again = await join("PLAYER_ONE");
    const replay = await buy(again.cookie);
    expect(replay.data.receipt).toEqual(first.data.receipt);
    expect(replay.data.wallet).toMatchObject({ gold: 50 - unitPrice * 4, specialAbilities: { [productId]: 4 } });
}, { repository: memoryRepository({ PLAYER_ONE: 50, PLAYER_TWO: 19 }) }));

it("판매가 확인, 수량 검증, 다른 프로필 지정 및 미판매 상품 요청 거부는 재화를 변경하지 않는다", () => withApi(async ({ repository, request, join }) => {
    const a = await join("PLAYER_ONE");
    const buy = (changes) => request("shop/purchase", a.cookie, "POST", {
        productId: "precision", quantity: 1, unitPrice: 10, requestId: randomUUID(), ...changes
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
    const buy = (requestId) => request("shop/purchase", cookie, "POST", { productId: "insurance", quantity: 12, unitPrice: 1, requestId });
    const first = randomUUID();
    const another = randomUUID();
    const responses = await Promise.all([buy(first), buy(first), buy(another), buy(another)]);
    const confirmed = responses.filter(({ status }) => status === 200);
    expect(confirmed).toHaveLength(2);
    expect(confirmed[0].data.receipt).toEqual(confirmed[1].data.receipt);
    expect(responses.filter(({ status }) => status === 409)).toHaveLength(2);
    expect((await request("shop/inventory", cookie)).data).toMatchObject({ gold: 8, specialAbilities: { insurance: 12 } });
}, { repository: memoryRepository({ PLAYER_ONE: 20 }) }));

it("구매 저장 전 실패는 차감하지 않으며 응답 유실 이후 재시도에서 한 번만 결제한다", () => withApi(async ({ repository, request, join }) => {
    const a = await join("PLAYER_ONE");
    const buy = () => request("shop/purchase", a.cookie, "POST", { productId: "nullify", quantity: 1, unitPrice: 5, requestId });
    const requestId = randomUUID();
    const commit = repository.commit;
    const before = await repository.readSnapshot();
    repository.commit = async () => { throw new Error("failed before writing"); };
    expect((await buy()).status).toBe(503);
    expect(await repository.readSnapshot()).toEqual(before);
    repository.commit = async (...args) => { await commit(...args); throw new Error("lost response"); };
    expect((await buy()).status).toBe(503);
    repository.commit = commit;
    expect(await buy()).toMatchObject({ status: 200, data: { wallet: { gold: 15, specialAbilities: { nullify: 1 } } } });
}, { repository: memoryRepository({ PLAYER_ONE: 20 }) }));

it("진행 중 구매가 현재 라운드를 바꾸지 않고 승리 보상·전체 초기화와 경합해도 각 거래를 보존한다", () => withApi(async ({ repository, request, start, command }) => {
    const { a, b, started } = await start();
    const offer = await command("game/bet/propose", a.cookie, started.data, { amount: 100 });
    const active = (await command("game/bet/accept", b.cookie, offer.data)).data;
    const buy = (id, cost, quantity = 1) => request("shop/purchase", b.cookie, "POST", { productId: id, quantity, unitPrice: cost, requestId: randomUUID() });
    expect((await buy("insurance", 1, 2)).status).toBe(200);
    const restored = (await request("game/state", b.cookie)).data;
    const beforePurchase = JSON.parse((await repository.readSnapshot()).before);
    expect(restored.game.round.id).toBe(active.game.round.id);
    expect(restored.version).toBe(active.version);
    expect(restored.game.round.turn).toEqual(active.game.round.turn);
    const second = await command("game/action", a.cookie, active, { action: "stand" });
    const [final, purchase] = await Promise.all([command("game/action", b.cookie, second.data, { action: "stand" }), buy("precision", 10)]);
    expect(final.data.game.round.goldReward).toEqual({ playerId: "PLAYER_TWO", amount: 1 });
    expect(purchase.status).toBe(200);
    expect((await request("shop/inventory", b.cookie)).data).toMatchObject({ gold: 9, specialAbilities: { insurance: 2, precision: 1 } });
    const ended = await command("game/lobby", b.cookie, final.data);
    expect(ended.data.game).toBeNull();
    expect((await request("statistics/history", b.cookie)).data.rows).toHaveLength(2);
    const [reset, last] = await Promise.all([command("settings/reset/all", b.cookie, ended.data, { password: "test-room" }), buy("nullify", 5)]);
    expect(reset.status).toBe(200);
    expect(last.status).toBe(200);
    expect((await request("shop/inventory", b.cookie)).data).toMatchObject({ gold: 4, specialAbilities: { insurance: 2, precision: 1, nullify: 1 } });
    expect((await request("statistics/history", b.cookie)).data.rows).toEqual([]);
    expect(JSON.parse((await repository.readSnapshot()).before).players.PLAYER_TWO.registeredAt).toBe(beforePurchase.players.PLAYER_TWO.registeredAt);
}, { repository: memoryRepository({ PLAYER_TWO: 20 }) }));

it("스페셜 구매·사용·추가 구매가 같은 라운드 제한을 보존하고 정밀 보정은 재접속과 정산을 거친다", () => withApi(async ({ repository, request, start, command, commandBody }) => {
    const { a, b, started } = await start();
    const buy = () => request("shop/purchase", a.cookie, "POST", { productId: "precision", quantity: 1, unitPrice: 10, requestId: randomUUID() });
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
    expect((await request("shop/inventory", a.cookie)).data).toMatchObject({ gold: 10, specialAbilities: { precision: 0 } });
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
    const buy = () => request("shop/purchase", a.cookie, "POST", { productId: "insurance", quantity: 2, unitPrice: 1, requestId: randomUUID() });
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
    expect((await request("shop/inventory", a.cookie)).data).toMatchObject({ gold: 10, specialAbilities: { insurance: 2 } });
    expect(await repository.readGold()).toEqual({ PLAYER_ONE: 10, PLAYER_TWO: 0 });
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

it("설정 API 인증, 이전 칩 수정 차단, 초기화 암호 및 만료 세션", () => withApi(async ({ request, join, command, commandBody, advance }) => {
    const denied = await request("settings");
    expect(denied).toMatchObject({ status: 401, error: { code: "UNAUTHORIZED" } });
    const a = await join("PLAYER_ONE");
    const b = await join("PLAYER_TWO");
    const config = await request("settings", a.cookie);
    expect(config.data).toMatchObject({ initialChips: 1200, canModify: true, roundId: null, players: [{ chips: 1200 }, { chips: 1200 }] });
    const candidate = (amount) => ({ chips: { PLAYER_ONE: amount, PLAYER_TWO: 0 } });
    expect((await request("settings/chips", a.cookie, "PATCH", commandBody(config.data, candidate(5)), "http://another.invalid")).status).toBe(403);
    expect((await request("settings/chips", null, "PATCH", commandBody(config.data, candidate(5)))).status).toBe(401);
    expect(await command("settings/chips", b.cookie, config.data, candidate(1000000000), "PATCH")).toMatchObject({ status: 410, error: { code: "CHIP_MANAGEMENT_REMOVED" } });
    expect(await command("player/refill", a.cookie, config.data)).toMatchObject({ status: 410, error: { code: "CHIP_MANAGEMENT_REMOVED" } });
    expect((await request("settings", a.cookie)).data).toEqual(config.data);
    for (let index = 0; index < 10; index++) {
        expect(await command("settings/reset/statistics", a.cookie, config.data, { password: "wrong" })).toMatchObject({ status: 403, error: { code: "BAD_PASSWORD" } });
    }
    expect(await command("settings/reset/all", a.cookie, config.data, { password: "test-room" })).toMatchObject({ status: 429, error: { code: "RATE_LIMIT" } });
    const reset = await command("settings/reset/all", b.cookie, config.data, { password: "test-room" });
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
    const exchange = { quantity: 1, requestId: randomUUID() };
    repository.commit = async () => { throw new Error("private service failure"); };
    const failed = await request("shop/exchange", a.cookie, "POST", exchange);
    expect(failed).toMatchObject({ status: 503, error: { code: "SERVICE_UNAVAILABLE" } });
    expect(JSON.stringify(failed)).not.toContain("private service failure");
    expect((await request("settings", a.cookie)).data).toEqual(settings);
    repository.commit = commit;
    const saved = await request("shop/exchange", a.cookie, "POST", exchange);
    expect(saved.data.wallet).toMatchObject({ chips: 1300, gold: 4 });
    const reset = commandBody(settings, { password: "test-room" });
    repository.commit = async (...args) => {
        await commit(...args);
        throw new Error("timeout after commit");
    };
    expect((await request("settings/reset/all", a.cookie, "POST", reset)).status).toBe(503);
    repository.commit = commit;
    const retry = await request("settings/reset/all", a.cookie, "POST", reset);
    expect(retry.data.historyGeneration).toBe(1);
    expect(retry.data.players.map(({ chips }) => chips)).toEqual([1300, 1200]);
}, { repository: memoryRepository({ PLAYER_ONE: 5 }) }));

it("골드 잔액은 공개 프로필에 읽기 전용으로 표시하고 수정 경로는 거절한다", () => withApi(async ({ join, request, command }) => {
    const a = await join("PLAYER_ONE");
    expect((await request("auth/profiles")).data).toEqual([
        { id: "PLAYER_ONE", name: "Player 1", gold: 0 }, { id: "PLAYER_TWO", name: "Player 2", gold: 0 }
    ]);
    const settings = (await request("settings", a.cookie)).data;
    const chips = { PLAYER_ONE: 300, PLAYER_TWO: 1200 };
    const invalid = await command("settings/chips", a.cookie, settings, { chips, gold: 100 }, "PATCH");
    expect(invalid).toMatchObject({ status: 410, error: { code: "CHIP_MANAGEMENT_REMOVED" } });
    expect((await command("settings/chips", a.cookie, settings, { chips: { ...chips, gold: 100 } }, "PATCH")).status).toBe(410);
    expect((await command("settings/reset/all", a.cookie, settings, { password: "test-room", goldReward: { amount: 500 } })).status).toBe(400);
    expect((await command("settings/gold", a.cookie, settings, { gold: -20 }, "PATCH")).status).toBe(404);
    expect((await request("settings", a.cookie)).data.players.map(({ chips, gold }) => [chips, gold])).toEqual([[1200, 0], [1200, 0]]);
}));

it("무료 칩은 접속과 무관하게 사용자별 한 시간 단위로 지급하고 나머지 시간과 기존 골드를 보존한다", () => withApi(async ({ repository, request, join, advance }) => {
    const a = await join("PLAYER_ONE");
    expect(a.data.economy).toMatchObject({ nextAccrualAt: 1000 + CHIP_ACCRUAL_INTERVAL, freeChipsReceived: 0 });
    advance(59 * 60_000);
    const before = (await request("shop/inventory", a.cookie)).data;
    expect(before).toMatchObject({ chips: 1200, gold: 23, revision: a.data.revision });
    const b = await join("PLAYER_TWO");
    advance(60_000);
    const sameInterval = await Promise.all(Array.from({ length: 8 }, () => request("shop/inventory", a.cookie)));
    expect(new Set(sameInterval.map(({ data }) => data.revision)).size).toBe(1);
    expect(sameInterval.every(({ data }) => data.economy.freeChipsReceived === 3)).toBe(true);
    expect((await request("shop/inventory", b.cookie)).data).toMatchObject({ chips: 1200, economy: { freeChipsReceived: 0 } });
    advance(95 * 60_000);
    const fractional = (await request("shop/inventory", a.cookie)).data;
    expect(fractional).toMatchObject({ chips: 1206, gold: 23, economy: { nextAccrualAt: 1000 + 3 * CHIP_ACCRUAL_INTERVAL, freeChipsReceived: 6 } });
    const raw = await repository.read();
    advance(-CHIP_ACCRUAL_INTERVAL);
    expect((await request("shop/inventory", a.cookie)).data.economy).toEqual(fractional.economy);
    expect(await repository.read()).toBe(raw);
    advance(25 * CHIP_ACCRUAL_INTERVAL);
    expect((await request("shop/inventory", a.cookie)).data).toMatchObject({ chips: 1278, gold: 23, economy: { freeChipsReceived: 78 } });
}, { repository: memoryRepository({ PLAYER_ONE: 23 }) }));

it("기존 프로필 적립 기준은 최초 한 번 생성하고 로그인과 초기화에도 유지한다", () => withApi(async ({ repository, request, join, advance, command }) => {
    await join("PLAYER_ONE");
    const raw = await repository.read();
    const state = JSON.parse(raw);
    delete state.players.PLAYER_ONE.lastChipAccrualAt;
    state.players.PLAYER_ONE.chips = 8500;
    state.players.PLAYER_ONE.rounds = 150;
    await repository.commit(raw, JSON.stringify(state), []);
    advance(24 * CHIP_ACCRUAL_INTERVAL);
    const b = await join("PLAYER_ONE");
    expect(b.data.players[0]).toMatchObject({ chips: 8500, rounds: 150, gold: 32 });
    expect(b.data.economy).toMatchObject({ freeChipsReceived: 0, nextAccrualAt: 1000 + 25 * CHIP_ACCRUAL_INTERVAL });
    await command("room/settings", b.cookie, b.data, { settings: { ...DEFAULTS, min: 20 } }, "PATCH");
    advance(40 * 60_000);
    await request("room/heartbeat", b.cookie, "POST");
    const lobby = (await request("room", b.cookie)).data;
    const duplicate = { quantity: 3, requestId: randomUUID() };
    const [traded, ended] = await Promise.all([
        request("shop/exchange", b.cookie, "POST", duplicate),
        command("settings/reset/all", b.cookie, lobby, { password: "test-room" })
    ]);
    expect(traded.data.wallet).toMatchObject({ chips: 8800, gold: 29 });
    expect(ended.data.settings).toEqual(DEFAULTS);
    const after = (await request("room", b.cookie)).data;
    expect(after.players[0]).toMatchObject({ chips: 8800, rounds: 0, gold: 29 });
    expect(ended.data.economy).toEqual(b.data.economy);
    expect((await request("shop/exchange", b.cookie, "POST", duplicate)).data).toMatchObject({ receipt: traded.data.receipt, wallet: { chips: 8800, gold: 29, specialAbilities: { precision: 3 } } });
}, { repository: memoryRepository({ PLAYER_ONE: 32 }, { PLAYER_ONE: { specialAbilities: { precision: 3 } } }) }));

it("골드 교환은 프리셋과 경계 수량까지 전체 수량 보너스를 적용하고 클라이언트 계산을 거부한다", () => withApi(async ({ request, join }) => {
    const a = await join("PLAYER_ONE");
    const place = (payload, origin) => request("shop/exchange", a.cookie, "POST", { requestId: randomUUID(), ...payload }, origin);
    expect((await request("shop/exchange", null, "POST", { requestId: randomUUID(), quantity: 1 })).status).toBe(401);
    expect((await place({ quantity: 1 }, "https://invalid.example")).status).toBe(403);
    for (const quantity of [0, -1, 0.1, "10", null, Number.MAX_SAFE_INTEGER]) {
        expect(await place({ quantity })).toMatchObject({ status: 400, error: { code: "INVALID_EXCHANGE" } });
    }
    expect((await place({ quantity: 1, percent: 900, chips: 999999 })).status).toBe(400);
    let gold = 1000;
    let balance = 1200;
    for (const [quantity, chips, percent] of [[1, 100, 0], [5, 500, 0], [9, 900, 0], [10, 1100, 10], [19, 2090, 10], [20, 2300, 15], [49, 5635, 15], [50, 6000, 20], [100, 12000, 20]]) {
        gold -= quantity;
        balance += chips;
        expect(await place({ quantity })).toMatchObject({ status: 200,
            data: { receipt: { quantity, base: quantity * 100, bonus: chips - quantity * 100, percent, chips, gold, balance }, wallet: { chips: balance, gold } } });
    }
    expect(await place({ quantity: gold + 1 })).toMatchObject({ status: 409, error: { code: "INSUFFICIENT_GOLD" } });
    expect((await request("shop/inventory", a.cookie)).data).toMatchObject({ chips: balance, gold });
}, { repository: memoryRepository({ PLAYER_ONE: 1000 }) }));

it("동시 재전송과 응답 유실 시에도 골드 교환과 스페셜 구매는 정확히 한 번씩 반영된다", () => withApi(async ({ repository, request, join }) => {
    const a = await join("PLAYER_ONE");
    const order = { quantity: 10, requestId: randomUUID() };
    const commit = repository.commit;
    repository.commit = async (...args) => {
        const success = await commit(...args);
        if (success && args[4]?.transaction?.receipt.kind === "exchange") throw new Error("response lost");
        return success;
    };
    const [lost, bought] = await Promise.all([
        request("shop/exchange", a.cookie, "POST", order),
        request("shop/purchase", a.cookie, "POST", { productId: "insurance", quantity: 3, unitPrice: 1, requestId: randomUUID() })
    ]);
    expect([lost.status, bought.status]).toEqual([503, 200]);
    repository.commit = commit;
    const [left, right] = await Promise.all(Array.from({ length: 2 }, () => request("shop/exchange", a.cookie, "POST", order)));
    expect(left.data).toEqual(right.data);
    expect(left.data.wallet).toMatchObject({ gold: 7, chips: 2300, specialAbilities: { insurance: 3 } });
    expect((await request("shop/exchange", a.cookie, "POST", { ...order, quantity: 1 })).error.code).toBe("TRANSACTION_CONFLICT");
    expect((await request("shop/rescue", a.cookie, "POST", { requestId: order.requestId })).error.code).toBe("TRANSACTION_CONFLICT");
}, { repository: memoryRepository({ PLAYER_ONE: 20 }) }));

it("파산 구제는 서버 적립을 반영하고 방 설정과 골드에 관계없이 100칩까지 한 번만 채운다", () => withApi(async ({ advance, command, join, request, seed }) => {
    const a = await join("PLAYER_ONE");
    await command("room/settings", a.cookie, a.data, { settings: { ...DEFAULTS, min: 80 } }, "PATCH");
    await seed((state) => { state.players.PLAYER_ONE.chips = 7; });
    advance(CHIP_ACCRUAL_INTERVAL);
    const reject = await request("shop/rescue", a.cookie, "POST", { requestId: randomUUID() });
    expect(reject.error.code).toBe("RESCUE_UNAVAILABLE");
    expect((await request("shop/inventory", a.cookie)).data).toMatchObject({ chips: 10, economy: { freeChipsReceived: 3, rescueEligible: false } });
    await seed((state) => { state.players.PLAYER_ONE.chips = 9; });
    const order = { requestId: randomUUID() };
    const results = await Promise.all(Array.from({ length: 5 }, () => request("shop/rescue", a.cookie, "POST", order)));
    expect(results.every(({ data }) => data.receipt.chips === 91 && data.wallet.chips === 100 && data.wallet.gold === 20)).toBe(true);
    expect((await request("shop/rescue", a.cookie, "POST", { requestId: randomUUID() })).error.code).toBe("RESCUE_UNAVAILABLE");
}, { repository: memoryRepository({ PLAYER_ONE: 20 }) }));

it("정산 전에는 잔액이 모두 베팅에 들어갔어도 구제를 거절하고 교환 칩은 추가 베팅에 쓸 수 있다", () => withApi(async ({ request, start, command, seed }) => {
    const { a, b, started } = await start();
    await seed((state) => { state.players.PLAYER_ONE.chips = 100; });
    const rescue = () => request("shop/rescue", a.cookie, "POST", { requestId: randomUUID() });
    const offer = (await command("game/bet/propose", a.cookie, started.data, { amount: 100 })).data;
    const [accepted, denied] = await Promise.all([command("game/bet/accept", b.cookie, offer), rescue()]);
    expect(accepted.status).toBe(200);
    expect(denied.error.code).toBe("RESCUE_ACTIVE_ROUND");
    expect(accepted.data.players[0].chips).toBe(0);
    const exchange = await request("shop/exchange", a.cookie, "POST", { quantity: 1, requestId: randomUUID() });
    expect(exchange.data.wallet.chips).toBe(100);
    const action = (await request("game/state", a.cookie)).data;
    expect(action.game.round.bets).toEqual({ PLAYER_ONE: 100, PLAYER_TWO: 100 });
    const pending = await command("game/action", a.cookie, action, { action: "bet", amount: 200 });
    expect(pending.status).toBe(200);
    expect((await rescue()).error.code).toBe("RESCUE_ACTIVE_ROUND");
    const called = await command("game/action", b.cookie, pending.data, { action: "call" });
    expect(called.data.game.round.bets).toEqual({ PLAYER_ONE: 200, PLAYER_TWO: 200 });
    const result = await command("game/action", a.cookie, called.data, { action: "fold" });
    expect(result.data.game.round.phase).toBe("ROUND_RESULT");
    expect((await rescue()).data.wallet).toMatchObject({ chips: 100, gold: 0 });
}, { repository: memoryRepository({ PLAYER_ONE: 1 }) }));

it("무료 적립과 베팅·정산·교환은 같은 잔액에서 갱신되고 지불 시각을 잃지 않는다", () => withApi(async ({ request, start, command, advance, seed }) => {
    const { a, b, started } = await start();
    const offer = (await command("game/bet/propose", a.cookie, started.data, { amount: 100 })).data;
    const elapse = async () => {
        advance(CHIP_ACCRUAL_INTERVAL);
        await seed((state, now) => {
            for (const seat of Object.values(state.seats)) seat.seen = now;
        });
    };
    await elapse();
    await Promise.all([command("game/bet/accept", b.cookie, offer), request("shop/inventory", a.cookie)]);
    const deal = (await request("game/state", a.cookie)).data;
    expect(deal.players.map(({ chips }) => chips)).toEqual([1103, 1103]);
    const firstStand = (await command("game/action", a.cookie, deal, { action: "stand" })).data;
    await elapse();
    const [settled, traded] = await Promise.all([
        command("game/action", b.cookie, firstStand, { action: "stand" }),
        request("shop/exchange", b.cookie, "POST", { quantity: 10, requestId: randomUUID() }),
        request("room", a.cookie)
    ]);
    expect([settled.status, traded.status]).toEqual([200, 200]);
    const current = (await request("room", b.cookie)).data;
    expect(current.players.map(({ chips, gold }) => [chips, gold])).toEqual([[1106, 0], [2406, 1]]);
    expect(current.economy).toMatchObject({ freeChipsReceived: 6, nextAccrualAt: 1000 + 3 * CHIP_ACCRUAL_INTERVAL });
}, { repository: memoryRepository({ PLAYER_TWO: 10 }) }));

it.each([0, 3, 7, 9])("파산 구제는 %i칩을 가진 프로필만 100칩까지 채우고 초기 베팅에 반영한다", (previous) => withApi(async ({ request, join, command, seed }) => {
    const a = await join("PLAYER_ONE");
    const b = await join("PLAYER_TWO");
    await seed((state) => { state.players.PLAYER_ONE.chips = previous; });
    const outcome = await request("shop/rescue", a.cookie, "POST", { requestId: randomUUID() });
    expect(outcome.data).toMatchObject({ receipt: { chips: 100 - previous, balance: 100 }, wallet: { chips: 100, gold: 0 } });
    const lobby = (await request("room", b.cookie)).data;
    const ready = (await command("room/ready", a.cookie, lobby, { ready: true })).data;
    const both = (await command("room/ready", b.cookie, ready, { ready: true })).data;
    const started = (await command("room/start", a.cookie, both)).data;
    const offer = (await command("game/bet/propose", a.cookie, started, { amount: 100 })).data;
    expect((await command("game/bet/accept", b.cookie, offer)).data.players.map(({ chips }) => chips)).toEqual([0, 1100]);
}));

it("교환의 상대 프로필 지정, 역교환, 합산 잔액 오버플로는 재화에 영향을 주지 않는다", () => withApi(async ({ repository, request, join, seed }) => {
    const a = await join("PLAYER_ONE");
    await join("PLAYER_TWO");
    const order = { quantity: 1, requestId: randomUUID() };
    expect((await request("shop/exchange", a.cookie, "POST", { ...order, playerId: "PLAYER_TWO" })).status).toBe(400);
    expect((await request("shop/rescue", a.cookie, "POST", { requestId: randomUUID(), playerId: "PLAYER_TWO" })).status).toBe(400);
    expect((await request("shop/exchange/reverse", a.cookie, "POST", order)).status).toBe(404);
    await seed((state) => { state.players.PLAYER_ONE.chips = Number.MAX_SAFE_INTEGER - 99; });
    expect(await request("shop/exchange", a.cookie, "POST", order)).toMatchObject({ status: 400, error: { code: "CHIP_OVERFLOW" } });
    expect(await repository.readGold()).toEqual({ PLAYER_ONE: 10, PLAYER_TWO: 90 });
    expect((await request("shop/inventory", a.cookie)).data.chips).toBe(Number.MAX_SAFE_INTEGER - 99);
}, { repository: memoryRepository({ PLAYER_ONE: 10, PLAYER_TWO: 90 }) }));

it("큰 칩 잔액에서도 안전한 정수 범위에서 지급할 수 있는 베팅만 허용한다", () => withApi(async ({ request, start, command, seed }) => {
    const { a, b, started } = await start();
    await seed((state) => { state.players.PLAYER_ONE.chips = Number.MAX_SAFE_INTEGER - 70; });
    expect((await request("game/state", a.cookie)).data.game.betting.max).toBe(10);
    expect((await command("game/bet/propose", a.cookie, started.data, { amount: 20 })).error.code).toBe("INSUFFICIENT_CHIPS");
    const offer = (await command("game/bet/propose", a.cookie, started.data, { amount: 10 })).data;
    const dealt = (await command("game/bet/accept", b.cookie, offer)).data;
    const stood = (await command("game/action", a.cookie, dealt, { action: "stand" })).data;
    const settled = (await command("game/action", b.cookie, stood, { action: "stand" })).data;
    expect(settled.players[0]).toMatchObject({ chips: Number.MAX_SAFE_INTEGER - 60, gold: 1 });
}, { deckFactory: () => ["K", "8", "Q", "9"].map((rank) => ({ rank, suit: "♠" })).reverse() }));

it("같은 적립 구간에 전체 초기화와 교환이 들어와도 한 번의 적립과 영수증만 기록한다", () => withApi(async ({ request, join, command, advance, seed }) => {
    const a = await join("PLAYER_ONE");
    advance(CHIP_ACCRUAL_INTERVAL);
    await seed((state, now) => { state.seats.PLAYER_ONE.seen = now; });
    const order = { quantity: 10, requestId: randomUUID() };
    const [reset, exchanged] = await Promise.all([
        command("settings/reset/all", a.cookie, a.data, { password: "test-room" }),
        request("shop/exchange", a.cookie, "POST", order),
        request("shop/inventory", a.cookie)
    ]);
    expect(reset.status).toBe(200);
    expect(exchanged.status).toBe(200);
    const stored = (await request("shop/exchange", a.cookie, "POST", order)).data;
    expect(stored).toMatchObject({ receipt: exchanged.data.receipt, wallet: { chips: 2303, gold: 8, economy: { freeChipsReceived: 3, nextAccrualAt: 1000 + 2 * CHIP_ACCRUAL_INTERVAL } } });
}, { repository: memoryRepository({ PLAYER_ONE: 18 }) }));

it("적립 조회와 구제가 겹치면 먼저 지급된 무료 칩을 기준으로 한 번만 구제한다", () => withApi(async ({ request, join, seed, advance }) => {
    const a = await join("PLAYER_ONE");
    await seed((state) => { state.players.PLAYER_ONE.chips = 3; });
    advance(CHIP_ACCRUAL_INTERVAL);
    const order = { requestId: randomUUID() };
    expect((await request("shop/rescue", a.cookie, "POST", { ...order, observedAt: Date.now() })).status).toBe(400);
    const [first, replay] = await Promise.all([
        request("shop/rescue", a.cookie, "POST", order), request("shop/rescue", a.cookie, "POST", order), request("shop/inventory", a.cookie)
    ]);
    expect(first.data).toEqual(replay.data);
    expect(first.data).toMatchObject({ receipt: { chips: 94, balance: 100 }, wallet: { gold: 0, chips: 100, economy: { freeChipsReceived: 3 } } });
}));

it("게임 종료와 안전 발동 정산이 경합해도 반환 여부, 칩, 골드, 전적이 서로 일치한다", () => withApi(async ({ request, start, command, commandBody }) => {
    const { a, b, started } = await start();
    const gameId = started.data.game.id;
    const offer = (await command("game/bet/propose", a.cookie, started.data, { amount: 100 })).data;
    const dealt = (await command("game/bet/accept", b.cookie, offer)).data;
    const hit = (await command("game/action", a.cookie, dealt, { action: "hit" })).data;
    const target = hit.game.round.hands.PLAYER_ONE[0].cards.at(-1).id;
    const stood = (await command("game/action", a.cookie, hit, { action: "stand" })).data;
    const reserved = (await command("game/ability/use", b.cookie, stood, { gameId, specialId: "nullify", otherCardId: target })).data;
    const stand = commandBody(reserved, { action: "stand" });
    await Promise.all([request("game/action", b.cookie, "POST", stand), command("game/end", a.cookie, reserved, { gameId })]);
    const wallet = (await request("shop/inventory", b.cookie)).data;
    const final = (await request("room", b.cookie)).data;
    expect(final.game).toBeNull();
    const rows = (await request("statistics/history", b.cookie)).data.rows;
    if (rows.length) {
        expect(rows).toHaveLength(2);
        expect(rows[0].safeEffects[0].status).toBe("returned");
        expect(wallet).toMatchObject({ chips: 1300, gold: 1, specialAbilities: { nullify: 1 } });
    } else {
        expect(wallet).toMatchObject({ chips: 1200, gold: 0, specialAbilities: { nullify: 0 } });
    }
}, {
    deckFactory: () => ["K", "8", "Q", "9", "4"].map((rank) => ({ rank, suit: "♠" })).reverse(),
    repository: memoryRepository({}, { PLAYER_TWO: { specialAbilities: { nullify: 1 } } })
}));

it("복원한 버전 6 게임은 후보를 버리고 무효화를 즉시 적용하며 다음 라운드도 같은 규칙이다", () => withApi(async ({ repository, request, seed, start, command }) => {
    const { a, b, started } = await start();
    await seed((state) => {
        state.schema = 6;
        state.game.round.rulesVersion = 6;
    });
    const restored = (await request("game/state", a.cookie)).data;
    expect(restored.game.round.rulesVersion).toBe(6);
    const offer = (await command("game/bet/propose", a.cookie, restored, { amount: 100 })).data;
    const dealt = (await command("game/bet/accept", b.cookie, offer)).data;
    expect(dealt.game.round.rulesVersion).toBe(6);
    const own = (await request("game/state", a.cookie)).data;
    const choosing = (await command("game/ability/use", a.cookie, own, { gameId: started.data.game.id, abilityId: own.game.abilities.items[0].id })).data;
    const [keep, discard] = choosing.game.abilities.choice.options;
    const chosen = (await command("game/ability/choose", a.cookie, choosing, { gameId: started.data.game.id, cardId: keep.id })).data;
    expect(chosen.game.round.hands.PLAYER_TWO[0].cards).toHaveLength(2);
    expect(JSON.parse(await repository.read()).game.round.discard[0].id).toBe(discard.id);
    const stood = (await command("game/action", a.cookie, chosen, { action: "stand" })).data;
    const nullified = (await command("game/ability/use", b.cookie, stood, { gameId: started.data.game.id, specialId: "nullify", otherCardId: keep.id })).data;
    expect(nullified.game.abilities).not.toHaveProperty("pending");
    expect(nullified.game.round.hands.PLAYER_ONE[0].cards.at(-1)).toMatchObject({ id: keep.id, points: 0, nullified: true });
    const settled = (await command("game/action", b.cookie, nullified, { action: "stand" })).data;
    const agreed = (await command("game/next", a.cookie, settled)).data;
    expect((await command("game/next", b.cookie, agreed)).data.game.round.rulesVersion).toBe(6);
}, {
    repository: memoryRepository({ PLAYER_TWO: 8 }, { PLAYER_TWO: { specialAbilities: { nullify: 1 } } }),
    randomAbility: () => 2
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
    expect(opponent.game.round.hands[b.data.id][0].cards.at(-1)).toEqual(options[1]);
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
