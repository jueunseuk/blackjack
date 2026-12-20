export const memoryMultiplayer = (clock = Date.now) => {
    const records = new Map();
    const limits = new Map();
    return {
        records,
        read: async (fields) => new Map(fields.map((field) => [field, records.get(field) ?? null])),
        write: async (before, updates) => {
            if ([...before].some(([field, expected]) => (records.get(field) ?? null) !== expected)) return false;
            for (const [field, value] of updates) records.set(field, JSON.stringify(value));
            return true;
        },
        limit: async (key, seconds = 60) => {
            const now = clock();
            const saved = limits.get(key);
            const count = (saved?.until > now ? saved.count : 0) + 1;
            limits.set(key, { count, until: saved?.until > now ? saved.until : now + seconds * 1000 });
            return count;
        }
    };
};
