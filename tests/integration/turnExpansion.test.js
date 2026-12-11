import { randomUUID } from "node:crypto";
import { expect, it } from "vitest";

import { withApi } from "../fixtures/http.js";
import { memoryRepository } from "../fixtures/memory.js";

const [one, two] = ["PLAYER_ONE", "PLAYER_TWO"];
const deck = () => ["K", "8", "9", "7", "8", "4", "-2", "6", "3", "K"].map((rank) => ({ rank, suit: "♥" })).reverse();
const round = async (context) => {
    const { start, command } = context;
    const { a, b, started } = await start();
    const offer = await command("game/bet/propose", a.cookie, started.data, { amount: 100 });
    const active = await command("game/bet/accept", b.cookie, offer.data);
    return { a, b, view: active.data, gameId: active.data.game.id };
};

it("재배치를 같은 후보로 복구하고 순열 확정 경합과 패스 재전송을 단일 CAS로 적용한다", () => withApi(async (context) => {
    const { command, commandBody, request, join, repository } = context;
    const { a, b, view, gameId } = await round(context);
    const spectator = (await request("spectate/auth", null, "POST", { password: "test-room" })).cookie;
    expect((await request("shop/purchase", a.cookie, "POST", { productId: "reorder", quantity: 1, unitPrice: 2, requestId: randomUUID() })).status).toBe(200);
    const body = commandBody(view, { gameId, specialId: "reorder" });
    const use = (cookie) => request("game/ability/use", cookie, "POST", body);
    const [first, retry] = await Promise.all([use(a.cookie), use(a.cookie)]);
    expect(first.status).toBe(200);
    expect(retry.data).toEqual(first.data);
    const pending = first.data;
    const options = pending.game.abilities.choice.options;
    const ids = options.map(({ id }) => id);
    expect(new Set(ids).size).toBe(3);
    expect(options.map(({ rank }) => rank)).toEqual(["8", "4", "-2"]);
    expect(pending.game.round.deckRemaining).toBe(view.game.round.deckRemaining);
    expect(pending.specialAbilities.reorder).toBe(0);
    expect((await command("game/action", a.cookie, pending, { action: "pass" })).error.code).toBe("INVALID_ACTION");
    const checkPrivate = async () => {
        const spectatorState = await request("spectate/state", spectator);
        const opponent = await request("game/state", b.cookie);
        expect(opponent.data.game.abilities.choice).toEqual({ playerId: one, ability: "reorder" });
        expect(spectatorState.data.game.round).toMatchObject({ choosingAbility: "reorder" });
        for (const { data } of [spectatorState, opponent]) {
            expect(JSON.stringify(data)).not.toContain('"options"');
            for (const key of ids) expect(JSON.stringify(data)).not.toContain(key);
        }
    };
    await checkPrivate();
    expect((await command("auth/logout", a.cookie, pending)).status).toBe(200);
    const restored = await join(one);
    expect(restored.data.game.abilities.choice.options).toEqual(options);
    expect((await request("game/state", restored.cookie)).data.game.abilities.choice.options).toEqual(options);
    await checkPrivate();
    const choose = (cookie, cardIds) => command("game/ability/choose", cookie, restored.data, { gameId, cardIds });
    expect((await choose(spectator, ids)).status).toBe(401);
    expect((await choose(b.cookie, ids)).error.code).toBe("INVALID_ABILITY");
    expect((await choose(restored.cookie, [ids[0], ids[0], ids[2]])).error.code).toBe("INVALID_ABILITY");
    expect((await choose(restored.cookie, [ids[0], ids[1], randomUUID()])).error.code).toBe("INVALID_ABILITY");
    const desired = commandBody(restored.data, { gameId, cardIds: [...ids].reverse() });
    const save = () => request("game/ability/choose", restored.cookie, "POST", desired);
    const [saved, competitor] = await Promise.all([save(), choose(restored.cookie, [ids[1], ids[0], ids[2]])]);
    expect([saved, competitor].filter(({ status }) => status === 200)).toHaveLength(1);
    const winner = saved.status === 200 ? saved : competitor;
    if (saved.status === 200) expect((await save()).data).toEqual(saved.data);
    const state = JSON.parse(await repository.read());
    const top = state.game.round.deck.at(-1);
    expect(winner.data.game.abilities.choice).toBeNull();
    expect(state.game.round.events.filter(({ type }) => type === "DECK_REORDERED")).toHaveLength(1);
    const pass = commandBody(winner.data, { action: "pass" });
    const passTo = () => request("game/action", restored.cookie, "POST", pass);
    const passed = await Promise.all([passTo(), passTo()]);
    expect(passed[0].data).toEqual(passed[1].data);
    expect(passed[0].data.game.round).toMatchObject({ passStreak: 1, turn: { id: two } });
    const drawn = await command("game/action", b.cookie, passed[0].data, { action: "hit" });
    expect(drawn.data.game.round.hands[two][0].cards.at(-1).id).toBe(top.id);
    expect(drawn.data.game.round.passStreak).toBe(0);
    const stood = await command("game/action", b.cookie, drawn.data, { action: "stand" });
    expect((await command("game/action", restored.cookie, stood.data, { action: "stand" })).status).toBe(200);
    const metrics = JSON.parse(await repository.read()).achievements.live.players[one];
    expect(metrics).toMatchObject({ "special.used.reorder": 1, "special.activated.reorder": 1, "cards.gained": 2, "shop.specialQuantity.reorder": 1 });
}, { deckFactory: deck, repository: memoryRepository({ [one]: 4 }) }));

