import { motion } from "@/styles/theme";

const stageFromPhase = { BETTING: "betting", PLAYER_TURN: "player", WAGER_TURN: "wager", ROUND_RESULT: "result" };
const handState = (bet) => ({ cards: [], bet, score: null });
const balancesFor = (room) => Object.fromEntries(room.players.map(({ id, chips }) => [id, chips]));
const goldFor = (room) => Object.fromEntries(room.players.map(({ id, gold }) => [id, gold ?? 0]));
export const eventsFor = (round) => round.events ?? [];

export const snapshotPresentation = (room) => {
    const { round } = room.game;
    return {
        id: round.id, rulesVersion: round.rulesVersion, sequence: eventsFor(round).at(-1)?.sequence ?? 0, stage: stageFromPhase[round.phase],
        hands: round.hands, bets: round.bets, agreed: round.agreed, turn: round.turn, offer: round.offer,
        initialBet: round.initialBet, individualBets: round.individualBets, foldedBy: round.foldedBy,
        balances: balancesFor(room), gold: goldFor(room), hold: null, move: null, showPayout: round.phase === "ROUND_RESULT"
    };
};

const updateHand = (frame, id, index, update) => {
    const hands = [...(frame.hands[id] ?? [])];
    hands[index] = update(hands[index] ?? handState(frame.bets[id]));
    return { ...frame, hands: { ...frame.hands, [id]: hands } };
};

const updateBalance = (frame, event) => ({ ...frame, balances: { ...frame.balances, [event.playerId]: event.balance } });

const waitFor = (frame, event, duration, deadlineFrom, kind = event.type) => ({
    ...frame, hold: { event, deadline: deadlineFrom + duration }, move: { kind, cardId: event.card?.id, sequence: event.sequence }
});

const finishHand = (frame, event) => updateHand(frame, event.playerId, event.handIndex, (hand) => ({
    ...hand, score: event.score ?? hand.score, done: true, bust: event.reason === "bust", reason: event.reason
}));

const offerFor = ({ playerId, responderId }, amount) => ({ playerId, responderId, amount });

const applyWager = (frame, event) => {
    const bets = { ...frame.bets, [event.playerId]: event.total };
    const matched = Math.min(...Object.values(bets));
    const hands = Object.fromEntries(Object.entries(frame.hands).map(([id, [hand]]) => [id, [{ ...hand, bet: matched }]]));
    return updateBalance({ ...frame, bets, hands }, event);
};

const revealCard = (frame, event, room, now) => event.playerId === room.id
    ? frame : waitFor(frame, event, motion.flip / 2, now, "flip-away");

const handsWithScores = (round) => Object.fromEntries(Object.entries(round.hands).map(([id, hands]) => [id,
    hands.map(({ cards, bet, done, score, natural, bust, precision }) => ({ cards, bet, done, score, natural, bust, ...(precision && { precision }) }))
]));

const targetFrame = (frame, event, now, kind, duration) => {
    const next = waitFor(frame, event, duration, now, kind);
    return { ...next, move: { ...next.move, cardId: event.removedCard?.id, targetIds: event.targetIds, selectedIds: event.selectedIds } };
};

const applyAbility = (frame, event, now) => {
    if (!event.changes.length) return ["goldenBlessing", "insurance"].includes(event.ability) ? waitFor(frame, event, motion.ui, now) : frame;
    const changedIds = [];
    const next = event.changes.reduce((current, { playerId, handIndex, cards, ...fields }) => updateHand(current, playerId, handIndex, (hand) => {
        for (const card of cards) {
            const before = hand.cards.find(({ id }) => id === card.id);
            if (!before || before.points !== card.points || before.reversed !== card.reversed || before.nullified !== card.nullified ||
                before.shielded !== card.shielded) changedIds.push(card.id);
        }
        return { ...hand, ...fields, cards };
    }), frame);
    const moved = waitFor(next, event, motion.card, now, `ability-${event.ability}`);
    return { ...moved, move: { ...moved.move, changedIds, sourceId: event.sourceId } };
};

