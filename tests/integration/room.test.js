import { randomUUID } from "node:crypto";
import { expect, it } from "vitest";

import { DEFAULTS, IDS, RULES_VERSION } from "../../server/game/engine.js";
import { createRoom, OFFLINE, RECONNECT } from "../../server/services/room.js";
import { createShop } from "../../server/services/shop.js";
import { seedLegacyChoice, seedLegacyHands } from "../fixtures/legacy.js";
import { memoryRepository } from "../fixtures/memory.js";

const setup = (initialChips = 1000, ranks = ["8", "10", "8", "9", "3", "K", "8", "3"],
    { randomRound = (max) => max === 21 ? 6 : max - 1, randomAbility, randomEffect, initialGold } = {}) => {
    let time = 1000;
    let starter = 0;
    const deckFactory = ranks ? () => ranks.map((rank) => ({ id: `private-${rank}`, rank, suit: "♠" })).reverse() : undefined;
    const repository = memoryRepository(initialGold);
    const room = createRoom({
        repository, names: {}, initialChips, clock: () => time, deckFactory, randomStarter: () => starter++ % 2, randomRound, randomAbility, randomEffect,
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
    const bet = async (started, amount = 100) => {
        const [proposer, responder] = started.game.round.starterId === a.id ? [a, b] : [b, a];
        const offer = await command(proposer, "propose", started, { amount });
        await command(responder, "accept", offer);
        return room.read(a);
    };
    const finish = async (snapshot) => {
        const [starter, second] = snapshot.game.round.turn.id === a.id ? [a, b] : [b, a];
        return command(second, "action", await command(starter, "action", snapshot, { action: "stand" }), { action: "stand" });
    };
    const restoreLegacy = async (changes) => {
        const before = await repository.read();
        const state = JSON.parse(before);
        state.schema = 5;
        for (const settings of [state.settings, state.game.settings]) Object.assign(settings, { double: true, split: true });
        seedLegacyHands(state, a.id, { ...changes, now: time });
        await repository.commit(before, JSON.stringify(state), []);
        return room.read(a);
    };
    const restoreChoice = async (version) => {
        const before = await repository.read();
        const state = JSON.parse(before);
        seedLegacyChoice(state, undefined, version);
        expect(await repository.commit(before, JSON.stringify(state), [])).toBe(true);
        return room.read(a);
    };
    return { room, a, b, command, prepare, start, bet, finish, restoreLegacy, restoreChoice, repository, advance: (ms) => { time += ms; } };
};

it("초기 베팅은 선공 제안, 상향 제안, 취소를 거쳐 수락할 때만 양쪽을 한 번 차감", async () => {
    const { room, a, b, command, start } = setup(450);
    const started = await start();
    expect(started.game.actions).toEqual(["propose"]);
    expect((await room.read(b)).game.actions).toEqual([]);
    await expect(command(b, "propose", started, { amount: 100 })).rejects.toMatchObject({ code: "INVALID_ACTION" });
    await expect(command(a, "propose", started, { amount: 510 })).rejects.toMatchObject({ code: "INVALID_BET" });
    await expect(command(a, "propose", started, { amount: 455 })).rejects.toMatchObject({ code: "INVALID_BET" });
    await expect(command(a, "propose", started, { amount: 460 })).rejects.toMatchObject({ code: "INSUFFICIENT_CHIPS" });
    const proposals = await Promise.allSettled([
        command(a, "propose", started, { amount: 100 }), command(a, "propose", started, { amount: 120 })
    ]);
    expect(proposals.filter(({ status }) => status === "fulfilled")).toHaveLength(1);
    const offered = await room.read(b);
    const { amount } = offered.game.round.offer;
    expect(offered.game.round).toMatchObject({ phase: "BETTING", bets: {}, hands: {}, initialBet: null });
    expect(offered.players.map(({ chips }) => chips)).toEqual([450, 450]);
    await expect(command(a, "accept", offered)).rejects.toMatchObject({ code: "INVALID_ACTION" });
    await expect(command(b, "propose", offered, { amount })).rejects.toMatchObject({ code: "INVALID_BET" });
    const raised = await command(b, "propose", offered, { amount: 150 });
    expect(raised.game.round.offer).toEqual({ playerId: b.id, responderId: a.id, amount: 150 });
    expect(raised.game.round.hands).toEqual({ [a.id]: [], [b.id]: [] });
    const cancelled = await command(a, "cancel", raised);
    expect(cancelled.game.round.offer).toBeNull();
    expect(cancelled.players.map(({ chips }) => chips)).toEqual([450, 450]);
    const retryOffer = await command(a, "propose", cancelled, { amount: 200 });
    const requestId = randomUUID();
    const [accepted, replay] = await Promise.all(Array.from({ length: 2 }, () => command(b, "accept", retryOffer, undefined, requestId)));
    expect(replay).toEqual(accepted);
    expect(accepted.game.round).toMatchObject({ phase: "PLAYER_TURN", initialBet: 200, bets: { [a.id]: 200, [b.id]: 200 }, offer: null });
    expect(accepted.players.map(({ chips }) => chips)).toEqual([250, 250]);
    expect(accepted.game.round.events.filter(({ type }) => type === "BET_DEBIT")).toHaveLength(2);
});

it("추가 베팅과 여러 레이즈는 상대가 스탠드한 뒤에도 응답을 받고 원래 카드 턴을 되돌린다", async () => {
    const { room, a, b, command, start, bet } = setup(220, ["8", "10", "8", "7", "3"]);
    let view = await bet(await start());
    view = await command(a, "action", view, { action: "stand" });
    const originalTurn = view.game.round.turn;
    view = await command(b, "action", view, { action: "hit" });
    const handCards = view.game.round.hands[b.id][0].cards;
    view = await command(b, "action", view, { action: "bet", amount: 150 });
    expect(view.game).toMatchObject({ round: { phase: "WAGER_TURN", turn: originalTurn, offer: { responderId: a.id, amount: 150 } }, actions: [] });
    let response = await room.read(a);
    expect(response.game.actions).toEqual(expect.arrayContaining(["call", "raise", "fold"]));
    expect(response.game.betting).toMatchObject({ min: 160, max: 220, callAmount: 50 });
    expect(response.game.round.hands[a.id][0].done).toBe(true);
    for (const action of ["hit", "stand"]) {
        await expect(command(a, "action", response, { action })).rejects.toMatchObject({ code: "INVALID_ACTION" });
    }
    await expect(command(b, "action", response, { action: "call" })).rejects.toMatchObject({ code: "INVALID_ACTION" });
    await expect(command(a, "action", response, { action: "raise", amount: 150 })).rejects.toMatchObject({ code: "INVALID_BET" });
    await expect(command(a, "action", response, { action: "raise", amount: 230 })).rejects.toMatchObject({ code: "INSUFFICIENT_CHIPS" });
    response = await command(a, "action", response, { action: "raise", amount: 180 });
    expect(response.game.round.hands[a.id][0].bet).toBe(150);
    response = await command(b, "action", response, { action: "raise", amount: 200 });
    const requestId = randomUUID();
    const call = () => command(a, "action", response, { action: "call", amount: 9999 }, requestId);
    const [resumed, duplicate] = await Promise.all([call(), call()]);
    expect(duplicate).toEqual(resumed);
    expect(resumed.game.round).toMatchObject({ phase: "PLAYER_TURN", turn: originalTurn, offer: null, bets: { [a.id]: 200, [b.id]: 200 } });
    expect(resumed.players.map(({ chips }) => chips)).toEqual([20, 20]);
    expect((await room.read(b)).game.round.hands[b.id][0].cards).toEqual(handCards);
    await expect(command(a, "action", resumed, { action: "hit" })).rejects.toMatchObject({ code: "INVALID_ACTION" });
    const lastBet = await command(b, "action", resumed, { action: "bet", amount: 220 });
    expect((await room.read(a)).game.actions).not.toContain("raise");
    const called = await command(a, "action", lastBet, { action: "call" });
    const result = await command(b, "action", called, { action: "stand" });
    expect(result.players.map(({ chips, wagered, profit }) => [chips, wagered, profit])).toEqual([[0, 220, -220], [429, 220, 209]]);
    expect((await room.history(a, 0)).rows).toMatchObject([
        { initialBet: 100, additionalBet: 120, totalBet: 220, foldResult: null },
        { initialBet: 100, additionalBet: 120, totalBet: 220, foldResult: null }
    ]);
});

it("공통 베팅이 설정한 최대 금액에 닿으면 추가 제안을 제한하고 블랙잭 배당에 포함", async () => {
    const { room, a, b, command, start, bet, finish } = setup(1000, ["A", "9", "K", "8"]);
    const dealt = await bet(await start());
    await expect(command(a, "action", dealt, { action: "bet", amount: 510 })).rejects.toMatchObject({ code: "INVALID_BET" });
    const pending = await command(a, "action", dealt, { action: "bet", amount: 500 });
    expect((await room.read(b)).game.actions).toEqual(["fold", "call"]);
    const called = await command(b, "action", pending, { action: "call" });
    expect((await room.read(a)).game.actions).not.toContain("bet");
    const result = await finish(called);
    expect(result.game.round.hands[a.id][0]).toMatchObject({ result: "BLACKJACK", paid: 1213, bet: 500 });
    expect(result.players.map(({ chips, profit }) => [chips, profit])).toEqual([[1713, 713], [500, -500]]);
});

it("내 잔액이 충분해도 상대가 감당할 수 있는 금액까지만 초기와 공통 베팅을 제안", async () => {
    const { room, a, b, command, prepare, bet, repository } = setup();
    const ready = await prepare();
    const before = await repository.read();
    const state = JSON.parse(before);
    state.players[a.id].chips = 500;
    state.players[b.id].chips = 125;
    await repository.commit(before, JSON.stringify(state), []);
    const started = await command(a, "start", ready);
    expect(started.game.betting.max).toBe(120);
    await expect(command(a, "propose", started, { amount: 130 })).rejects.toMatchObject({ code: "INSUFFICIENT_CHIPS" });
    const dealt = await bet(started);
    await expect(command(a, "action", dealt, { action: "bet", amount: 130 })).rejects.toMatchObject({ code: "INSUFFICIENT_CHIPS" });
    const offered = await command(a, "action", dealt, { action: "bet", amount: 120 });
    expect((await room.read(b)).game.betting).toMatchObject({ callAmount: 20, max: 120 });
    const called = await command(b, "action", offered, { action: "call" });
    expect(called.players.map(({ chips }) => chips)).toEqual([380, 5]);
});

it("단일 핸드의 행운 보너스와 골드는 반복 공통 베팅을 확정한 뒤 한 번만 정산한다", async () => {
    const draws = [6, 0, 2, 3];
    const { room, a, b, command, start, bet } = setup(1000, ["K", "8", "5", "9", "5"], { randomRound: () => draws.shift() });
    const dealt = await bet(await start());
    const hit = await command(a, "action", dealt, { action: "hit" });
    const proposed = await command(a, "action", hit, { action: "bet", amount: 150 });
    const raised = await command(b, "action", proposed, { action: "raise", amount: 180 });
    const called = await command(a, "action", raised, { action: "call" });
    const added = await command(a, "action", called, { action: "bet", amount: 220 });
    const accepted = await command(b, "action", added, { action: "call" });
    const stood = await command(a, "action", accepted, { action: "stand" });
    const requestId = randomUUID();
    const finish = () => command(b, "action", stood, { action: "stand" }, requestId);
    const [result, replay] = await Promise.all([finish(), finish()]);
    expect(result).toEqual(replay);
    expect(result.game.round.hands[a.id]).toMatchObject([{ result: "WIN", bet: 220, luckyBonus: 220, paid: 638 }]);
    expect(result.players.map(({ chips, gold, luckyChips }) => [chips, gold, luckyChips])).toEqual([[1418, 1, 220], [780, 0, 0]]);
    expect((await room.history(a, 0)).rows).toMatchObject([
        { playerId: b.id, initialBet: 100, additionalBet: 120, totalBet: 220 },
        { playerId: a.id, initialBet: 100, additionalBet: 120, totalBet: 220, goldEarned: 1 }
    ]);
});

it.each(["hit", "bet"])("%s과 스탠드가 동시에 들어오면 하나의 상태만 확정한다", async (action) => {
    const { room, a, command, start, bet } = setup();
    const dealt = await bet(await start());
    const responses = await Promise.allSettled([command(a, "action", dealt, { action, amount: 150 }), command(a, "action", dealt, { action: "stand" })]);
    expect(responses.filter(({ status }) => status === "fulfilled")).toHaveLength(1);
    const current = await room.read(a);
    expect(current.version).toBe(dealt.version + 1);
    expect(current.game.round.events.filter(({ type }) => ["CARD_DRAWN", "WAGER_OFFERED", "HAND_STOOD"].includes(type))).toHaveLength(1);
});

it("히트 중복 요청은 카드와 이벤트를 하나씩 추가한다", async () => {
    const { a, command, start, bet } = setup();
    const dealt = await bet(await start());
    const requestId = randomUUID();
    const hit = () => command(a, "action", dealt, { action: "hit" }, requestId);
    const [first, replay] = await Promise.all([hit(), hit()]);
    expect(first).toEqual(replay);
    expect(first.game.round.hands[a.id][0].cards).toHaveLength(3);
    expect(first.game.round.events.filter(({ type }) => type === "CARD_DRAWN")).toHaveLength(1);
});

it.each(["card", "over", "bet", "raise", "split-loss", "split-win", "double", "natural-win"])(
    "%s 상황의 폴드는 미수락 차액을 반환하고 확정액을 한 번 지급", async (path) => {
    const { room, a, b, command, start, bet, restoreLegacy } = setup(1000, path === "natural-win" ? ["A", "8", "K", "9"] : undefined);
    let view = await bet(await start());
    let loser = a;
    let wagers = [100, 100];
    if (path === "over") {
        view = await command(a, "action", view, { action: "hit" });
        view = await command(a, "action", view, { action: "hit" });
        expect(view.game.round.hands[a.id][0]).toMatchObject({ score: 29, done: false, bust: false });
    } else if (path === "bet" || path === "raise") {
        view = await command(a, "action", view, { action: "bet", amount: 150 });
        loser = b;
        if (path === "raise") {
            view = await command(b, "action", view, { action: "raise", amount: 200 });
            wagers = [150, 150];
            loser = a;
        }
    } else if (path.startsWith("split")) {
        view = await restoreLegacy({ split: true });
        wagers = [200, 100];
        expect(view.game.actions).not.toContain("bet");
        if (path === "split-win") {
            view = await command(a, "action", view, { action: "stand" });
            view = await command(a, "action", view, { action: "stand" });
            loser = b;
        }
    } else if (path === "double") {
        view = await restoreLegacy({ doubled: true });
        wagers = [200, 100];
        loser = b;
    } else if (path === "natural-win") {
        view = await command(a, "action", view, { action: "stand" });
        loser = b;
    }
    const winner = loser.id === a.id ? b : a;
    await expect(command(winner, "action", view, { action: "fold" })).rejects.toMatchObject({ code: "INVALID_ACTION" });
    if (path === "double" || path === "split-win") {
        await expect(command(loser, "action", view, { action: "bet", amount: 150 })).rejects.toMatchObject({ code: "INVALID_ACTION" });
    }
    const requestId = randomUUID();
    const result = await command(loser, "action", view, { action: "fold" }, requestId);
    expect(await command(loser, "action", view, { action: "fold" }, requestId)).toEqual(result);
    expect(result.game.round).toMatchObject({ phase: "ROUND_RESULT", foldedBy: loser.id, turn: null, offer: null });
    const risk = wagers[IDS.indexOf(loser.id)];
    const fee = result.game.round.rulesVersion === RULES_VERSION ? Math.floor(risk / 20) : 0;
    for (const player of result.players) {
        const lost = player.id === loser.id;
        expect(player).toMatchObject({
            chips: 1000 + (lost ? -risk : risk - fee), rounds: 1, wins: lost ? 0 : 1, losses: lost ? 1 : 0,
            foldWins: lost ? 0 : 1, foldLosses: lost ? 1 : 0, wagered: wagers[IDS.indexOf(player.id)], profit: lost ? -risk : risk - fee
        });
        expect(result.game.round.hands[player.id].every((hand) => hand.result === (lost ? "FOLD_LOSS" : "FOLD_WIN"))).toBe(true);
    }
    const paid = result.game.round.hands[winner.id].reduce((sum, hand) => sum + hand.paid, 0);
    expect(paid).toBe(wagers[0] + wagers[1] - fee);
    if (path === "natural-win") expect(result.game.round.hands[winner.id][0]).toMatchObject({ natural: true, result: "FOLD_WIN", paid: 195 });
    const refund = result.game.round.events.find(({ type }) => type === "WAGER_REFUNDED");
    if (["bet", "raise"].includes(path)) expect(refund).toMatchObject({ playerId: winner.id, amount: 50 });
    else expect(refund).toBeUndefined();
    expect(result.game.round.events.filter(({ type }) => type === "CARD_REVEALED")).toHaveLength(4);
    const records = (await room.history(a, 0)).rows;
    expect(records.map(({ foldResult, totalBet }) => [foldResult, totalBet])).toEqual([
        [loser.id === b.id ? "FOLD_LOSS" : "FOLD_WIN", wagers[1]], [loser.id === a.id ? "FOLD_LOSS" : "FOLD_WIN", wagers[0]]
    ]);
    const next = await command(b, "next", await command(a, "next", result));
    expect(next.game.round).toMatchObject({ phase: "BETTING", starterId: b.id, initialBet: null, bets: {}, rulesVersion: result.game.round.rulesVersion });
    expect(next.game.round.individualBets ?? false).toBe(false);
    await expect(command(loser, "action", next, { action: "fold", roundId: result.game.round.id })).rejects.toMatchObject({ code: "STALE_ROUND" });
});

it("같은 버전의 히트와 벳, 레이즈와 폴드는 각각 하나만 커밋된다", async () => {
    const { room, a, b, command, start, bet } = setup();
    const active = await bet(await start());
    const actions = await Promise.allSettled([
        command(a, "action", active, { action: "bet", amount: 150 }), command(a, "action", active, { action: "hit" })
    ]);
    expect(actions.filter(({ status }) => status === "fulfilled")).toHaveLength(1);
    let state = await room.read(a);
    if (state.game.round.phase === "PLAYER_TURN") state = await command(a, "action", state, { action: "bet", amount: 150 });
    const responses = await Promise.allSettled([
        command(b, "action", state, { action: "raise", amount: 200 }), command(b, "action", state, { action: "fold" })
    ]);
    expect(responses.filter(({ status }) => status === "fulfilled")).toHaveLength(1);
    const current = await room.read(a);
    if (current.game.round.phase === "ROUND_RESULT") {
        expect(current.players.map(({ chips }) => chips)).toEqual([1100, 900]);
        expect(current.historyCount).toBe(2);
    } else {
        expect(current.game.round.offer).toMatchObject({ amount: 200, responderId: a.id });
        expect(current.players.map(({ chips }) => chips)).toEqual([850, 800]);
        expect(current.historyCount).toBe(0);
    }
});

it.each(["call", "end", "expire"])("추가 베팅 중 재접속 후 %s는 미수락 베팅을 일관되게 처리", async (method) => {
    const { room, a, b, command, start, bet, advance } = setup();
    const active = await bet(await start());
    const first = await command(a, "action", active, { action: "bet", amount: 150 });
    const raised = await command(b, "action", first, { action: "raise", amount: 200 });
    await command(a, "leave", raised);
    const paused = await room.read(b);
    expect(paused.game.actions).toEqual([]);
    expect(paused.game.round).toEqual(raised.game.round);
    expect(paused.players.map(({ chips }) => chips)).toEqual([850, 800]);
    const returned = { ...a, sid: randomUUID() };
    const resumed = await room.join(returned);
    await expect(room.read(a)).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    expect(resumed.game.round).toEqual((await room.read(returned)).game.round);
    expect(resumed.game.round).toMatchObject({ turn: active.game.round.turn, offer: { responderId: a.id, amount: 200 } });
    expect(resumed.game.betting.callAmount).toBe(50);
    if (method === "call") {
        const called = await command(returned, "action", resumed, { action: "call" });
        expect(called.game.round).toMatchObject({ phase: "PLAYER_TURN", turn: active.game.round.turn, offer: null });
        expect(called.players.map(({ chips }) => chips)).toEqual([800, 800]);
        return;
    }
    if (method === "end") await command(b, "end", resumed, { gameId: resumed.game.id });
    else advance(OFFLINE + RECONNECT);
    const closed = await room.read(returned, true);
    expect(closed).toMatchObject({ game: null, historyCount: 0 });
    expect(closed.players.map(({ chips, rounds }) => [chips, rounds])).toEqual([[1000, 0], [1000, 0]]);
    expect((await room.read(returned)).players).toEqual(closed.players);
});

it.each([
    ["베팅 전", 0, null, [1000, 1000]],
    ["한쪽만 베팅", 1, null, [1000, 1000]],
    ["양쪽 베팅과 카드 배분", 2, null, [900, 900]],
    ["저장된 스플릿", 2, { split: true }, [800, 900]],
    ["저장된 더블 다운", 2, { doubled: true }, [800, 900]],
    ["저장된 스플릿과 더블 다운", 2, { split: true, doubled: true }, [700, 900]]
])("%s 이후 즉시 종료는 차감된 베팅만 돌려주고 전적을 만들지 않음", async (_, confirmations, legacy, balances) => {
    const { room, a, b, command, start, bet, repository, restoreLegacy } = setup();
    const started = await start();
    let active = started;
    if (confirmations === 1) active = await command(a, "propose", started, { amount: 100 });
    if (confirmations === 2) active = await bet(started);
    if (legacy) active = await restoreLegacy(legacy);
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
    const first = await finish(await bet(await start(), 150));
    const history = await room.history(a, 0);
    const ready = await command(a, "next", first);
    const second = await command(b, "next", ready);
    await expect(command(a, "end", first, { gameId: first.game.id })).rejects.toMatchObject({ code: "STALE_ROUND" });
    const active = await bet(second, 120);
    const ended = await command(a, "end", active, { gameId: active.game.id });
    expect(ended.players).toEqual(first.players.map((player) => ({ ...player, ready: false })));
    expect(await room.history(b, 0)).toEqual(history);
});

it.each(["hit", "stand", "double", "split"])("%s과 동시에 종료해도 취소된 라운드의 잔액이 정확함", async (action) => {
    const { room, a, b, command, start, bet } = setup();
    const snapshot = await bet(await start());
    const [acted] = await Promise.allSettled([command(a, "action", snapshot, { action }), command(b, "end", snapshot, { gameId: snapshot.game.id })]);
    if (["double", "split"].includes(action)) expect(acted).toMatchObject({ status: "rejected", reason: { code: "UNSUPPORTED_ACTION" } });
    const end = await room.read(a);
    expect(end).toMatchObject({ game: null, historyCount: 0 });
    expect(end.players.map(({ chips, rounds, profit }) => [chips, rounds, profit])).toEqual([[1000, 0, 0], [1000, 0, 0]]);
});

it.each([true, false])("종료 우선=%s일 때 마지막 스탠드와 종료가 먼저 기록된 결과를 따름", async (endFirst) => {
    const { room, a, b, command, start, bet, repository } = setup();
    const turn = await command(a, "action", await bet(await start(), 150), { action: "stand" });
    const close = () => command(a, "end", turn, { gameId: turn.game.id });
    const settle = () => command(b, "action", turn, { action: "stand" });
    const commit = repository.commit;
    let waiting;
    const delayed = new Promise((resolve) => { waiting = resolve; });
    let release;
    const resume = new Promise((resolve) => { release = resolve; });
    repository.commit = async (before, after, entries, reward) => {
        if ((JSON.parse(after).game !== null) === endFirst) {
            waiting();
            await resume;
        }
        return commit(before, after, entries, reward);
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
    expect(current.players.map(({ chips, rounds }) => [chips, rounds])).toEqual(endFirst ? [[1000, 0], [1000, 0]] : [[850, 1], [1143, 1]]);
    expect(current.players.map(({ gold }) => gold)).toEqual([0, endFirst ? 0 : 1]);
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

it("초기 베팅, 세션별 최초 카드와 행동, 정산 재시도 및 전적", async () => {
    const { room, a, b, command, start, bet, repository } = setup(100, ["8", "10", "7", "9"]);
    const dealt = await bet(await start(), 100);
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
        for (const key of ["score", "soft", "natural", "bust", "result", "paid"]) expect(otherHand).not.toHaveProperty(key);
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
    expect(first.players.map(({ chips, wins, games }) => [chips, wins, games])).toEqual([[0, 0, 1], [195, 1, 1]]);
    expect((await room.history(a, 0)).rows).toHaveLength(2);
    const shop = createShop({ repository, names: {}, clock: () => 1000 });
    await shop.rescue(a, { requestId: randomUUID() });
    expect((await room.read(a)).players[0]).toMatchObject({ chips: 10, losses: 1, profit: -100, refills: 0, refillChips: 0 });
});

it("스플릿과 더블 다운을 한 저장 라운드를 복원해 최초 카드 비공개와 각 지급을 보존한다", async () => {
    const { room, a, b, command, start, bet, restoreLegacy } = setup(1000, ["8", "10", "8", "Q", "3", "K", "8", "3"]);
    let state = await bet(await start());
    const initial = (await room.read(b)).game.round.hands[a.id][0].cards;
    state = await restoreLegacy({ split: true, doubled: true });
    const split = (await room.read(b)).game.round.hands[a.id];
    expect(split.map(({ cards }) => cards[0])).toEqual(initial);
    expect(split.map(({ cards }) => cards[1].rank)).toEqual(["3", "K"]);
    expect(state.game.round.turn).toEqual({ id: a.id, index: 1 });
    const doubled = (await room.read(b)).game.round;
    expect(doubled.hands[a.id][0]).toMatchObject({ done: true, bet: 200 });
    expect(doubled.events.find(({ type }) => type === "HAND_FINISHED")).not.toHaveProperty("reason");
    expect(doubled.events.find(({ type }) => type === "CARD_DRAWN")).toMatchObject({ card: { rank: "8" } });
    expect(doubled.events.find(({ type }) => type === "CARD_DRAWN")).not.toHaveProperty("score");
    state = await command(a, "action", state, { action: "hit" });
    const hit = await room.read(b);
    expect(hit.game.round.hands[a.id][1].cards.map(({ rank }) => rank)).toEqual([undefined, "K", "3"]);
    expect(hit.game.round.turn).toEqual({ id: a.id, index: 1 });
    state = await command(a, "action", state, { action: "stand" });
    state = await command(b, "action", state, { action: "stand" });
    expect(state.game.round.hands[a.id].map(({ result, paid }) => [result, paid])).toEqual([["LOSE", 0], ["WIN", 200]]);
    expect(state.game.round.hands[b.id][0].result).toBe("LOSE");
    const history = await room.history(a, 0);
    expect(history.rows.find(({ playerId }) => playerId === a.id)).toMatchObject({
        rulesVersion: 5, totalBet: 300, goldEarned: 1,
        hands: [{ bet: 200, score: 19, result: "LOSE", paid: 0 }, { bet: 100, score: 21, result: "WIN", paid: 200 }]
    });
    const firstAgreed = await command(a, "next", state);
    const next = await command(b, "next", firstAgreed);
    expect(next.game.round).toMatchObject({ number: 2, starterId: b.id, phase: "BETTING" });
    expect((await bet(next)).game.round.turn.id).toBe(b.id);
    expect(await room.history(b, 0)).toEqual(history);
});

it("내추럴은 내 차례를 유지하고 상대의 OVER 21은 스탠드 전까지 확정하지 않음", async () => {
    const { a, b, command, start, bet, room } = setup(1000, ["A", "8", "K", "8", "8"]);
    const dealt = await bet(await start());
    expect(dealt.game.round.turn.id).toBe(a.id);
    expect(dealt.game.round.hands[a.id][0]).toMatchObject({ natural: true, score: 21, done: false });
    const other = (await room.read(b)).game.round;
    expect(other.events.filter(({ playerId }) => playerId === a.id).every((event) => !Object.hasOwn(event, "natural"))).toBe(true);
    const stood = await command(a, "action", dealt, { action: "stand" });
    expect(stood.game.round.turn.id).toBe(b.id);
    expect((await room.history(b, 0)).rows).toEqual([]);
    const over = await command(b, "action", stood, { action: "hit" });
    expect(over.game.round.hands[b.id][0]).toMatchObject({ score: 24, bust: false, done: false });
    const result = await command(b, "action", over, { action: "stand" });
    expect(result.game.round.hands[a.id][0].result).toBe("BLACKJACK");
    expect(result.game.round.hands[b.id][0].result).toBe("BUST");
});

it("이전 라운드에서 재접속 시 활성 핸드를 유지하고 만료 시 개별 베팅도 한 번 반환", async () => {
    const { room, a, b, command, start, bet, advance, restoreLegacy } = setup();
    await bet(await start());
    const doubled = await restoreLegacy({ split: true, doubled: true });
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

it.each([1, 2].flatMap((schema) => ["BETTING", "PLAYER_TURN", "ROUND_RESULT"].map((phase) => [schema, phase])))(
    "스키마 %i의 %s 이관은 미정산 베팅만 반환하고 인증, 설정, 전적을 유지", async (schema, phase) => {
    const { room, a, b, prepare, repository } = setup();
    await prepare();
    const raw = await repository.read();
    const state = JSON.parse(raw);
    state.schema = schema;
    if (schema === 1) delete state.historyGeneration;
    state.settings = { ...DEFAULTS, decks: 2, soft17: "Hit" };
    delete state.settings.negativeCards;
    delete state.settings.negativeCardCounts;
    delete state.settings.targetScore;
    state.historyCount = 1;
    state.players[a.id].rounds = 17;
    state.players[a.id].profit = 150;
    delete state.players[a.id].foldWins;
    delete state.players[a.id].foldLosses;
    state.players[a.id].chips = 850;
    state.players[b.id].chips = 900;
    state.game = {
        id: "legacy-game", settings: state.settings, startedAt: 1000,
        round: { id: "legacy-round", phase, rulesVersion: schema, hands: { [a.id]: [{ bet: 100 }, { bet: 50 }], [b.id]: [{ bet: 100 }] }, dealer: [{ id: "legacy-dealer" }] }
    };
    const legacy = { roundId: "legacy-settled", hands: [], balance: 1000, ...(schema === 1 ? { dealer: [{ rank: "8", suit: "♠" }] } : { rulesVersion: 2 }) };
    await repository.commit(raw, JSON.stringify(state), [{ index: 0, record: legacy }]);
    await Promise.all([room.read(a), room.settings(b)]);
    const current = await room.read(a);
    expect(current.game).toBeNull();
    expect(current.settings).toEqual({ ...DEFAULTS, decks: 2 });
    expect(current.players[0]).toMatchObject({ rounds: 17, profit: 150, foldWins: 0, foldLosses: 0 });
    expect(current.players.map(({ chips }) => chips)).toEqual(phase === "PLAYER_TURN" ? [1000, 1000] : [850, 900]);
    expect((await room.history(b, 0)).rows).toEqual([{
        ...legacy, rulesVersion: schema, targetScore: 21, negativeCardCounts: DEFAULTS.negativeCardCounts
    }]);
    expect(JSON.parse(await repository.read())).toMatchObject({ schema: 7, historyGeneration: 0 });
});

it.each([true, false])("스키마 3의 활성 게임에서 마이너스 사용=%s, 기존 덱과 진행 상태를 보존한다", async (negativeCards) => {
    const nextRank = negativeCards ? "-3" : "2";
    const { room, a, b, command, start, bet, finish, repository } = setup(1000, ["A", "8", "K", "9", nextRank, "7"]);
    const playing = await bet(await start());
    const offered = await command(a, "action", playing, { action: "bet", amount: 150 });
    const raw = await repository.read();
    const old = JSON.parse(raw);
    old.schema = 3;
    seedLegacyHands(old, a.id);
    old.game.round.rulesVersion = 3;
    for (const settings of [old.settings, old.game.settings]) {
        settings.negativeCards = negativeCards;
        delete settings.negativeCardCounts;
        delete settings.targetScore;
    }
    old.game.round.deck = old.game.round.deck.map(({ rank, suit }) => ({ rank, suit }));
    const historicalRecord = { roundId: "earlier", rulesVersion: 3, hands: [], balance: 1000 };
    old.historyCount = 1;
    await repository.commit(raw, JSON.stringify(old), [{ index: 0, record: historicalRecord }]);

    const resumed = await room.read(a);
    expect(resumed.game).toMatchObject({
        id: offered.game.id, settings: { targetScore: 21, negativeCards, negativeCardCounts: DEFAULTS.negativeCardCounts },
        round: { id: offered.game.round.id, phase: "WAGER_TURN", rulesVersion: 3, turn: offered.game.round.turn, offer: offered.game.round.offer }
    });
    expect(resumed.players.map(({ chips }) => chips)).toEqual([850, 900]);
    expect(JSON.parse(await repository.read())).toMatchObject({ schema: 7, game: { round: { deck: old.game.round.deck } } });
    const called = await command(b, "action", resumed, { action: "call" });
    const hit = await command(a, "action", called, { action: "hit" });
    expect(hit.game.round.hands[a.id][0].cards.at(-1)).toMatchObject({ rank: nextRank, id: expect.stringMatching(/^[a-f0-9-]{36}$/) });
    const settled = await finish(hit);
    const history = (await room.history(b, 0)).rows;
    expect(history[0]).toMatchObject({ rulesVersion: 3, targetScore: 21, negativeCards, negativeCardCounts: DEFAULTS.negativeCardCounts });
    expect(history[2]).toEqual({ ...historicalRecord, targetScore: 21, negativeCardCounts: DEFAULTS.negativeCardCounts });
    const next = await command(b, "next", await command(a, "next", settled));
    expect(next.game).toMatchObject({ settings: resumed.game.settings, round: { number: 2, rulesVersion: 3 } });
});

it("서버는 방장의 설정을 검증하고 OFF를 거쳐 복원한 카드 수로 실제 덱을 만든다", async () => {
    const { room, a, b, command, prepare, bet, repository } = setup(1000, null);
    const ready = await prepare();
    const settings = { ...DEFAULTS, decks: 2, negativeCardCounts: { "-1": 6, "-2": 3, "-3": 0 }, payout: "6:5" };
    const invalidSettings = [
        { ...settings, targetScore: 25 },
        ...[-1, 20, 31, "30", null, undefined].map((eventChance) => ({ ...settings, eventChance })),
        ...[0, 11, 2.5, "3", null].map((abilityCount) => ({ ...settings, abilityCount })),
        { ...settings, abilities: "true" },
        ...[-1, 7, 3.5, "4", null].map((count) => ({ ...settings, negativeCardCounts: { ...settings.negativeCardCounts, "-1": count } })),
        { ...settings, negativeCards: false, negativeCardCounts: { ...settings.negativeCardCounts, "-4": 1 } },
        { ...settings, negativeCardCounts: { "-1": 6, "-2": 3 } },
        { ...settings, negativeCardCounts: null },
        { ...settings, decks: 3 }
    ];
    for (const invalid of invalidSettings) {
        await expect(command(a, "settings", ready, { settings: invalid })).rejects.toMatchObject({ code: "INVALID_SETTINGS" });
    }
    await expect(command(b, "settings", ready, { settings })).rejects.toMatchObject({ code: "FORBIDDEN" });
    const disabled = await command(a, "settings", ready, { settings: { ...settings, negativeCards: false } });
    expect(disabled.players.every(({ ready }) => !ready)).toBe(true);
    expect((await room.read(b)).settings).toEqual({ ...settings, negativeCards: false });
    const enabled = await command(a, "settings", disabled, { settings: { ...disabled.settings, negativeCards: true } });
    expect(enabled.settings).toEqual(settings);
    const started = await command(a, "start", await prepare());
    const active = await bet(started);
    expect(active.game).toMatchObject({ settings, round: { deckRemaining: 118, rulesVersion: RULES_VERSION } });
    await expect(command(a, "settings", active, { settings: DEFAULTS })).rejects.toMatchObject({ code: "ACTIVE_GAME" });
    const { game: { round } } = JSON.parse(await repository.read());
    const deck = [...round.deck, ...IDS.flatMap((id) => round.hands[id][0].cards)];
    expect(deck).toHaveLength(122);
    expect(new Set(deck.map(({ id }) => id)).size).toBe(122);
    expect(deck.filter(({ rank }) => rank === "-1")).toHaveLength(12);
    expect(deck.filter(({ rank }) => rank === "-2")).toHaveLength(6);
    expect(deck.filter(({ rank }) => rank === "-3")).toHaveLength(0);
});

it("정산 기록의 목표 점수와 카드 구성은 이후 대기실 설정 변경에 영향을 받지 않는다", async () => {
    const { room, a, b, command, prepare, bet } = setup(1000, ["A", "8", "K", "9", "4"], { randomRound: (max) => max === 21 ? 10 : max - 1 });
    const settings = { ...DEFAULTS, decks: 1, negativeCards: false, negativeCardCounts: { "-1": 2, "-2": 5, "-3": 1 } };
    await command(a, "settings", await prepare(), { settings });
    const dealt = await bet(await command(a, "start", await prepare()));
    const hit = await command(a, "action", dealt, { action: "hit" });
    expect(hit.game.round.hands[a.id][0]).toMatchObject({ natural: false, score: 25, bust: false, done: false });
    const stood = await command(a, "action", hit, { action: "stand" });
    const settled = await command(b, "action", stood, { action: "stand" });
    const lobby = await command(a, "lobby", settled);
    await command(a, "settings", lobby, { settings: DEFAULTS });
    const { rows } = await room.history(b, 0);
    for (const row of rows) expect(row).toMatchObject({
        targetScore: 25, decks: 1, negativeCards: false, negativeCardCounts: settings.negativeCardCounts
    });
    expect(rows.find(({ playerId }) => playerId === a.id).hands[0]).toMatchObject({ score: 25, result: "WIN", paid: 195 });
});

it("목표·행운의 숫자는 초기 베팅 전 양쪽에 공개되며 재접속과 중복 라운드 요청으로 바뀌지 않는다", async () => {
    const draws = [20, 0, 2, 5, 20, 99];
    const { room, a, b, command, start, bet, finish, advance } = setup(1000, undefined, { randomRound: () => draws.shift() });
    const started = await start();
    const rules = { targetScore: 35, event: { type: "luckyNumber", luckyNumber: 7 } };
    expect(started.game.round).toMatchObject({ ...rules, phase: "BETTING", initialBet: null });
    expect((await room.read(b)).game.round).toMatchObject(rules);
    const active = await bet(started);
    await command(b, "leave", active);
    advance(2000);
    expect((await room.read(a, true)).game).toMatchObject({ paused: true, round: rules });
    expect((await room.join({ ...b, sid: b.sid })).game.round).toMatchObject(rules);
    const settled = await finish(await room.read(a));
    const agreed = await command(a, "next", settled);
    const requestId = randomUUID();
    const next = await command(b, "next", agreed, undefined, requestId);
    expect(next.game.round).toMatchObject({ number: 2, targetScore: 35, event: null });
    expect((await command(b, "next", agreed, undefined, requestId)).game.round).toEqual(next.game.round);
    expect(draws).toEqual([]);
});

it("라운드 생성 CAS가 접속 갱신과 경합해도 같은 추첨과 인벤토리를 다시 사용한다", async () => {
    const draws = [7, 0, 1, 12, 99];
    let picks = 0;
    const { a, b, command, prepare, bet, finish, repository } = setup(1000, undefined, {
        randomRound: () => draws.shift(), randomAbility: () => { picks++; return 2; }
    });
    const attemptWithHeartbeat = async (operation) => {
        const commit = repository.commit;
        repository.commit = async (before, after, entries, reward) => {
            repository.commit = commit;
            const state = JSON.parse(before);
            state.revision++;
            await commit(before, JSON.stringify(state), []);
            expect(JSON.parse(after).version).toBeGreaterThan(state.version);
            expect(entries).toEqual([]);
            expect(reward).toBeNull();
            return false;
        };
        return operation();
    };
    const ready = await prepare();
    const started = await attemptWithHeartbeat(() => command(a, "start", ready));
    expect(started.game.round).toMatchObject({ targetScore: 22, event: { type: "goldenCard" } });
    expect(picks).toBe(6);
    const settled = await finish(await bet(started));
    const agreed = await command(a, "next", settled);
    const next = await attemptWithHeartbeat(() => command(b, "next", agreed));
    expect(next.game.round).toMatchObject({ number: 2, targetScore: 27, event: null });
    expect(draws).toEqual([]);
    expect(picks).toBe(6);
});

it("스키마 4 게임의 고정 목표와 베팅을 보존하고 새 라운드에도 이벤트를 소급하지 않는다", async () => {
    const { room, a, b, command, start, bet, finish, repository } = setup();
    const active = await bet(await start());
    const before = await repository.read();
    const old = JSON.parse(before);
    old.schema = 4;
    seedLegacyHands(old, a.id);
    old.settings.targetScore = 29;
    old.game.settings.targetScore = 29;
    old.game.round.rulesVersion = 4;
    delete old.game.round.targetScore;
    delete old.game.round.event;
    await repository.commit(before, JSON.stringify(old), []);
    const resumed = await room.read(a);
    expect(resumed.settings).not.toHaveProperty("targetScore");
    expect(resumed.game).toMatchObject({ id: active.game.id, round: { targetScore: 29, event: null, initialBet: 100, turn: active.game.round.turn } });
    const settled = await finish(resumed);
    const next = await command(b, "next", await command(a, "next", settled));
    expect(next.game.round).toMatchObject({ targetScore: 29, rulesVersion: 4, event: null });
    expect((await room.history(a, 0)).rows.every((row) => row.targetScore === 29 && !row.event)).toBe(true);
});

it("이전 스키마의 Choice 대기, 개별 베팅과 재접속 유예를 이어서 처리한다", async () => {
    const { a, b, command, room, start, bet, repository, restoreLegacy, restoreChoice } = setup(1000, ["8", "10", "8", "9", "3", "K", "8", "3", "4"]);
    await bet(await start());
    await restoreLegacy({ split: true, doubled: true });
    const dealt = await restoreChoice(5);
    const pending = await command(a, "ability", dealt, { gameId: dealt.game.id, abilityId: dealt.game.abilities.items[0].id });
    const choice = pending.game.abilities.choice;
    expect(choice.options.map(({ rank }) => rank)).toEqual(["3", "4"]);
    await command(b, "leave", pending);
    const before = await repository.read();
    const legacy = JSON.parse(before);
    legacy.schema = 5;
    const saved = JSON.stringify(legacy);
    await repository.commit(before, saved, []);
    await expect(command(a, "action", pending, { action: "double" })).rejects.toMatchObject({ code: "UNSUPPORTED_ACTION" });
    expect(await repository.read()).toBe(saved);
    const paused = await room.read(a);
    expect(paused.game).toMatchObject({ paused: true, round: { turn: { id: a.id, index: 1 } }, abilities: { choice } });
    expect(paused.players.map(({ chips, gold }) => [chips, gold])).toEqual([[700, 0], [900, 0]]);
    await room.join(b);
    const reconnected = await room.read(a);
    expect(reconnected.game.abilities.choice).toEqual(choice);
    const picked = await command(a, "choose", reconnected, { gameId: dealt.game.id, cardId: choice.options[0].id });
    expect(picked.game.round.hands[a.id].map(({ bet, cards }) => [bet, cards.length])).toEqual([[200, 3], [100, 3]]);
    expect(picked.game.round.turn).toEqual({ id: a.id, index: 1 });
});

it("이전 공통 베팅 제안은 미수락 차액과 카드 차례를 보존한 채 콜할 수 있다", async () => {
    const { a, b, command, room, start, bet, restoreLegacy } = setup();
    await command(a, "action", await bet(await start()), { action: "bet", amount: 150 });
    const pending = await restoreLegacy();
    expect(pending.game.round.hands[a.id][0].bet).toBe(100);
    expect(pending.game.round.bets[a.id]).toBe(150);
    const called = await command(b, "action", pending, { action: "call" });
    expect(called.game.round.hands[a.id][0].bet).toBe(150);
    expect(called.game.round.turn).toEqual({ id: a.id, index: 0 });
    expect((await room.read(a)).players.map(({ chips }) => chips)).toEqual([850, 850]);
});

it("완료된 더블 다운과 다중 핸드 결과를 재계산하지 않고 조회한다", async () => {
    const { room, a, prepare, repository } = setup(1000, undefined, { initialGold: { PLAYER_ONE: 17 } });
    await prepare();
    const before = await repository.read();
    const state = JSON.parse(before);
    state.schema = 5;
    state.historyCount = 2;
    const records = [
        { rulesVersion: 5, roundId: "historical-double", playerId: a.id, targetScore: 21, hands: [{ bet: 200, score: 20, result: "WIN", paid: 400 }], balance: 1200, goldEarned: 1 },
        { rulesVersion: 5, roundId: "historical-split", playerId: a.id, targetScore: 28, event: { type: "luckyNumber", luckyNumber: 7 }, ability: "copy",
            hands: [{ split: true, bet: 120, score: 24, result: "WIN", paid: 300, luckyBonus: 60 }, { split: true, bet: 120, score: 19, result: "LOSE", paid: 0 }], balance: 1260, goldEarned: 1 }
    ];
    await repository.commit(before, JSON.stringify(state), records.map((record, index) => ({ index, record })));
    const { rows } = await room.history(a, 0);
    expect(rows.reverse()).toEqual(records.map((record) => ({ ...record, negativeCardCounts: DEFAULTS.negativeCardCounts })));
    expect(await repository.history([0, 1], 0)).toEqual(records);
    expect((await room.read(a)).players[0].gold).toBe(17);
});

it("선택 능력의 차감과 후보 확정은 중복 요청과 재접속에도 한 번만 일어난다", async () => {
    const ranks = ["K", "7", "Q", "8", "5", "-3", "2"];
    const { room, a, b, command, prepare, bet, finish, restoreChoice, repository } = setup(1000, ranks);
    const ready = await prepare();
    const startId = randomUUID();
    const [started, replay] = await Promise.all([command(a, "start", ready, undefined, startId), command(a, "start", ready, undefined, startId)]);
    expect(replay.game.abilities.items).toEqual(started.game.abilities.items);
    expect(started.game.abilities.items).toHaveLength(3);
    const theirs = (await room.read(b)).game.abilities;
    expect(theirs.remaining[a.id]).toBe(3);
    expect(theirs.items.map(({ id }) => id)).not.toContain(started.game.abilities.items[0].id);
    const { id: abilityId } = started.game.abilities.items[0];
    const details = { gameId: started.game.id, abilityId };
    await expect(command(a, "ability", started, details)).rejects.toMatchObject({ code: "INVALID_ABILITY" });
    const active = await bet(await restoreChoice());
    const requestId = randomUUID();
    const [pending, duplicate] = await Promise.all([command(a, "ability", active, details, requestId), command(a, "ability", active, details, requestId)]);
    expect(pending.game.abilities.choice).toEqual(duplicate.game.abilities.choice);
    expect(pending.game.abilities.items).toHaveLength(2);
    expect(pending.game.actions).toEqual([]);
    expect((await room.read(b)).game.abilities.choice).toEqual({ playerId: a.id });
    await expect(command(a, "action", pending, { action: "stand" })).rejects.toMatchObject({ code: "INVALID_ACTION" });
    const { options } = pending.game.abilities.choice;
    const choice = { gameId: pending.game.id, cardId: options[0].id };
    await expect(command(b, "choose", pending, choice)).rejects.toMatchObject({ code: "INVALID_ABILITY" });
    await command(b, "leave", pending);
    await expect(command(a, "choose", await room.read(a), choice)).rejects.toMatchObject({ code: "PAUSED" });
    await room.join(b);
    const reconnected = await room.read(a);
    expect(reconnected.game.abilities.choice.options).toEqual(options);
    const responses = await Promise.allSettled([command(a, "choose", reconnected, choice), command(a, "choose", reconnected, { ...choice, cardId: options[1].id })]);
    expect(responses.filter(({ status }) => status === "fulfilled")).toHaveLength(1);
    const chosen = await room.read(a);
    const kept = chosen.game.round.hands[a.id][0].cards.at(-1);
    const transferred = options.find(({ id }) => id !== kept.id);
    expect((await room.read(b)).game.round.hands[b.id][0].cards.at(-1)).toEqual(transferred);
    expect(chosen.game.round.hands[b.id][0].cards.at(-1)).toEqual(transferred);
    expect(JSON.parse(await repository.read()).game.round.discard).toEqual([]);
    const settled = await finish(chosen);
    expect(settled.game.abilities.used).toEqual({ [a.id]: "choice" });
    const next = await command(b, "next", await command(a, "next", settled));
    expect(next.game.abilities).toMatchObject({ remaining: { [a.id]: 2, [b.id]: 3 }, used: {}, choice: null });
    await expect(command(a, "choose", chosen, choice)).rejects.toMatchObject({ code: "STALE_ROUND" });
    const end = await command(a, "end", next, { gameId: next.game.id });
    expect(end.game).toBeNull();
    expect(JSON.parse(await repository.read()).lastGame).not.toHaveProperty("inventories");
});

it("소거의 단일 후보 선택은 CAS 재시도와 성공한 요청 재전송 및 새로고침에서 유지된다", async () => {
    let draws = 0;
    const { a, b, room, start, bet, command, repository } = setup(1000, ["8", "6", "9", "7", "4", "-1"], {
        randomAbility: () => 6, randomEffect: () => draws++ % 2
    });
    let view = await bet(await start());
    view = await command(a, "action", view, { action: "hit" });
    view = await command(a, "action", view, { action: "hit" });
    const [removed, kept] = view.game.round.hands[a.id][0].cards.slice(2);
    view = await command(a, "action", view, { action: "stand" });
    const { id: abilityId } = (await room.read(b)).game.abilities.items[0];
    const commit = repository.commit;
    repository.commit = async (before, _after, entries) => {
        repository.commit = commit;
        const heartbeat = JSON.parse(before);
        heartbeat.revision++;
        await commit(before, JSON.stringify(heartbeat), entries);
        return false;
    };
    const requestId = randomUUID();
    const body = { gameId: view.game.id, abilityId };
    const erased = await command(b, "ability", view, body, requestId);
    expect(await command(b, "ability", view, body, requestId)).toEqual(erased);
    const restored = await room.read(b);
    expect(draws).toBe(1);
    expect(restored.game.abilities.items).toHaveLength(2);
    expect(restored.game.round.hands[a.id][0].cards.slice(2)).toEqual([kept]);
    expect(restored.game.round.events.filter(({ type, ability }) => type === "ABILITY_USED" && ability === "erase")).toEqual([
        expect.objectContaining({ removedCard: removed })
    ]);
    expect(restored.game.round.events).toContainEqual(expect.objectContaining({ type: "HAND_REOPENED", playerId: a.id }));
});

it.each(["hit", "stand", "bet", "fold"])("능력과 %s 요청이 경합해도 한 번의 CAS만 반영한다", async (action) => {
    const { a, b, room, start, bet, command, restoreChoice } = setup(1000, ["K", "7", "Q", "8", "5", "-3", "2"]);
    await start();
    const active = await bet(await restoreChoice());
    const abilityId = active.game.abilities.items[0].id;
    const mutations = await Promise.allSettled([
        command(a, "ability", active, { gameId: active.game.id, abilityId }),
        command(a, "action", active, { action, amount: 140 })
    ]);
    expect(mutations.filter(({ status }) => status === "fulfilled")).toHaveLength(1);
    const choiceStarted = mutations[0].status === "fulfilled";
    const current = await room.read(b);
    expect(current.game.abilities.remaining[a.id]).toBe(choiceStarted ? 2 : 3);
    expect(Boolean(current.game.abilities.choice)).toBe(choiceStarted);
});

it("능력 봉쇄가 후보에 있으면 소모 없이 적용되고 다음 라운드에 같은 인벤토리를 복원한다", async () => {
    const values = [6, 0, 4, 6, 99];
    const { a, b, command, start, bet, finish } = setup(1000, undefined, { randomRound: () => values.shift(), randomAbility: () => 6 });
    const active = await bet(await start());
    const items = active.game.abilities.items;
    expect(active.game.round.event).toEqual({ type: "abilityLock" });
    expect(items.every(({ reason }) => reason.includes("능력 봉쇄"))).toBe(true);
    await expect(command(a, "ability", active, { gameId: active.game.id, abilityId: items[0].id })).rejects.toMatchObject({ code: "INVALID_ABILITY" });
    const settled = await finish(active);
    await command(b, "next", settled);
    const next = await command(a, "next", settled);
    expect(next.game.abilities.items.map(({ id, type }) => ({ id, type }))).toEqual(items.map(({ id, type }) => ({ id, type })));
    expect(next.game.round.event).toBeNull();
});

it.each([
    { label: "일반 승리", ranks: ["K", "8", "Q", "9"], actions: ["stand", "stand"], gold: [1, 0] },
    { label: "내추럴 블랙잭", ranks: ["A", "8", "Q", "9"], actions: ["stand", "stand"], gold: [1, 0] },
    { label: "동점", ranks: ["K", "K", "8", "8"], actions: ["stand", "stand"], gold: [0, 0] },
    { label: "양쪽 버스트", ranks: ["K", "K", "Q", "Q", "2", "3"], actions: ["hit", "stand", "hit", "stand"], gold: [0, 0] },
    { label: "폴드", ranks: ["K", "8", "Q", "9"], actions: ["fold"], gold: [0, 1] },
    { label: "저장된 스플릿 두 핸드 이김", ranks: ["8", "7", "8", "8", "K", "K"], actions: ["stand", "stand", "stand"], legacy: true, gold: [1, 0] },
    { label: "저장된 스플릿 최고 핸드 동점", ranks: ["8", "9", "8", "9", "K", "7"], actions: ["stand", "stand", "stand"], legacy: true, gold: [0, 0] }
])("$label이면 라운드에 한 번만 골드를 지급한다", async ({ ranks, actions, legacy, gold }) => {
    const { a, b, bet, command, restoreLegacy, room, start } = setup(1000, ranks);
    let view = await bet(await start());
    if (legacy) view = await restoreLegacy({ split: true });
    expect(view.players.map((p) => p.gold)).toEqual([0, 0]);
    for (const action of actions) view = await command(view.game.round.turn.id === a.id ? a : b, "action", view, { action });
    expect(view.players.map((p) => p.gold)).toEqual(gold);
    expect(view.players.map((p) => p.goldEarned)).toEqual(gold);
    const history = (await room.history(a, 0)).rows;
    expect([a, b].map(({ id }) => history.find(({ playerId }) => playerId === id).goldEarned ?? 0)).toEqual(gold);
});

it.each([false, true])("황금의 축복을 사용한 쪽이 패배해도 승자에게만 두 개를 지급한다(fold=%s)", async (fold) => {
    const values = [6, 0, 2, 6];
    const { a, b, bet, command, room, start } = setup(1000, ["2", "8", "3", "10"], { randomRound: () => values.shift(), randomAbility: () => 5 });
    const active = await bet(await start());
    const details = (view) => ({ gameId: view.game.id, abilityId: view.game.abilities.items[0].id });
    let view = await command(a, "ability", active, details(active));
    expect((await room.read(b)).game.abilities.goldenBlessing).toBe(true);
    if (!fold) {
        await command(a, "action", view, { action: "stand" });
        const theirs = await room.read(b);
        expect(theirs.game.abilities.items[0].reason).toMatch(/이미 적용/);
        await expect(command(b, "ability", theirs, details(theirs))).rejects.toMatchObject({ code: "INVALID_ABILITY" });
        view = await command(b, "action", theirs, { action: "stand" });
    } else {
        view = await command(a, "action", view, { action: "fold" });
    }
    expect(view.game.round.goldReward).toEqual({ playerId: b.id, amount: 2 });
    expect(view.players.map(({ gold, chips, luckyChips, abilitiesUsed }) => [gold, chips, luckyChips, abilitiesUsed])).toEqual([[0, 900, 0, 1], [2, fold ? 1095 : 1143, fold ? 0 : 50, 0]]);
});

it("골드와 칩은 기록·전체 초기화와 로그아웃 뒤에도 남고, 이전 정산 재전송과 내역 삭제는 지급에 영향이 없다", async () => {
    const { a, b, bet, command, room, repository, start } = setup(1000, ["K", "8", "Q", "9"], { initialGold: { PLAYER_ONE: 84, PLAYER_TWO: 11 } });
    expect((await room.join(a)).players.map(({ gold }) => gold)).toEqual([84, 11]);
    const active = await bet(await start());
    const stood = await command(a, "action", active, { action: "stand" });
    const requestId = randomUUID();
    const settle = () => command(b, "action", stood, { action: "stand" }, requestId);
    const commit = repository.commit;
    repository.commit = async (...args) => {
        await commit(...args);
        throw new Error("response lost");
    };
    await expect(settle()).rejects.toThrow("response lost");
    repository.commit = commit;
    const result = await settle();
    expect(result.players.map(({ gold, goldEarned }) => [gold, goldEarned])).toEqual([[85, 1], [11, 0]]);
    const lobby = await command(a, "lobby", result);
    const resetStats = await command(a, "resetStatistics", lobby, { password: "test-room" });
    expect(resetStats.players.map(({ gold, goldEarned, chips, rounds }) => [gold, goldEarned, chips, rounds])).toEqual([[85, 0, 1095, 0], [11, 0, 900, 0]]);
    expect((await room.history(a, 0)).rows).toEqual([]);
    repository.clearHistory();
    const resetAll = await command(b, "resetAll", resetStats, { password: "test-room" });
    expect(resetAll.players.map(({ gold, chips }) => [gold, chips])).toEqual([[85, 1095], [11, 900]]);
    expect((await settle()).players.map(({ gold }) => gold)).toEqual([85, 11]);
    await expect(command(b, "action", stood, { action: "stand" })).rejects.toMatchObject({ code: "STALE_STATE" });
    const raw = await repository.read();
    await expect(repository.commit(raw, raw, [], { roundId: result.game.round.id, playerId: a.id, amount: 1 })).rejects.toThrow("GOLD_SETTLEMENT_CONFLICT");
    await command(a, "leave", resetAll);
    expect((await room.join(a)).players.map(({ gold }) => gold)).toEqual([85, 11]);
});

it("최종 정산과 전체 초기화가 경합해도 코인 지급을 보존하고 이후 초기화할 수 있다", async () => {
    const { a, b, bet, command, room, start } = setup(1000, ["K", "8", "Q", "9"]);
    const stood = await command(a, "action", await bet(await start()), { action: "stand" });
    const [settle, reset] = await Promise.allSettled([
        command(b, "action", stood, { action: "stand" }), command(a, "resetAll", stood, { password: "test-room" })
    ]);
    expect(settle.status).toBe("fulfilled");
    expect(reset.status).toBe("rejected");
    const lobby = await command(a, "lobby", await room.read(a));
    const resetAfter = await command(a, "resetAll", lobby, { password: "test-room" });
    expect(resetAfter.players.map(({ gold, goldEarned }) => [gold, goldEarned])).toEqual([[1, 0], [0, 0]]);
});

it.each(["end", "expiry"])("랜덤 능력 사용 중 %s로 취소하면 골드를 지급하지 않고 베팅을 환급한다", async (mode) => {
    const { a, b, advance, bet, command, room, start, restoreChoice } = setup();
    await start();
    const dealView = await bet(await restoreChoice());
    const pending = await command(a, "ability", dealView, { gameId: dealView.game.id, abilityId: dealView.game.abilities.items[0].id });
    if (mode === "end") await command(a, "end", pending, { gameId: pending.game.id });
    else {
        await command(b, "leave", pending);
        advance(RECONNECT);
    }
    const state = await room.read(a, true);
    expect(state.game).toBeNull();
    expect(state.players.map(({ gold, chips }) => [gold, chips])).toEqual([[0, 1000], [0, 1000]]);
    expect((await room.history(a, 0)).rows).toEqual([]);
});

it("저장된 이벤트 확률이 유효하지 않으면 준비 후에도 게임을 시작할 수 없다", async () => {
    const { room, command, a, prepare, repository } = setup();
    const ready = await prepare();
    const raw = await repository.read();
    const state = JSON.parse(raw);
    state.settings.eventChance = 31;
    await repository.commit(raw, JSON.stringify(state), []);
    expect((await room.read(a)).canStart).toBe(false);
    await expect(command(a, "start", ready)).rejects.toMatchObject({ code: "CANNOT_START" });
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

it("칩 교환과 게임 정산이 경합해도 교환액은 잔액에, 베팅 성적은 전적에 각각 남는다", async () => {
    const { room, a, command, prepare, bet, finish, repository } = setup(1000, ["10", "8", "K", "9"], { initialGold: { PLAYER_ONE: 50 } });
    const before = await prepare();
    const deal = await bet(await command(a, "start", before));
    const shop = createShop({ repository, names: {}, clock: () => 1000 });
    await Promise.all([shop.exchange(a, { quantity: 50, requestId: randomUUID() }), finish(deal)]);
    const result = await room.read(a);
    expect(result.players.map(({ chips, peak, profit, gold }) => [chips, peak, profit, gold])).toEqual([[7095, 7095, 95, 1], [900, 1000, -100, 0]]);
});

it("게임 시작과 동시에 이전 칩 수정 API를 호출해도 잔액은 보존된다", async () => {
    const { room, a, b, command, prepare } = setup();
    const before = await prepare();
    const outcomes = await Promise.allSettled([
        command(a, "start", before), command(b, "setChips", before, { chips: { [a.id]: 0, [b.id]: 0 } })
    ]);
    expect(outcomes[0].status).toBe("fulfilled");
    expect(outcomes[1].reason.code).toBe("CHIP_MANAGEMENT_REMOVED");
    const state = await room.read(a);
    expect(state.players.map(({ chips }) => chips)).toEqual([1000, 1000]);
});

it("이전 무료 충전 명령은 잔액과 전적을 그대로 보존한다", async () => {
    const { a, command, prepare, repository } = setup();
    const before = await prepare();
    const raw = await repository.read();
    await expect(command(a, "refill", before)).rejects.toMatchObject({ code: "CHIP_MANAGEMENT_REMOVED" });
    expect(await repository.read()).toBe(raw);
});

it("게임 중 변경을 차단하고 초기화와 이전 세대 기록 읽기 경합을 해결", async () => {
    const { room, a, b, command, start, bet, finish, repository, advance } = setup();
    const started = await start();
    const password = { password: "test-room" };
    const change = { chips: { [a.id]: 1, [b.id]: 2 } };
    expect(await room.settings(a)).toMatchObject({ canModify: false, roundId: started.game.round.id });
    await expect(command(a, "setChips", started, change)).rejects.toMatchObject({ code: "CHIP_MANAGEMENT_REMOVED" });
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
    expect(all.players.map(({ chips, peak, games, rounds }) => [chips, peak, games, rounds])).toEqual(nextLobby.players.map(({ chips }) => [chips, chips, 0, 0]));
    expect(await room.history(a, 0)).toEqual({ historyGeneration: 2, rows: [], next: null });
});