it("융합과 안전장치의 확정 및 관전 데이터는 비공개 카드와 폐기 카드를 분리한다", () => withApi(async (context) => {
    const { command, commandBody, request, repository } = context;
    const { a, b, view, gameId } = await round(context);
    const spectator = (await request("spectate/auth", null, "POST", { password: "test-room" })).cookie;
    const play = (cookie, prior, action) => command("game/action", cookie, prior, { action });
    const first = (await play(a.cookie, view, "hit")).data;
    const second = (await play(a.cookie, first, "hit")).data;
    const cards = second.game.round.hands[one][0].cards.slice(2);
    const input = commandBody(second, { gameId, specialId: "fusion", cardIds: cards.map(({ id }) => id) });
    const fusion = () => request("game/ability/use", a.cookie, "POST", input);
    const fused = await Promise.all([fusion(), fusion()]);
    expect(fused[0].status).toBe(200);
    expect(fused[1].data).toEqual(fused[0].data);
    expect(fused[0].data.game.round.hands[one][0].cards.at(-1)).toEqual({ id: expect.any(String), fusionValue: 6 });
    let state = (await play(a.cookie, fused[0].data, "pass")).data;
    state = (await play(b.cookie, state, "hit")).data;
    state = (await play(b.cookie, state, "hit")).data;
    expect(state.game.round.hands[two][0].cards.at(-1)).toMatchObject({ rank: "6" });
    const before = (await command("game/ability/use", b.cookie, state, { specialId: "failSafe", gameId })).data;
    const guarded = (await play(b.cookie, before, "hit")).data;
    const hidden = guarded.game.round.events.at(-1);
    expect(hidden).toMatchObject({ type: "HIT_GUARDED", card: { rank: "K", suit: "♥" }, attempted: 29 });
    const observer = (await request("spectate/state", spectator)).data;
    const other = (await request("game/state", a.cookie)).data;
    for (const e of [observer.recent.at(-1), other.game.round.events.at(-1)]) {
        expect(e).toMatchObject({ type: "HIT_GUARDED" });
        expect(e).not.toHaveProperty("card");
        expect(e).not.toHaveProperty("attempted");
    }
    expect(observer.game.round.hands[one][0].cards.at(-1)).toEqual({ id: expect.any(String), fusionValue: 6 });
    const stood = (await play(b.cookie, guarded, "stand")).data;
    const result = await play(a.cookie, stood, "stand");
    expect(result.status).toBe(200);
    const raw = JSON.parse(await repository.read());
    expect(raw.game.round.discard.filter(({ id }) => id === hidden.card.id)).toHaveLength(1);
    const metrics = raw.achievements.live.players;
    expect(metrics[one]).toMatchObject({ "cards.gained": 4, "special.created.fusion": 1, "special.discarded.fusion": 2 });
    expect(metrics[two]).toMatchObject({ "cards.hits": 3, "cards.gained": 4, "special.discarded.failSafe": 1 });
}, { deckFactory: () => deck().filter((_, position) => position !== 1), repository: memoryRepository({}, {
    [one]: { specialAbilities: { fusion: 1 } }, [two]: { specialAbilities: { failSafe: 1 } }
}) }));

