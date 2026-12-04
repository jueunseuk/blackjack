import { randomInt, randomUUID } from "node:crypto";

import { BLACKJACK_TARGET, GAME_DEFAULTS as DEFAULTS, MAX_NATURAL_TARGET, NEGATIVE_CARD_RANGE, NEGATIVE_RANKS, TARGET_SCORE_RANGE } from "../../shared/settings.js";
import { bettingLimits, handBets, IDS, isAmount, matchedCommonBet, opponentOf, placeCommonBet, refundOpenOffer, unmatchedBet } from "./betting.js";
import { publicCard, recordEvent } from "./events.js";

export { DEFAULTS, IDS, isAmount, NEGATIVE_RANKS };
export const SUITS = ["♠", "♥", "♦", "♣"];
export const RANKS = ["A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K"];
export const LEGACY_RULES_VERSION = 1;
export const COMMON_BET_RULES_VERSION = 3;
export const RULES_VERSION = 4;
const inRange = (value, { min, max }) => Number.isInteger(value) && value >= min && value <= max;
const validNegativeCounts = (counts) => counts && typeof counts === "object" && Object.keys(counts).length === NEGATIVE_RANKS.length &&
    NEGATIVE_RANKS.every((rank) => Object.hasOwn(counts, rank) && inRange(counts[rank], NEGATIVE_CARD_RANGE));
export const validSettings = (settings) => settings && [1, 2, 4, 6, 8].includes(settings.decks) &&
    isAmount(settings.min, 10, 100) && isAmount(settings.max, 100, 1000) && settings.min <= settings.max &&
    inRange(settings.targetScore, TARGET_SCORE_RANGE) && validNegativeCounts(settings.negativeCardCounts) &&
    ["3:2", "6:5"].includes(settings.payout) && ["negativeCards", "double", "split"].every((key) => typeof settings[key] === "boolean");
export const normalizeSettings = (settings) => {
    const normalized = Object.fromEntries(Object.entries(DEFAULTS).map(([key, value]) => [key, settings[key] ?? value]));
    return { ...normalized, negativeCardCounts: { ...DEFAULTS.negativeCardCounts, ...normalized.negativeCardCounts } };
};

const newCard = ({ rank, suit }) => ({ id: randomUUID(), rank, suit });
const buildPack = (deckIndex, negativeCards, negativeCardCounts) => {
    const standard = SUITS.flatMap((suit) => RANKS.map((rank) => newCard({ rank, suit })));
    if (!negativeCards) return standard;
    const negatives = NEGATIVE_RANKS.flatMap((rank, rankIndex) => {
        const count = negativeCardCounts[rank];
        const firstSuit = rankIndex + deckIndex * count;
        return Array.from({ length: count }, (_, index) => newCard({
            rank, suit: SUITS[(firstSuit + index) % SUITS.length]
        }));
    });
    return [...standard, ...negatives];
};

export const makeDeck = ({ decks, negativeCards, negativeCardCounts } = DEFAULTS, random = randomInt) => {
    const cards = Array.from({ length: decks }, (_, index) => buildPack(index, negativeCards, negativeCardCounts)).flat();
    for (let index = cards.length - 1; index > 0; index--) {
        const other = random(index + 1);
        [cards[index], cards[other]] = [cards[other], cards[index]];
    }
    return cards;
};

const cardPoints = ({ rank }) => rank === "A" ? 1 : ["J", "Q", "K"].includes(rank) ? 10 : Number(rank);

export const score = (cards, targetScore = BLACKJACK_TARGET) => {
    const base = cards.reduce((sum, card) => sum + cardPoints(card), 0);
    const aces = cards.filter(({ rank }) => rank === "A").length;
    const highAces = Math.max(0, Math.min(aces, Math.floor((targetScore - base) / 10)));
    return { total: base + highAces * 10, soft: highAces > 0 };
};

export const natural = (cards, targetScore = BLACKJACK_TARGET) => {
    if (cards.length !== 2 || targetScore > MAX_NATURAL_TARGET) return false;
    if (targetScore === BLACKJACK_TARGET) return cards.some(({ rank }) => rank === "A") && cards.some((card) => cardPoints(card) === 10);
    return score(cards, targetScore).total === targetScore;
};
const handNatural = (hand, targetScore) => !hand.split && natural(hand.cards, targetScore);

