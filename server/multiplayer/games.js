import { createHash, randomUUID } from "node:crypto";

import { ABILITY_REROLL_COST } from "../../shared/economy.js";
import { ACTION_SECONDS, isMultiplayerId, MIN_PLAYERS } from "../../shared/multiplayer.js";
import { goldMultiplier } from "../../shared/strategy.js";
import { abilityRerollFor, abilityView, chooseCard, drawAbilities, useAbility } from "../game/abilities.js";
import { isRealCard, makeDeck } from "../game/cards.js";
import { publicCard, recordEvent } from "../game/events.js";
import { handNatural, scoreHand } from "../game/roundRules.js";
import { record } from "../repositories/multiplayer.js";
import { demand } from "../services/roomAuth.js";
import { fieldsFor } from "./accounts.js";
import { actionsForRound, canWager, confirmOffer, foldPlayer, liveIds, play, resetInitialOffer } from "./actions.js";
import { observeTable } from "./achievements.js";
import { createRound } from "./round.js";
import { gameKey, membershipKey, roomKey } from "./rooms.js";

const hash = (text) => createHash("sha256").update(text).digest("hex");
const actions = ["propose", "accept", "cancel", "hit", "pass", "stand", "bet", "call", "raise", "fold", "next", "end", "ability", "choose", "reroll", "leave"];
const compareLimit = 12;
const actionRecord = (gameId, id, actionId) => `game-action:${gameId}:${id}:${actionId}`;
const historyKey = (id, index) => `history:${id}:${index}`;
const settlementKey = (roundId) => `settlement:${roundId}`;
const summaryRecord = (id) => `game-summary:${id}`;

const checkActor = (snapshot, actor, now) => {
    demand(snapshot.get(actor.fields.session) === actor.session && record(snapshot, actor.fields.session)?.expiresAt > now,
        "UNAUTHORIZED", "다시 로그인해 주세요.", 401);
};
const alias = (round, card) => hash(`${round.aliasSeed}:${card.id}`).slice(0, 24);
const cardView = (round, card, own, visible) => {
    const view = publicCard(card, visible, round.event);
    if (card.initial && !own) view.id = alias(round, card);
    return view;
};
const chainSwapView = (round, result) => ({ ...result,
    moves: result.moves.map((move) => ({ ...move, card: publicCard(move.card, false, round.event) })) });
const eventsView = (round, viewerId) => (round.events ?? []).map((event) => {
    const { sequence, type, at, playerId, handIndex, amount, total, passStreak, ability, card, targetIds, pending, choiceCount, attempted,
        changes, blockedCard, selectedIds, replacedIds, fusionSources, targetPlayerId, sourceId, removedCard, awards } = event;
    const own = playerId === viewerId;
    return { sequence, type, at, playerId, handIndex, amount, total, passStreak, ability, targetIds, pending, choiceCount,
        selectedIds, replacedIds, fusionSources, targetPlayerId, sourceId, awards,
        ...(event.chainSwap && { chainSwap: chainSwapView(round, event.chainSwap) }),
        ...(removedCard && { removedCard: cardView(round, removedCard, own, own) }),
        ...(card && (type !== "HIT_GUARDED" || own) && { card: cardView(round, card, own, own || round.phase === "ROUND_RESULT") }),
        ...(type === "HIT_GUARDED" && own && { attempted }),
        ...(blockedCard && { blockedCard: publicCard(blockedCard, false, round.event) }),
        ...(changes && { changes: changes.map((change) => {
            const visible = change.playerId === viewerId;
            return { playerId: change.playerId, handIndex: change.handIndex,
                cards: change.cards.map((item) => cardView(round, item, visible, visible)), ...(visible && { score: change.score }) };
        }) }) };
});

