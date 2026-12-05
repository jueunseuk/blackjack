import { RULES_VERSION } from "./roundRules.js";

export const usesLegacyHands = (round) => round.rulesVersion !== RULES_VERSION;

export const legacyConfirmedBet = (round, id) => (round.hands[id] ?? []).reduce((sum, hand) => sum + hand.bet, 0);
export const legacyCommonBetClosed = (round) => usesLegacyHands(round) && round.individualBets === true;

export const legacyTurn = (round, order) => {
    for (const id of order) {
        const index = round.hands[id].findIndex((hand) => !hand.done);
        if (index !== -1) return { id, index };
    }
    return null;
};

export const legacyCardHandIndex = (round, id, cardId) => round.hands[id].findIndex(({ cards }) => cards.some((card) => card.id === cardId));
