import { randomInt, randomUUID } from "node:crypto";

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

export const newRound = (number, now) => ({
    id: randomUUID(), number, phase: "BETTING", bets: {}, hands: {}, dealer: [], agreed: {}, createdAt: now
});

const draw = (round) => {
    const card = round.deck.pop();
    if (!card) throw new RangeError("DECK_EMPTY");
    return card;
};

const handFor = (cards, bet, split = false, done = false) => ({ cards, bet, split, done: done || score(cards).total >= 21 });

const settle = (state, now) => {
    const { game, players } = state;
    const { round, settings } = game;
    const requiresComparison = IDS.some((id) => round.hands[id].some((hand) => !(!hand.split && natural(hand.cards)) && score(hand.cards).total <= 21));
    if (requiresComparison && !natural(round.dealer)) {
        let dealerScore = score(round.dealer);
        while (dealerScore.total < 17 || (dealerScore.total === 17 && dealerScore.soft && settings.soft17 === "Hit")) {
            round.dealer.push(draw(round));
            dealerScore = score(round.dealer);
        }
    }
    round.phase = "ROUND_RESULT";
    round.settledAt = now;
    round.turn = null;
    delete round.deck;
    return IDS.map((id) => {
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
};

const advance = (state, now) => {
    const { round } = state.game;
    for (const id of IDS) {
        const index = round.hands[id].findIndex((hand) => !hand.done);
        if (index !== -1) {
            round.turn = { id, index };
            return [];
        }
    }
    return settle(state, now);
};

export const deal = (state, now, deck = makeDeck(state.game.settings.decks)) => {
    const { round } = state.game;
    round.deck = deck;
    const cards = {};
    for (const id of [...IDS, "dealer"]) cards[id] = [draw(round)];
    for (const id of [...IDS, "dealer"]) cards[id].push(draw(round));
    round.dealer = cards.dealer;
    for (const id of IDS) {
        const bet = round.bets[id];
        state.players[id].chips -= bet;
        round.hands[id] = [handFor(cards[id], bet)];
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
        round.hands[id] = hand.cards.map((card) => handFor([card, draw(round)], hand.bet, true, card.rank === "A"));
    } else {
        if (action === "double") {
            state.players[id].chips -= hand.bet;
            hand.bet *= 2;
        }
        if (action !== "stand") hand.cards.push(draw(round));
        hand.done = action !== "hit" || score(hand.cards).total >= 21;
    }
    return advance(state, now);
};