export const gameView = (game, actorId, now, inventory, wallet) => {
    const { round } = game;
    const result = round.settlement ?? null;
    const own = round.players[actorId];
    return {
        id: game.id, roomId: game.roomId, version: game.version, observedAt: now, settings: game.settings,
        ...(wallet && { wallet: { chips: wallet.chips, gold: wallet.gold } }),
        participants: Object.entries(game.participants).map(([id, participant]) => ({ id, name: participant.name, ...(game.score?.[id] && { stats: game.score[id] }) })),
        completedRounds: game.completedRounds, ended: game.ended ?? null, agreed: game.nextReady ?? [],
        round: {
            id: round.id, number: round.number, rulesVersion: round.rulesVersion, phase: round.phase, order: round.order,
            targetScore: round.targetScore, event: round.event, deadline: round.deadline, deckRemaining: round.deck?.length ?? 0,
            turn: round.turn, passStreak: round.passStreak, offer: round.offer, offerVersion: round.offerVersion,
            goldMultiplier: goldMultiplier(round),
            ...(round.safeResults && { safeEffects: round.safeResults.map(({ playerId, targetId, type, cardId, status, blocked }) =>
                ({ playerId, targetId, type, cardId, status, blocked })) }),
            players: round.order.map((id) => {
                const member = round.players[id];
                const hand = round.hands?.[id]?.[0];
                const visible = id === actorId || !!result;
                return { id, bet: member.bet, folded: member.folded, stood: member.stood, style: round.cardStyles[id],
                    cards: hand?.cards.map((card) => cardView(round, card, id === actorId, visible)) ?? [],
                    ...(hand && visible && { score: scoreHand(hand, round.targetScore, round.event).total,
                        natural: handNatural(hand, round.targetScore, round.event) }) };
            }),
            result, events: eventsView(round, actorId)
        },
        actions: own && !game.ended ? actionsForRound(round, actorId) : [],
        ...(own && { abilities: abilityView(game, actorId, false, inventory),
            reroll: wallet && abilityRerollFor(game, actorId, wallet.chips, false), failSafe: !!round.failSafe?.[actorId] })
    };
};

const summaryFor = (game, end) => ({
    id: game.id, roomId: game.roomId, rulesVersion: game.round.rulesVersion, startedAt: game.startedAt, endedAt: end.at,
    reason: end.reason, mode: game.settings.mode, completedRounds: game.completedRounds, bankruptcy: end.bankruptcy,
    participants: game.participants, score: game.score ?? {}
});

const finishGame = (game, room, now, reason, bankruptcy = []) => {
    game.ended = { at: now, reason, bankruptcy };
    room.status = "OPEN";
    room.lastGameId = game.id;
    room.lastGameMembers = Object.keys(game.participants);
    room.gameId = null;
    room.version++;
    Object.values(room.members).forEach((member) => { member.ready = false; });
};

const rowStats = (stats, row, round, shared, now) => {
    const won = row.gold > 0;
    const push = row.result === "PUSH";
    const fold = row.result === "FOLD_LOSS";
    const counts = (key, increment = 1) => { stats[key] = (stats[key] ?? 0) + increment; };
    counts("rounds");
    counts("hands");
    counts("wins", Number(won));
    counts("losses", Number(!won && !push));
    counts("pushes", Number(push));
    counts("foldWins", Number(row.result === "FOLD_WIN"));
    counts("foldLosses", Number(fold));
    counts("sharedWins", Number(shared && won));
    if (!["FOLD_WIN", "FOLD_LOSS"].includes(row.result)) {
        const natural = handNatural(round.hands[row.id][0], round.targetScore, round.event);
        counts(round.targetScore === 21 ? "blackjacks" : "perfectHands", Number(natural));
        counts("busts", Number(row.score > round.targetScore));
    }
    counts("abilitiesUsed", Number(!!round.abilityUsed[row.id]));
    counts("specialAbilitiesUsed", Number(!!round.specialUsed[row.id]));
    counts("eventRounds", Number(!!round.event));
    counts("luckyChips", row.luckyBonus);
    counts("goldEarned", row.gold);
    counts("profit", row.profit);
    counts("wagered", row.bet);
    stats.lastPlayedAt = now;
};

const nextEligible = (game, room, wallets) => Object.keys(game.participants).filter((id) => Object.hasOwn(room.members, id) &&
    canWager(wallets[id], 0, game.settings.rules.min, game.settings.rules.max));

