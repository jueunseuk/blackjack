import { ABILITY_REWORK_VERSION, LEGACY_CHOICE } from "../../shared/abilities.js";
import { IDS, matchedCommonBet, opponentOf } from "../../server/game/betting.js";
import { drawCard } from "../../server/game/cards.js";
import { recordEvent } from "../../server/game/events.js";
import { roundTarget, score, STRATEGY_RULES_VERSION } from "../../server/game/roundRules.js";

export const seedLegacyChoice = (state, ids = IDS, version = ABILITY_REWORK_VERSION) => {
    state.game.round.rulesVersion = version;
    for (const id of ids) state.game.inventories[id][0].type = LEGACY_CHOICE;
};

// Represent a saved round after the removed actions, before loading it into the current engine.
export const seedLegacyHands = (state, id, { split = false, doubled = false, now = 0 } = {}) => {
    const { game, players } = state;
    const { round } = game;
    const amount = matchedCommonBet(round);
    round.rulesVersion = STRATEGY_RULES_VERSION;
    round.turn = { ...round.turn, index: 0 };
    round.individualBets = split || doubled;
    if (round.choice) round.choice.handIndex = 0;
    for (const hands of Object.values(round.hands)) for (const hand of hands) Object.assign(hand, { bet: amount, split: false });
    const target = roundTarget(game);
    if (split) {
        players[id].chips -= amount;
        recordEvent(round, "HAND_SPLIT", now, { playerId: id, handIndex: 0, amount, balance: players[id].chips });
        round.hands[id] = round.hands[id][0].cards.map((original, handIndex) => {
            const card = drawCard(round);
            const cards = [original, card];
            recordEvent(round, "CARD_DEALT", now, { playerId: id, handIndex, card, score: score(cards, target, round.event).total });
            return { cards, bet: amount, done: false, split: true };
        });
    }
    if (doubled) {
        const [hand] = round.hands[id];
        players[id].chips -= amount;
        recordEvent(round, "HAND_DOUBLED", now, { playerId: id, handIndex: 0, amount, balance: players[id].chips });
        const card = drawCard(round);
        hand.cards.push(card);
        const total = score(hand.cards, target, round.event).total;
        Object.assign(hand, { bet: 2 * amount, done: true, bust: total > target, extraDrawn: true });
        recordEvent(round, "CARD_DRAWN", now, { playerId: id, handIndex: 0, card, score: total, natural: false });
        recordEvent(round, "HAND_FINISHED", now, { playerId: id, handIndex: 0, score: total, reason: hand.bust ? "bust" : "double" });
        round.turn = split ? { id, index: 1 } : { id: opponentOf(id), index: 0 };
        recordEvent(round, "TURN_CHANGED", now, { playerId: round.turn.id, handIndex: round.turn.index });
    }
};
