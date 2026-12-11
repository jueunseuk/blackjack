import { IDS } from "../../server/game/betting.js";

export const memoryRepository = (initialGold = {}, initialInventories = {}) => {
    let current = null;
    const results = new Map();
    const limits = new Map();
    const gold = Object.fromEntries(IDS.map((id) => [id, initialGold[id] ?? 0]));
    const inventories = Object.fromEntries(IDS.map((id) => [id, structuredClone(initialInventories[id] ?? { specialAbilities: {} })]));
    const paid = new Set();
    const receipts = new Map();
    const gameReceipts = new Map();
    const purchases = new Map();
    const credited = new Set();
    return {
        read: async () => current,
        readSnapshot: async (lookup) => ({ before: current, gold: { ...gold }, inventories: structuredClone(inventories),
            receipt: lookup ? structuredClone((lookup.scope === "game" ? gameReceipts : receipts).get(`${lookup.id}:${lookup.requestId}`) ?? null) : null }),
        readBroadcast: async () => ({ before: current, gold: { ...gold } }),
        readGold: async () => ({ ...gold }),
        commit: async (before, after, entries, reward, { inventories: updates = [], transaction, creditedReceipts = [] } = {}) => {
            if (current !== before) return false;
            if (reward && paid.has(reward.roundId)) throw new Error("GOLD_SETTLEMENT_CONFLICT");
            const receiptKey = transaction && `${transaction.id}:${transaction.receipt.requestId}`;
            const ledger = transaction?.scope === "game" ? gameReceipts : receipts;
            if (receiptKey && ledger.has(receiptKey)) return false;
            current = after;
            for (const { generation = 0, index, record } of entries) results.set(`${generation}:${index}`, record);
            if (reward) {
                gold[reward.playerId] += reward.amount;
                paid.add(reward.roundId);
            }
            for (const { id, inventory } of updates) inventories[id] = structuredClone(inventory);
            for (const key of creditedReceipts) credited.add(key);
            if (receiptKey) {
                if (transaction.gold !== undefined) gold[transaction.id] = transaction.gold;
                ledger.set(receiptKey, structuredClone(transaction.receipt));
                if (ledger === receipts) purchases.set(receiptKey, transaction.receipt.time);
            }
            return true;
        },
        clearHistory: () => results.clear(),
        clearPurchases: () => purchases.clear(),
        history: async (indexes, generation) => {
            if (!current || (JSON.parse(current).historyGeneration ?? 0) !== generation) return null;
            return indexes.map((index) => results.get(`${generation}:${index}`));
        },
        achievementHistory: async (generation, start, length) => Array.from({ length }, (_, offset) =>
            structuredClone(results.get(`${generation}:${start + offset}`) ?? null)),
        achievementReceiptPage: async (cursor, count) => {
            const keys = [...receipts.keys()];
            const start = Number(cursor);
            const end = Math.min(start + count, keys.length);
            return { cursor: end === keys.length ? "0" : String(end), keys: keys.slice(start, end).map((key) => `shop:receipt:${key}`) };
        },
        uncreditedAchievementReceipts: async (keys, prefix = "") => keys.filter((key) => !credited.has(prefix + key)).map((key) => ({
            key, id: key.split(":")[2], receipt: structuredClone(receipts.get(key.slice("shop:receipt:".length)) ?? null)
        })),
        limit: async (key) => {
            const count = (limits.get(key) || 0) + 1;
            limits.set(key, count);
            return count;
        }
    };
};
