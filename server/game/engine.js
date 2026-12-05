import { randomInt, randomUUID } from "node:crypto";

import { ABILITY_COUNT_RANGE, BLACKJACK_TARGET, EVENT_PROBABILITIES, GAME_DEFAULTS as DEFAULTS, NEGATIVE_CARD_RANGE, NEGATIVE_RANKS } from "../../shared/settings.js";
import { bettingLimits, handBets, IDS, isAmount, matchedCommonBet, opponentOf, placeCommonBet, refundOpenOffer, unmatchedBet } from "./betting.js";
import { drawCard, makeDeck, newCard } from "./cards.js";
import { publicCard, recordEvent } from "./events.js";
import { chooseRoundRules, handNatural, hasCardRoom, luckyBonus, natural, roundTarget, score } from "./roundRules.js";

export { DEFAULTS, IDS, isAmount, makeDeck, natural, NEGATIVE_RANKS, score };
export { SUITS, RANKS } from "./cards.js";
export const LEGACY_RULES_VERSION = 1;
export const COMMON_BET_RULES_VERSION = 3;
export const FIXED_TARGET_RULES_VERSION = 4;
export const RULES_VERSION = 5;
const inRange = (value, { min, max }) => Number.isInteger(value) && value >= min && value <= max;
const validNegativeCounts = (counts) => !!counts && typeof counts === "object" && Object.keys(counts).length === NEGATIVE_RANKS.length &&
    NEGATIVE_RANKS.every((rank) => Object.hasOwn(counts, rank) && inRange(counts[rank], NEGATIVE_CARD_RANGE));
export const validSettings = (settings) => settings && [1, 2, 4, 6, 8].includes(settings.decks) &&
    isAmount(settings.min, 10, 100) && isAmount(settings.max, 100, 1000) && settings.min <= settings.max &&
    !Object.hasOwn(settings, "targetScore") && validNegativeCounts(settings.negativeCardCounts) &&
    Number.isInteger(settings.eventChance) && Object.hasOwn(EVENT_PROBABILITIES, settings.eventChance) &&
    inRange(settings.abilityCount, ABILITY_COUNT_RANGE) &&
    ["3:2", "6:5"].includes(settings.payout) && ["negativeCards", "double", "split", "abilities"].every((key) => typeof settings[key] === "boolean");
export const normalizeSettings = (settings) => {
    const normalized = Object.fromEntries(Object.entries(DEFAULTS).map(([key, value]) => [key, settings[key] ?? value]));
    return { ...normalized, negativeCardCounts: { ...DEFAULTS.negativeCardCounts, ...normalized.negativeCardCounts } };
};

const NATURAL_STRENGTH = Infinity;
const BUST_STRENGTH = -Infinity;
const handStrength = (hand, targetScore, event) => {
    const total = score(hand.cards, targetScore, event).total;
    if (total > targetScore) return BUST_STRENGTH;
    return handNatural(hand, targetScore, event) ? NATURAL_STRENGTH : total;
};

const outcome = (strength, opponentBest, allBust, naturalResult) => {
    if (allBust) return "PUSH";
    if (strength === BUST_STRENGTH) return "BUST";
    if (strength === opponentBest) return "PUSH";
    if (strength < opponentBest) return "LOSE";
    return strength === NATURAL_STRENGTH ? naturalResult : "WIN";
};

export const payout = (result, bet, rule) => {
    const special = rule === "3:2" ? 25 : 22;
    return bet * ({ WIN: 20, BLACKJACK: special, PERFECT_HAND: special, PUSH: 10 }[result] ?? 0) / 10;
};

export const newRound = (number, now, previousRound, randomStarter = randomInt, { settings = DEFAULTS, inventories, random } = {}) => {
    const starterId = previousRound ? opponentOf(previousRound.starterId) : IDS[randomStarter(IDS.length)];
    const rulesVersion = previousRound?.rulesVersion ?? RULES_VERSION;
    const round = {
        id: randomUUID(), number, rulesVersion, starterId, phase: "BETTING", turn: null, offer: null,
        initialBet: null, bets: {}, individualBets: false, hands: {}, agreed: {}, createdAt: now
    };
    if (rulesVersion === RULES_VERSION) Object.assign(round, chooseRoundRules(settings, inventories, random), {
        abilityUsed: {}, discard: [], choice: null, goldenBlessing: false
    });
    recordEvent(round, "ROUND_STARTED", now);
    return round;
};

const handFor = (cards, bet, split = false) => ({ cards, bet, split, done: false });

export const publicHands = (round, ownerId, actorId, targetScore = round.targetScore ?? BLACKJACK_TARGET) => {
    const settled = round.phase === "ROUND_RESULT";
    const visible = ownerId === actorId || settled;
    const { event } = round;
    return (round.hands[ownerId] ?? []).map((hand) => {
        const { cards, bet, split, done } = hand;
        const view = { cards: cards.map((card) => publicCard(card, visible, event)), bet, split, done };
        if (visible) {
            const { total, soft } = score(cards, targetScore, event);
            Object.assign(view, { score: total, soft, natural: handNatural(hand, targetScore, event), bust: hand.bust ?? false });
        }
        if (settled) {
            Object.assign(view, { result: hand.result, paid: hand.paid });
            if (hand.luckyBonus) view.luckyBonus = hand.luckyBonus;
        }
        return view;
    });
};