const checkEnd = (game, room, wallets, now) => {
    const eligible = nextEligible(game, room, wallets);
    const bankruptcy = Object.keys(game.participants).filter((id) => Object.hasOwn(room.members, id) && wallets[id]?.chips < game.settings.rules.min);
    if (game.settings.mode === "bankruptcy" && bankruptcy.length) finishGame(game, room, now, "BANKRUPTCY", bankruptcy);
    else if (game.settings.mode === "fixed" && game.completedRounds >= game.settings.rounds) finishGame(game, room, now, "ROUND_LIMIT");
    else if (eligible.length < MIN_PLAYERS) finishGame(game, room, now, "NOT_ENOUGH_PLAYERS");
};

const handActivity = (round, previous) => {
    if (!round.hands) return;
    const activity = (round.activity ??= {});
    const increments = { CARD_DRAWN: "cards.hits", HIT_GUARDED: "cards.hits", WAGER_CALLED: "bet.calls", WAGER_RAISED: "bet.raises" };
    const sequence = previous.events.at(-1)?.sequence ?? 0;
    for (const { playerId, type } of round.events.filter((event) => event.sequence > sequence)) {
        const key = increments[type];
        if (!playerId || !key) continue;
        const metrics = (activity[playerId] ??= {});
        metrics[key] = (metrics[key] ?? 0) + 1;
    }
    for (const id of round.order) {
        const hand = round.hands[id][0];
        const before = previous.hands?.[id]?.[0];
        const metrics = (activity[id] ??= {});
        const newNegative = hand.cards.filter((card) => isRealCard(card) && card.rank.startsWith("-") &&
            !before?.cards.some(({ id }) => id === card.id)).length;
        metrics["negative.gained"] = (metrics["negative.gained"] ?? 0) + newNegative;
        if (round.players[id].bet > (previous.players[id]?.bet ?? 0) && previous.phase === "WAGER_TURN") {
            metrics["bet.additionalConfirmed"] = (metrics["bet.additionalConfirmed"] ?? 0) + 1;
        }
        if (before && newNegative && scoreHand(before, round.targetScore, round.event).total > round.targetScore) {
            const total = scoreHand(hand, round.targetScore, round.event).total;
            if (total <= round.targetScore) {
                metrics["score.recovered"] = true;
                metrics["v2.negativeRecovery"] = true;
                if (total === round.targetScore) metrics["v2.perfectRecovery"] = true;
            }
        }
    }
};

const expireRound = (game, room, wallets, now, deck) => {
    const { round } = game;
    if (round.phase === "BETTING") {
        const accepted = round.offer?.accepted ?? [];
        resetInitialOffer(round, accepted, now);
        if (accepted.length < MIN_PLAYERS) {
            round.phase = "CANCELLED";
            round.deadline = null;
            finishGame(game, room, now, "INITIAL_TIMEOUT");
        }
        return null;
    }
    const wager = round.phase === "WAGER_TURN";
    const missing = wager ? liveIds(round).filter((id) => !round.offer.accepted.includes(id) ||
        !canWager(wallets[id], round.players[id].bet, round.offer.amount, game.settings.rules.max)) :
        [round.choice?.playerId ?? round.turn?.id].filter(Boolean);
    for (const id of missing) {
        const result = foldPlayer(game, wallets, id, now, deck, wager);
        if (result) return result;
    }
    return wager ? confirmOffer(game, wallets, now, deck) : null;
};

const exitGame = (game, room, wallets, id, now, deck) => {
    const { round } = game;
    delete room.members[id];
    if (room.hostId === id) room.hostId = Object.keys(room.members)[0] ?? null;
    room.version++;
    if (round.phase === "ROUND_RESULT") {
        checkEnd(game, room, wallets, now);
        return null;
    }
    if (!round.players[id]) return null;
    if (round.phase === "BETTING") {
        resetInitialOffer(round, round.order.filter((member) => member !== id), now);
        if (round.order.length < MIN_PLAYERS) {
            round.phase = "CANCELLED";
            round.deadline = null;
            finishGame(game, room, now, "NOT_ENOUGH_PLAYERS");
        }
        return null;
    }
    return foldPlayer(game, wallets, id, now, deck);
};

