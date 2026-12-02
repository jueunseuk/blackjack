import { randomUUID } from "node:crypto";
import { expect, it } from "vitest";

import { DEFAULTS, IDS } from "../../server/game/engine.js";
import { createRoom, OFFLINE, RECONNECT } from "../../server/services/room.js";
import { memoryRepository } from "../fixtures/memory.js";

const setup = (initialChips = 100) => {
    let time = 1000;
    const deckFactory = () => ["8", "10", "10", "8", "8", "7", "K", "5", "3"].map((rank, index) => ({ id: index, rank, suit: "♠" })).reverse();
    const repository = memoryRepository();
    const room = createRoom({ repository, names: {}, initialChips, clock: () => time, deckFactory });
    const [a, b] = IDS.map((id) => ({ id, sid: randomUUID() }));
    const command = (actor, action, state, data, requestId = randomUUID()) => room.command(actor, action, { requestId, expectedVersion: state.version, roundId: state.game?.round.id ?? null, ...data });
    const start = async () => {
        await room.join(a);
        const joined = await room.join(b);
        await Promise.all([command(a, "ready", joined, { ready: true }), command(b, "ready", joined, { ready: true })]);
        return command(a, "start", await room.read(a));
    };
    return { room, a, b, command, start, repository, advance: (ms) => { time += ms; } };
};

it("동시 베팅, 숨은 카드, 잘못된 턴, 정산 재시도와 전적", async () => {
    const { room, a, b, command, start } = setup();
    const started = await start();
    await Promise.all([command(a, "confirm", started, { amount: 100 }), command(b, "confirm", started, { amount: 100 })]);
    const dealt = await room.read(a);
    expect(dealt.game.round.dealer).toHaveLength(1);
    expect(dealt.game.round.dealerHidden).toBe(true);
    expect(JSON.stringify(dealt)).not.toContain('"deck"');
    await expect(command(b, "action", dealt, { action: "stand" })).rejects.toMatchObject({ code: "INVALID_ACTION" });
    const next = await command(a, "action", dealt, { action: "stand" });
    const requestId = randomUUID();
    const [first, retry] = await Promise.all([command(b, "action", next, { action: "stand" }, requestId), command(b, "action", next, { action: "stand" }, requestId)]);
    expect(first).toEqual(retry);
    expect(first.players.map(({ chips, wins }) => [chips, wins])).toEqual([[0, 0], [200, 1]]);
    expect((await room.history(a, 0)).rows).toHaveLength(2);
    const lobby = await command(a, "lobby", first);
    const refilled = await command(a, "refill", lobby);
    expect(refilled.players[0]).toMatchObject({ chips: 100, losses: 1, profit: -100, refills: 1, refillChips: 100 });
});

it("복귀 시 기존 카드 진행을 유지하고 만료 시 추가 베팅까지 한 번만 반환", async () => {
    const { room, a, b, command, start, advance } = setup(1000);
    const started = await start();
    await command(a, "confirm", started, { amount: 100 });
    const dealt = await command(b, "confirm", started, { amount: 100 });
    const split = await command(a, "action", dealt, { action: "split" });
    const doubled = await command(a, "action", split, { action: "double" });
    advance(OFFLINE);
    const paused = await room.read(b, true);
    expect(paused.game.paused).toBe(true);
    expect(paused.game.actions).toEqual([]);
    expect((await room.read(a, true)).game.round).toEqual(doubled.game.round);
    advance(OFFLINE + RECONNECT);
    const cancelled = await room.read(b, true);
    expect(cancelled.game).toBeNull();
    expect(cancelled.players.map(({ chips, rounds }) => [chips, rounds])).toEqual([[1000, 0], [1000, 0]]);
    expect((await room.read(b, true)).players).toEqual(cancelled.players);
});

it("중복 접속 거부, 방장 권한, 설정 저장과 준비 초기화", async () => {
    const { room, a, b, command } = setup();
    await room.join(a);
    const joined = await room.join(b);
    await expect(room.join({ ...a, sid: randomUUID() })).rejects.toMatchObject({ code: "PROFILE_BUSY" });
    await expect(command(b, "settings", joined, { settings: DEFAULTS })).rejects.toMatchObject({ code: "FORBIDDEN" });
    const ready = await command(a, "ready", joined, { ready: true });
    const modified = await command(a, "settings", ready, { settings: { ...DEFAULTS, decks: 1 } });
    expect(modified.settings.decks).toBe(1);
    expect(modified.players.some(({ ready }) => ready)).toBe(false);
    expect((await command(a, "leave", modified)).host).toBe(b.id);
});