export const startFrame = (previous, event, room, now) => {
    const frame = { ...previous, sequence: event.sequence, move: null };
    const { type, playerId: id, handIndex: index, card, amount } = event;
    switch (type) {
        case "INITIAL_BET_OFFERED":
            return { ...frame, offer: offerFor(event, amount) };
        case "INITIAL_BET_CANCELLED":
            return { ...frame, offer: null };
        case "INITIAL_BET_AGREED":
            return { ...frame, offer: null, initialBet: amount, bets: Object.fromEntries(room.players.map((player) => [player.id, amount])) };
        case "BET_DEBIT":
            return updateBalance({ ...frame, stage: "dealing" }, event);
        case "WAGER_OFFERED":
        case "WAGER_RAISED":
            return waitFor({ ...applyWager(frame, event), stage: "wager", offer: offerFor(event, event.total) }, event, motion.ui, now);
        case "WAGER_CALLED":
            return waitFor({ ...applyWager(frame, event), stage: "player", offer: null }, event, motion.ui, now);
        case "WAGER_REFUNDED":
            return applyWager(frame, event);
        case "ABILITY_USED":
            if (event.fusionSources || event.replacedIds) {
                const next = waitFor(frame, event, motion.card, now, event.fusionSources ? "fusion-removing" : "reroll-removing");
                return { ...next, move: { ...next.move, leavingIds: event.fusionSources ?? event.replacedIds } };
            }
            if (event.removedCard) return event.targetIds ? targetFrame(frame, event, now, "erase-candidates", motion.ui)
                : targetFrame(frame, event, now, "erase-removing", motion.card);
            if (event.targetIds?.length && event.selectedIds?.length) return targetFrame(frame, event, now, "random-candidates", motion.ui);
            return applyAbility(frame, event, now);
        case "CHOICE_SELECTED":
            return applyAbility(frame, event, now);
        case "CARD_DEALT":
        case "CARD_DRAWN": {
            const next = updateHand(frame, id, index, (hand) => ({ ...hand, cards: [...hand.cards, card] }));
            return waitFor(next, event, type === "CARD_DEALT" ? motion.deal : motion.card, now);
        }
        case "HAND_STOOD":
            return waitFor(finishHand(frame, event), event, motion.ui, now);
        case "HAND_REOPENED":
            return updateHand(frame, id, index, (hand) => ({ ...hand, done: false, bust: false, reason: undefined }));
        case "TURN_CHANGED":
            return { ...frame, stage: "player", turn: { id, ...(index > 0 && { index }) } };
        case "ROUND_FOLDED":
            return waitFor({ ...frame, stage: "reveal", turn: null, offer: null, foldedBy: id }, event, motion.ui, now);
        case "CARD_REVEALED":
            if (frame.stage !== "reveal") return waitFor({ ...frame, stage: "reveal", turn: null }, event, motion.ui, now, "reveal-intro");
            return revealCard(frame, event, room, now);
        case "ROUND_SETTLED":
            return waitFor({ ...frame, stage: "result", turn: null, hands: handsWithScores(room.game.round) }, event, motion.result, now, "final-scores");
        case "NEXT_AGREED":
            return { ...frame, agreed: { ...frame.agreed, [id]: true } };
        default:
            return frame;
    }
};

export const finishFrame = (frame, room, now) => {
    const { event } = frame.hold;
    const next = { ...frame, hold: null, move: null };
    switch (event.type) {
        case "CARD_DEALT":
        case "CARD_DRAWN":
            return updateHand(next, event.playerId, event.handIndex, (hand) => ({ ...hand, score: event.score ?? hand.score, natural: event.natural ?? hand.natural }));
        case "ABILITY_USED":
            if (frame.move.kind === "erase-candidates") return targetFrame(next, event, now, "erase-removing", motion.card);
            if (frame.move.kind === "random-candidates") return targetFrame(next, event, now, "random-selected", motion.ui);
            return ["erase-removing", "random-selected", "fusion-removing", "reroll-removing"].includes(frame.move.kind) ? applyAbility(next, event, now) : next;
        case "CARD_REVEALED": {
            if (frame.move.kind === "reveal-intro") return revealCard(next, event, room, now);
            if (frame.move.kind !== "flip-away") return next;
            const revealed = updateHand(next, event.playerId, event.handIndex, (hand) => ({
                ...hand, cards: hand.cards.map((card) => card.id === event.card.id ? event.card : card)
            }));
            return waitFor(revealed, event, motion.flip / 2, now, "flip-in");
        }
        case "ROUND_SETTLED": {
            if (frame.move.kind === "final-scores") return waitFor({ ...next, hands: room.game.round.hands }, event, motion.result, now, "outcomes");
            if (frame.move.kind === "outcomes") return waitFor({ ...next, showPayout: true }, event, motion.ui, now, "payouts");
            if (frame.move.kind === "payouts") return waitFor({ ...next, balances: balancesFor(room), gold: goldFor(room) }, event, motion.chips, now, "balances");
            return next;
        }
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
