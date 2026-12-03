import { randomUUID } from "node:crypto";
import { expect, it } from "vitest";

import { DEFAULTS, IDS } from "../../server/game/engine.js";
import { createRoom, OFFLINE, RECONNECT } from "../../server/services/room.js";
import { memoryRepository } from "../fixtures/memory.js";

const setup = (initialChips = 1000, ranks = ["8", "10", "8", "9", "3", "K", "8", "3"]) => {
    let time = 1000;
    const deckFactory = () => ranks.map((rank) => ({ id: `private-${rank}`, rank, suit: "♠" })).reverse();
    const repository = memoryRepository();
    const room = createRoom({
        repository, names: {}, initialChips, clock: () => time, deckFactory, randomStarter: () => 0,
        authorizeReset: (_, password) => { expect(password).toBe("test-room"); }
    });
    const [a, b] = IDS.map((id) => ({ id, sid: randomUUID() }));
    const command = (actor, action, state, data, requestId = randomUUID()) => room.command(actor, action, {
        requestId, expectedVersion: state.version, roundId: state.game?.round.id ?? state.roundId ?? null, ...data
    });
    const prepare = async () => {
        await room.join(a);
        const joined = await room.join(b);
        await Promise.all([command(a, "ready", joined, { ready: true }), command(b, "ready", joined, { ready: true })]);
        return room.read(a);
    };
    const start = async () => command(a, "start", await prepare());
    const bet = async (started, amountA = 100, amountB = 100) => {
        await Promise.all([command(a, "confirm", started, { amount: amountA }), command(b, "confirm", started, { amount: amountB })]);
        return room.read(a);
    };
    const finish = async (snapshot) => command(b, "action", await command(a, "action", snapshot, { action: "stand" }), { action: "stand" });
    return { room, a, b, command, prepare, start, bet, finish, repository, advance: (ms) => { time += ms; } };
};

it.each([
    ["베팅 전", 0, [], [1000, 1000]],
    ["한쪽만 베팅", 1, [], [1000, 1000]],
    ["양쪽 베팅과 카드 배분", 2, [], [900, 850]],
    ["스플릿", 2, ["split"], [800, 850]],
    ["더블 다운", 2, ["double"], [800, 850]],
    ["스플릿 후 더블 다운", 2, ["split", "double"], [700, 850]]
])("%s 이후 즉시 종료는 차감된 베팅만 돌려주고 전적을 만들지 않음", async (_, confirmations, actions, balances) => {
    const { room, a, b, command, start, bet, repository } = setup();
    const started = await start();
    let active = started;
    if (confirmations === 1) active = await command(a, "confirm", started, { amount: 100 });
    if (confirmations === 2) active = await bet(started, 100, 150);
    for (const action of actions) active = await command(a, "action", active, { action });
    expect(active.players.map(({ chips }) => chips)).toEqual(balances);

    const ended = await command(b, "end", active, { gameId: active.game.id });
    expect(ended).toMatchObject({ game: null, historyCount: 0, notice: "게임이 종료되었습니다." });
    expect(ended.players).toEqual(started.players.map((player) => ({ ...player, ready: false })));
    expect(await room.read(a)).toMatchObject({ game: null, notice: "상대방이 게임을 종료했습니다." });
    expect((await room.history(a, 0)).rows).toEqual([]);
    expect(JSON.parse(await repository.read()).lastGame).toMatchObject({
        id: active.game.id, roundId: active.game.round.id, reason: "CANCELLED", endedBy: b.id
    });
});

it("양쪽 동시 종료와 동일 요청 재전송에도 한 번만 환급하고 새 게임을 보호", async () => {
    const { room, a, b, command, start, bet } = setup();
    const active = await bet(await start());
    const gameId = active.game.id;
    const requestId = randomUUID();
    const responses = await Promise.all([
        command(a, "end", active, { gameId }, requestId), command(b, "end", active, { gameId }),
        command(a, "end", active, { gameId }, requestId)
    ]);
    expect(responses.every((response) => response.game === null && response.version === active.version + 1)).toBe(true);
    expect(responses[0]).toEqual(responses[2]);
    expect(responses[0].players.map(({ chips }) => chips)).toEqual([1000, 1000]);
    expect([responses[0].notice, responses[1].notice].sort()).toEqual(["게임이 종료되었습니다.", "상대방이 게임을 종료했습니다."]);
    const next = await start();
    expect(next.game.id).not.toBe(gameId);
    expect(next.notice).toBeUndefined();
    await expect(command(a, "end", active, { gameId }, requestId)).rejects.toMatchObject({ code: "STALE_GAME" });
    expect((await room.read(a)).game).toEqual(next.game);
});

