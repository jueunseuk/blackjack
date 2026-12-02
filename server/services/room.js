import { randomUUID } from "node:crypto";

import { act, actionsFor, deal, DEFAULTS, IDS, isAmount, newRound, score, validSettings } from "../game/engine.js";
import { recordEvent } from "../game/events.js";

export const OFFLINE = 30_000;
export const RECONNECT = 600_000;
const HEARTBEAT = 5_000;

export class RoomError extends Error {
    constructor(code, message, status = 409) {
        super(message);
        this.code = code;
        this.status = status;
    }
}

const demand = (condition, code, message, status) => {
    if (!condition) throw new RoomError(code, message, status);
};

const profile = (chips, now) => ({
    chips, peak: chips, registeredAt: now, lastPlayedAt: null, rounds: 0, hands: 0, wins: 0, losses: 0, pushes: 0,
    blackjacks: 0, busts: 0, wagered: 0, profit: 0, refills: 0, refillChips: 0
});

const initial = (chips, now) => ({
    schema: 1, version: 0, revision: 0, historyCount: 0, host: null, ready: {}, seats: {}, settings: DEFAULTS,
    players: Object.fromEntries(IDS.map((id) => [id, profile(chips, now)])), game: null, receipts: {}, lanes: {}, updatedAt: now
});

const connected = (state, id, now) => Boolean(state.seats[id]?.sid && now < state.seats[id].seen + OFFLINE);
const allConnected = (state, now) => IDS.every((id) => connected(state, id, now));
const canAfford = (state) => IDS.every((id) => state.players[id].chips >= state.settings.min);
const canStart = (state, now) => !state.game && allConnected(state, now) && IDS.every((id) => state.ready[id]) && canAfford(state) && validSettings(state.settings);
const disconnectAt = (seat) => seat.leftAt ?? seat.seen + OFFLINE;

const endGame = (state, now, reason) => {
    const { id, settings, startedAt } = state.game;
    state.lastGame = { id, settings, startedAt, endedAt: now, reason, players: IDS };
    state.game = null;
    state.ready = {};
};

const reconcile = (state, now) => {
    const missing = IDS.filter((id) => state.seats[id] && !connected(state, id, now));
    let changed = false;
    if (state.game && missing.some((id) => now >= disconnectAt(state.seats[id]) + RECONNECT)) {
        const { round } = state.game;
        if (round.phase === "PLAYER_TURN") {
            for (const id of IDS) state.players[id].chips += round.hands[id].reduce((sum, hand) => sum + hand.bet, 0);
        }
        state.notice = "재접속 시간이 만료되어 대기실로 이동했습니다.";
        endGame(state, now, round.phase === "ROUND_RESULT" ? "DISCONNECTED" : "CANCELLED");
        changed = true;
    }
    if (!state.game) {
        for (const id of missing) {
            if (state.ready[id]) {
                delete state.ready[id];
                changed = true;
            }
        }
        const host = connected(state, state.host, now) ? state.host : IDS.find((id) => connected(state, id, now)) ?? null;
        if (host !== state.host) {
            state.host = host;
            changed = true;
        }
    }
    return changed;
};

const authenticate = (state, actor) => {
    demand(actor && state.seats[actor.id]?.sid === actor.sid, "UNAUTHORIZED", "다시 입장해 주세요.", 401);
    return actor.id;
};

const view = (state, id, names, now) => {
    const { game } = state;
    const round = game?.round;
    const reveal = round?.phase === "ROUND_RESULT";
    const dealer = reveal ? round.dealer : round?.dealer.slice(0, 1) ?? [];
    const missing = game ? IDS.filter((key) => !connected(state, key, now)) : [];
    return {
        id, version: state.version, revision: state.revision, observedAt: now, host: state.host, settings: state.settings, notice: state.notice,
        canStart: canStart(state, now), historyCount: state.historyCount,
        players: IDS.map((key) => ({ id: key, name: names[key], connected: connected(state, key, now), ready: !!state.ready[key], ...state.players[key] })),
        game: game ? {
            id: game.id, settings: game.settings, paused: !!missing.length,
            reconnectUntil: missing.length ? Math.min(...missing.map((key) => disconnectAt(state.seats[key]) + RECONNECT)) : null,
            round: { id: round.id, number: round.number, phase: round.phase, bets: round.bets, agreed: round.agreed, turn: round.turn, dealer, events: round.events ?? [],
                dealerScore: score(dealer).total, dealerHidden: dealer.length === 1,
                hands: Object.fromEntries(IDS.map((key) => [key, (round.hands[key] || []).map((hand) => ({ ...hand, score: score(hand.cards).total }))])) },
            actions: missing.length ? [] : actionsFor(state, id)
        } : null
    };
};

