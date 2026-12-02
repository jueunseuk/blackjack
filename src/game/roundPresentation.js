import { motion } from "@/styles/theme";

const stageFromPhase = { BETTING: "betting", PLAYER_TURN: "player", ROUND_RESULT: "result" };
const handState = (cards, bet, split = false) => ({ cards, bet, split, score: null });
export const eventsFor = (round) => round.events ?? [];

export const snapshotPresentation = (room) => {
    const { round } = room.game;
    return {
        id: round.id, sequence: eventsFor(round).at(-1)?.sequence ?? 0, stage: stageFromPhase[round.phase],
        dealer: round.dealer, dealerHidden: round.dealerHidden, dealerScore: round.dealerScore,
        hands: round.hands, bets: round.bets, agreed: round.agreed, turn: round.turn,
        balances: Object.fromEntries(room.players.map(({ id, chips }) => [id, chips])), hold: null, move: null
    };
};

const updateHand = (frame, id, index, update) => {
    const hands = [...(frame.hands[id] ?? [])];
    hands[index] = update(hands[index] ?? handState([], frame.bets[id]));
    return { ...frame, hands: { ...frame.hands, [id]: hands } };
};

const updateBalance = (frame, event) => ({ ...frame, balances: { ...frame.balances, [event.playerId]: event.balance } });

const waitFor = (frame, event, duration, deadlineFrom, kind = event.type) => ({
    ...frame, hold: { event, deadline: deadlineFrom + duration }, move: { kind, cardId: event.card?.id, sequence: event.sequence }
});

const cancelBet = (bets, id) => {
    const next = { ...bets };
    delete next[id];
    return next;
};

const finishHand = (frame, event) => updateHand(frame, event.playerId, event.handIndex, (hand) => ({
    ...hand, score: event.score, done: true, note: event.reason ?? event.type
}));

export const startFrame = (previous, event, room, now) => {
    const frame = { ...previous, sequence: event.sequence, move: null };
    const { type, playerId: id, handIndex: index, card, amount } = event;
    switch (type) {
        case "BET_CONFIRMED":
            return { ...frame, bets: { ...frame.bets, [id]: amount } };
        case "BET_CANCELLED":
            return { ...frame, bets: cancelBet(frame.bets, id) };
        case "BET_DEBIT":
            return updateBalance({ ...frame, stage: "dealing" }, event);
        case "CARD_DEALT":
        case "CARD_DRAWN": {
            const next = id ? updateHand(frame, id, index, (hand) => ({ ...hand, cards: [...hand.cards, card] }))
                : { ...frame, dealer: card ? [...frame.dealer, card] : frame.dealer, dealerHidden: !!event.hidden };
            return waitFor(next, event, type === "CARD_DEALT" ? motion.deal : motion.card, now);
        }
        case "HAND_STOOD":
            return waitFor(finishHand(frame, event), event, motion.ui, now);
        case "HAND_BUSTED":
        case "HAND_BLACKJACK":
        case "HAND_FINISHED":
            return finishHand(frame, event);
        case "HAND_DOUBLED": {
            const next = updateHand(updateBalance(frame, event), id, index, (hand) => ({ ...hand, bet: hand.bet + amount }));
            return waitFor(next, event, motion.ui, now);
        }
        case "HAND_SPLIT": {
            const original = frame.hands[id][index];
            const split = original.cards.map((originalCard) => handState([originalCard], original.bet, true));
            const next = updateBalance({ ...frame, hands: { ...frame.hands, [id]: split } }, event);
            return waitFor(next, event, motion.card, now);
        }
        case "TURN_CHANGED":
            return { ...frame, stage: "player", turn: { id, index } };
        case "DEALER_CARD_REVEALED":
            return waitFor({ ...frame, stage: "dealer", turn: null }, event, motion.flip / 2, now, "flip-away");
        case "DEALER_CARD_DRAWN":
            return waitFor({ ...frame, dealer: [...frame.dealer, card] }, event, motion.card, now);
        case "DEALER_FINISHED":
            return waitFor({ ...frame, dealerScore: event.score }, event, motion.ui, now);
        case "ROUND_SETTLED":
            return waitFor({ ...frame, stage: "result", hands: room.game.round.hands }, event, motion.result, now);
        case "NEXT_AGREED":
            return { ...frame, agreed: { ...frame.agreed, [id]: true } };
        default:
            return frame;
    }
};

export const finishFrame = (frame, room, now) => {
    const { event } = frame.hold;
    const next = { ...frame, hold: null, move: null };
    if (frame.move?.kind === "read-score") return next;
    switch (event.type) {
        case "CARD_DEALT":
        case "CARD_DRAWN":
            if (event.playerId) return updateHand(next, event.playerId, event.handIndex, (hand) => ({ ...hand, score: event.score }));
            return event.hidden ? next : { ...next, dealerScore: event.score };
        case "DEALER_CARD_REVEALED":
            if (frame.move.kind === "flip-away") return waitFor({ ...next, dealer: [next.dealer[0], event.card], dealerHidden: false }, event, motion.flip / 2, now, "flip-in");
            return waitFor({ ...next, dealerScore: event.score }, event, motion.ui, now, "read-score");
        case "DEALER_CARD_DRAWN":
            return waitFor({ ...next, dealerScore: event.score }, event, motion.ui, now, "read-score");
        case "ROUND_SETTLED":
            return { ...next, balances: Object.fromEntries(room.players.map(({ id, chips }) => [id, chips])) };
        default:
            return next;
    }
};

export const advancePresentation = (frame, room, now) => {
    if (frame.id !== room.game.round.id) return snapshotPresentation(room);
    let next = frame;
    if (next.hold) {
        if (next.hold.deadline > now) return next;
        next = finishFrame(next, room, now);
    }
    for (const event of eventsFor(room.game.round)) {
        if (next.hold) break;
        if (event.sequence > next.sequence) next = startFrame(next, event, room, now);
    }
    return next;
};