it("상대가 나가면 라운드를 유지하고 남은 플레이어가 즉시 종료하면 복구하지 않음", async () => {
    const { room, a, b, command, start, bet } = setup();
    const active = await bet(await start());
    await command(b, "leave", active);
    const paused = await room.read(a);
    expect(paused.game).toMatchObject({ id: active.game.id, round: { id: active.game.round.id }, paused: true, reconnectUntil: expect.any(Number) });
    expect(paused.players.map(({ chips }) => chips)).toEqual([900, 900]);
    await expect(command(b, "end", paused, { gameId: paused.game.id })).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    const end = await command(a, "end", paused, { gameId: paused.game.id });
    expect(end).toMatchObject({ game: null, notice: "게임이 종료되었습니다." });
    const returned = await room.join({ ...b, sid: randomUUID() });
    expect(returned).toMatchObject({ game: null, notice: "상대방이 게임을 종료했습니다." });
    expect(returned.players.map(({ chips }) => chips)).toEqual([1000, 1000]);
});

it("이미 정산된 라운드 결과를 보존하며 바뀐 라운드를 대상으로 한 종료를 거부", async () => {
    const { room, a, b, command, start, bet, finish } = setup();
    const first = await finish(await bet(await start(), 100, 150));
    const history = await room.history(a, 0);
    const ready = await command(a, "next", first);
    const second = await command(b, "next", ready);
    await expect(command(a, "end", first, { gameId: first.game.id })).rejects.toMatchObject({ code: "STALE_ROUND" });
    const active = await bet(second, 110, 120);
    const ended = await command(a, "end", active, { gameId: active.game.id });
    expect(ended.players).toEqual(first.players.map((player) => ({ ...player, ready: false })));
    expect(await room.history(b, 0)).toEqual(history);
});

it.each(["hit", "stand", "double", "split"])("%s과 동시에 종료해도 취소된 라운드의 잔액이 정확함", async (action) => {
    const { room, a, b, command, start, bet } = setup();
    const snapshot = await bet(await start());
    await Promise.allSettled([command(a, "action", snapshot, { action }), command(b, "end", snapshot, { gameId: snapshot.game.id })]);
    const end = await room.read(a);
    expect(end).toMatchObject({ game: null, historyCount: 0 });
    expect(end.players.map(({ chips, rounds, profit }) => [chips, rounds, profit])).toEqual([[1000, 0, 0], [1000, 0, 0]]);
});

it.each([true, false])("종료 우선=%s일 때 마지막 스탠드와 종료가 먼저 기록된 결과를 따름", async (endFirst) => {
    const { room, a, b, command, start, bet, repository } = setup();
    const turn = await command(a, "action", await bet(await start(), 100, 150), { action: "stand" });
    const close = () => command(a, "end", turn, { gameId: turn.game.id });
    const settle = () => command(b, "action", turn, { action: "stand" });
    const commit = repository.commit;
    let waiting;
    const delayed = new Promise((resolve) => { waiting = resolve; });
    let release;
    const resume = new Promise((resolve) => { release = resolve; });
    repository.commit = async (before, after, entries) => {
        if ((JSON.parse(after).game !== null) === endFirst) {
            waiting();
            await resume;
        }
        return commit(before, after, entries);
    };
    const slower = (endFirst ? settle() : close()).catch((error) => error.code);
    await delayed;
    try {
        const faster = await (endFirst ? close() : settle());
        expect(faster.game?.round.phase ?? null).toBe(endFirst ? null : "ROUND_RESULT");
    } finally {
        release();
    }
    const result = await slower;
    if (endFirst) expect(result).toBe("STALE_STATE");
    else expect(result.game).toBeNull();
    const current = await room.read(a);
    expect(current.game).toBeNull();
    expect(JSON.parse(await repository.read()).lastGame.reason).toBe(endFirst ? "CANCELLED" : "FINISHED");
    expect(current.players.map(({ chips, rounds }) => [chips, rounds])).toEqual(endFirst ? [[1000, 0], [1000, 0]] : [[900, 1], [1150, 1]]);
    expect((await room.history(a, 0)).rows).toHaveLength(endFirst ? 0 : 2);
});

