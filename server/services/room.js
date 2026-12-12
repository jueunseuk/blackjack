import { randomUUID } from "node:crypto";

import { ABILITY_REWORK_VERSION, GOLDEN_DOMINION_RULES_VERSION, SPECIAL_CHOICE_RULES_VERSION, TURN_RULES_VERSION } from "../../shared/abilities.js";
import { ABILITY_REROLL_COST, CHIP_SINK_RULES_VERSION } from "../../shared/economy.js";
import { BLACKJACK_TARGET } from "../../shared/settings.js";
import { goldMultiplier } from "../../shared/strategy.js";
import { beforeRoundAction, collectRoundEvents, ensureAchievements, recordGameEnd, recordRoundStart, recordSettlement, recordWallet } from "../achievements/metrics.js";
import { abilityRerollFor, abilityView, chooseCard, dealAbilities, drawAbilities, hasOwnedSpecial, useAbility } from "../game/abilities.js";
import { acceptInitialBet, bettingLimits, cancelInitialBet, proposeInitialBet, wagerCapacity } from "../game/betting.js";
import { act, actionsFor, COMMON_BET_RULES_VERSION, deal, DEFAULTS, FIXED_TARGET_RULES_VERSION, IDS, isAmount, isSupportedAction, LEGACY_RULES_VERSION, newRound, normalizeSettings, publicHands, refundBets, RULES_VERSION, validSettings } from "../game/engine.js";
import { publicCard, publicEvents, publicSafeEffects, recordEvent } from "../game/events.js";
import { usesLegacyHands } from "../game/legacyHands.js";
import { roundTarget, SINGLE_HAND_RULES_VERSION, STRATEGY_RULES_VERSION } from "../game/roundRules.js";
import { accrueChips, economyView } from "./economy.js";
import { cosmeticsFor } from "./cosmetics.js";
import { connected, OFFLINE } from "./broadcast.js";
import { authenticate, demand, RoomError } from "./roomAuth.js";

export { OFFLINE };
export const RECONNECT = 600_000;
const HEARTBEAT = 5_000;
const SCHEMA = 7;

const statistics = (chips) => ({
    peak: chips, lastPlayedAt: null, games: 0, rounds: 0, hands: 0, wins: 0, losses: 0, pushes: 0,
    blackjacks: 0, perfectHands: 0, busts: 0, foldWins: 0, foldLosses: 0, wagered: 0, profit: 0, refills: 0, refillChips: 0, chipAdjustment: 0,
    goldEarned: 0, abilitiesUsed: 0, specialAbilitiesUsed: 0, eventRounds: 0, luckyChips: 0
});

const initial = (chips, now) => ({
    schema: SCHEMA, version: 0, revision: 0, historyCount: 0, historyGeneration: 0, host: null, ready: {}, seats: {}, settings: DEFAULTS,
    players: Object.fromEntries(IDS.map((id) => [id, { chips, registeredAt: now, ...statistics(chips) }])), game: null, receipts: {}, lanes: {}, updatedAt: now
});

const allConnected = (state, now) => IDS.every((id) => connected(state, id, now));
const canAfford = (state) => IDS.every((id) => wagerCapacity(state.players[id].chips) >= (state.game?.settings ?? state.settings).min);
const canStart = (state, now) => !state.game && allConnected(state, now) && IDS.every((id) => state.ready[id]) && canAfford(state) && validSettings(state.settings);
const disconnectAt = (seat) => seat.leftAt ?? seat.seen + OFFLINE;
const gameSettings = (settings, rulesVersion) => rulesVersion >= STRATEGY_RULES_VERSION ? normalizeSettings(settings)
    : { ...normalizeSettings(settings), targetScore: settings.targetScore ?? BLACKJACK_TARGET, eventChance: 0, abilities: false };

const endGame = (state, now, reason, endedBy) => {
    const { id, settings, startedAt, round } = state.game;
    recordGameEnd(state, now);
    refundBets(state);
    state.lastGame = { id, roundId: round.id, settings: gameSettings(settings, round.rulesVersion), startedAt, endedAt: now, reason, endedBy, players: IDS, rulesVersion: round.rulesVersion ?? LEGACY_RULES_VERSION };
    state.game = null;
    state.ready = {};
};