const lobbyOnly = (state) => demand(!state.game, "ACTIVE_GAME", "게임이 진행 중입니다.");
const requireRound = (round, phase) => demand(round?.phase === phase, "INVALID_PHASE", "현재 단계에서 실행할 수 없습니다.");

const execute = (state, id, cmd, body, now, initialChips, deckFactory) => {
    const game = state.game;
    const round = game?.round;
    const player = state.players[id];
    if (cmd === "leave") {
        state.seats[id] = { sid: null, seen: now, leftAt: now };
        delete state.ready[id];
        if (round?.phase === "ROUND_RESULT") endGame(state, now, "FINISHED");
        reconcile(state, now);
        return [];
    }
    if (cmd === "ready") {
        lobbyOnly(state);
        demand(typeof body.ready === "boolean", "INVALID_READY", "준비 상태를 확인해 주세요.", 400);
        state.ready[id] = body.ready;
    } else if (cmd === "settings") {
        lobbyOnly(state);
        demand(state.host === id, "FORBIDDEN", "방장만 설정할 수 있습니다.", 403);
        demand(validSettings(body.settings), "INVALID_SETTINGS", "게임 설정값을 확인해 주세요.", 400);
        state.settings = Object.fromEntries(Object.keys(DEFAULTS).map((key) => [key, body.settings[key]]));
        state.ready = {};
    } else if (cmd === "start") {
        demand(state.host === id, "FORBIDDEN", "방장만 시작할 수 있습니다.", 403);
        demand(canStart(state, now), "CANNOT_START", "두 플레이어의 접속 상태, 준비와 칩을 확인해 주세요.");
        delete state.notice;
        state.game = { id: randomUUID(), settings: { ...state.settings }, startedAt: now, round: newRound(1, now) };
    } else if (cmd === "refill") {
        lobbyOnly(state);
        demand(player.chips < state.settings.min, "REFILL_UNAVAILABLE", "최소 베팅 금액 미만일 때 충전할 수 있습니다.");
        player.refillChips += initialChips - player.chips;
        player.refills++;
        player.chips = initialChips;
        player.peak = Math.max(player.peak, player.chips);
    } else if (cmd === "lobby") {
        requireRound(round, "ROUND_RESULT");
        endGame(state, now, "FINISHED");
    } else {
        demand(game && allConnected(state, now), "PAUSED", "두 플레이어가 연결되면 게임을 계속할 수 있습니다.");
        if (cmd === "confirm" || cmd === "cancel") {
            requireRound(round, "BETTING");
            if (cmd === "cancel") {
                if (round.bets[id] !== undefined) recordEvent(round, "BET_CANCELLED", now, { playerId: id, amount: round.bets[id] });
                delete round.bets[id];
            } else {
                demand(round.bets[id] === undefined, "ALREADY_CONFIRMED", "이미 베팅했습니다.");
                demand(isAmount(body.amount, game.settings.min, game.settings.max), "INVALID_BET", "베팅 범위와 10칩 단위를 확인해 주세요.", 400);
                demand(body.amount <= player.chips, "INSUFFICIENT_CHIPS", "보유 칩이 부족합니다.");
                round.bets[id] = body.amount;
                recordEvent(round, "BET_CONFIRMED", now, { playerId: id, amount: body.amount });
                if (IDS.every((key) => round.bets[key] !== undefined)) return deal(state, now, deckFactory?.(game.settings.decks, round.number));
            }
        } else if (cmd === "action") {
            requireRound(round, "PLAYER_TURN");
            demand(actionsFor(state, id).includes(body.action), "INVALID_ACTION", "현재 사용할 수 없는 행동입니다.");
            return act(state, id, body.action, now);
        } else if (cmd === "next") {
            requireRound(round, "ROUND_RESULT");
            demand(canAfford(state), "INSUFFICIENT_CHIPS", "대기실로 돌아가 칩을 충전해 주세요.");
            if (!round.agreed[id]) recordEvent(round, "NEXT_AGREED", now, { playerId: id });
            round.agreed[id] = true;
            if (IDS.every((key) => round.agreed[key])) game.round = newRound(round.number + 1, now);
        }
    }
    return [];
};