it("재접속 유예 만료와 종료가 겹쳐도 환급이 한 번만 기록됨", async () => {
    const { room, a, command, start, bet, advance } = setup();
    const active = await bet(await start());
    advance(OFFLINE + RECONNECT - 1);
    await room.read(a, true);
    advance(1);
    const [expiration, end] = await Promise.all([room.read(a), command(a, "end", active, { gameId: active.game.id })]);
    expect(expiration).toEqual(end);
    expect(end).toMatchObject({ game: null, historyCount: 0, notice: "재접속 시간이 만료되어 대기실로 이동했습니다." });
    expect(end.players.map(({ chips }) => chips)).toEqual([1000, 1000]);
});

it("동시 베팅, 세션별 최초 카드와 행동, 정산 재시도 및 전적", async () => {
    const { room, a, b, command, start, bet } = setup(100, ["8", "10", "7", "9"]);
    const dealt = await bet(await start(), 100, 80);
    const opponent = await room.read(b);
    expect(dealt.game.round).not.toHaveProperty("dealer");
    expect(dealt.game.round).not.toHaveProperty("deck");
    expect(dealt.game.round.starterId).toBe(a.id);
    expect(opponent.game.actions).toEqual([]);
    for (const state of [dealt, opponent]) {
        const other = IDS.find((id) => id !== state.id);
        const [ownHand] = state.game.round.hands[state.id];
        const [otherHand] = state.game.round.hands[other];
        expect(ownHand).toHaveProperty("score");
        for (const key of ["score", "soft", "natural", "result", "paid"]) expect(otherHand).not.toHaveProperty(key);
        const concealed = otherHand.cards;
        expect(concealed).toEqual(Array.from({ length: 2 }, () => ({ id: expect.stringMatching(/^[a-f0-9-]{36}$/), isHidden: true })));
        const cards = state.game.round.events.filter(({ type }) => type === "CARD_DEALT");
        expect(cards).toHaveLength(4);
        expect(cards.filter(({ playerId }) => playerId === other).map((event) => {
            expect(event).not.toHaveProperty("score");
            return event.card;
        })).toEqual(concealed);
        expect(JSON.stringify(state)).not.toContain("private-");
    }
    await expect(command(b, "action", dealt, { action: "stand" })).rejects.toMatchObject({ code: "INVALID_ACTION" });
    const next = await command(a, "action", dealt, { action: "stand" });
    const observed = await room.read(b);
    expect(observed.game.round.events.find(({ type }) => type === "HAND_STOOD")).not.toHaveProperty("score");
    const requestId = randomUUID();
    const [first, retry] = await Promise.all(Array.from({ length: 2 }, () => command(b, "action", next, { action: "stand" }, requestId)));
    expect(first).toEqual(retry);
    expect(first.game.round.events.filter(({ type }) => type === "ROUND_SETTLED")).toHaveLength(1);
    const revealed = first.game.round.events.filter(({ type, playerId }) => type === "CARD_REVEALED" && playerId === a.id);
    expect(revealed.map(({ card }) => card)).toEqual(first.game.round.hands[a.id][0].cards);
    expect(revealed.map(({ card }) => card.id)).toEqual(opponent.game.round.hands[a.id][0].cards.map(({ id }) => id));
    expect(first.players.map(({ chips, wins, games }) => [chips, wins, games])).toEqual([[0, 0, 1], [180, 1, 1]]);
    expect((await room.history(a, 0)).rows).toHaveLength(2);
    const lobby = await command(a, "lobby", first);
    const refilled = await command(a, "refill", lobby);
    expect(refilled.players[0]).toMatchObject({ chips: 100, losses: 1, profit: -100, refills: 1, refillChips: 100 });
});

