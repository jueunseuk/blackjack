export const memoryRepository = () => {
    let current = null;
    const results = new Map();
    const limits = new Map();
    return {
        read: async () => current,
        commit: async (before, after, entries) => {
            if (current !== before) return false;
            current = after;
            for (const { generation = 0, index, record } of entries) results.set(`${generation}:${index}`, record);
            return true;
        },
        history: async (indexes, generation) => {
            if (!current || (JSON.parse(current).historyGeneration ?? 0) !== generation) return null;
            return indexes.map((index) => results.get(`${generation}:${index}`));
        },
        limit: async (key) => {
            const count = (limits.get(key) || 0) + 1;
            limits.set(key, count);
            return count;
        }
    };
};