it("골드 6배 지급은 정산 재시도에도 한 번이며 기존 구제 영수증은 원래 지급량을 반환한다", () => withApi(async (context) => {
    const { request, command, commandBody, repository } = context;
    const { a, b, view, gameId } = await round(context);
    const first = (await command("game/ability/use", a.cookie, view, { gameId, specialId: "goldenGrace" })).data;
    const golden = first.game.abilities.items.find(({ type }) => type === "goldenBlessing");
    const multiplied = (await command("game/ability/use", a.cookie, first, { gameId, abilityId: golden.id })).data;
    expect(multiplied.game.round.goldMultipliers).toEqual({ [one]: 6, [two]: 2 });
    const stood = (await command("game/action", a.cookie, multiplied, { action: "stand" })).data;
    const close = commandBody(stood, { action: "stand" });
    const settled = await Promise.all([request("game/action", b.cookie, "POST", close), request("game/action", b.cookie, "POST", close)]);
    expect(settled.map(({ data }) => data.game.round.goldReward.amount)).toEqual([6, 6]);
    expect(await repository.readGold()).toEqual({ [one]: 6, [two]: 0 });
    const before = await repository.read();
    const receipt = { kind: "rescue", requestId: randomUUID(), chips: 97, balance: 100, time: 1000, metricVersion: 2 };
    expect(await repository.commit(before, before, [], undefined, { transaction: { id: one, receipt } })).toBe(true);
    const replay = await request("shop/rescue", a.cookie, "POST", { requestId: receipt.requestId });
    expect(replay.data.receipt).toEqual(receipt);
    const state = JSON.parse(await repository.read());
    expect(state.achievements.live.players[one]).toMatchObject({ "wallet.goldEarned": 6, "special.activated.goldenGrace": 1 });
}, { deckFactory: deck, randomAbility: () => 5, repository: memoryRepository({}, { [one]: { specialAbilities: { goldenGrace: 1 } } }) }));

it("재배치 대기 중 게임을 종료해도 칩만 환급하고 보관함 차감을 유지한다", () => withApi(async (context) => {
    const { command, repository } = context;
    const { a, view, gameId } = await round(context);
    const { data } = await command("game/ability/use", a.cookie, view, { gameId, specialId: "reorder" });
    const ended = await command("game/end", a.cookie, data, { gameId });
    expect(ended.data.game).toBeNull();
    expect(ended.data.players.map(({ chips }) => chips)).toEqual([1200, 1200]);
    expect(ended.data.specialAbilities.reorder).toBe(0);
    const state = JSON.parse(await repository.read());
    expect(state.lastGame).not.toHaveProperty("choice");
    expect(state.achievements.live.players[one]).not.toHaveProperty(["special.activated.reorder"]);
}, { deckFactory: deck, repository: memoryRepository({}, { [one]: { specialAbilities: { reorder: 1 } } }) }));
