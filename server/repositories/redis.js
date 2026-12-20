import { Redis } from "@upstash/redis";

import { IDS } from "../game/betting.js";
import { guardedResult, guardedScript } from "./maintenance.js";

// State, history and permanent assets share one HSET.
const COMMIT = `
local current = redis.call("HGET", KEYS[1], "state") or ""
if current ~= ARGV[1] then return 0 end
if ARGV[5] ~= "" and redis.call("HEXISTS", KEYS[1], ARGV[5]) == 1 then return 0 end
local fields = {}
for i = 6, #ARGV do fields[#fields + 1] = ARGV[i] end
if ARGV[2] ~= "" then
    local award = "gold:paid:" .. ARGV[3]
    if redis.call("HEXISTS", KEYS[1], award) == 1 then return -1 end
    local wallet = "gold:balance:" .. ARGV[2]
    local previous = tonumber(redis.call("HGET", KEYS[1], wallet) or "0")
    local amount = tonumber(ARGV[4])
    if not previous or previous < 0 or previous % 1 ~= 0 or (amount ~= 1 and amount ~= 2 and amount ~= 3 and amount ~= 6)
        or previous > 9007199254740991 - amount then return -2 end
    fields[#fields + 1] = wallet
    fields[#fields + 1] = string.format("%.0f", previous + amount)
    fields[#fields + 1] = award
    fields[#fields + 1] = ARGV[2] .. ":" .. ARGV[4]
end
redis.call("HSET", KEYS[1], unpack(fields))
return 1
`;
const READ_FIELDS = `return redis.call("HMGET", KEYS[1], unpack(ARGV))`;
const LIMIT = `
local count = redis.call("INCR", KEYS[1])
if count == 1 then redis.call("EXPIRE", KEYS[1], 60) end
return count
`;
const HISTORY = `
local state = redis.call("HGET", KEYS[1], "state")
if not state or (cjson.decode(state).historyGeneration or 0) ~= tonumber(ARGV[1]) then return -1 end
if #ARGV == 1 then return {} end
return redis.call("HMGET", KEYS[1], unpack(ARGV, 2))
`;
const LEGACY_RECEIPT_KEYS = `
local page = redis.call("HSCAN", KEYS[1], ARGV[1], "MATCH", "shop:receipt:*", "COUNT", ARGV[2])
local keys = {}
for i = 1, #page[2], 2 do keys[#keys + 1] = page[2][i] end
return { page[1], keys }
`;

const historyField = (generation, index) => generation === 0 ? `history:${index}` : `history:${generation}:${index}`;
const balanceField = (id) => `gold:balance:${id}`;
const inventoryField = (id) => `inventory:${id}`;
const receiptField = ({ id, requestId, scope = "shop" }) => `${scope}:receipt:${id}:${requestId}`;
const creditedReceiptField = (key) => `achievement:credited:${key}`;
const balanceFields = IDS.map(balanceField);
const inventoryFields = IDS.map(inventoryField);
const balances = (raw) => Object.fromEntries(IDS.map((id, index) => {
    const amount = Number(raw[index] ?? 0);
    if (!Number.isSafeInteger(amount) || amount < 0) throw new Error("INVALID_GOLD_BALANCE");
    return [id, amount];
}));
const inventories = (raw) => Object.fromEntries(IDS.map((id, index) => {
    const inventory = JSON.parse(raw[index] ?? "{}");
    const counts = inventory?.specialAbilities ?? {};
    if (!inventory || Array.isArray(inventory) || typeof inventory !== "object" || Array.isArray(counts) || typeof counts !== "object" ||
        Object.values(counts).some((count) => !Number.isSafeInteger(count) || count < 0)) throw new Error("INVALID_INVENTORY");
    return [id, { ...inventory, specialAbilities: counts }];
}));

