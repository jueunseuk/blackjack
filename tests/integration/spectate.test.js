import { randomUUID } from "node:crypto";
import { expect, it } from "vitest";

import { withApi } from "../fixtures/http.js";
import { memoryRepository } from "../fixtures/memory.js";
import { achievementFixture } from "../fixtures/achievements.js";
import { seedLegacyChoice } from "../fixtures/legacy.js";

const authorize = (request, password = "test-room") => request("spectate/auth", null, "POST", { password });
const stateFor = (request, cookie, cursor) => request(`spectate/state${cursor ? `?cursor=${cursor}` : ""}`, cookie);
const ids = ["PLAYER_ONE", "PLAYER_TWO"];
const dealtGame = async (context) => {
    const { a, b, started } = await context.start();
    const offer = await context.command("game/bet/propose", a.cookie, started.data, { amount: 100 });
    const dealt = await context.command("game/bet/accept", b.cookie, offer.data);
    return { a, b, room: dealt.data };
};

it("별도 HttpOnly 인증과 만료·로그아웃이 플레이어 세션과 분리되고 관전은 읽기만 한다", () => withApi(async (context) => {
    const { request, advance, repository } = context;
    expect((await stateFor(request)).status).toBe(401);
    expect((await authorize(request, "bad")).error.code).toBe("BAD_PASSWORD");
    expect((await request("spectate/auth", null, "POST", { password: "test-room" }, "https://elsewhere.example")).status).toBe(403);
    const { a, room } = await dealtGame(context);
    expect((await stateFor(request, a.cookie)).status).toBe(401);
    const spectator = (await authorize(request)).cookie;
    expect(spectator).toMatch(/^blackjack_spectator=/);
    const before = await repository.read();
    const two = await authorize(request);
    expect((await stateFor(request, two.cookie)).data.game.id).toBe(room.game.id);
    expect((await stateFor(request, spectator)).status).toBe(200);
    for (const endpoint of ["room", "game/state", "shop/inventory", "achievements", "statistics/history"]) expect((await request(endpoint, spectator)).status).toBe(401);
    for (const endpoint of ["game/end", "game/action", "game/ability/use", "game/ability/choose", "room/start", "player/refill", "shop/purchase", "achievements/claim-all"]) {
        expect((await request(endpoint, spectator, "POST", {})).status).toBe(401);
    }
    const logout = await request("spectate/logout", `${a.cookie}; ${spectator}`, "POST", {});
    expect(logout.cookie).toBe("blackjack_spectator=");
    expect(await repository.read()).toBe(before);
    expect((await request("auth/session", `${a.cookie}; ${logout.cookie}`)).status).toBe(200);
    advance(32_000);
    const expiredPresence = await stateFor(request, spectator);
    expect(expiredPresence.data.players.every(({ connected }) => !connected)).toBe(true);
    expect((await repository.read()).includes(room.game.id)).toBe(true);
    advance(24 * 60 * 60_000);
    expect((await stateFor(request, spectator)).status).toBe(401);
}));

it("두 플레이어의 비공개 카드·Choice·잠정 점수와 내부 이벤트 변경은 관전 DTO에서 구별할 수 없다", () => withApi(async (context) => {
    const { request, seed, repository } = context;
    const { a, room } = await dealtGame(context);
    const spectator = (await authorize(request)).cookie;
    const read = async () => (await stateFor(request, spectator)).data;
    const snapshot = await read();
    for (const id of ids) {
        const [{ cards, ...hand }] = snapshot.game.round.hands[id];
        expect(hand).toEqual({ stood: false });
        expect(cards).toHaveLength(2);
        expect(cards.every((card) => card.isHidden && Object.keys(card).length === 2)).toBe(true);
    }
    const raw = JSON.parse(await repository.read());
    for (const id of ids) for (const card of raw.game.round.hands[id][0].cards) {
        expect(JSON.stringify(snapshot)).not.toContain(card.id);
    }
    await seed((state) => {
        const { round } = state.game;
        for (const id of ids) {
            round.hands[id][0].cards[0].rank = "A";
            round.hands[id][0].cards[0].suit = "♥";
            round.hands[id][0].precision = 3;
            round.hands[id][0].bust = true;
        }
        round.cardStyles.PLAYER_ONE.HEART = "PUPPY";
        round.deck = [{ id: "private-next-card", rank: "K", suit: "♣" }];
        round.events.push({ sequence: 900, type: "PRIVATE_CANDIDATE", playerId: ids[0], card: round.deck[0] });
    });
    expect(await read()).toEqual(snapshot);
    await seed((state) => {
        seedLegacyChoice(state);
        state.game.round.deck[0].id = randomUUID();
        state.game.round.deck.push({ id: randomUUID(), rank: "-1", suit: "♠" });
    });
    const { data: player } = await request("room", a.cookie);
    const ability = player.game.abilities.items.find(({ type }) => type === "choice");
    expect(ability).toBeDefined();
    const choice = await context.command("game/ability/use", a.cookie, room, { gameId: room.game.id, abilityId: ability.id });
    expect(choice.status, JSON.stringify(choice.error)).toBe(200);
    expect(choice.data.game.abilities.choice.options).toHaveLength(2);
    const pending = await read();
    expect(pending.game.round.choosing).toBe(ids[0]);
    for (const card of choice.data.game.abilities.choice.options) expect(JSON.stringify(pending)).not.toContain(card.id);
    expect(pending.recent.find(({ type }) => type === "ABILITY_USED")).toMatchObject({ ability: "choice", playerId: ids[0] });
    const picked = await context.command("game/ability/choose", a.cookie, choice.data,
        { gameId: room.game.id, cardId: choice.data.game.abilities.choice.options[0].id });
    expect(picked.status).toBe(200);
    const result = (await stateFor(request, spectator, pending.cursor)).data;
    expect(result.events.find((event) => event.type === "CHOICE_SELECTED").changed).toHaveLength(2);
    expect(result.game.round.hands[ids[1]][0].cards.at(-1).isHidden).toBeUndefined();
    expect(result.events.map(({ sequence }) => sequence)).toEqual(result.events.map((_, i) => pending.sequence + i + 1));
}));

