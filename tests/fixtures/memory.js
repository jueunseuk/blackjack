import { IDS } from "../../server/game/betting.js";

export const memoryRepository = (initialGold = {}, initialInventories = {}) => {
    let current = null;
    const results = new Map();
    const limits = new Map();
    const gold = Object.fromEntries(IDS.map((id) => [id, initialGold[id] ?? 0]));
    const inventories = Object.fromEntries(IDS.map((id) => [id, structuredClone(initialInventories[id] ?? { specialAbilities: {} })]));
    const paid = new Set();
    const receipts = new Map();
    const purchases = new Map();
    return {
        read: async () => current,
        readSnapshot: async (lookup) => ({ before: current, gold: { ...gold }, inventories: structuredClone(inventories),
            receipt: lookup ? structuredClone(receipts.get(`${lookup.id}:${lookup.requestId}`) ?? null) : null }),
        readGold: async () => ({ ...gold }),
        commit: async (before, after, entries, reward, { inventories: updates = [], transaction } = {}) => {
            if (current !== before) return false;
            if (reward && paid.has(reward.roundId)) throw new Error("GOLD_SETTLEMENT_CONFLICT");
            const receiptKey = transaction && `${transaction.id}:${transaction.receipt.requestId}`;
            if (receiptKey && receipts.has(receiptKey)) return false;
            current = after;
            for (const { generation = 0, index, record } of entries) results.set(`${generation}:${index}`, record);
            if (reward) {
                gold[reward.playerId] += reward.amount;
                paid.add(reward.roundId);
            }
            for (const { id, inventory } of updates) inventories[id] = structuredClone(inventory);
            if (receiptKey) {
                if (transaction.gold !== undefined) gold[transaction.id] = transaction.gold;
                receipts.set(receiptKey, structuredClone(transaction.receipt));
                purchases.set(receiptKey, transaction.receipt.time);
            }
            return true;
        },
        clearHistory: () => results.clear(),
        clearPurchases: () => purchases.clear(),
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