export const redisRepository = (env, client) => {
    if (!client && (!env.UPSTASH_REDIS_REST_URL || !env.UPSTASH_REDIS_REST_TOKEN)) throw new Error("CONFIG");
    const redis = client ?? new Redis({ url: env.UPSTASH_REDIS_REST_URL, token: env.UPSTASH_REDIS_REST_TOKEN, automaticDeserialization: false, signal: () => AbortSignal.timeout(2500), retry: false });
    const prefix = env.REDIS_KEY_PREFIX || `blackjack:${env.VERCEL_ENV || "dev"}`;
    const key = `${prefix}:room`;
    const gate = `${prefix}:maintenance`;
    const commit = guardedScript(COMMIT, "legacy");
    const limit = guardedScript(LIMIT, "legacy");
    const readFields = (...fields) => redis.eval(READ_FIELDS, [key], fields);
    return {
        readSnapshot: async (lookup) => {
            const [before, ...fields] = await readFields("state", ...balanceFields, ...inventoryFields, ...(lookup ? [receiptField(lookup)] : []));
            const receipt = lookup ? JSON.parse(fields.at(-1) ?? "null") : null;
            return { before, gold: balances(fields), inventories: inventories(fields.slice(IDS.length, IDS.length * 2)), receipt };
        },
        readBroadcast: async () => {
            const [before, ...fields] = await readFields("state", ...balanceFields);
            return { before, gold: balances(fields) };
        },
        readGold: async () => balances(await readFields(...balanceFields)),
        commit: async (before, after, entries, reward, { inventories: updates = [], transaction, creditedReceipts = [] } = {}) => {
            const fields = ["state", after, ...entries.flatMap(({ generation, index, record }) => [historyField(generation, index), JSON.stringify(record)])];
            for (const receipt of creditedReceipts) fields.push(creditedReceiptField(receipt), "1");
            let transactionReceipt = "";
            for (const { id, inventory } of updates) fields.push(inventoryField(id), JSON.stringify(inventory));
            if (transaction) {
                const { id, gold, receipt, scope } = transaction;
                transactionReceipt = receiptField({ id, requestId: receipt.requestId, scope });
                if (gold !== undefined) fields.push(balanceField(id), String(gold));
                fields.push(transactionReceipt, JSON.stringify(receipt));
                if (!scope) {
                    const { kind = "purchase", productId, quantity, total, chips, time } = receipt;
                    fields.push(`shop:${kind}:${id}:${receipt.requestId}`, JSON.stringify({ productId, quantity, total, chips, time }));
                }
            }
            const args = [before ?? "", reward?.playerId ?? "", reward?.roundId ?? "", reward?.amount ?? 0, transactionReceipt, ...fields];
            const status = guardedResult(await redis.eval(commit, [key, gate], args));
            if (status < 0) throw new Error("GOLD_SETTLEMENT_CONFLICT");
            return status === 1;
        },
        history: async (indexes, generation) => {
            const fields = indexes.map((index) => historyField(generation, index));
            const data = await redis.eval(HISTORY, [key], [generation, ...fields]);
            if (data === -1) return null;
            return data.map((record) => {
                if (typeof record !== "string") throw new Error("HISTORY_MISSING");
                return JSON.parse(record);
            });
        },
        achievementHistory: async (generation, start, length) => {
            const fields = Array.from({ length }, (_, offset) => historyField(generation, start + offset));
            return (await readFields(...fields)).map((record) => JSON.parse(record ?? "null"));
        },
        achievementReceiptPage: async (cursor, count) => {
            const [next, keys] = await redis.eval(LEGACY_RECEIPT_KEYS, [key], [cursor, count]);
            return { cursor: String(next), keys };
        },
        uncreditedAchievementReceipts: async (keys, prefix = "") => {
            const values = await readFields(...keys.flatMap((field) => [field, creditedReceiptField(prefix + field)]));
            return keys.flatMap((field, index) => values[index * 2 + 1] ? [] : [{
                key: field, id: field.split(":")[2], receipt: JSON.parse(values[index * 2] ?? "null")
            }]);
        },
        limit: async (id) => guardedResult(await redis.eval(limit, [`${prefix}:limit:${id}`, gate], []))
    };
};
