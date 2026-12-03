import { randomInt, randomUUID } from "node:crypto";

import { publicCard, recordEvent } from "./events.js";

export const IDS = ["PLAYER_ONE", "PLAYER_TWO"];
export const SUITS = ["♠", "♥", "♦", "♣"];
export const RANKS = ["A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K"];
export const LEGACY_RULES_VERSION = 1;
export const RULES_VERSION = 2;
export const DEFAULTS = { decks: 6, min: 10, max: 500, payout: "3:2", double: true, split: true };
export const isAmount = (value, min, max) => Number.isInteger(value) && value % 10 === 0 && value >= min && value <= max;
export const validSettings = (settings) => settings && [1, 2, 4, 6, 8].includes(settings.decks) &&
    isAmount(settings.min, 10, 100) && isAmount(settings.max, 100, 1000) && settings.min <= settings.max &&
    ["3:2", "6:5"].includes(settings.payout) && typeof settings.double === "boolean" && typeof settings.split === "boolean";
export const normalizeSettings = (settings) => Object.fromEntries(Object.keys(DEFAULTS).map((key) => [key, settings[key]]));

export const makeDeck = (count, random = randomInt) => {
    const cards = Array.from({ length: count }, () => SUITS.flatMap((suit) => RANKS.map((rank) => ({ rank, suit })))).flat();
    for (let index = cards.length - 1; index > 0; index--) {
        const other = random(index + 1);
        [cards[index], cards[other]] = [cards[other], cards[index]];
    }
    return cards;
};

export const score = (cards) => {
    const base = cards.reduce((sum, { rank }) => sum + (rank === "A" ? 1 : Math.min(Number(rank) || 10, 10)), 0);
    const soft = base <= 11 && cards.some(({ rank }) => rank === "A");
    return { total: base + (soft ? 10 : 0), soft };
};

export const natural = (cards) => cards.length === 2 && score(cards).total === 21;

const BLACKJACK_STRENGTH = 22;
const handStrength = (hand) => {
    const total = score(hand.cards).total;
    if (total > 21) return 0;
    return total === 21 && hand.cards.length === 2 && !hand.split ? BLACKJACK_STRENGTH : total;
};

const outcome = (strength, opponentBest, allBust) => {
    if (allBust) return "PUSH";
    if (strength === 0) return "BUST";
    if (strength === opponentBest) return "PUSH";
    if (strength < opponentBest) return "LOSE";
    return strength === BLACKJACK_STRENGTH ? "BLACKJACK" : "WIN";
};

export const payout = (result, bet, rule) => bet * ({ WIN: 20, BLACKJACK: rule === "3:2" ? 25 : 22, PUSH: 10 }[result] ?? 0) / 10;

export const newRound = (number, now, previousStarterId, randomStarter = randomInt) => {
    const starterId = previousStarterId ? IDS.find((id) => id !== previousStarterId) : IDS[randomStarter(IDS.length)];
    const round = { id: randomUUID(), number, rulesVersion: RULES_VERSION, starterId, phase: "BETTING", bets: {}, hands: {}, agreed: {}, createdAt: now };
    recordEvent(round, "ROUND_STARTED", now);
    return round;
};

const draw = (round, initial = false) => {
    const card = round.deck.pop();
    if (!card) throw new RangeError("DECK_EMPTY");
    return { id: randomUUID(), rank: card.rank, suit: card.suit, initial };
};

const handFor = (cards, bet, split = false, done = false) => ({ cards, bet, split, done: done || score(cards).total >= 21 });

export const publicHands = (round, ownerId, actorId) => {
    const settled = round.phase === "ROUND_RESULT";
    const visible = ownerId === actorId || settled;
    return (round.hands[ownerId] ?? []).map((hand) => {
        const { cards, bet, split, done } = hand;
        const view = { cards: cards.map((card) => publicCard(card, visible)), bet, split, done };
        if (visible) {
            const { total, soft } = score(cards);
            Object.assign(view, { score: total, soft, natural: !split && natural(cards) });
        }
        if (settled) Object.assign(view, { result: hand.result, paid: hand.paid });
        return view;
    });
};

const finishHand = (round, playerId, handIndex, hand, now, reason) => {
    if (!hand.done) return;
    const total = score(hand.cards).total;
    recordEvent(round, "HAND_FINISHED", now, { playerId, handIndex, score: total, reason: total > 21 ? "bust" : reason });
};

