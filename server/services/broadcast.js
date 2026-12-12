import { createHmac, randomUUID } from "node:crypto";

import { ABILITY_CATALOG, GOLDEN_DOMINION_RULES_VERSION } from "../../shared/abilities.js";
import { ANIMALS, cardStyleSlot } from "../../shared/cosmetics.js";
import { EVENTS, goldMultiplier } from "../../shared/strategy.js";
import { confirmedBet, IDS, unmatchedBet } from "../game/betting.js";
import { publicHands } from "../game/engine.js";
import { publicCard, publicSafeEffects } from "../game/events.js";
import { roundTarget, SINGLE_HAND_RULES_VERSION } from "../game/roundRules.js";

export const OFFLINE = 30_000;
export const connected = (state, id, now) => Boolean(state.seats?.[id]?.sid && now < state.seats[id].seen + OFFLINE);
const EVENT_LIMIT = 192;
const winners = new Set(["WIN", "BLACKJACK", "PERFECT_HAND", "FOLD_WIN"]);
const byPlayer = (build) => Object.fromEntries(IDS.map((id) => [id, build(id)]));
const emptyScore = () => ({ rounds: 0, draws: 0, wins: byPlayer(() => 0), net: byPlayer(() => 0) });
const eventRule = (event) => Object.hasOwn(EVENTS, event?.type) ? { type: event.type,
    ...(event.type === "luckyNumber" && { luckyNumber: event.luckyNumber }) } : null;

export const summarizeRound = (rows) => byPlayer((id) => {
    const row = rows.find(({ playerId }) => playerId === id);
    if (!row?.hands?.length) return null;
    const paid = row.hands.reduce((sum, hand) => sum + (hand.paid ?? 0), 0);
    const bet = row.totalBet ?? row.hands.reduce((sum, hand) => sum + (hand.bet ?? 0), 0);
    const settlement = row.hands.some((hand) => hand.settlement) && {
        winningProfit: row.hands.reduce((sum, hand) => sum + (hand.settlement?.winningProfit ?? 0), 0),
        settlementFee: row.hands.reduce((sum, hand) => sum + (hand.settlement?.fee ?? 0), 0)
    };
    return { bet, paid, net: paid - bet, gold: row.goldEarned ?? 0,
        outcomes: row.hands.map(({ result }) => result),
        lucky: row.hands.reduce((sum, hand) => sum + (hand.luckyBonus ?? 0), 0),
        insurance: row.hands.reduce((sum, hand) => sum + (hand.insuranceRefund ?? 0), 0), ...settlement };
});
export const recordScore = (score, round) => {
    if (!IDS.every((id) => round[id])) return;
    score.rounds++;
    if (IDS.every((id) => round[id].outcomes.length && round[id].outcomes.every((outcome) => outcome === "PUSH"))) score.draws++;
    for (const id of IDS) {
        if (round[id].outcomes.some((outcome) => winners.has(outcome))) score.wins[id]++;
        score.net[id] += round[id].net;
    }
};

const fieldsByType = {
    ROUND_STARTED: [], INITIAL_BET_OFFERED: ["amount", "responderId"], INITIAL_BET_AGREED: ["amount"],
    INITIAL_BET_CANCELLED: [], WAGER_OFFERED: ["amount", "total", "responderId"], WAGER_RAISED: ["amount", "total", "responderId"],
    WAGER_CALLED: ["amount", "total"], WAGER_REFUNDED: ["amount"], CARD_DEALT: [], CARD_DRAWN: [],
    HAND_STOOD: [], HAND_REOPENED: [], TURN_CHANGED: [], TURN_PASSED: ["passStreak"], DECK_REORDERED: [], HIT_GUARDED: [], FAIL_SAFE_RESOLVED: [],
    ROUND_FOLDED: [], CARD_REVEALED: [], NEXT_AGREED: [],
    ABILITY_USED: ["choiceCount"], CHOICE_SELECTED: [], HAND_SPLIT: [], HAND_DOUBLED: []
};
const legacyPrivate = (round) => !(round.rulesVersion >= SINGLE_HAND_RULES_VERSION);
const cursorPattern = /^([\da-f-]{36})\.(\d{1,15})$/i;