export const createRoom = ({ repository, names, initialChips, clock = Date.now, deckFactory }) => {
    const transact = async (operation) => {
        for (let attempt = 0; attempt < 12; attempt++) {
            const before = await repository.read();
            const now = clock();
            let state = before ? JSON.parse(before) : initial(initialChips, now);
            if (state.schema !== 1) throw new Error("SCHEMA");
            if (reconcile(state, now)) {
                state.version++;
                state.updatedAt = now;
            }
            const checkpoint = structuredClone(state);
            let outcome;
            let failure;
            try {
                outcome = operation(state, now);
            } catch (error) {
                if (!(error instanceof RoomError) && !(error instanceof RangeError && error.message === "DECK_EMPTY")) throw error;
                failure = error instanceof RoomError ? error : new RoomError("DECK_EMPTY", "카드를 더 뽑을 수 없습니다. 다시 시도해 주세요.", 503);
                state = checkpoint;
            }
            const entries = (outcome?.history ?? []).map((record) => ({ index: state.historyCount++, record }));
            if (JSON.stringify(state) !== before) {
                state.revision++;
                if (!await repository.commit(before, JSON.stringify(state), entries)) continue;
            }
            if (failure) throw failure;
            return view(state, outcome.id, names, now);
        }
        throw new RoomError("RETRY", "요청이 많습니다. 잠시 후 다시 시도해 주세요.", 503);
    };

    return {
        join: (actor) => transact((state, now) => {
            const { id, sid } = actor;
            demand(!connected(state, id, now) || state.seats[id].sid === sid, "PROFILE_BUSY", "이미 사용 중인 프로필입니다.");
            if (state.seats[id]?.sid !== sid || !connected(state, id, now)) {
                state.seats[id] = { sid, seen: now };
                state.host ??= id;
                state.version++;
                state.updatedAt = now;
            }
            return { id };
        }),
        read: (actor, heartbeat = false) => transact((state, now) => {
            const id = authenticate(state, actor);
            if (heartbeat && now - state.seats[id].seen >= HEARTBEAT) state.seats[id].seen = now;
            if (!state.game && connected(state, id, now) && !state.host) {
                state.host = id;
                state.version++;
                state.updatedAt = now;
            }
            return { id };
        }),
        command: (actor, cmd, body) => transact((state, now) => {
            const id = authenticate(state, actor);
            demand(connected(state, id, now), "PAUSED", "연결을 복구한 후 다시 시도해 주세요.");
            const receipt = `${id}:${body.requestId}`;
            if (Object.hasOwn(state.receipts, receipt)) return { id };
            const parallel = ["ready", "confirm", "cancel", "next"].includes(cmd);
            const lane = `${id}:${cmd === "cancel" ? "confirm" : cmd}`;
            const last = Math.max(state.lanes[lane] ?? 0, state.lanes.barrier ?? 0, state.version - 128);
            demand(body.expectedVersion === state.version || (parallel && body.expectedVersion >= last && body.expectedVersion < state.version), "STALE_STATE", "게임 상태가 바뀌었습니다. 다시 시도해 주세요.");
            demand(body.roundId === (state.game?.round.id ?? null), "STALE_ROUND", "이미 다른 라운드가 시작되었습니다.");
            const history = execute(state, id, cmd, body, now, initialChips, deckFactory);
            state.version++;
            state.updatedAt = now;
            state.lanes[lane] = state.version;
            if (!parallel || history.length) state.lanes.barrier = state.version;
            state.receipts[receipt] = state.version;
            for (const [key, version] of Object.entries(state.receipts)) {
                if (version < state.version - 128) delete state.receipts[key];
            }
            return { id, history };
        }),
        history: async (actor, offset) => {
            const snapshot = await transact((state) => ({ id: authenticate(state, actor) }));
            const length = Math.max(0, Math.min(20, snapshot.historyCount - offset));
            const rows = await repository.history(Array.from({ length }, (_, index) => snapshot.historyCount - offset - index - 1));
            return { rows, next: offset + length < snapshot.historyCount ? offset + length : null };
        }
    };
};