export const createGames = ({ repository, clock = Date.now, deckFactory = (settings) => makeDeck(settings), randomAbility }) => {
    const load = async (actor, requestedRoom, requestedGame, includeEnded = false) => {
        const memberField = membershipKey(actor.id);
        const roomId = record(await repository.read([memberField]), memberField);
        demand(roomId && (!requestedRoom || requestedRoom === roomId), "GAME_NOT_FOUND", "참가 중인 게임을 찾을 수 없습니다.", 404);
        const field = roomKey(roomId);
        const room = record(await repository.read([field]), field);
        const gameId = room?.gameId ?? (includeEnded ? room?.lastGameId : null);
        demand(gameId && (!requestedGame || gameId === requestedGame), "GAME_NOT_FOUND", "참가 중인 게임을 찾을 수 없습니다.", 404);
        return { gameId, gameField: gameKey(gameId), roomField: field, memberField, roomId };
    };
    const get = async (actor, requestedRoom, requestedGame) => {
        const { gameField, roomField, memberField, roomId, gameId } = await load(actor, requestedRoom, requestedGame, true);
        const data = await repository.read([gameField, roomField, memberField, actor.fields.session, actor.fields.inventory, actor.fields.wallet]);
        const now = clock();
        checkActor(data, actor, now);
        const game = record(data, gameField);
        const room = record(data, roomField);
        demand(record(data, memberField) === roomId && (room?.gameId ?? room?.lastGameId) === gameId && game?.roomId === roomId &&
            Object.hasOwn(game.participants, actor.id), "GAME_NOT_FOUND", "참가 중인 게임을 찾을 수 없습니다.", 404);
        if (!game.ended && game.round.deadline != null && game.round.deadline <= now) {
            return command(actor, { roomId, gameId, roundId: game.round.id, actionId: randomUUID(), action: "timeout", expectedVersion: game.version }, true);
        }
        return gameView(game, actor.id, now, record(data, actor.fields.inventory), record(data, actor.fields.wallet));
    };

    const command = async (actor, body, timeout = false, recovery = false) => {
        const { roomId, gameId, roundId, actionId, action, expectedVersion } = body;
        demand([roomId, gameId, roundId, actionId].every(isMultiplayerId) && Number.isSafeInteger(expectedVersion) && expectedVersion >= 0 &&
            (timeout || actions.includes(action)), "INVALID_ACTION", "게임 행동을 확인해 주세요.", 400);
        const baseKeys = recovery ? { gameField: gameKey(gameId), roomField: roomKey(roomId), memberField: membershipKey(actor.id) } :
            await load(actor, roomId, gameId, true);
        const { gameField, roomField, memberField } = baseKeys;
        const receipt = actionRecord(gameId, actor.id, actionId);
        const fingerprint = hash(JSON.stringify(body));
        let preparedDeck;
        let nextPlan;
        const preparedAbility = [];
        for (let attempt = 0; attempt < compareLimit; attempt++) {
            const previous = await repository.read([gameField, roomField, memberField, actor.fields.session, actor.fields.inventory, actor.fields.wallet, receipt]);
            const now = clock();
            if (!recovery) checkActor(previous, actor, now);
            const game = record(previous, gameField);
            const room = record(previous, roomField);
            if (recovery && (room?.gameId !== gameId || game?.ended || !Object.hasOwn(room.members, actor.id) ||
                record(previous, memberField) !== roomId || game?.round.id !== roundId || game.version !== expectedVersion ||
                game.round.deadline == null || game.round.deadline > now)) return false;
            demand(record(previous, memberField) === roomId && game?.roomId === roomId && Object.hasOwn(game.participants, actor.id),
                "GAME_NOT_FOUND", "참가 중인 게임을 찾을 수 없습니다.", 404);
            const saved = record(previous, receipt);
            if (saved) {
                demand(saved.fingerprint === fingerprint, "ACTION_CONFLICT", "다른 행동에 사용된 요청 식별자입니다.");
                return { ...gameView(game, actor.id, now, record(previous, actor.fields.inventory), record(previous, actor.fields.wallet)),
                    ...(saved.reroll && { rerollReceipt: saved.reroll }) };
            }
            const { round } = game;
            if (timeout && (game.ended || round.id !== roundId || round.deadline === null || round.deadline > now || game.version !== expectedVersion)) {
                return gameView(game, actor.id, now, record(previous, actor.fields.inventory), record(previous, actor.fields.wallet));
            }
            demand(!game.ended && room?.gameId === gameId && round.id === roundId, "STALE_ROUND", "이미 종료되었거나 이전 라운드입니다.");
            demand(timeout || round.deadline == null || now < round.deadline, "ACTION_EXPIRED", "행동 제한 시간이 지났습니다. 최신 상태를 확인해 주세요.");
            const concurrentOffer = ["accept", "call", "fold"].includes(action) && !!round.offer && body.offerVersion === round.offerVersion;
            demand(game.version === expectedVersion || expectedVersion < game.version && (concurrentOffer || action === "next" && round.phase === "ROUND_RESULT"),
                "STALE_GAME", "게임이 변경되었습니다. 최신 상태를 확인해 주세요.");
            if (action === "fold" && round.phase === "WAGER_TURN") demand(body.offerVersion === round.offerVersion,
                "STALE_OFFER", "베팅 제안이 변경되었습니다.");
            const ids = Object.keys(game.participants);
            const walletFields = ids.map((id) => fieldsFor(id).wallet);
            const assets = await repository.read(walletFields);
            const wallets = Object.fromEntries(ids.map((id, index) => [id, record(assets, walletFields[index])]));
            let ownInventory = record(previous, actor.fields.inventory);
            const updates = new Map();
            let rerollReceipt;
            const deck = () => structuredClone(preparedDeck ??= deckFactory(game.settings.rules, round.number));
            if (action === "end") {
                demand(room.hostId === actor.id, "HOST_REQUIRED", "방장만 게임을 종료할 수 있습니다.", 403);
                demand(round.phase === "ROUND_RESULT", "ROUND_IN_PROGRESS", "정산 후 게임을 종료할 수 있습니다.");
                finishGame(game, room, now, "HOST_ENDED");
            } else if (action === "next") {
                demand(round.phase === "ROUND_RESULT", "ROUND_IN_PROGRESS", "정산 후 다음 라운드에 참가할 수 있습니다.");
                const eligible = nextEligible(game, room, wallets);
                demand(eligible.includes(actor.id), "INSUFFICIENT_CHIPS", "최소 베팅을 할 수 있는 참가자만 다음 라운드에 참여합니다.");
                game.nextReady = [...new Set([...(game.nextReady ?? []), actor.id])];
            } else if (action === "ability" || action === "choose") {
                let cursor = 0;
                const prepare = (build) => {
                    const index = cursor++;
                    return preparedAbility[index] ??= build();
                };
                const error = action === "ability" ? useAbility(game, actor.id, body, now, { inventory: ownInventory, prepare }) :
                    chooseCard(game, actor.id, body.cardId, now, body.cardIds);
                demand(!error, "ABILITY_UNAVAILABLE", error);
                round.deadline = now + ACTION_SECONDS * 1000;
                handActivity(round, record(previous, gameField).round);
                if (action === "ability" && body.specialId !== undefined) updates.set(actor.fields.inventory, ownInventory);
            } else if (action === "reroll") {
                const eligible = abilityRerollFor(game, actor.id, wallets[actor.id].chips, false);
                demand(eligible?.remaining && !eligible.reason, "REROLL_UNAVAILABLE", eligible?.reason ?? "재추첨할 수 없습니다.");
                preparedAbility[0] ??= drawAbilities(game.settings.rules.abilityCount, randomAbility,
                    { rulesVersion: round.rulesVersion, playerCount: round.order.length });
                game.inventories[actor.id] = preparedAbility[0];
                (game.abilityRerolls ??= {})[actor.id] = actionId;
                wallets[actor.id].chips -= ABILITY_REROLL_COST;
                rerollReceipt = { kind: "abilityReroll", gameId, roundId, requestId: actionId, time: now,
                    cost: ABILITY_REROLL_COST, balance: wallets[actor.id].chips, items: preparedAbility[0] };
                const rerollField = `member-game-receipt:${actor.id}:${actionId}`;
                const savedReroll = await repository.read([rerollField, `legacy-receipt:${actor.id}:game:${actionId}`]);
                if (record(savedReroll, rerollField)?.gameId === gameId) continue;
                demand([...savedReroll.values()].every((value) => value === null), "ACTION_CONFLICT", "이미 다른 게임에 사용한 재추첨 요청입니다.");
                for (const pair of savedReroll) assets.set(...pair);
                updates.set(rerollField, rerollReceipt);
            } else {
                const originalRound = record(previous, gameField).round;
                const result = timeout ? expireRound(game, room, wallets, now, deck) : action === "leave" ? exitGame(game, room, wallets, actor.id, now, deck) :
                    play(game, wallets, actor.id, action, body, now, deck);
                handActivity(round, originalRound);
                if (action === "leave") {
                    updates.set(memberField, null);
                    updates.set(roomField, room);
                }
                if (result) {
                    const keys = result.rows.map(({ id }) => fieldsFor(id).statistics);
                    const stats = await repository.read(keys);
                    const proof = settlementKey(roundId);
                    const summary = Object.fromEntries(result.rows.map(({ id }, index) => {
                        const current = record(stats, keys[index]);
                        const indexForHistory = current.historyCount ?? 0;
                        return [id, { current, field: keys[index], indexForHistory, history: historyKey(id, indexForHistory) }];
                    }));
                    const checks = await repository.read([proof, ...Object.values(summary).map((item) => item.history)]);
                    if ([...checks.values()].some((value) => value !== null)) continue;
                    for (const [key, value] of [...stats, ...checks]) assets.set(key, value);
                    game.score ??= {};
                    for (const row of result.rows) {
                        const { id } = row;
                        const { current, field, indexForHistory, history } = summary[id];
                        const chainSwap = round.chainSwaps?.find(({ playerId }) => playerId === id);
                        rowStats(current, row, round, result.winners.length > 1, now);
                        current.historyCount = indexForHistory + 1;
                        rowStats(game.score[id] ??= {}, row, round, result.winners.length > 1, now);
                        updates.set(field, current);
                        updates.set(history, {
                            ...row, gameId, roundId, rulesVersion: round.rulesVersion, time: now, targetScore: round.targetScore, event: round.event,
                            cards: round.hands[id][0].cards.map((card) => publicCard(card, true, round.event)), style: round.cardStyles[id], balance: wallets[id].chips,
                            initialBet: round.initialBet, ability: round.abilityUsed[id], specialAbility: round.specialUsed[id],
                            ...(chainSwap && { chainSwap: chainSwapView(round, chainSwap),
                                chainSwapNames: Object.fromEntries([id, ...chainSwap.targetPlayerIds].map((player) => [player, game.participants[player].name])) }),
                            sharedWin: result.winners.length > 1 && result.winners.includes(id)
                        });
                    }
                    const returned = (round.safeResults ?? []).filter((effect) => effect.status === "returned");
                    const persons = result.rows.map(({ id }) => fieldsFor(id));
                    const personalization = await repository.read(persons.flatMap(({ achievements, inventory }) => [achievements, inventory]));
                    for (const [key, value] of personalization) assets.set(key, value);
                    for (const { playerId, type } of returned) {
                        const field = fieldsFor(playerId).inventory;
                        const inventory = updates.get(field) ?? record(personalization, field);
                        inventory.specialAbilities[type] = (inventory.specialAbilities[type] ?? 0) + 1;
                        updates.set(field, inventory);
                        if (playerId === actor.id) ownInventory = inventory;
                    }
                    const ledgers = Object.fromEntries(result.rows.map(({ id }, index) => [id, record(personalization, persons[index].achievements)]));
                    const inventories = Object.fromEntries(result.rows.map(({ id }, index) => [id,
                        updates.get(persons[index].inventory) ?? record(personalization, persons[index].inventory)]));
                    const facts = result.rows.map((row) => {
                        const hand = round.hands[row.id][0];
                        return { playerId: row.id, rulesVersion: round.rulesVersion, targetScore: round.targetScore, event: round.event,
                            totalBet: row.bet, initialBet: round.initialBet, additionalBet: row.bet - round.initialBet, goldEarned: row.gold,
                            ability: round.abilityUsed[row.id], specialAbility: round.specialUsed[row.id], activity: round.activity[row.id],
                            safeEffects: (round.safeResults ?? []).filter(({ playerId }) => playerId === row.id),
                            hands: [{ cards: hand.cards, extraDrawn: hand.extraDrawn, score: row.score, result: row.result, luckyBonus: row.luckyBonus, insuranceRefund: row.insurance,
                                natural: handNatural(hand, round.targetScore, round.event) }] };
                    });
                    const awards = observeTable(ledgers, facts, round.cardStyles, wallets, inventories, now);
                    if (awards.length) recordEvent(round, "ACHIEVEMENTS", now, { awards });
                    for (const [index, person] of persons.entries()) updates.set(person.achievements, ledgers[result.rows[index].id]);
                    updates.set(proof, { ...result, gameId, roomId, at: now });
                    checkEnd(game, room, wallets, now);
                }
            }
            if (!game.ended && round.phase === "ROUND_RESULT" && (action === "next" || action === "leave")) {
                const eligible = nextEligible(game, room, wallets);
                if (eligible.length >= MIN_PLAYERS && eligible.every((id) => game.nextReady?.includes(id))) {
                    const keys = eligible.map((id) => fieldsFor(id).inventory);
                    const inventories = await repository.read(keys);
                    for (const [key, value] of inventories) assets.set(key, value);
                    const selection = JSON.stringify([...inventories]);
                    if (nextPlan?.selection !== selection) nextPlan = { selection,
                        round: createRound(game, eligible, Object.fromEntries(eligible.map((id, index) => [id, record(inventories, keys[index])])), now) };
                    game.round = nextPlan.round;
                    game.nextReady = [];
                }
            }
            for (const id of ids) {
                const field = fieldsFor(id).wallet;
                if (JSON.stringify(wallets[id]) !== assets.get(field)) {
                    wallets[id].revision = (wallets[id].revision ?? 0) + 1;
                    updates.set(field, wallets[id]);
                }
            }
            if (game.ended) {
                const field = summaryRecord(gameId);
                const stored = await repository.read([field]);
                if (stored.get(field) !== null) continue;
                assets.set(field, null);
                updates.set(field, summaryFor(game, game.ended));
                const statFields = ids.map((id) => fieldsFor(id).statistics);
                const oldStats = await repository.read(statFields.filter((key) => !updates.has(key)));
                for (const pair of oldStats) assets.set(...pair);
                const indexes = statFields.map((key, index) => {
                    const stats = updates.get(key) ?? record(oldStats, key);
                    const count = stats.gameHistoryCount ?? 0;
                    updates.set(key, { ...stats, gameHistoryCount: count + 1 });
                    return `completed-game:${ids[index]}:${count}`;
                });
                const oldIndexes = await repository.read(indexes);
                if ([...oldIndexes.values()].some((value) => value !== null)) continue;
                for (const pair of oldIndexes) assets.set(...pair);
                for (const index of indexes) updates.set(index, field);
                updates.set(roomField, room);
            }
            game.version++;
            updates.set(gameField, game);
            updates.set(receipt, { fingerprint, roundId, action, time: now, ...(rerollReceipt && { reroll: rerollReceipt }) });
            if (await repository.write(new Map([...previous, ...assets]), updates)) {
                if (recovery) return true;
                return { ...gameView(game, actor.id, now, ownInventory, wallets[actor.id]), ...(rerollReceipt && { rerollReceipt }) };
            }
        }
        demand(false, "RETRY", "요청이 많습니다. 잠시 후 다시 시도해 주세요.", 503);
    };
    const expireRoom = async (roomId) => {
        demand(isMultiplayerId(roomId), "INVALID_ROOM_ID", "방 식별자를 확인해 주세요.", 400);
        const room = record(await repository.read([roomKey(roomId)]), roomKey(roomId));
        if (!room?.gameId) return false;
        const field = gameKey(room.gameId);
        const game = record(await repository.read([field]), field);
        if (game?.roomId !== roomId || game.ended || game.round.deadline == null || game.round.deadline > clock()) return false;
        const id = Object.keys(room.members).find((member) => Object.hasOwn(game.participants, member));
        if (!id) return false;
        return command({ id, fields: fieldsFor(id) }, { roomId, gameId: game.id, roundId: game.round.id, expectedVersion: game.version,
            actionId: randomUUID(), action: "timeout" }, true, true);
    };
    return { get, command: (actor, body) => command(actor, body), expireRoom };
};
