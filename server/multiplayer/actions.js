import { ACTION_SECONDS } from "../../shared/multiplayer.js";
import { BET_STEP } from "../../shared/settings.js";
import { isAmount } from "../game/betting.js";
import { clearShield, drawCard } from "../game/cards.js";
import { recordEvent } from "../game/events.js";
import { hitHand } from "../game/hit.js";
import { hasCardRoom } from "../game/roundRules.js";
import { resolveSafeEffects } from "../game/specialEffects.js";
import { demand } from "../services/roomAuth.js";
import { settlementFor } from "./settlement.js";

export const liveIds = (round) => round.order.filter((id) => !round.players[id].folded);
const actingIds = (round) => liveIds(round).filter((id) => !round.players[id].stood);
export const setTurn = (round, id, now) => {
    round.turn = id ? { id, index: 0 } : null;
    round.deadline = id ? now + ACTION_SECONDS * 1000 : null;
    if (id) recordEvent(round, "TURN_CHANGED", now, { playerId: id, handIndex: 0 });
};
const nextActor = (round, id) => {
    const start = round.order.indexOf(id);
    const candidates = [...round.order.slice(start + 1), ...round.order.slice(0, start + 1)];
    return candidates.find((key) => !round.players[key].stood && !round.players[key].folded);
};

export const canWager = (wallet, already, amount, max) => Number.isSafeInteger(wallet?.chips) && wallet.chips >= amount - already &&
    wallet.chips <= Number.MAX_SAFE_INTEGER - max * 8 * 5 && Number.isSafeInteger(wallet.gold) && wallet.gold >= 0 && wallet.gold <= Number.MAX_SAFE_INTEGER - 6;

const settle = (game, wallets, now) => {
    const { round } = game;
    resolveSafeEffects(round, round.targetScore, liveIds(round).length === 1);
    delete round.failSafe;
    const result = settlementFor(game);
    for (const row of result.rows) {
        const wallet = wallets[row.id];
        const chips = wallet.chips + row.paid;
        const gold = wallet.gold + row.gold;
        demand(Number.isSafeInteger(chips) && Number.isSafeInteger(gold), "BALANCE_LIMIT", "정산 상한을 초과했습니다.", 503);
        wallet.chips = chips;
        wallet.gold = gold;
        wallet.peak = Math.max(wallet.peak ?? 0, chips - (wallet.chipAdjustment ?? 0));
        const hand = round.hands[row.id][0];
        hand.done = true;
        hand.cards = hand.cards.map(clearShield);
        for (const card of hand.cards) if (card.initial) recordEvent(round, "CARD_REVEALED", now, { playerId: row.id, handIndex: 0, card });
    }
    round.phase = "ROUND_RESULT";
    round.settledAt = now;
    round.offer = null;
    round.choice = null;
    delete round.deck;
    setTurn(round, null, now);
    round.settlement = result;
    game.completedRounds++;
    recordEvent(round, "ROUND_SETTLED", now);
    return result;
};

const finishOrContinue = (game, wallets, now, previousActor = game.round.turn?.id) => {
    const { round } = game;
    if (liveIds(round).length === 1 || actingIds(round).length === 0) return settle(game, wallets, now);
    if (!round.turn || round.players[round.turn.id].stood || round.players[round.turn.id].folded) {
        setTurn(round, nextActor(round, previousActor), now);
    }
    return null;
};

const deal = (game, deck, now) => {
    const { round } = game;
    demand(deck.length >= round.order.length * 2, "DECK_EMPTY", "최초 카드를 배분할 수 없습니다.", 503);
    round.deck = deck;
    round.hands = Object.fromEntries(round.order.map((id) => [id, [{ cards: [], extraDrawn: false, done: false }]]));
    for (let draw = 0; draw < 2; draw++) {
        for (const id of round.order) {
            const card = drawCard(round, true);
            round.hands[id][0].cards.push(card);
            recordEvent(round, "CARD_DEALT", now, { playerId: id, handIndex: 0, card });
        }
    }
    round.phase = "PLAYER_TURN";
    setTurn(round, round.starterId, now);
};

const startOffer = (round, id, amount, version, now) => {
    const initial = round.phase === "BETTING";
    const raised = round.phase === "WAGER_TURN";
    const accepted = [id];
    round.offerVersion = version;
    round.offer = { id: version, kind: initial ? "initial" : "wager", playerId: id, amount, accepted, deadline: now + ACTION_SECONDS * 1000 };
    round.deadline = round.offer.deadline;
    if (!initial) round.phase = "WAGER_TURN";
    recordEvent(round, initial ? "INITIAL_BET_OFFERED" : raised ? "WAGER_RAISED" : "WAGER_OFFERED", now, { playerId: id, amount, total: amount });
};

