import { Redis } from "@upstash/redis";

// A single typed hash allows one write command for the aggregate and result records.
const COMMIT = `
local current = redis.call("HGET", KEYS[1], "state") or ""
if current ~= ARGV[1] then return 0 end
redis.call("HSET", KEYS[1], unpack(ARGV, 2))
return 1
`;
const LIMIT = `
local count = redis.call("INCR", KEYS[1])
if count == 1 then redis.call("EXPIRE", KEYS[1], 60) end
return count
`;
const HISTORY = 'return redis.call("HMGET", KEYS[1], unpack(ARGV))';

export const redisRepository = (env) => {
    if (!env.UPSTASH_REDIS_REST_URL || !env.UPSTASH_REDIS_REST_TOKEN) throw new Error("CONFIG");
    const redis = new Redis({ url: env.UPSTASH_REDIS_REST_URL, token: env.UPSTASH_REDIS_REST_TOKEN, automaticDeserialization: false, signal: () => AbortSignal.timeout(2500), retry: false });
    const prefix = env.REDIS_KEY_PREFIX || `blackjack:${env.VERCEL_ENV || "dev"}`;
    const key = `${prefix}:room`;
    return {
        read: () => redis.hget(key, "state"),
        commit: async (before, after, entries) => Number(await redis.eval(COMMIT, [key], [before || "", "state", after, ...entries.flatMap(({ index, record }) => [`history:${index}`, JSON.stringify(record)])])) === 1,
        history: async (indexes) => {
            if (!indexes.length) return [];
            const fields = indexes.map((index) => `history:${index}`);
            const data = await redis.eval(HISTORY, [key], fields);
            return data.map((record) => {
                if (typeof record !== "string") throw new Error("HISTORY_MISSING");
                return JSON.parse(record);
            });
        },
        limit: async (id) => Number(await redis.eval(LIMIT, [`${prefix}:limit:${id}`], []))
    };
};
