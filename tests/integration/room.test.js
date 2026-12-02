import { randomUUID } from "node:crypto";
import { expect, it } from "vitest";

import { DEFAULTS, IDS } from "../../server/game/engine.js";
import { createRoom, OFFLINE, RECONNECT } from "../../server/services/room.js";
import { memoryRepository } from "../fixtures/memory.js";

const setup = (initialChips = 100, ranks = ["8", "10", "10", "8", "8", "7", "K", "5", "3"]) => {
    let time = 1000;
    const deckFactory = () => ranks.map((rank, index) => ({ id: index, rank, suit: "♠" })).reverse();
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
    const events = dealt.game.round.events;
    expect(events.filter(({ type }) => type === "BET_CONFIRMED")).toHaveLength(2);
    expect(events.filter(({ type }) => type === "CARD_DEALT").map(({ card, playerId, hidden }) => [card?.id, playerId, hidden])).toEqual([
        [0, a.id, undefined], [1, b.id, undefined], [2, undefined, undefined], [3, a.id, undefined], [4, b.id, undefined], [undefined, undefined, true]
    ]);
    expect(events.find(({ hidden }) => hidden)).toEqual({ type: "CARD_DEALT", sequence: 11, at: 1000, hidden: true });
    await expect(command(b, "action", dealt, { action: "stand" })).rejects.toMatchObject({ code: "INVALID_ACTION" });
    const next = await command(a, "action", dealt, { action: "stand" });
    const requestId = randomUUID();
    const [first, retry] = await Promise.all([command(b, "action", next, { action: "stand" }, requestId), command(b, "action", next, { action: "stand" }, requestId)]);
    expect(first).toEqual(retry);
    expect(first.game.round.events.filter(({ type }) => type === "ROUND_SETTLED")).toHaveLength(1);
    expect(first.game.round.events.find(({ type }) => type === "DEALER_CARD_REVEALED")).toMatchObject({ card: { id: 5, rank: "7" }, score: 17 });
    expect(first.players.map(({ chips, wins }) => [chips, wins])).toEqual([[0, 0], [200, 1]]);
    expect((await room.history(a, 0)).rows).toHaveLength(2);
    const lobby = await command(a, "lobby", first);
    const refilled = await command(a, "refill", lobby);
    expect(refilled.players[0]).toMatchObject({ chips: 100, losses: 1, profit: -100, refills: 1, refillChips: 100 });
});