export const confirmOffer = (game, wallets, now, deck) => {
    const { round } = game;
    const { offer } = round;
    const ids = liveIds(round);
    if (!ids.every((id) => offer.accepted.includes(id))) return null;
    for (const id of ids) {
        demand(canWager(wallets[id], round.players[id].bet, offer.amount, game.settings.rules.max),
            "INSUFFICIENT_CHIPS", "확정 베팅에 필요한 칩을 다시 확인해 주세요.");
    }
    for (const id of ids) {
        const difference = offer.amount - round.players[id].bet;
        wallets[id].chips -= difference;
        round.players[id].bet = offer.amount;
        recordEvent(round, "BET_DEBIT", now, { playerId: id, amount: difference });
    }
    round.offer = null;
    if (offer.kind === "initial") {
        round.initialBet = offer.amount;
        deal(game, deck(), now);
        return null;
    }
    round.phase = "PLAYER_TURN";
    if (round.turn) round.deadline = now + ACTION_SECONDS * 1000;
    return finishOrContinue(game, wallets, now);
};

export const clearPending = (round, id) => {
    if (round.choice?.playerId !== id) return;
    if (round.choice.ability !== "reorder") round.discard.push(...round.choice.options);
    round.choice = null;
};

export const resetInitialOffer = (round, remaining, now) => {
    round.order = round.order.filter((id) => remaining.includes(id));
    round.players = Object.fromEntries(round.order.map((id) => [id, round.players[id]]));
    round.starterId = round.order[0] ?? null;
    round.offer = null;
    round.offerVersion++;
    round.deadline = now + ACTION_SECONDS * 1000;
};

const offerCommands = new Set(["propose", "accept", "cancel", "bet", "call", "raise"]);
export const foldPlayer = (game, wallets, id, now, deck, deferOffer = false) => {
    const { round } = game;
    const player = round.players[id];
    if (!player || player.folded) return null;
    clearPending(round, id);
    player.folded = true;
    recordEvent(round, "ROUND_FOLDED", now, { playerId: id });
    if (liveIds(round).length === 1) return settle(game, wallets, now);
    if (round.phase === "WAGER_TURN") {
        if (round.turn?.id === id) round.turn = { id: nextActor(round, id), index: 0 };
        return deferOffer ? null : confirmOffer(game, wallets, now, deck);
    }
    return finishOrContinue(game, wallets, now, id);
};

export const actionsForRound = (round, id) => {
    const seat = round.players[id];
    if (!seat || seat.folded || round.choice || round.settlement) return [];
    if (round.phase === "BETTING") return ["propose", ...(round.offer?.playerId === id ? ["cancel"] : round.offer ? ["accept"] : [])];
    if (round.phase === "WAGER_TURN") return ["fold", ...(!round.offer.accepted.includes(id) ? ["call", "raise"] : [])];
    if (round.phase !== "PLAYER_TURN" || round.turn?.id !== id || seat.stood) return [];
    const canPass = actingIds(round).length > 1 && round.passStreak < actingIds(round).length;
    const canHit = !!round.deck?.length && hasCardRoom(round, round.hands[id][0]);
    return ["stand", "bet", "fold", ...(canHit ? ["hit"] : []), ...(canPass ? ["pass"] : [])];
};

export const play = (game, wallets, id, action, body, now, deck) => {
    const { round } = game;
    const settings = game.settings.rules;
    const seat = round.players[id];
    demand(actionsForRound(round, id).includes(action), "ACTION_UNAVAILABLE", "지금 할 수 없는 행동입니다.");
    if (offerCommands.has(action)) {
        demand(body.offerVersion === round.offerVersion, "STALE_OFFER", "베팅 제안이 변경되었습니다.");
        if (action === "cancel") {
            round.offer = null;
            round.offerVersion++;
            round.deadline = now + ACTION_SECONDS * 1000;
            recordEvent(round, "INITIAL_BET_CANCELLED", now, { playerId: id });
            return null;
        }
        if (action === "accept" || action === "call") {
            demand(!round.offer.accepted.includes(id), "ALREADY_ACCEPTED", "이미 현재 제안에 수락했습니다.");
            demand(canWager(wallets[id], seat.bet, round.offer.amount, settings.max), "INSUFFICIENT_CHIPS", "베팅에 필요한 칩이 부족합니다.");
            round.offer.accepted.push(id);
            recordEvent(round, action === "accept" ? "INITIAL_BET_AGREED" : "WAGER_CALLED", now, { playerId: id, amount: round.offer.amount });
            return confirmOffer(game, wallets, now, deck);
        }
        const minimum = action === "raise" ? round.offer.amount + BET_STEP : action === "bet" ? seat.bet + BET_STEP : settings.min;
        demand(isAmount(body.amount, minimum, settings.max) && canWager(wallets[id], seat.bet, body.amount, settings.max),
            "INVALID_BET", "베팅 금액과 남은 칩을 확인해 주세요.", 400);
        startOffer(round, id, body.amount, round.offerVersion + 1, now);
        return null;
    }
    if (action === "fold") return foldPlayer(game, wallets, id, now, deck);
    if (action === "hit") {
        hitHand(round, id, 0, round.targetScore, now);
        round.deadline = now + ACTION_SECONDS * 1000;
        return null;
    }
    if (action === "pass") {
        round.passStreak++;
        recordEvent(round, "TURN_PASSED", now, { playerId: id, passStreak: round.passStreak });
        setTurn(round, nextActor(round, id), now);
        return null;
    }
    seat.stood = true;
    round.hands[id][0].done = true;
    recordEvent(round, "HAND_STOOD", now, { playerId: id, handIndex: 0 });
    return finishOrContinue(game, wallets, now, id);
};
