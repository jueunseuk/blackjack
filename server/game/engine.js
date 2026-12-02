import { randomInt, randomUUID } from "node:crypto";

import { publicCard, recordEvent } from "./events.js";

export const IDS = ["PLAYER_ONE", "PLAYER_TWO"];
export const SUITS = ["♠", "♥", "♦", "♣"];
export const RANKS = ["A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K"];
export const DEFAULTS = { decks: 6, min: 10, max: 500, payout: "3:2", soft17: "Stand", double: true, split: true };
export const isAmount = (value, min, max) => Number.isInteger(value) && value % 10 === 0 && value >= min && value <= max;
export const validSettings = (s) => s && [1, 2, 4, 6, 8].includes(s.decks) && isAmount(s.min, 10, 100) && isAmount(s.max, 100, 1000) && s.min <= s.max && ["3:2", "6:5"].includes(s.payout) && ["Hit", "Stand"].includes(s.soft17) && typeof s.double === "boolean" && typeof s.split === "boolean";

export const makeDeck = (count, random = randomInt) => {
    const cards = Array.from({ length: count }, (_, deck) => SUITS.flatMap((suit) => RANKS.map((rank) => ({ id: `${deck}-${suit}-${rank}`, rank, suit })))).flat();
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
export const outcome = (hand, dealer) => {
    const player = score(hand.cards).total;
    const house = score(dealer).total;
    const blackjack = !hand.split && natural(hand.cards);
    if (player > 21) return "BUST";
    if (natural(dealer)) return blackjack ? "PUSH" : "LOSE";
    if (blackjack) return "BLACKJACK";
    if (house > 21 || player > house) return "WIN";
    return player === house ? "PUSH" : "LOSE";
};

export const payout = (result, bet, rule) => bet * ({ WIN: 20, BLACKJACK: rule === "3:2" ? 25 : 22, PUSH: 10 }[result] ?? 0) / 10;

export const newRound = (number, now) => {
    const round = { id: randomUUID(), number, phase: "BETTING", bets: {}, hands: {}, dealer: [], agreed: {}, createdAt: now };
    recordEvent(round, "ROUND_STARTED", now);
    return round;
};

const draw = (round) => {
    const card = round.deck.pop();
    if (!card) throw new RangeError("DECK_EMPTY");
    return card;
};

const handFor = (cards, bet, split = false, done = false) => ({ cards, bet, split, done: done || score(cards).total >= 21 });

const finishHand = (round, playerId, handIndex, hand, now, reason) => {
    const total = score(hand.cards).total;
    const fields = { playerId, handIndex, score: total };
    if (total > 21) recordEvent(round, "HAND_BUSTED", now, fields);
    else if (hand.done) recordEvent(round, "HAND_FINISHED", now, { ...fields, reason });
};

const settle = (state, now) => {
    const { game, players } = state;
    const { round, settings } = game;
    const requiresComparison = IDS.some((id) => round.hands[id].some((hand) => !(!hand.split && natural(hand.cards)) && score(hand.cards).total <= 21));
    const hasBlackjack = natural(round.dealer);
    let dealerScore = score(round.dealer);
    recordEvent(round, "DEALER_CARD_REVEALED", now, { card: publicCard(round.dealer[1]), score: dealerScore.total });
    if (requiresComparison && !hasBlackjack) {
        while (dealerScore.total < 17 || (dealerScore.total === 17 && dealerScore.soft && settings.soft17 === "Hit")) {
            const card = draw(round);
            round.dealer.push(card);
            dealerScore = score(round.dealer);
            recordEvent(round, "DEALER_CARD_DRAWN", now, { card: publicCard(card), score: dealerScore.total });
        }
    }
    const reason = hasBlackjack ? "blackjack" : dealerScore.total > 21 ? "bust" : requiresComparison ? "stood" : "no-action";
    recordEvent(round, "DEALER_FINISHED", now, { score: dealerScore.total, reason });
    round.phase = "ROUND_RESULT";
    round.settledAt = now;
    round.turn = null;
    delete round.deck;
    const results = IDS.map((id) => {
        const player = players[id];
        player.rounds++;
        player.lastPlayedAt = now;
        for (const hand of round.hands[id]) {
            hand.result = outcome(hand, round.dealer);
            hand.score = score(hand.cards).total;
            hand.paid = payout(hand.result, hand.bet, settings.payout);
            player.chips += hand.paid;
            player.hands++;
            player.wins += Number(["WIN", "BLACKJACK"].includes(hand.result));
            player.losses += Number(["LOSE", "BUST"].includes(hand.result));
            player.pushes += Number(hand.result === "PUSH");
            player.blackjacks += Number(hand.result === "BLACKJACK");
            player.busts += Number(hand.result === "BUST");
            player.wagered += hand.bet;
            player.profit += hand.paid - hand.bet;
        }
        player.peak = Math.max(player.peak, player.chips);
        return { playerId: id, gameId: game.id, roundId: round.id, time: now, dealer: round.dealer, hands: round.hands[id], balance: player.chips };
    });
    recordEvent(round, "ROUND_SETTLED", now);
    return results;
};

const advance = (state, now) => {
    const { round } = state.game;
    for (const id of IDS) {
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
    const seats = [...IDS, "dealer"];
    const cards = Object.fromEntries(seats.map((id) => [id, [draw(round)]]));
    for (const id of seats) cards[id].push(draw(round));
    round.dealer = cards.dealer;
    for (const id of IDS) {
        const amount = round.bets[id];
        state.players[id].chips -= amount;
        recordEvent(round, "BET_DEBIT", now, { playerId: id, amount, balance: state.players[id].chips });
    }
    for (let index = 0; index < 2; index++) {
        for (const id of IDS) {
            recordEvent(round, "CARD_DEALT", now, { playerId: id, handIndex: 0, card: publicCard(cards[id][index]), score: score(cards[id].slice(0, index + 1)).total });
        }
        const fields = index === 0 ? { card: publicCard(round.dealer[0]), score: score(round.dealer.slice(0, 1)).total } : { hidden: true };
        recordEvent(round, "CARD_DEALT", now, fields);
    }
    for (const id of IDS) {
        round.hands[id] = [handFor(cards[id], round.bets[id])];
        if (natural(cards[id])) recordEvent(round, "HAND_BLACKJACK", now, { playerId: id, handIndex: 0, score: 21 });
    }
    round.phase = "PLAYER_TURN";
    return natural(round.dealer) ? settle(state, now) : advance(state, now);
};

export const actionsFor = (state, id) => {
    const { round, settings } = state.game;
    if (round.phase !== "PLAYER_TURN" || round.turn.id !== id) return [];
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
            recordEvent(round, "CARD_DEALT", now, { playerId: id, handIndex, card: publicCard(added), score: score(nextHand.cards).total });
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
        recordEvent(round, "CARD_DRAWN", now, { playerId: id, handIndex: index, card: publicCard(card), score: total });
        finishHand(round, id, index, hand, now, action === "double" ? "double" : "twenty-one");
    }
    return advance(state, now);
};