it("스플릿, 더블 다운, 연속 딜러 카드를 실제 서버 순서와 잔액으로 기록", async () => {
    const { room, a, b, command, start } = setup(1000, ["8", "10", "6", "8", "7", "6", "K", "3", "3", "K", "2", "5"]);
    const started = await start();
    await command(a, "confirm", started, { amount: 100 });
    let snapshot = await command(b, "confirm", started, { amount: 100 });
    const turnSequence = snapshot.game.round.events.at(-1).sequence;
    expect(snapshot.game.round.events.filter(({ type }) => type === "BET_DEBIT")).toEqual([
        expect.objectContaining({ playerId: a.id, amount: 100, balance: 900 }),
        expect.objectContaining({ playerId: b.id, amount: 100, balance: 900 })
    ]);
    snapshot = await command(a, "action", snapshot, { action: "split" });
    snapshot = await command(a, "action", snapshot, { action: "double" });
    snapshot = await command(a, "action", snapshot, { action: "hit" });
    snapshot = await command(b, "action", snapshot, { action: "stand" });
    const activity = (await room.read(b)).game.round.events;
    expect(activity).toEqual(snapshot.game.round.events);
    expect(activity.map(({ sequence }) => sequence)).toEqual(activity.map((_, index) => index + 1));
    expect(activity.filter(({ sequence }) => sequence > turnSequence)).toEqual([
        expect.objectContaining({ type: "HAND_SPLIT", handIndex: 0, amount: 100, balance: 800 }),
        expect.objectContaining({ type: "CARD_DEALT", handIndex: 0, card: { id: 6, rank: "K", suit: "♠" }, score: 18 }),
        expect.objectContaining({ type: "CARD_DEALT", handIndex: 1, card: { id: 7, rank: "3", suit: "♠" }, score: 11 }),
        expect.objectContaining({ type: "HAND_DOUBLED", handIndex: 0, amount: 100, balance: 700 }),
        expect.objectContaining({ type: "CARD_DRAWN", handIndex: 0, score: 21 }),
        expect.objectContaining({ type: "HAND_FINISHED", handIndex: 0, reason: "double" }),
        expect.objectContaining({ type: "TURN_CHANGED", playerId: a.id, handIndex: 1 }),
        expect.objectContaining({ type: "CARD_DRAWN", handIndex: 1, score: 21 }),
        expect.objectContaining({ type: "HAND_FINISHED", handIndex: 1, reason: "twenty-one" }),
        expect.objectContaining({ type: "TURN_CHANGED", playerId: b.id, handIndex: 0 }),
        expect.objectContaining({ type: "HAND_STOOD", playerId: b.id, score: 17 }),
        expect.objectContaining({ type: "DEALER_CARD_REVEALED", score: 12 }),
        expect.objectContaining({ type: "DEALER_CARD_DRAWN", score: 14 }),
        expect.objectContaining({ type: "DEALER_CARD_DRAWN", score: 19 }),
        expect.objectContaining({ type: "DEALER_FINISHED", score: 19, reason: "stood" }),
        expect.objectContaining({ type: "ROUND_SETTLED" })
    ]);
    const firstAgreement = await command(a, "next", snapshot);
    expect(firstAgreement.game.round.events.at(-1)).toMatchObject({ type: "NEXT_AGREED", playerId: a.id });
    const next = await command(b, "next", firstAgreement);
    expect(next.game.round.events).toEqual([{ type: "ROUND_STARTED", sequence: 1, at: 1000 }]);
});

it("블랙잭과 버스트를 정산 전 행동으로 기록", async () => {
    const { a, b, command, start } = setup(1000, ["A", "8", "9", "K", "8", "8", "8"]);
    const started = await start();
    await command(a, "confirm", started, { amount: 100 });
    const dealt = await command(b, "confirm", started, { amount: 100 });
    expect(dealt.game.round.events.at(-2)).toMatchObject({ type: "HAND_BLACKJACK", playerId: a.id, handIndex: 0, score: 21 });
    expect(dealt.game.round.events.at(-1)).toMatchObject({ type: "TURN_CHANGED", playerId: b.id });
    const result = await command(b, "action", dealt, { action: "hit" });
    expect(result.game.round.events.at(-4)).toMatchObject({ type: "HAND_BUSTED", playerId: b.id, handIndex: 0, score: 24 });
    expect(result.game.round.events.at(-2)).toMatchObject({ type: "DEALER_FINISHED", reason: "no-action" });
    expect(result.game.round.hands[a.id][0].result).toBe("BLACKJACK");
    expect(result.game.round.hands[b.id][0].result).toBe("BUST");
});

it("진행 중이던 기존 라운드에서 기록 없이 복원하고 다음 행동부터 기록", async () => {
    const { room, a, b, command, start, repository } = setup(1000);
    const started = await start();
    await command(a, "confirm", started, { amount: 100 });
    const dealt = await command(b, "confirm", started, { amount: 100 });
    const raw = await repository.read();
    const stored = JSON.parse(raw);
    delete stored.game.round.events;
    await repository.commit(raw, JSON.stringify(stored), []);
    const previous = await room.read(a);
    expect(previous.game.round).toEqual({ ...dealt.game.round, events: [] });
    const next = await command(a, "action", previous, { action: "stand" });
    expect(next.game.round.events).toEqual([
        expect.objectContaining({ sequence: 1, type: "HAND_STOOD", playerId: a.id }),
        expect.objectContaining({ sequence: 2, type: "TURN_CHANGED", playerId: b.id })
    ]);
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
