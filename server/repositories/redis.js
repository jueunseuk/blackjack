import { Redis } from "@upstash/redis";

import { IDS } from "../game/betting.js";

// State, history and wallet fields share one HSET so a partial settlement cannot persist.
const COMMIT = `
local current = redis.call("HGET", KEYS[1], "state") or ""
if current ~= ARGV[1] then return 0 end
local fields = {}
for i = 5, #ARGV do fields[#fields + 1] = ARGV[i] end
if ARGV[2] ~= "" then
    local award = "gold:paid:" .. ARGV[3]
    if redis.call("HEXISTS", KEYS[1], award) == 1 then return -1 end
    local wallet = "gold:balance:" .. ARGV[2]
    local previous = tonumber(redis.call("HGET", KEYS[1], wallet) or "0")
    local amount = tonumber(ARGV[4])
    if not previous or previous < 0 or previous % 1 ~= 0 or (amount ~= 1 and amount ~= 2)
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

const historyField = (generation, index) => generation === 0 ? `history:${index}` : `history:${generation}:${index}`;
const balanceFields = IDS.map((id) => `gold:balance:${id}`);
const balances = (raw) => Object.fromEntries(IDS.map((id, index) => {
    const amount = Number(raw[index] ?? 0);
    if (!Number.isSafeInteger(amount) || amount < 0) throw new Error("INVALID_GOLD_BALANCE");
    return [id, amount];
}));

export const redisRepository = (env) => {
    if (!env.UPSTASH_REDIS_REST_URL || !env.UPSTASH_REDIS_REST_TOKEN) throw new Error("CONFIG");
    const redis = new Redis({ url: env.UPSTASH_REDIS_REST_URL, token: env.UPSTASH_REDIS_REST_TOKEN, automaticDeserialization: false, signal: () => AbortSignal.timeout(2500), retry: false });
    const prefix = env.REDIS_KEY_PREFIX || `blackjack:${env.VERCEL_ENV || "dev"}`;
    const key = `${prefix}:room`;
    const readFields = (...fields) => redis.eval(READ_FIELDS, [key], fields);
    return {
        readSnapshot: async () => {
            const [before, ...wallets] = await readFields("state", ...balanceFields);
            return { before, gold: balances(wallets) };
        },
        readGold: async () => balances(await readFields(...balanceFields)),
        commit: async (before, after, entries, reward) => {
            const fields = ["state", after, ...entries.flatMap(({ generation, index, record }) => [historyField(generation, index), JSON.stringify(record)])];
            const args = [before ?? "", reward?.playerId ?? "", reward?.roundId ?? "", reward?.amount ?? 0, ...fields];
            const status = Number(await redis.eval(COMMIT, [key], args));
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
        limit: async (id) => Number(await redis.eval(LIMIT, [`${prefix}:limit:${id}`], []))
    };
};
