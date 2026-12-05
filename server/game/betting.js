import { BET_STEP } from "../../shared/settings.js";
import { recordEvent } from "./events.js";
import { legacyConfirmedBet, usesLegacyHands } from "./legacyHands.js";

export const IDS = ["PLAYER_ONE", "PLAYER_TWO"];
// The largest payout includes the original wager and can include a lucky-number bonus.
export const MAX_PAYOUT_FACTOR = 6;
export const opponentOf = (id) => IDS.find((key) => key !== id);

export const isAmount = (value, min, max) => Number.isInteger(value) && value % BET_STEP === 0 && value >= min && value <= max;
export const matchedCommonBet = (round) => Math.min(...IDS.map((id) => round.bets[id] ?? 0));
export const confirmedBet = (round, id) => usesLegacyHands(round) ? legacyConfirmedBet(round, id) : matchedCommonBet(round);
export const handStake = (round, hand) => usesLegacyHands(round) ? hand.bet : matchedCommonBet(round);
export const unmatchedBet = (round, id) => (round.bets[id] ?? 0) - matchedCommonBet(round);

export const wagerCapacity = (chips, locked = 0) => {
    const balance = chips + locked;
    const payoutRoom = Math.floor((Number.MAX_SAFE_INTEGER - balance) / (MAX_PAYOUT_FACTOR - 1));
    return Math.max(0, Math.min(balance, payoutRoom));
};

export const bettingLimits = ({ game, players }, id) => {
    const { round, settings } = game;
    const cap = Math.min(settings.max, ...IDS.map((key) => wagerCapacity(players[key].chips, round.bets[key])));
    const min = round.offer ? round.offer.amount + BET_STEP
        : round.phase === "BETTING" ? settings.min : matchedCommonBet(round) + BET_STEP;
    const callAmount = round.phase === "WAGER_TURN" && round.offer.responderId === id ? round.offer.amount - round.bets[id] : null;
    return { min, max: cap - cap % BET_STEP, callAmount };
};

const offerFor = (id, amount) => ({ playerId: id, responderId: opponentOf(id), amount });

export const proposeInitialBet = (round, id, amount, now) => {
    round.offer = offerFor(id, amount);
    recordEvent(round, "INITIAL_BET_OFFERED", now, round.offer);
};

export const cancelInitialBet = (round, id, now) => {
    round.offer = null;
    recordEvent(round, "INITIAL_BET_CANCELLED", now, { playerId: id });
};

export const acceptInitialBet = (round, id, now) => {
    const { amount } = round.offer;
    round.offer = null;
    round.initialBet = amount;
    round.bets = Object.fromEntries(IDS.map((key) => [key, amount]));
    recordEvent(round, "INITIAL_BET_AGREED", now, { playerId: id, amount });
};

const wagerEvents = { bet: "WAGER_OFFERED", raise: "WAGER_RAISED", call: "WAGER_CALLED" };

export const placeCommonBet = ({ game, players }, id, action, target, now) => {
    const { round } = game;
    const { bets, hands } = round;
    const called = action === "call";
    const total = called ? round.offer.amount : target;
    const amount = total - bets[id];
    players[id].chips -= amount;
    bets[id] = total;
    if (usesLegacyHands(round)) {
        const matched = matchedCommonBet(round);
        for (const key of IDS) hands[key][0].bet = matched;
    }
    round.offer = called ? null : offerFor(id, total);
    round.phase = called ? "PLAYER_TURN" : "WAGER_TURN";
    recordEvent(round, wagerEvents[action], now, { playerId: id, responderId: round.offer?.responderId, total, amount, balance: players[id].chips });
};

export const refundOpenOffer = ({ game, players }, now) => {
    const { round } = game;
    if (round.phase !== "WAGER_TURN") return;
    const { playerId } = round.offer;
    const amount = unmatchedBet(round, playerId);
    round.bets[playerId] -= amount;
    players[playerId].chips += amount;
    recordEvent(round, "WAGER_REFUNDED", now, { playerId, total: round.bets[playerId], amount, balance: players[playerId].chips });
};