const finishHand = (round, playerId, handIndex, hand, now, action, targetScore) => {
    const total = score(hand.cards, targetScore, round.event).total;
    hand.done = true;
    hand.bust = total > targetScore;
    recordEvent(round, action === "stand" ? "HAND_STOOD" : "HAND_FINISHED", now, {
        playerId, handIndex, score: total, reason: hand.bust ? "bust" : action
    });
};

const settle = (state, now, foldedBy = null) => {
    const { game, players } = state;
    const { round, settings } = game;
    const { decks, negativeCards, negativeCardCounts } = settings;
    const { event } = round;
    const targetScore = roundTarget(game);
    const naturalResult = targetScore === BLACKJACK_TARGET ? "BLACKJACK" : "PERFECT_HAND";
    const strengths = foldedBy ? [] : IDS.map((id) => round.hands[id].map((hand) => handStrength(hand, targetScore, event)));
    const best = strengths.map((values) => Math.max(...values));
    const allBust = best.every((strength) => strength === BUST_STRENGTH);
    const winner = foldedBy ? opponentOf(foldedBy) : best[0] === best[1] ? null : IDS[Number(best[1] > best[0])];
    if (round.rulesVersion === RULES_VERSION && winner) round.goldReward = { playerId: winner, amount: round.goldenBlessing ? 2 : 1 };
    const forfeited = foldedBy ? handBets(round, foldedBy) : 0;
    round.phase = "ROUND_RESULT";
    round.settledAt = now;
    round.turn = null;
    round.offer = null;
    round.foldedBy = foldedBy;
    delete round.deck;
    for (const id of IDS) {
        round.hands[id].forEach((hand, handIndex) => {
            for (const card of hand.cards) {
                if (card.initial) recordEvent(round, "CARD_REVEALED", now, { playerId: id, handIndex, card });
            }
        });
    }
    const results = IDS.map((id, index) => {
        const player = players[id];
        const goldEarned = round.goldReward?.playerId === id ? round.goldReward.amount : 0;
        player.rounds++;
        player.lastPlayedAt = now;
        if (event) player.eventRounds = (player.eventRounds ?? 0) + 1;
        if (goldEarned) player.goldEarned = (player.goldEarned ?? 0) + goldEarned;
        const foldResult = foldedBy ? foldedBy === id ? "FOLD_LOSS" : "FOLD_WIN" : null;
        for (const [handIndex, hand] of round.hands[id].entries()) {
            hand.done = true;
            if (foldResult) {
                hand.result = foldResult;
                hand.paid = id === foldedBy ? 0 : hand.bet + (handIndex === 0 ? forfeited : 0);
            } else {
                const strength = strengths[index][handIndex];
                hand.result = outcome(strength, best[1 - index], allBust, naturalResult);
                const won = hand.result === "WIN" || hand.result === naturalResult;
                const bonus = won ? luckyBonus(hand, event) : 0;
                if (bonus) {
                    hand.luckyBonus = bonus;
                    player.luckyChips = (player.luckyChips ?? 0) + bonus;
                }
                hand.paid = payout(hand.result, hand.bet, settings.payout) + bonus;
                player.wins += Number(won);
                player.losses += Number(["LOSE", "BUST"].includes(hand.result));
                player.pushes += Number(hand.result === "PUSH");
                if (strength === NATURAL_STRENGTH) {
                    if (naturalResult === "BLACKJACK") player.blackjacks++;
                    else player.perfectHands = (player.perfectHands ?? 0) + 1;
                }
                player.busts += Number(strength === BUST_STRENGTH);
            }
            player.chips += hand.paid;
            player.hands++;
            player.wagered += hand.bet;
            player.profit += hand.paid - hand.bet;
        }
        if (foldResult === "FOLD_WIN") {
            player.wins++;
            player.foldWins = (player.foldWins ?? 0) + 1;
        } else if (foldResult === "FOLD_LOSS") {
            player.losses++;
            player.foldLosses = (player.foldLosses ?? 0) + 1;
        }
        player.peak = Math.max(player.peak, player.chips - (player.chipAdjustment ?? 0));
        return {
            playerId: id, gameId: game.id, roundId: round.id, rulesVersion: round.rulesVersion, time: now,
            hands: publicHands(round, id, id, targetScore), balance: player.chips, targetScore, decks, negativeCards, negativeCardCounts,
            initialBet: round.initialBet, additionalBet: matchedCommonBet(round) - round.initialBet, totalBet: handBets(round, id), foldResult,
            ...(event && { event }), ...(round.abilityUsed?.[id] && { ability: round.abilityUsed[id] }),
            ...(round.goldenBlessing && { goldenBlessing: true }), ...(goldEarned && { goldEarned })
        };
    });
    recordEvent(round, "ROUND_SETTLED", now);
    return results;
};