const migrate = (state, now) => {
    const legacyGame = state.game && ![COMMON_BET_RULES_VERSION, FIXED_TARGET_RULES_VERSION, STRATEGY_RULES_VERSION, SINGLE_HAND_RULES_VERSION,
        ABILITY_REWORK_VERSION, SPECIAL_CHOICE_RULES_VERSION, TURN_RULES_VERSION, CHIP_SINK_RULES_VERSION, RULES_VERSION].includes(state.game.round.rulesVersion);
    if (state.schema === SCHEMA && !legacyGame) return false;
    state.schema = SCHEMA;
    state.historyGeneration ??= 0;
    state.settings = normalizeSettings(state.settings);
    if (legacyGame) {
        state.notice = state.game.round.phase === "PLAYER_TURN"
            ? "이전 규칙의 라운드를 취소하고 미정산 베팅을 반환했습니다."
            : "이전 규칙의 게임을 종료했습니다. 대기실에서 새 게임을 시작할 수 있습니다.";
        endGame(state, now, "RULES_UPGRADED");
    } else if (state.game) state.game.settings = gameSettings(state.game.settings, state.game.round.rulesVersion);
    return true;
};

const reconcile = (state, now) => {
    const missing = IDS.filter((id) => state.seats[id] && !connected(state, id, now));
    let changed = false;
    if (state.game && missing.some((id) => now >= disconnectAt(state.seats[id]) + RECONNECT)) {
        const { round } = state.game;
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

const effectCards = (cards, event) => Object.fromEntries(Object.entries(cards).map(([owner, card]) => [owner, publicCard(card, false, event)]));
const roundCardStyles = (inventories) => Object.fromEntries(IDS.map((id) => [id, cosmeticsFor(inventories[id]).equippedCardStyles]));

const view = (state, id, names, now, gold, inventories, achievements, abilityRerollReceipt) => {
    const { game } = state;
    const round = game?.round;
    const targetScore = game ? roundTarget(game) : null;
    const missing = game ? IDS.filter((key) => !connected(state, key, now)) : [];
    const notice = !game && state.lastGame?.endedBy
        ? state.lastGame.endedBy === id ? "게임이 종료되었습니다." : "상대방이 게임을 종료했습니다."
        : state.notice;
    return {
        id, version: state.version, revision: state.revision, observedAt: now, host: state.host, settings: state.settings, notice,
        unclaimedAchievements: achievements?.unclaimed(state, id) ?? 0,
        achievementNotices: achievements?.notices(state, id, now) ?? [],
        specialAbilities: inventories[id].specialAbilities, cosmetics: cosmeticsFor(inventories[id]), economy: economyView(state, id, now),
        ...(abilityRerollReceipt && { abilityRerollReceipt }),
        canStart: canStart(state, now), historyCount: state.historyCount, historyGeneration: state.historyGeneration,
        players: IDS.map((key) => {
            const { chips, peak, registeredAt, lastPlayedAt, games = 0, rounds, hands, wins, losses, pushes, blackjacks, perfectHands = 0, busts, foldWins = 0, foldLosses = 0, wagered, profit, refills, refillChips,
                goldEarned = 0, abilitiesUsed = 0, specialAbilitiesUsed = 0, eventRounds = 0, luckyChips = 0 } = state.players[key];
            return { id: key, name: names[key], connected: connected(state, key, now), ready: !!state.ready[key], chips, peak, registeredAt, lastPlayedAt, games, rounds, hands, wins, losses, pushes, blackjacks, perfectHands, busts, foldWins, foldLosses, wagered, profit, refills, refillChips,
                gold: gold[key], goldEarned, abilitiesUsed, specialAbilitiesUsed, eventRounds, luckyChips };
        }),
        game: game ? {
            id: game.id, settings: game.settings, paused: !!missing.length, canContinue: canAfford(state),
            reconnectUntil: missing.length ? Math.min(...missing.map((key) => disconnectAt(state.seats[key]) + RECONNECT)) : null,
            round: { id: round.id, number: round.number, createdAt: round.createdAt, phase: round.phase, bets: round.bets, agreed: round.agreed, turn: round.turn,
                offer: round.offer, initialBet: round.initialBet, deckRemaining: round.deck?.length ?? 0, foldedBy: round.foldedBy,
                starterId: round.starterId, rulesVersion: round.rulesVersion, events: publicEvents(round, id), targetScore, event: round.event ?? null,
                ...(round.rulesVersion >= TURN_RULES_VERSION && { passStreak: round.passStreak ?? 0,
                    ...(round.rulesVersion >= GOLDEN_DOMINION_RULES_VERSION ? { goldMultiplier: goldMultiplier(round) }
                        : { goldMultipliers: Object.fromEntries(IDS.map((key) => [key, goldMultiplier(round, key)])) }),
                    ...(round.failSafe?.[id] && { failSafe: true }) }),
                ...(round.cardStyles && { cardStyles: round.cardStyles }),
                ...(usesLegacyHands(round) && { individualBets: !!round.individualBets }),
                ...(round.goldReward && { goldReward: round.goldReward }),
                ...(round.erased && { erased: effectCards(round.erased, round.event) }),
                ...(round.nullified && { nullified: effectCards(round.nullified, round.event) }),
                ...(round.safeResults?.length && { safeEffects: publicSafeEffects(round) }),
                hands: Object.fromEntries(IDS.map((key) => [key, publicHands(round, key, id, targetScore)])) },
            betting: bettingLimits(state, id), abilities: abilityView(game, id, !!missing.length, inventories[id]),
            abilityReroll: abilityRerollFor(game, id, state.players[id].chips, !!missing.length),
            actions: missing.length ? [] : actionsFor(state, id)
        } : null
    };
};

const viewSettings = (state, names, initialChips, gold) => ({
    version: state.version, revision: state.revision, initialChips, canModify: !state.game, roundId: state.game?.round.id ?? null,
    players: IDS.map((id) => ({ id, name: names[id], chips: state.players[id].chips, gold: gold[id] }))
});

const lobbyOnly = (state) => demand(!state.game, "ACTIVE_GAME", "게임이 진행 중입니다.");
const requireRound = (round, phase) => demand(round?.phase === phase, "INVALID_PHASE", "현재 단계에서 실행할 수 없습니다.");
const isReset = (cmd) => cmd === "resetStatistics" || cmd === "resetAll";

const requireBetAmount = (state, id, amount) => {
    const { min, max } = bettingLimits(state, id);
    demand(isAmount(amount, min, state.game.settings.max), "INVALID_BET", "베팅 범위와 10칩 단위를 확인해 주세요.", 400);
    demand(amount <= max, "INSUFFICIENT_CHIPS", "두 사람이 감당할 수 있는 베팅 금액으로 조정해 주세요.");
};

const rerollAbilities = (state, id, requestId, now, prepare, randomAbility) => {
    const { game, players } = state;
    const player = players[id];
    const paused = !allConnected(state, now);
    const availability = abilityRerollFor(game, id, player.chips, paused);
    demand(availability, "REROLL_UNAVAILABLE", "이 게임에서는 랜덤 능력을 재추첨할 수 없습니다.");
    demand(availability.remaining, "REROLL_USED", availability.reason);
    if (availability.reason) {
        const code = paused ? "PAUSED" : player.chips < ABILITY_REROLL_COST ? "INSUFFICIENT_CHIPS" : "REROLL_UNAVAILABLE";
        throw new RoomError(code, availability.reason);
    }
    const items = prepare(() => drawAbilities(game.inventories[id].length, randomAbility));
    player.chips -= ABILITY_REROLL_COST;
    game.inventories[id] = items;
    (game.abilityRerolls ??= {})[id] = requestId;
    return { kind: "abilityReroll", gameId: game.id, roundId: game.round.id, requestId, time: now, cost: ABILITY_REROLL_COST, balance: player.chips, items };
};

const resetStatistics = (state, resetAll) => {
    state.historyGeneration++;
    state.historyCount = 0;
    delete state.lastGame;
    if (resetAll) {
        state.settings = DEFAULTS;
        state.ready = {};
        delete state.notice;
    }
    for (const id of IDS) {
        const player = state.players[id];
        Object.assign(player, statistics(player.chips));
    }
};

const execute = (state, id, cmd, body, now, { deckFactory, randomStarter, randomRound, randomAbility, randomEffect }, prepare, inventories) => {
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
        state.settings = normalizeSettings(body.settings);
        state.ready = {};
    } else if (cmd === "start") {
        demand(state.host === id, "FORBIDDEN", "방장만 시작할 수 있습니다.", 403);
        demand(canStart(state, now), "CANNOT_START", "두 플레이어의 접속 상태, 준비와 칩을 확인해 주세요.");
        delete state.notice;
        const settings = normalizeSettings(state.settings);
        const normalItems = prepare(() => dealAbilities(settings, randomAbility), "normal-items");
        const specialAvailable = hasOwnedSpecial(inventories);
        state.game = prepare(() => {
            const round = newRound(1, now, undefined, randomStarter, { settings, inventories: normalItems, random: randomRound, specialAvailable });
            return { id: randomUUID(), settings, startedAt: now, inventories: normalItems, round };
        }, specialAvailable);
        state.game.round.cardStyles = roundCardStyles(inventories);
    } else if (isReset(cmd)) {
        resetStatistics(state, cmd === "resetAll");
    } else if (cmd === "end") {
        endGame(state, now, round.phase === "ROUND_RESULT" ? "FINISHED" : "CANCELLED", id);
        reconcile(state, now);
    } else if (cmd === "lobby") {
        requireRound(round, "ROUND_RESULT");
        endGame(state, now, "FINISHED");
    } else {
        demand(game && allConnected(state, now), "PAUSED", "두 플레이어가 연결되면 게임을 계속할 수 있습니다.");
        if (["propose", "accept", "cancel"].includes(cmd)) {
            requireRound(round, "BETTING");
            demand(actionsFor(state, id).includes(cmd), "INVALID_ACTION", "현재 사용할 수 없는 베팅 행동입니다.");
            if (cmd === "cancel") {
                cancelInitialBet(round, id, now);
            } else if (cmd === "propose") {
                requireBetAmount(state, id, body.amount);
                proposeInitialBet(round, id, body.amount, now);
            } else {
                acceptInitialBet(round, id, now);
                return deal(state, now, deckFactory?.(game.settings, round.number));
            }
        } else if (cmd === "action") {
            demand(["PLAYER_TURN", "WAGER_TURN"].includes(round.phase), "INVALID_PHASE", "현재 단계에서 실행할 수 없습니다.");
            demand(actionsFor(state, id).includes(body.action), "INVALID_ACTION", "현재 사용할 수 없는 행동입니다.");
            if (body.action === "bet" || body.action === "raise") requireBetAmount(state, id, body.amount);
            return act(state, id, body.action, now, body.amount);
        } else if (cmd === "ability" || cmd === "choose") {
            const reason = cmd === "ability" ? useAbility(game, id, body, now, { inventory: inventories[id], random: randomEffect, prepare })
                : chooseCard(game, id, body.cardId, now, body.cardIds);
            demand(!reason, "INVALID_ABILITY", reason);
            if (cmd === "ability") {
                const counter = body.specialId === undefined ? "abilitiesUsed" : "specialAbilitiesUsed";
                player[counter] = (player[counter] ?? 0) + 1;
            }
        } else if (cmd === "next") {
            requireRound(round, "ROUND_RESULT");
            demand(canAfford(state), "INSUFFICIENT_CHIPS", "대기실로 돌아가 칩을 충전해 주세요.");
            if (!round.agreed[id]) recordEvent(round, "NEXT_AGREED", now, { playerId: id });
            round.agreed[id] = true;
            if (IDS.every((key) => round.agreed[key])) {
                const specialAvailable = !usesLegacyHands(round) && hasOwnedSpecial(inventories, round);
                game.round = prepare(() => newRound(round.number + 1, now, round, randomStarter, {
                    settings: game.settings, inventories: game.inventories, random: randomRound, specialAvailable
                }), specialAvailable);
                game.round.cardStyles = roundCardStyles(inventories);
            }
        }
    }
    return [];
};

export const createRoom = ({ repository, names, initialChips, clock = Date.now, deckFactory, randomStarter, randomRound, randomAbility, randomEffect, randomChipAmount, authorizeReset, achievements, broadcast }) => {
    const dependencies = { deckFactory, randomStarter, randomRound, randomAbility, randomEffect };
    const transact = async (operation, project = view, actor, lookup) => {
        for (let attempt = 0; attempt < 12; attempt++) {
            const { before, gold, inventories, receipt } = await repository.readSnapshot(lookup);
            const now = clock();
            let state = before ? JSON.parse(before) : initial(initialChips, now);
            if (![1, 2, 3, 4, 5, 6, SCHEMA].includes(state.schema)) throw new Error("SCHEMA");
            const metricVersion = state.achievements?.revision;
            const migrated = migrate(state, now);
            if (reconcile(state, now) || migrated) {
                state.version++;
                state.updatedAt = now;
                if (migrated) state.lanes.barrier = state.version;
            }
            const authorized = actor?.sid && state.seats[actor.id]?.sid === actor.sid;
            let accrued = false;
            if (authorized) {
                ensureAchievements(state, now, !before);
                accrued = accrueChips(state, now, actor.id, randomChipAmount);
            }
            const checkpoint = structuredClone(state);
            const oldRound = state.game?.round;
            let outcome;
            let failure;
            try {
                outcome = await operation(state, now, inventories, !before, receipt);
            } catch (error) {
                if (!(error instanceof RoomError) && !(error instanceof RangeError && error.message === "DECK_EMPTY")) throw error;
                failure = error instanceof RoomError ? error : new RoomError("DECK_EMPTY", "카드를 더 뽑을 수 없습니다. 다시 시도해 주세요.", 503);
                state = checkpoint;
            }
            if (outcome?.history?.length && state.game.round.number === 1) {
                for (const id of IDS) state.players[id].games = (state.players[id].games ?? 0) + 1;
            }
            if (outcome?.history?.length) recordSettlement(state, outcome.history);
            const entries = (outcome?.history ?? []).map((record) => {
                const cardStyles = state.game.round.cardStyles?.[record.playerId];
                return { generation: state.historyGeneration, index: state.historyCount++, record: cardStyles ? { ...record, cardStyles } : record };
            });
            const reward = entries.length && state.game.round.goldReward ? { ...state.game.round.goldReward, roundId: state.game.round.id } : null;
            const metricsChanged = metricVersion !== state.achievements?.revision;
            let awards;
            if (outcome?.id && (metricsChanged || accrued || outcome.accrued || outcome.walletAction)) {
                if (reward) gold[reward.playerId] += reward.amount;
                recordWallet(state, gold);
                const domains = metricVersion === undefined ? undefined : metricsChanged ? ["game", "wallet"] : ["wallet"];
                awards = achievements?.observe(state, { gold, inventories }, now, domains, entries.length > 0);
            }
            if (JSON.stringify(state) !== before) {
                await broadcast?.update(before ? JSON.parse(before) : null, state, { now, rows: outcome?.history ?? [], awards, oldRound: failure ? null : oldRound });
                state.revision = (state.revision ?? 0) + 1;
                if (!await repository.commit(before, JSON.stringify(state), entries, reward, outcome?.assets)) continue;
            }
            if (failure) throw failure;
            return project(state, outcome.id, names, now, gold, inventories, achievements, outcome.abilityRerollReceipt);
        }
        throw new RoomError("RETRY", "요청이 많습니다. 잠시 후 다시 시도해 주세요.", 503);
    };

    return {
        join: (actor) => transact((state, now, _inventories, fresh) => {
            const { id, sid } = actor;
            demand(!connected(state, id, now) || state.seats[id].sid === sid, "PROFILE_BUSY", "이미 사용 중인 프로필입니다.");
            ensureAchievements(state, now, fresh);
            if (state.seats[id]?.sid !== sid || !connected(state, id, now)) {
                state.seats[id] = { sid, seen: now, joinedAt: now };
                state.host ??= id;
                state.version++;
                state.updatedAt = now;
            }
            return { id, accrued: accrueChips(state, now, id, randomChipAmount) };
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
        }, view, actor),
        settings: (actor) => transact((state) => ({ id: authenticate(state, actor) }), (state, _id, _names, _now, gold) => viewSettings(state, names, initialChips, gold), actor),
        command: async (actor, cmd, body) => {
            const reroll = cmd === "abilityReroll";
            const removedChips = cmd === "refill" || cmd === "setChips";
            if (removedChips || (cmd === "action" && !isSupportedAction(body.action))) {
                const { before } = await repository.readSnapshot();
                authenticate(before ? JSON.parse(before) : { seats: {} }, actor);
                if (removedChips) throw new RoomError("CHIP_MANAGEMENT_REMOVED", "칩 직접 수정과 이전 충전 기능은 종료되었습니다.", 410);
                throw new RoomError("UNSUPPORTED_ACTION", "지원하지 않는 게임 행동입니다.", 400);
            }
            const prepared = new Map();
            const prepare = (build, key = null) => {
                if (!prepared.has(key)) prepared.set(key, build());
                return prepared.get(key);
            };
            const lookup = reroll ? { id: actor?.id, requestId: body.requestId.toLowerCase(), scope: "game" } : undefined;
            return transact(async (state, now, inventories, _fresh, savedReceipt) => {
                const id = authenticate(state, actor);
                if (reroll && savedReceipt) {
                    demand(savedReceipt.gameId === body.gameId && savedReceipt.roundId === body.roundId,
                        "REQUEST_CONFLICT", "이미 다른 게임의 재추첨에 사용한 요청입니다.");
                    return { id, abilityRerollReceipt: savedReceipt };
                }
                demand(connected(state, id, now), "PAUSED", "연결을 복구한 후 다시 시도해 주세요.");
                demand(!["gold", "goldCoins", "goldEarned", "goldReward", "inventory", "inventories", "specialAbilities"].some((field) => Object.hasOwn(body, field)),
                    "INVALID_BODY", "골드 잔액과 영구 보관함은 서버가 거래를 통해 관리합니다.", 400);
                const ending = cmd === "end";
                const abilityCommand = cmd === "ability" || cmd === "choose";
                const game = ending ? state.game ?? state.lastGame : state.game;
                if (ending) demand(game && game.id === body.gameId, "STALE_GAME", "이미 끝났거나 다른 게임입니다.");
                if (abilityCommand || reroll) {
                    demand(game && game.id === body.gameId, "STALE_GAME", "이미 끝났거나 다른 게임입니다.");
                    demand(game.round.id === body.roundId, "STALE_ROUND", "이미 다른 라운드가 시작되었습니다.");
                }
                const receipt = ending ? `${id}:end:${body.gameId}:${body.requestId}`
                    : reroll ? `${id}:reroll:${lookup.requestId}` : `${id}:${body.requestId}`;
                const fingerprint = abilityCommand ? JSON.stringify([cmd, body.abilityId, body.specialId, body.cardId, body.otherCardId, body.adjustment,
                    ...(body.cardIds !== undefined ? [body.cardIds] : [])]) : null;
                const abilityReceipt = abilityCommand ? game.round.abilityRequests?.[receipt] : null;
                if (abilityReceipt) {
                    demand(fingerprint === abilityReceipt, "REQUEST_CONFLICT", "이미 다른 능력 요청에 사용한 식별자입니다.");
                    return { id };
                }
                const repeated = Object.hasOwn(state.receipts, receipt);
                if (!ending && repeated) return { id };
                const parallel = cmd === "ready" || cmd === "next";
                const lane = `${id}:${cmd}`;
                const last = Math.max(state.lanes[lane] ?? 0, state.lanes.barrier ?? 0, state.version - 128);
                const acceptsOlderVersion = ending ? body.expectedVersion >= 0 : parallel && body.expectedVersion >= last;
                demand(body.expectedVersion === state.version || (acceptsOlderVersion && body.expectedVersion < state.version), "STALE_STATE", "게임 상태가 바뀌었습니다. 다시 시도해 주세요.");
                demand(body.roundId === (game?.round?.id ?? game?.roundId ?? null), "STALE_ROUND", "이미 다른 라운드가 시작되었습니다.");
                if (ending && (!state.game || repeated)) return { id };
                if (isReset(cmd)) {
                    lobbyOnly(state);
                    demand(typeof body.password === "string", "INVALID_BODY", "입장 암호를 입력해 주세요.", 400);
                    demand(authorizeReset, "FORBIDDEN", "입장 암호를 확인할 수 없습니다.", 403);
                    await authorizeReset(id, body.password);
                }
                const round = state.game?.round;
                const tracked = round && ["propose", "accept", "cancel", "action", "ability", "choose"].includes(cmd);
                const target = tracked ? roundTarget(state.game) : undefined;
                const facts = tracked && beforeRoundAction(round, target, cmd === "ability" || cmd === "choose" || body.action === "hit");
                const abilityRerollReceipt = reroll ? rerollAbilities(state, id, lookup.requestId, now, prepare, randomAbility) : null;
                const history = reroll ? [] : execute(state, id, cmd, body, now, dependencies, prepare, inventories);
                if (tracked) collectRoundEvents(round, facts, target);
                if (state.game?.round && state.game.round !== round) recordRoundStart(state, cmd === "start", roundTarget(state.game));
                const changedInventories = new Set();
                if (cmd === "ability" && body.specialId !== undefined) changedInventories.add(id);
                if (history.length) for (const effect of game.round.safeResults ?? []) {
                    if (effect.status !== "returned") continue;
                    const owned = inventories[effect.playerId].specialAbilities;
                    owned[effect.type] = (owned[effect.type] ?? 0) + 1;
                    if (!Number.isSafeInteger(owned[effect.type])) throw new Error("INVENTORY_OVERFLOW");
                    changedInventories.add(effect.playerId);
                }
                const assets = { inventories: [...changedInventories].map((playerId) => ({ id: playerId, inventory: inventories[playerId] })),
                    ...(abilityRerollReceipt && { transaction: { id, receipt: abilityRerollReceipt, scope: lookup.scope } }) };
                if (abilityCommand) (game.round.abilityRequests ??= {})[receipt] = fingerprint;
                state.version++;
                state.updatedAt = now;
                state.lanes[lane] = state.version;
                if (!parallel || history.length) state.lanes.barrier = state.version;
                state.receipts[receipt] = state.version;
                for (const [key, version] of Object.entries(state.receipts)) {
                    if (version < state.version - 128) delete state.receipts[key];
                }
                const walletAction = reroll || cmd === "accept" || (cmd === "action" && ["bet", "call", "raise"].includes(body.action)) ||
                    (cmd === "ability" && body.specialId !== undefined);
                return { id, history, assets, walletAction, abilityRerollReceipt };
            }, view, actor, lookup);
        },
        history: async (actor, offset) => {
            for (let attempt = 0; attempt < 12; attempt++) {
                const { historyCount, historyGeneration } = await transact((state) => ({ id: authenticate(state, actor) }), ({ historyCount, historyGeneration }) => ({ historyCount, historyGeneration }), actor);
                const length = Math.max(0, Math.min(20, historyCount - offset));
                const indexes = Array.from({ length }, (_, index) => historyCount - offset - index - 1);
                const rows = await repository.history(indexes, historyGeneration);
                if (rows === null) continue;
                const records = rows.map((row) => ({
                    ...row, rulesVersion: row.rulesVersion ?? LEGACY_RULES_VERSION, targetScore: row.targetScore ?? BLACKJACK_TARGET,
                    negativeCardCounts: { ...DEFAULTS.negativeCardCounts, ...row.negativeCardCounts }
                }));
                return { historyGeneration, rows: records, next: offset + length < historyCount ? offset + length : null };
            }
            throw new RoomError("RETRY", "요청이 많습니다. 잠시 후 다시 시도해 주세요.", 503);
        }
    };
};