const NATURAL_STRENGTH = Infinity;
const BUST_STRENGTH = -Infinity;
const handStrength = (hand, targetScore) => {
    const total = score(hand.cards, targetScore).total;
    if (total > targetScore) return BUST_STRENGTH;
    return handNatural(hand, targetScore) ? NATURAL_STRENGTH : total;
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

export const newRound = (number, now, previousRound, randomStarter = randomInt) => {
    const starterId = previousRound ? opponentOf(previousRound.starterId) : IDS[randomStarter(IDS.length)];
    const round = {
        id: randomUUID(), number, rulesVersion: previousRound?.rulesVersion ?? RULES_VERSION, starterId, phase: "BETTING", turn: null, offer: null,
        initialBet: null, bets: {}, individualBets: false, hands: {}, agreed: {}, createdAt: now
    };
    recordEvent(round, "ROUND_STARTED", now);
    return round;
};

const draw = (round, initial = false) => {
    const card = round.deck.pop();
    if (!card) throw new RangeError("DECK_EMPTY");
    const { id = randomUUID(), rank, suit } = card;
    return { id, rank, suit, initial };
};

const handFor = (cards, bet, split = false) => ({ cards, bet, split, done: false });

export const publicHands = (round, ownerId, actorId, targetScore = BLACKJACK_TARGET) => {
    const settled = round.phase === "ROUND_RESULT";
    const visible = ownerId === actorId || settled;
    return (round.hands[ownerId] ?? []).map((hand) => {
        const { cards, bet, split, done } = hand;
        const view = { cards: cards.map((card) => publicCard(card, visible)), bet, split, done };
        if (visible) {
            const { total, soft } = score(cards, targetScore);
            Object.assign(view, { score: total, soft, natural: handNatural(hand, targetScore), bust: hand.bust ?? false });
        }
        if (settled) Object.assign(view, { result: hand.result, paid: hand.paid });
        return view;
    });
};

const finishHand = (round, playerId, handIndex, hand, now, action, targetScore) => {
    const total = score(hand.cards, targetScore).total;
    hand.done = true;
    hand.bust = total > targetScore;
    recordEvent(round, action === "stand" ? "HAND_STOOD" : "HAND_FINISHED", now, {
        playerId, handIndex, score: total, reason: hand.bust ? "bust" : action
    });
};

const settle = (state, now, foldedBy = null) => {
    const { game, players } = state;
    const { round, settings } = game;
    const { targetScore, decks, negativeCards, negativeCardCounts } = settings;
    const naturalResult = targetScore === BLACKJACK_TARGET ? "BLACKJACK" : "PERFECT_HAND";
    const strengths = foldedBy ? [] : IDS.map((id) => round.hands[id].map((hand) => handStrength(hand, targetScore)));
    const best = strengths.map((values) => Math.max(...values));
    const allBust = best.every((strength) => strength === BUST_STRENGTH);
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
        player.rounds++;
        player.lastPlayedAt = now;
        const foldResult = foldedBy ? foldedBy === id ? "FOLD_LOSS" : "FOLD_WIN" : null;
        for (const [handIndex, hand] of round.hands[id].entries()) {
            hand.done = true;
            if (foldResult) {
                hand.result = foldResult;
                hand.paid = id === foldedBy ? 0 : hand.bet + (handIndex === 0 ? forfeited : 0);
            } else {
                const strength = strengths[index][handIndex];
                hand.result = outcome(strength, best[1 - index], allBust, naturalResult);
                hand.paid = payout(hand.result, hand.bet, settings.payout);
                player.wins += Number(["WIN", naturalResult].includes(hand.result));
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
            initialBet: round.initialBet, additionalBet: matchedCommonBet(round) - round.initialBet, totalBet: handBets(round, id), foldResult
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
    const { targetScore } = settings;
    round.deck = deck ? deck.map(newCard) : makeDeck(settings);
    const cards = Object.fromEntries(IDS.map((id) => [id, []]));
    for (const id of IDS) {
        const amount = round.bets[id];
        state.players[id].chips -= amount;
        recordEvent(round, "BET_DEBIT", now, { playerId: id, amount, balance: state.players[id].chips });
    }
    for (let index = 0; index < 2; index++) {
        for (const id of IDS) {
            const card = draw(round, true);
            cards[id].push(card);
            recordEvent(round, "CARD_DEALT", now, {
                playerId: id, handIndex: 0, card, score: score(cards[id], targetScore).total, natural: natural(cards[id], targetScore)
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
    const canAdd = hand.cards.length === 2 && state.players[id].chips >= hand.bet;
    const actions = ["stand", "fold"];
    if (round.deck.length >= 1) actions.push("hit");
    if (canAdd && settings.double && round.deck.length >= 1) actions.push("double");
    if (canAdd && settings.split && round.deck.length >= 2 && !hand.split && hand.cards[0].rank === hand.cards[1].rank) actions.push("split");
    if (!round.individualBets && canIncrease) actions.push("bet");
    return actions;
};

export const act = (state, id, action, now, target) => {
    const { round, settings: { targetScore } } = state.game;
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
            const added = draw(round);
            const nextHand = handFor([card, added], hand.bet, true);
            recordEvent(round, "CARD_DEALT", now, { playerId: id, handIndex, card: added, score: score(nextHand.cards, targetScore).total });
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
        const card = draw(round);
        hand.cards.push(card);
        recordEvent(round, "CARD_DRAWN", now, { playerId: id, handIndex: index, card, score: score(hand.cards, targetScore).total, natural: false });
        if (action === "double") finishHand(round, id, index, hand, now, action, targetScore);
    }
    return advance(state, now);
};