it("스플릿 시 최초 카드가 이동해도 숨겨지고 추가·더블·히트 카드는 공개", async () => {
    const { room, a, b, command, start, bet } = setup(1000, ["8", "10", "8", "Q", "3", "K", "8", "3"]);
    let state = await bet(await start());
    const initial = (await room.read(b)).game.round.hands[a.id][0].cards;
    state = await command(a, "action", state, { action: "split" });
    const split = (await room.read(b)).game.round.hands[a.id];
    expect(split.map(({ cards }) => cards[0])).toEqual(initial);
    expect(split.map(({ cards }) => cards[1].rank)).toEqual(["3", "K"]);
    state = await command(a, "action", state, { action: "double" });
    expect(state.game.round.turn).toEqual({ id: a.id, index: 1 });
    const doubled = (await room.read(b)).game.round;
    expect(doubled.hands[a.id][0]).toMatchObject({ done: true, bet: 200 });
    expect(doubled.events.find(({ type }) => type === "HAND_FINISHED")).not.toHaveProperty("reason");
    expect(doubled.events.find(({ type }) => type === "CARD_DRAWN")).toMatchObject({ card: { rank: "8" } });
    expect(doubled.events.find(({ type }) => type === "CARD_DRAWN")).not.toHaveProperty("score");
    state = await command(a, "action", state, { action: "hit" });
    const hit = await room.read(b);
    expect(hit.game.round.hands[a.id][1].cards.map(({ rank }) => rank)).toEqual([undefined, "K", "3"]);
    expect(hit.game.round.turn.id).toBe(b.id);
    state = await command(b, "action", state, { action: "stand" });
    expect(state.game.round.hands[a.id].map(({ result, paid }) => [result, paid])).toEqual([["LOSE", 0], ["WIN", 200]]);
    expect(state.game.round.hands[b.id][0].result).toBe("LOSE");
    const firstAgreed = await command(a, "next", state);
    const next = await command(b, "next", firstAgreed);
    expect(next.game.round).toMatchObject({ number: 2, starterId: b.id, phase: "BETTING" });
    expect((await bet(next)).game.round.turn.id).toBe(b.id);
});

it("자연 블랙잭의 구체적 종료 사유를 상대에게 숨기고 상대는 자기 차례를 진행", async () => {
    const { a, b, command, start, bet, room } = setup(1000, ["A", "8", "K", "8", "8"]);
    const dealt = await bet(await start());
    expect(dealt.game.round.events.find(({ type }) => type === "HAND_FINISHED")).toMatchObject({ playerId: a.id, score: 21, reason: "blackjack" });
    const other = (await room.read(b)).game.round;
    expect(other.events.find(({ type }) => type === "HAND_FINISHED")).toEqual({ sequence: expect.any(Number), type: "HAND_FINISHED", at: 1000, playerId: a.id, handIndex: 0 });
    expect(other.turn.id).toBe(b.id);
    expect((await room.history(b, 0)).rows).toEqual([]);
    const result = await command(b, "action", dealt, { action: "hit" });
    expect(result.game.round.hands[a.id][0].result).toBe("BLACKJACK");
    expect(result.game.round.hands[b.id][0].result).toBe("BUST");
});

it("재접속 시 비공개 카드와 활성 핸드를 유지하고 만료 시 추가 베팅까지 한 번만 반환", async () => {
    const { room, a, b, command, start, bet, advance } = setup();
    const dealt = await bet(await start());
    const split = await command(a, "action", dealt, { action: "split" });
    const doubled = await command(a, "action", split, { action: "double" });
    await command(b, "leave", doubled);
    const again = { ...b, sid: randomUUID() };
    const resumed = await room.join(again);
    expect(resumed.game.round.turn).toEqual(doubled.game.round.turn);
    expect(resumed.game.round.hands[a.id].every(({ cards }) => cards[0].isHidden)).toBe(true);
    await expect(room.read(b)).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    advance(OFFLINE);
    const paused = await room.read(again, true);
    expect(paused.game.paused).toBe(true);
    expect(paused.game.actions).toEqual([]);
    expect((await room.read(a, true)).game.round).toEqual(doubled.game.round);
    advance(OFFLINE + RECONNECT);
    const cancelled = await room.read(again, true);
    expect(cancelled.game).toBeNull();
    expect(cancelled.players.map(({ chips, rounds }) => [chips, rounds])).toEqual([[1000, 0], [1000, 0]]);
    expect((await room.read(again, true)).players).toEqual(cancelled.players);
});