const advance = (state, now) => {
    const { round } = state.game;
    const order = [round.starterId, opponentOf(round.starterId)];
    for (const id of order) {
        const index = round.hands[id].findIndex((hand) => !hand.done);
        if (index !== -1) {
            if (round.turn?.id !== id || round.turn?.index !== index) recordEvent(round, "TURN_CHANGED", now, { playerId: id, handIndex: index });
            round.turn = { id, index };
            return [];
        }
    }
    return settle(state, now);
};

export const deal = (state, now, deck) => {
    const { round, settings } = state.game;
    const { event } = round;
    const targetScore = roundTarget(state.game);
    round.deck = deck ? deck.map(newCard) : makeDeck(settings);
    const cards = Object.fromEntries(IDS.map((id) => [id, []]));
    for (const id of IDS) {
        const amount = round.bets[id];
        state.players[id].chips -= amount;
        recordEvent(round, "BET_DEBIT", now, { playerId: id, amount, balance: state.players[id].chips });
    }
    for (let index = 0; index < 2; index++) {
        for (const id of IDS) {
            const card = drawCard(round, true);
            cards[id].push(card);
            recordEvent(round, "CARD_DEALT", now, {
                playerId: id, handIndex: 0, card, score: score(cards[id], targetScore, event).total, natural: natural(cards[id], targetScore, event)
            });
        }
    }
    for (const id of IDS) round.hands[id] = [handFor(cards[id], round.bets[id])];
    round.phase = "PLAYER_TURN";
    return advance(state, now);
};

export const refundBets = (state) => {
    const { round } = state.game;
    if (!["PLAYER_TURN", "WAGER_TURN"].includes(round.phase)) return;
    for (const id of IDS) {
        state.players[id].chips += handBets(round, id) + (round.phase === "WAGER_TURN" ? unmatchedBet(round, id) : 0);
    }
};

export const actionsFor = (state, id) => {
    const { round, settings } = state.game;
    if (round.choice) return [];
    const limits = bettingLimits(state, id);
    const canIncrease = limits.min <= limits.max;
    if (round.phase === "BETTING") {
        if (!round.offer) return id === round.starterId && canIncrease ? ["propose"] : [];
        if (round.offer.responderId !== id) return ["cancel"];
        return ["cancel", ...(round.offer.amount <= limits.max ? ["accept"] : []), ...(canIncrease ? ["propose"] : [])];
    }
    if (round.phase === "WAGER_TURN") {
        if (round.offer.responderId !== id) return [];
        const actions = ["fold"];
        if (state.players[id].chips >= limits.callAmount) actions.push("call");
        if (!round.individualBets && canIncrease) actions.push("raise");
        return actions;
    }
    if (round.phase !== "PLAYER_TURN" || round.turn?.id !== id) return [];
    const hand = round.hands[id][round.turn.index];
    const canAdd = hand.cards.length === 2 && !hand.extraDrawn && state.players[id].chips >= hand.bet;
    const canDraw = round.deck.length >= 1 && hasCardRoom(round, hand);
    const actions = ["stand", "fold"];
    if (canDraw) actions.push("hit");
    if (canAdd && settings.double && canDraw) actions.push("double");
    if (canAdd && settings.split && round.deck.length >= 2 && !hand.split && hand.cards[0].rank === hand.cards[1].rank) actions.push("split");
    if (!round.individualBets && canIncrease) actions.push("bet");
    return actions;
};

export const act = (state, id, action, now, target) => {
    const { round } = state.game;
    const targetScore = roundTarget(state.game);
    if (action === "fold") {
        refundOpenOffer(state, now);
        recordEvent(round, "ROUND_FOLDED", now, { playerId: id });
        return settle(state, now, id);
    }
    if (["bet", "call", "raise"].includes(action)) {
        placeCommonBet(state, id, action, target, now);
        return [];
    }
    const { index } = round.turn;
    const hand = round.hands[id][index];
    if (action === "split") {
        round.individualBets = true;
        state.players[id].chips -= hand.bet;
        recordEvent(round, "HAND_SPLIT", now, { playerId: id, handIndex: index, amount: hand.bet, balance: state.players[id].chips });
        round.hands[id] = hand.cards.map((card, handIndex) => {
            const added = drawCard(round);
            const nextHand = handFor([card, added], hand.bet, true);
            recordEvent(round, "CARD_DEALT", now, { playerId: id, handIndex, card: added, score: score(nextHand.cards, targetScore, round.event).total });
            return nextHand;
        });
    } else if (action === "stand") {
        finishHand(round, id, index, hand, now, action, targetScore);
    } else {
        if (action === "double") {
            round.individualBets = true;
            const amount = hand.bet;
            state.players[id].chips -= amount;
            hand.bet *= 2;
            recordEvent(round, "HAND_DOUBLED", now, { playerId: id, handIndex: index, amount, balance: state.players[id].chips });
        }
        const card = drawCard(round);
        hand.cards.push(card);
        hand.extraDrawn = true;
        recordEvent(round, "CARD_DRAWN", now, { playerId: id, handIndex: index, card, score: score(hand.cards, targetScore, round.event).total, natural: false });
        if (action === "double") finishHand(round, id, index, hand, now, action, targetScore);
    }
    return advance(state, now);
};