const settle = (state, now) => {
    const { game, players } = state;
    const { round, settings } = game;
    const best = IDS.map((id) => Math.max(...round.hands[id].map(handStrength)));
    const allBust = best.every((strength) => strength === 0);
    round.phase = "ROUND_RESULT";
    round.settledAt = now;
    round.turn = null;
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
        for (const hand of round.hands[id]) {
            const strength = handStrength(hand);
            hand.result = outcome(strength, best[1 - index], allBust);
            hand.score = score(hand.cards).total;
            hand.paid = payout(hand.result, hand.bet, settings.payout);
            player.chips += hand.paid;
            player.hands++;
            player.wins += Number(["WIN", "BLACKJACK"].includes(hand.result));
            player.losses += Number(["LOSE", "BUST"].includes(hand.result));
            player.pushes += Number(hand.result === "PUSH");
            player.blackjacks += Number(strength === BLACKJACK_STRENGTH);
            player.busts += Number(strength === 0);
            player.wagered += hand.bet;
            player.profit += hand.paid - hand.bet;
        }
        player.peak = Math.max(player.peak, player.chips - (player.chipAdjustment ?? 0));
        return { playerId: id, gameId: game.id, roundId: round.id, rulesVersion: round.rulesVersion, time: now, hands: publicHands(round, id, id), balance: player.chips };
    });
    recordEvent(round, "ROUND_SETTLED", now);
    return results;
};

const advance = (state, now) => {
    const { round } = state.game;
    const order = [round.starterId, IDS.find((id) => id !== round.starterId)];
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

export const deal = (state, now, deck = makeDeck(state.game.settings.decks)) => {
    const { round } = state.game;
    round.deck = deck;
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
            recordEvent(round, "CARD_DEALT", now, { playerId: id, handIndex: 0, card, score: score(cards[id]).total });
        }
    }
    for (const id of IDS) {
        const hand = handFor(cards[id], round.bets[id]);
        round.hands[id] = [hand];
        finishHand(round, id, 0, hand, now, "blackjack");
    }
    round.phase = "PLAYER_TURN";
    return advance(state, now);
};

export const refundBets = (state) => {
    const { round } = state.game;
    if (round.phase !== "PLAYER_TURN") return;
    for (const id of IDS) state.players[id].chips += round.hands[id].reduce((sum, hand) => sum + hand.bet, 0);
};

export const actionsFor = (state, id) => {
    const { round, settings } = state.game;
    if (round.phase !== "PLAYER_TURN" || round.turn?.id !== id) return [];
    const hand = round.hands[id][round.turn.index];
    const canAdd = hand.cards.length === 2 && state.players[id].chips >= hand.bet;
    const actions = ["hit", "stand"];
    if (canAdd && settings.double) actions.push("double");
    if (canAdd && settings.split && !hand.split && hand.cards[0].rank === hand.cards[1].rank) actions.push("split");
    return actions;
};

export const act = (state, id, action, now) => {
    const { round } = state.game;
    const { index } = round.turn;
    const hand = round.hands[id][index];
    if (action === "split") {
        state.players[id].chips -= hand.bet;
        recordEvent(round, "HAND_SPLIT", now, { playerId: id, handIndex: index, amount: hand.bet, balance: state.players[id].chips });
        round.hands[id] = hand.cards.map((card, handIndex) => {
            const added = draw(round);
            const nextHand = handFor([card, added], hand.bet, true, card.rank === "A");
            recordEvent(round, "CARD_DEALT", now, { playerId: id, handIndex, card: added, score: score(nextHand.cards).total });
            return nextHand;
        });
        round.hands[id].forEach((splitHand, handIndex) => finishHand(round, id, handIndex, splitHand, now, splitHand.cards[0].rank === "A" ? "split-ace" : "twenty-one"));
    } else if (action === "stand") {
        hand.done = true;
        recordEvent(round, "HAND_STOOD", now, { playerId: id, handIndex: index, score: score(hand.cards).total });
    } else {
        if (action === "double") {
            const amount = hand.bet;
            state.players[id].chips -= amount;
            hand.bet *= 2;
            recordEvent(round, "HAND_DOUBLED", now, { playerId: id, handIndex: index, amount, balance: state.players[id].chips });
        }
        const card = draw(round);
        hand.cards.push(card);
        const total = score(hand.cards).total;
        hand.done = action === "double" || total >= 21;
        recordEvent(round, "CARD_DRAWN", now, { playerId: id, handIndex: index, card, score: total });
        finishHand(round, id, index, hand, now, action === "double" ? "double" : "twenty-one");
    }
    return advance(state, now);
};
