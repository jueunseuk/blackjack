const MAX_ROUND_EVENTS = 128;

export const recordEvent = (round, type, at, fields = {}) => {
    round.events ??= [];
    round.events.push({ sequence: (round.events.at(-1)?.sequence ?? 0) + 1, type, at, ...fields });
    if (round.events.length > MAX_ROUND_EVENTS) round.events.shift();
};

export const publicCard = ({ id, rank, suit, initial }, visible) => initial && !visible ? { id, isHidden: true } : { id, rank, suit };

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
    HAND_FINISHED: ["playerId", "handIndex"],
    HAND_STOOD: ["playerId", "handIndex"],
    HAND_SPLIT: ["playerId", "handIndex", "amount", "balance"],
    HAND_DOUBLED: ["playerId", "handIndex", "amount", "balance"],
    ROUND_FOLDED: ["playerId"],
    CARD_REVEALED: ["playerId", "handIndex"],
    ROUND_SETTLED: [],
    NEXT_AGREED: ["playerId"]
};

export const publicEvents = (round, actorId) => (round.events ?? []).flatMap((event) => {
    const { sequence, type, at, playerId, card, score, reason, natural } = event;
    if (!Object.hasOwn(eventFields, type) || (type === "CARD_REVEALED" && round.phase !== "ROUND_RESULT")) return [];
    const view = { sequence, type, at };
    for (const field of eventFields[type]) view[field] = event[field];
    const own = playerId === actorId;
    if (card && ["CARD_DEALT", "CARD_DRAWN", "CARD_REVEALED"].includes(type)) view.card = publicCard(card, own || type === "CARD_REVEALED");
    if (own && ["CARD_DEALT", "CARD_DRAWN", "HAND_FINISHED", "HAND_STOOD"].includes(type)) view.score = score;
    if (own && (type === "HAND_FINISHED" || type === "HAND_STOOD")) view.reason = reason;
    if (own && (type === "CARD_DEALT" || type === "CARD_DRAWN") && natural !== undefined) view.natural = natural;
    return [view];
});