it("같은 라운드를 한 번 정산하고 커서 재시도·초과·취소·게임 전환을 복구한다", () => withApi(async (context) => {
    const { request, command, commandBody } = context;
    const { a, b, room } = await dealtGame(context);
    const cookie = (await authorize(request)).cookie;
    const first = (await stateFor(request, cookie)).data;
    const hit = await command("game/action", a.cookie, room, { action: "hit" });
    const bet = await command("game/action", a.cookie, hit.data, { action: "bet", amount: 150 });
    const folded = commandBody(bet.data, { action: "fold" });
    const [settled, duplicate] = await Promise.all([request("game/action", b.cookie, "POST", folded),
        request("game/action", b.cookie, "POST", folded)]);
    expect([settled.status, duplicate.status]).toEqual([200, 200]);
    const result = (await stateFor(request, cookie, first.cursor)).data;
    expect(result.events.filter(({ type }) => type === "ROUND_SETTLED")).toHaveLength(1);
    expect(result.events.map(({ type }) => type)).toEqual(expect.arrayContaining(["CARD_DRAWN", "WAGER_OFFERED", "WAGER_REFUNDED", "ROUND_FOLDED", "CARD_REVEALED", "ACHIEVEMENTS"]));
    expect(result.game.round.hands[ids[0]][0].cards[0].id).toBe(first.game.round.hands[ids[0]][0].cards[0].id);
    expect(result.game.round.result[ids[0]]).toMatchObject({ net: 95, paid: 195, gold: 1, winningProfit: 100, settlementFee: 5 });
    expect(result.game.score).toMatchObject({ rounds: 1, draws: 0, wins: { [ids[0]]: 1 }, net: { [ids[1]]: -100 } });
    expect((await stateFor(request, cookie, result.cursor)).data.events).toEqual([]);
    expect((await stateFor(request, cookie, result.cursor.replace(/\.\d+$/, ".999999"))).data).toMatchObject({ reset: true, events: [] });
    const nextA = await command("game/next", a.cookie, settled.data);
    const nextB = await command("game/next", b.cookie, nextA.data);
    const end = await command("game/end", a.cookie, nextB.data, { gameId: room.game.id });
    expect(end.status).toBe(200);
    const ended = (await stateFor(request, cookie, result.cursor)).data;
    expect(ended).toMatchObject({ game: null, ended: { cancelled: true, score: result.game.score } });
    expect(ended.events.map(({ type }) => type)).toEqual(expect.arrayContaining(["ROUND_CANCELLED", "GAME_ENDED"]));
    const readyA = await command("room/ready", a.cookie, end.data, { ready: true });
    const readyB = await command("room/ready", b.cookie, readyA.data, { ready: true });
    const next = await command("room/start", a.cookie, readyB.data);
    const newGame = (await stateFor(request, cookie, ended.cursor)).data;
    expect(newGame.game.id).toBe(next.data.game.id);
    expect(newGame.game.score.rounds).toBe(0);
}, { repository: memoryRepository(), achievementDefinitions: [achievementFixture({ id: "TEST_ROUND", name: "첫 정산" })] }));

it("정산 전 안전 발동은 공개 대상으로만 식별하고 결과는 정산과 함께 표시한다", () => withApi(async (context) => {
    const { request, command } = context;
    const { a, b, room } = await dealtGame(context);
    const spectator = (await authorize(request)).cookie;
    const hit = await command("game/action", a.cookie, room, { action: "hit" });
    const stood = await command("game/action", a.cookie, hit.data, { action: "stand" });
    const target = stood.data.game.round.hands[ids[0]][0].cards.at(-1);
    const reserved = await command("game/ability/use", b.cookie, stood.data,
        { gameId: room.game.id, specialId: "nullify", otherCardId: target.id });
    expect(reserved.status).toBe(200);
    const pending = (await stateFor(request, spectator)).data;
    const cardId = pending.game.round.hands[ids[0]][0].cards.at(-1).id;
    expect(pending.game.round.pending).toEqual([{ cardId, type: "nullify", playerId: ids[1], targetId: ids[0] }]);
    expect(pending.game.round).not.toHaveProperty("result");
    expect(pending.recent.some((event) => event.type === "SAFE_EFFECT")).toBe(false);
    const finished = await command("game/action", b.cookie, reserved.data, { action: "stand" });
    expect(finished.status).toBe(200);
    const final = (await stateFor(request, spectator, pending.cursor)).data;
    expect(final.events.find(({ type }) => type === "SAFE_EFFECT")).toMatchObject({ effect: {
        type: "nullify", cardId, status: "returned"
    } });
    expect(final.game.round.pending).toEqual([]);
    expect(final.game.round.result[ids[1]].outcomes).toEqual(["WIN"]);
}, { repository: memoryRepository({}, { PLAYER_TWO: { specialAbilities: { nullify: 1 } } }) }));
