import { randomInt, randomUUID } from "node:crypto";

import { GAME_DEFAULTS, NEGATIVE_RANKS } from "../../shared/settings.js";

export const SUITS = ["♠", "♥", "♦", "♣"];
export const RANKS = ["A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K"];
export const newCard = ({ rank, suit }) => ({ id: randomUUID(), rank, suit });
export const isRealCard = (card) => !card.copy && card.fusionValue == null;
export const clearShield = (card) => {
    if (!card.shielded) return card;
    const unprotected = { ...card };
    delete unprotected.shielded;
    return unprotected;
};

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

export const makeDeck = ({ decks, negativeCards, negativeCardCounts } = GAME_DEFAULTS, random = randomInt) => {
    const cards = Array.from({ length: decks }, (_, index) => buildPack(index, negativeCards, negativeCardCounts)).flat();
    for (let index = cards.length - 1; index > 0; index--) {
        const other = random(index + 1);
        [cards[index], cards[other]] = [cards[other], cards[index]];
    }
    return cards;
};

export const drawCard = (round, initial = false) => {
    const card = round.deck.pop();
    if (!card) throw new RangeError("DECK_EMPTY");
    const { id = randomUUID(), rank, suit } = card;
    return { id, rank, suit, initial };
};
