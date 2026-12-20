import { TURN_RULES_VERSION } from "../../shared/abilities.js";
import { drawCard } from "./cards.js";
import { recordEvent } from "./events.js";
import { score, scoreHand } from "./roundRules.js";

export const hitHand = (round, id, index, targetScore, now) => {
    const hand = round.hands[id][index];
    const card = drawCard(round);
    if (round.rulesVersion >= TURN_RULES_VERSION) round.passStreak = 0;
    if (round.failSafe?.[id]) {
        delete round.failSafe[id];
        const attempted = score([...hand.cards, card], targetScore, round.event, hand.precision).total;
        if (attempted > targetScore) {
            round.discard.push(card);
            recordEvent(round, "HIT_GUARDED", now, { playerId: id, handIndex: index, card, attempted });
            return;
        }
        recordEvent(round, "FAIL_SAFE_RESOLVED", now, { playerId: id });
    }
    hand.cards.push(card);
    hand.extraDrawn = true;
    recordEvent(round, "CARD_DRAWN", now, { playerId: id, handIndex: index, card, score: scoreHand(hand, targetScore, round.event).total, natural: false });
};
