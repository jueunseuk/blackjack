import { usesLegacyHands } from "./legacyHands.js";
import { baseCardPoints, cardPoints } from "./roundRules.js";

const MAX_ROUND_EVENTS = 128;

export const recordEvent = (round, type, at, fields = {}) => {
    round.events ??= [];
    round.events.push({ sequence: (round.events.at(-1)?.sequence ?? 0) + 1, type, at, ...fields });
    if (round.events.length > MAX_ROUND_EVENTS) round.events.shift();
};

export const publicCard = (card, visible, event) => {
    const { id, rank, suit, initial, reversed, copy, nullified, fusionValue, shielded } = card;
    if (initial && !visible) return { id, isHidden: true };
    const points = cardPoints(card, event);
    return { id, ...(fusionValue == null ? { rank, suit } : { fusionValue }), ...(points !== baseCardPoints(card) && { points }), ...(reversed && { reversed }),
        ...(copy && { copy }), ...(nullified && { nullified: true }), ...(shielded && { shielded: true }) };
};

export const publicSafeEffects = (round) => (round.safeResults ?? []).map(({ playerId, targetId, type, cardId, status, card, blocked }) => ({
    playerId, targetId, type, cardId, status, ...(blocked && { blocked: true }), ...(card && { card: publicCard(card, false, round.event) })
}));

const eventFields = {
    ROUND_STARTED: [],
    INITIAL_BET_OFFERED: ["playerId", "responderId", "amount"],
    INITIAL_BET_CANCELLED: ["playerId"],
    INITIAL_BET_AGREED: ["playerId", "amount"],
    BET_DEBIT: ["playerId", "amount", "balance"],
    WAGER_OFFERED: ["playerId", "responderId", "total", "amount", "balance"],
    WAGER_RAISED: ["playerId", "responderId", "total", "amount", "balance"],
    WAGER_CALLED: ["playerId", "total", "amount", "balance"],
    WAGER_REFUNDED: ["playerId", "total", "amount", "balance"],
    CARD_DEALT: ["playerId", "handIndex"],
    CARD_DRAWN: ["playerId", "handIndex"],
    TURN_CHANGED: ["playerId", "handIndex"],
    TURN_PASSED: ["playerId", "passStreak"],
    HAND_REOPENED: ["playerId", "handIndex", "ability"],
    HAND_STOOD: ["playerId", "handIndex"],
    DECK_REORDERED: ["playerId"],
    HIT_GUARDED: ["playerId"],
    FAIL_SAFE_RESOLVED: ["playerId"],
    ABILITY_USED: ["playerId", "handIndex", "ability"],
    CHOICE_SELECTED: ["playerId", "handIndex", "ability"],
    ROUND_FOLDED: ["playerId"],
    CARD_REVEALED: ["playerId", "handIndex"],
    ROUND_SETTLED: [],
    NEXT_AGREED: ["playerId"]
};
const legacyEventFields = {
    HAND_FINISHED: ["playerId", "handIndex"],
    HAND_SPLIT: ["playerId", "handIndex", "amount", "balance"],
    HAND_DOUBLED: ["playerId", "handIndex", "amount", "balance"]
};

export const publicEvents = (round, actorId) => (round.events ?? []).flatMap((event) => {
    const { sequence, type, at, playerId, card, score, reason, natural } = event;
    const fields = Object.hasOwn(eventFields, type) ? eventFields[type]
        : usesLegacyHands(round) && Object.hasOwn(legacyEventFields, type) ? legacyEventFields[type] : null;
    if (!fields || (type === "CARD_REVEALED" && round.phase !== "ROUND_RESULT")) return [];
    const view = { sequence, type, at };
    for (const field of fields) view[field] = event[field];
    const own = playerId === actorId;
    if (type === "ABILITY_USED" || type === "CHOICE_SELECTED") {
        if (event.sourceId) view.sourceId = event.sourceId;
        if (event.removedCard) view.removedCard = publicCard(event.removedCard, false, round.event);
        if (event.targetIds) view.targetIds = event.targetIds;
        if (event.selectedIds) view.selectedIds = event.selectedIds;
        if (event.fusionSources) view.fusionSources = event.fusionSources;
        if (event.replacedIds) view.replacedIds = event.replacedIds;
        if (event.blockedCard) view.blocked = publicCard(event.blockedCard, false, round.event);
        if (event.pending) view.pending = true;
        if (event.choiceCount) view.choiceCount = event.choiceCount;
        view.changes = event.changes.map((change) => {
            const visible = change.playerId === actorId;
            return {
                playerId: change.playerId, handIndex: change.handIndex,
                cards: change.cards.map((item) => publicCard(item, visible, round.event)),
                ...(visible && { score: change.score, bust: change.bust, natural: change.natural, ...(change.precision && { precision: change.precision }) })
            };
        });
    }
    if (own && type === "HIT_GUARDED") {
        view.card = publicCard(card, true, round.event);
        view.attempted = event.attempted;
    }
    if (card && ["CARD_DEALT", "CARD_DRAWN", "CARD_REVEALED", "CHOICE_SELECTED"].includes(type)) {
        view.card = publicCard(card, own || type === "CARD_REVEALED", round.event);
    }
    if (own && ["CARD_DEALT", "CARD_DRAWN", "HAND_FINISHED", "HAND_STOOD"].includes(type)) view.score = score;
    if (own && (type === "HAND_FINISHED" || type === "HAND_STOOD")) view.reason = reason;
    if (own && (type === "CARD_DEALT" || type === "CARD_DRAWN") && natural !== undefined) view.natural = natural;
    return [view];
});
