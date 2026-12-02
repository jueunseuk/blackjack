export const memoryRepository = () => {
    let current = null;
    const results = new Map();
    const limits = new Map();
    return {
        read: async () => current,
        commit: async (before, after, entries) => {
            if (current !== before) return false;
            current = after;
            for (const { index, record } of entries) results.set(index, record);
            return true;
        },
        history: async (indexes) => indexes.map((index) => results.get(index)),
        limit: async (key) => {
            const count = (limits.get(key) || 0) + 1;
            limits.set(key, count);
            return count;
        }
    };
};