it.each(["BETTING", "PLAYER_TURN", "ROUND_RESULT"])("구 규칙 %s 이관은 미정산 베팅만 반환하고 인증, 설정, 전적을 유지", async (phase) => {
    const { room, a, b, prepare, repository } = setup();
    await prepare();
    const raw = await repository.read();
    const state = JSON.parse(raw);
    state.schema = 1;
    delete state.historyGeneration;
    state.settings = { ...DEFAULTS, decks: 2, soft17: "Hit" };
    state.historyCount = 1;
    state.players[a.id].rounds = 17;
    state.players[a.id].profit = 150;
    state.players[a.id].chips = 850;
    state.players[b.id].chips = 900;
    state.game = {
        id: "legacy-game", settings: state.settings, startedAt: 1000,
        round: { id: "legacy-round", phase, hands: { [a.id]: [{ bet: 100 }, { bet: 50 }], [b.id]: [{ bet: 100 }] }, dealer: [{ id: "legacy-dealer" }] }
    };
    const legacy = { roundId: "legacy-settled", dealer: [{ rank: "8", suit: "♠" }], hands: [], balance: 1000 };
    await repository.commit(raw, JSON.stringify(state), [{ index: 0, record: legacy }]);
    await Promise.all([room.read(a), room.settings(b)]);
    const current = await room.read(a);
    expect(current.game).toBeNull();
    expect(current.settings).toEqual({ ...DEFAULTS, decks: 2 });
    expect(current.players[0]).toMatchObject({ rounds: 17, profit: 150 });
    expect(current.players.map(({ chips }) => chips)).toEqual(phase === "PLAYER_TURN" ? [1000, 1000] : [850, 900]);
    expect((await room.history(b, 0)).rows).toEqual([{ ...legacy, rulesVersion: 1 }]);
    expect(JSON.parse(await repository.read())).toMatchObject({ schema: 2, historyGeneration: 0 });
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

it("칩 관리의 동시 변경은 한 건만 저장되고 통계와 최고 보유 칩은 게임 결과만 반영", async () => {
    const { room, a, b, command, prepare, bet, finish } = setup(1000, ["10", "8", "K", "9"]);
    const before = await prepare();
    const amounts = { [a.id]: 5000, [b.id]: 9000 };
    const save = (actor) => command(actor, "setChips", before, { chips: amounts });
    const writes = await Promise.allSettled([save(a), save(b)]);
    expect(writes.filter(({ status }) => status === "fulfilled")).toHaveLength(1);
    expect(writes.find(({ status }) => status === "rejected").reason.code).toBe("STALE_STATE");
    const saved = await room.read(a);
    expect(saved.players.map(({ chips, peak, wagered, profit }) => [chips, peak, wagered, profit])).toEqual([[5000, 1000, 0, 0], [9000, 1000, 0, 0]]);
    const result = await finish(await bet(await command(a, "start", saved)));
    expect(result.players.map(({ chips, peak, profit, refills }) => [chips, peak, profit, refills])).toEqual([[5100, 1100, 100, 0], [8900, 1000, -100, 0]]);
});

it("게임 시작과 동시에 칩을 저장하더라도 하나의 상태만 반영", async () => {
    const { room, a, b, command, prepare } = setup();
    const before = await prepare();
    const outcomes = await Promise.allSettled([
        command(a, "start", before), command(b, "setChips", before, { chips: { [a.id]: 0, [b.id]: 0 } })
    ]);
    expect(outcomes.filter(({ status }) => status === "fulfilled")).toHaveLength(1);
    const state = await room.read(a);
    expect(state.players.map(({ chips }) => chips)).toEqual(state.game ? [1000, 1000] : [0, 0]);
});

it("수동 감액 후 무료 충전을 해도 실제 잔액보다 높은 최고 기록이 생기지 않음", async () => {
    const { a, b, command, prepare } = setup();
    const before = await prepare();
    const updated = await command(a, "setChips", before, { chips: { [a.id]: 0, [b.id]: 1000 } });
    const refilled = await command(a, "refill", updated);
    expect(refilled.players[0]).toMatchObject({ chips: 1000, peak: 1000, refills: 1, refillChips: 1000, profit: 0 });
});

it("게임 중 변경을 차단하고 초기화와 이전 세대 기록 읽기 경합을 해결", async () => {
    const { room, a, b, command, start, bet, finish, repository, advance } = setup();
    const started = await start();
    const password = { password: "test-room" };
    const change = { chips: { [a.id]: 1, [b.id]: 2 } };
    expect(await room.settings(a)).toMatchObject({ canModify: false, roundId: started.game.round.id });
    await expect(command(a, "setChips", started, change)).rejects.toMatchObject({ code: "ACTIVE_GAME" });
    const dealt = await bet(started);
    await expect(command(b, "resetStatistics", dealt, password)).rejects.toMatchObject({ code: "ACTIVE_GAME" });
    const afterFirstStand = await command(a, "action", dealt, { action: "stand" });
    const [settled, resetWhileSettling] = await Promise.allSettled([
        command(b, "action", afterFirstStand, { action: "stand" }), command(a, "resetStatistics", afterFirstStand, password)
    ]);
    expect(settled.status).toBe("fulfilled");
    expect(resetWhileSettling.status).toBe("rejected");
    const result = settled.value;
    await expect(command(a, "resetAll", result, password)).rejects.toMatchObject({ code: "ACTIVE_GAME" });
    advance(OFFLINE);
    const paused = await room.read(a, true);
    expect(paused.game.paused).toBe(true);
    await expect(command(a, "resetAll", paused, password)).rejects.toMatchObject({ code: "ACTIVE_GAME" });
    await room.read(b, true);
    const lobby = await command(a, "lobby", await room.read(a));
    expect((await room.history(a, 0)).rows).toHaveLength(2);
    const history = repository.history;
    let markReading;
    const reading = new Promise((resolve) => { markReading = resolve; });
    let resume;
    const wait = new Promise((resolve) => { resume = resolve; });
    repository.history = async (indexes, generation) => {
        if (generation === 0) {
            markReading();
            await wait;
        }
        return history(indexes, generation);
    };
    const staleRead = room.history(b, 0);
    await reading;
    const requestId = randomUUID();
    const resets = await Promise.all(Array.from({ length: 2 }, () => command(a, "resetStatistics", lobby, password, requestId)));
    resume();
    expect(resets[0]).toEqual(resets[1]);
    expect(await staleRead).toEqual({ historyGeneration: 1, rows: [], next: null });
    const [reset] = resets;
    expect(reset.players.map(({ chips, peak, games, rounds, hands, wins, losses, pushes, blackjacks, busts, profit, wagered, refills, refillChips }) =>
        [chips, peak, games, rounds, hands, wins, losses, pushes, blackjacks, busts, profit, wagered, refills, refillChips])).toEqual(
        lobby.players.map(({ chips }) => [chips, chips, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0])
    );
    const nextResult = await finish(await bet(await start()));
    expect((await room.history(b, 0))).toMatchObject({ historyGeneration: 1, rows: [{ roundId: nextResult.game.round.id }, { roundId: nextResult.game.round.id }] });
    const nextLobby = await command(a, "lobby", nextResult);
    const all = await command(b, "resetAll", nextLobby, password);
    expect(all.players.map(({ chips, peak, games, rounds }) => [chips, peak, games, rounds])).toEqual([[1000, 1000, 0, 0], [1000, 1000, 0, 0]]);
    expect(await room.history(a, 0)).toEqual({ historyGeneration: 2, rows: [], next: null });
});
