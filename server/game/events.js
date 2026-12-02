const MAX_ROUND_EVENTS = 128;

export const recordEvent = (round, type, at, fields = {}) => {
    round.events ??= [];
    round.events.push({ sequence: (round.events.at(-1)?.sequence ?? 0) + 1, type, at, ...fields });
    if (round.events.length > MAX_ROUND_EVENTS) round.events.shift();
};

export const publicCard = ({ id, rank, suit }) => ({ id, rank, suit });