export const createBroadcast = (repository, names, secret) => {
    const alias = (round, id) => createHmac("sha256", secret).update(JSON.stringify(["spectate-card", round.id, id])).digest("base64url").slice(0, 22);
    const cardView = (card, round, owner) => {
        const id = alias(round, card.id);
        if (card.isHidden) return { id, isHidden: true };
        const { rank, suit, points, copy, reversed, nullified, fusionValue, shielded } = card;
        const candidate = round.cardStyles?.[owner]?.[cardStyleSlot(card)];
        return { id, ...(fusionValue == null ? { rank, suit } : { fusionValue }), ...(points !== undefined && { points }), ...(copy && { copy: true }),
            ...(reversed && { reversed: true }), ...(nullified && { nullified: true }), ...(shielded && { shielded: true }),
            ...(Object.hasOwn(ANIMALS, candidate) && { animal: candidate }) };
    };
    const rawCardView = (card, round, owner, reveal = false) => cardView(publicCard(card, reveal, round.event), round, owner);
    const safeResults = (round) => publicSafeEffects(round).map(({ playerId, type, status, targetId, cardId, card, blocked }) => ({
        playerId, type, status, targetId, cardId: alias(round, cardId), ...(blocked && { blocked }), ...(card && !card.isHidden && { card: cardView(card, round, type === "steal" && status === "applied" ? playerId : targetId) })
    }));
    const projectEvent = (event, round, previous) => {
        const { type, playerId } = event;
        if (!Object.hasOwn(fieldsByType, type) || (legacyPrivate(round) && type === "TURN_CHANGED") ||
            (type === "CARD_REVEALED" && round.phase !== "ROUND_RESULT")) return null;
        const view = { type, ...(IDS.includes(playerId) && { playerId }) };
        for (const key of fieldsByType[type]) if (event[key] !== undefined) view[key] = event[key];
        if (type === "ROUND_STARTED") Object.assign(view, { target: round.targetScore, rule: eventRule(round.event) });
        if (event.card && ["CARD_DEALT", "CARD_DRAWN", "CARD_REVEALED", "CHOICE_SELECTED"].includes(type)) {
            view.card = rawCardView(event.card, round, playerId, type === "CARD_REVEALED");
        }
        if (type === "ABILITY_USED" || type === "CHOICE_SELECTED") {
            if (!Object.hasOwn(ABILITY_CATALOG, event.ability)) return null;
            view.ability = event.ability;
            if (event.pending) view.pending = true;
            if (event.blockedCard && !event.blockedCard.initial) view.blocked = rawCardView(event.blockedCard, round, null);
            if (event.fusionSources) view.fusionSources = event.fusionSources.map((id) => alias(round, id));
            if (event.removedCard && !event.removedCard.initial) {
                const owner = IDS.find((id) => previous?.hands[id]?.some((hand) => hand.cards.some((card) => card.id === event.removedCard.id)));
                if (owner) view.removedFrom = owner;
                view.removed = rawCardView(event.removedCard, round, owner);
            }
            if (previous?.id === round.id) {
                const changed = (event.changes ?? []).flatMap(({ playerId: owner, handIndex, cards }) => {
                    const before = new Map((previous.hands[owner]?.[handIndex]?.cards ?? []).filter((card) => !card.initial)
                        .map((card) => rawCardView(card, round, owner)).map((card) => [card.id, card]));
                    return cards.filter((card) => !card.initial).map((card) => rawCardView(card, round, owner))
                        .filter((card) => JSON.stringify(before.get(card.id)) !== JSON.stringify(card))
                        .map((card) => ({ playerId: owner, card }));
                });
                if (changed.length) view.changed = changed;
            }
        }
        return view;
    };
    const roundResult = (game) => summarizeRound(IDS.map((playerId) => ({
        playerId, totalBet: confirmedBet(game.round, playerId),
        goldEarned: game.round.goldReward?.playerId === playerId ? game.round.goldReward.amount : 0,
        hands: publicHands(game.round, playerId, null, roundTarget(game))
    })));
    const projectedRound = (game) => {
        const { round } = game;
        const settled = round.phase === "ROUND_RESULT";
        const target = roundTarget(game);
        const offer = round.offer && { playerId: round.offer.playerId, responderId: round.offer.responderId, amount: round.offer.amount };
        const safe = legacyPrivate(round) && !settled;
        return { id: round.id, number: round.number, phase: round.phase, target, rule: eventRule(round.event), offer,
            turn: safe ? null : round.turn?.id ?? null, starter: round.starterId, choosing: round.choice?.playerId ?? null,
            ...(round.choice?.ability && { choosingAbility: round.choice.ability }),
            ...(round.passStreak != null && { passStreak: round.passStreak,
                ...(round.rulesVersion >= GOLDEN_DOMINION_RULES_VERSION ? { goldMultiplier: goldMultiplier(round) }
                    : { goldMultipliers: byPlayer((id) => goldMultiplier(round, id)) }) }),
            foldedBy: settled ? round.foldedBy : null, rulesVersion: round.rulesVersion,
            next: byPlayer((id) => Boolean(round.agreed?.[id])),
            pending: settled ? [] : (round.safeEffects ?? []).flatMap(({ type, playerId, targetId, cardId }) =>
                round.hands[targetId]?.some((hand) => hand.cards.some((card) => !card.initial && card.id === cardId))
                    ? [{ type, playerId, targetId, cardId: alias(round, cardId) }] : []),
            wagers: byPlayer((id) => round.initialBet > 0 ? confirmedBet(round, id) : 0),
            hands: byPlayer((id) => publicHands(round, id, null, target).map((hand) => ({
                cards: hand.cards.map((card) => cardView(card, round, id)),
                stood: !safe && (settled
                    ? (round.events ?? []).findLast((event) => ["HAND_STOOD", "HAND_REOPENED"].includes(event.type) && event.playerId === id)?.type === "HAND_STOOD"
                    : hand.done),
                ...(settled && { score: hand.score, natural: hand.natural, bust: hand.score > target, result: hand.result })
            }))),
            ...(settled && { settledAt: round.settledAt, result: roundResult(game), effects: safeResults(round) }) };
    };

    // A game created before deployment can recover its completed rounds from the immutable tail.
    let recovered;
    const scoreFor = async (state, game) => {
        if (game.liveScore) return game.liveScore;
        const expected = game.round.number - Number(game.round.phase !== "ROUND_RESULT");
        if (!expected) return emptyScore();
        const key = JSON.stringify([game.id, state.historyGeneration, state.historyCount]);
        if (recovered?.key === key) return recovered.promise;
        const load = async () => {
            const score = emptyScore();
            const start = Math.max(0, state.historyCount - 2 * expected);
            let pair = [];
            for (let index = start; index < state.historyCount; index += 40) {
                const rows = await repository.achievementHistory(state.historyGeneration ?? 0, index, Math.min(40, state.historyCount - index));
                for (const row of rows) {
                    if (row?.gameId !== game.id || !row.roundId) { pair = []; continue; }
                    if (pair[0]?.roundId !== row.roundId) pair = [];
                    pair.push(row);
                    if (pair.length === IDS.length) { recordScore(score, summarizeRound(pair)); pair = []; }
                }
            }
            return score.rounds === expected ? score : { ...score, partial: true };
        };
        const promise = load().catch((error) => {
            if (recovered?.key === key) recovered = null;
            throw error;
        });
        recovered = { key, promise };
        return promise;
    };

    const update = async (before, state, { now, rows, awards, oldRound }) => {
        const game = state.game;
        const prior = before?.game;
        const round = game?.round;
        const previous = prior?.round;
        let stream = state.broadcast;
        const emit = (event, session = game, hand = session?.round, at = now) => {
            stream ??= { epoch: randomUUID(), sequence: 0, events: [] };
            const sequence = ++stream.sequence;
            stream.events.push({ ...event, sequence, id: `${stream.epoch}.${sequence}`, at,
                gameId: session?.id ?? null, roundId: hand?.id ?? null });
        };
        const includeRound = (session, hand, previousSequence) => {
            for (const event of hand.events ?? []) {
                if (event.sequence <= previousSequence) continue;
                const projected = projectEvent(event, hand, previous);
                if (projected?.type === "ROUND_STARTED") projected.target = roundTarget({ ...session, round: hand });
                if (projected) emit(projected, session, hand, event.at);
            }
        };
        for (const id of IDS) {
            const online = connected(state, id, now);
            const priorOnline = stream?.presence?.[id] ?? connected(before ?? {}, id, now);
            if (online !== priorOnline) emit({ type: online ? "PLAYER_CONNECTED" : "PLAYER_DISCONNECTED", playerId: id }, game ?? prior);
            if (Boolean(state.ready[id]) !== Boolean(before?.ready?.[id])) emit({ type: "PLAYER_READY", playerId: id, ready: Boolean(state.ready[id]) });
        }
        if (round) {
            const sameGame = prior?.id === game.id;
            if (!sameGame) emit({ type: "GAME_STARTED" });
            if (sameGame && oldRound?.id === previous.id && oldRound.id !== round.id) includeRound(prior, oldRound, previous.events?.at(-1)?.sequence ?? 0);
            const sameRound = sameGame && previous.id === round.id;
            const from = sameRound && stream?.trackedRound === round.id ? stream.internal : 0;
            includeRound(game, round, from);
            if (stream) {
                stream.trackedRound = round.id;
                stream.internal = round.events?.at(-1)?.sequence ?? 0;
            }
            game.liveScore ??= sameGame ? structuredClone(await scoreFor(before, prior)) : emptyScore();
            if (rows.length) {
                const result = summarizeRound(rows);
                recordScore(game.liveScore, result);
                game.lastLiveResult = { id: round.id, number: round.number, target: roundTarget(game), result };
                for (const effect of safeResults(round)) emit({ type: "SAFE_EFFECT", effect });
                emit({ type: "ROUND_SETTLED", result, foldedBy: round.foldedBy ?? null });
                if (awards?.length) emit({ type: "ACHIEVEMENTS", awards });
            }
        } else if (prior && state.lastGame?.id === prior.id) {
            const cancelled = state.lastGame.reason === "CANCELLED";
            if (cancelled) {
                const refunds = byPlayer((id) => ["PLAYER_TURN", "WAGER_TURN"].includes(previous.phase)
                    ? confirmedBet(previous, id) + (previous.phase === "WAGER_TURN" ? unmatchedBet(previous, id) : 0) : 0);
                emit({ type: "ROUND_CANCELLED", refunds }, prior);
            }
            state.lastGame.liveScore = await scoreFor(before, prior);
            emit({ type: "GAME_ENDED", cancelled }, prior);
        }
        if (stream) {
            stream.presence = byPlayer((id) => connected(state, id, now));
            if (stream.events.length > EVENT_LIMIT) stream.events.splice(0, stream.events.length - EVENT_LIMIT);
            state.broadcast = stream;
        }
    };

    const read = async (cursor, now) => {
        const { before, gold } = await repository.readBroadcast();
        const state = before ? JSON.parse(before) : {};
        const { game, lastGame, broadcast } = state;
        const head = broadcast?.sequence ?? 0;
        const epoch = broadcast?.epoch;
        const events = broadcast?.events ?? [];
        const parsed = cursorPattern.exec(cursor ?? "");
        const sequence = Number(parsed?.[2]);
        const resumed = !!parsed && parsed[1] === epoch && sequence <= head && sequence >= (events[0]?.sequence ?? head + 1) - 1;
        const recent = game && broadcast?.trackedRound !== game.round.id
            ? (game.round.events ?? []).flatMap((entry) => {
                const event = projectEvent(entry, game.round);
                return event ? [{ ...event, at: entry.at, gameId: game.id, roundId: game.round.id }] : [];
            }).map((event, index) => ({ ...event, id: `${game.round.id}.snapshot.${index}` }))
            : events.filter((event) => event.roundId === game?.round.id ||
                (!game && event.gameId === (lastGame?.id ?? null))).slice(-EVENT_LIMIT);
        return { observedAt: now, cursor: epoch ? `${epoch}.${head}` : null, sequence: head, reset: !resumed,
            events: resumed ? events.filter((event) => event.sequence > sequence) : [], ...(resumed ? {} : { recent }),
            players: IDS.map((id) => ({ id, name: names[id], connected: connected(state, id, now),
                ready: connected(state, id, now) && Boolean(state.ready?.[id]),
                ...(state.players?.[id] && { chips: state.players[id].chips, gold: gold[id] }) })),
            game: game ? { id: game.id, startedAt: game.startedAt, round: projectedRound(game), score: await scoreFor(state, game),
                previous: game.lastLiveResult ?? null,
                ...(game.inventories && { abilityRemaining: byPlayer((id) => game.inventories[id]?.length ?? 0) }) } : null,
            ended: !game && lastGame && now - lastGame.endedAt < 120_000 ? { id: lastGame.id, startedAt: lastGame.startedAt,
                endedAt: lastGame.endedAt, cancelled: lastGame.reason === "CANCELLED", score: lastGame.liveScore ?? null } : null };
    };
    return { read, update };
};
