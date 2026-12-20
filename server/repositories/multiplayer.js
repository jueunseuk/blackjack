import { Redis } from "@upstash/redis";
import { guardedResult, guardedScript } from "./maintenance.js";

const COMPARE_AND_SET = `
local checks = tonumber(ARGV[1])
for i = 2, 1 + checks * 2, 2 do
    if (redis.call("HGET", KEYS[1], ARGV[i]) or "") ~= ARGV[i + 1] then return 0 end
end
redis.call("HSET", KEYS[1], unpack(ARGV, 2 + checks * 2))
return 1
`;
const LIMIT = `
local count = redis.call("INCR", KEYS[1])
if count == 1 then redis.call("EXPIRE", KEYS[1], tonumber(ARGV[1])) end
return count
`;

export const redisMultiplayer = (env, client, { migration = false } = {}) => {
    const redis = client ?? new Redis({
        url: env.UPSTASH_REDIS_REST_URL, token: env.UPSTASH_REDIS_REST_TOKEN,
        automaticDeserialization: false, signal: () => AbortSignal.timeout(2500), retry: false
    });
    const prefix = env.REDIS_KEY_PREFIX || `blackjack:${env.VERCEL_ENV || "dev"}`;
    const key = `${prefix}:multiplayer:v1`;
    const gate = `${prefix}:maintenance`;
    const commit = guardedScript(COMPARE_AND_SET, migration ? "migration" : "member");
    const limit = guardedScript(LIMIT, "member");
    return {
        read: async (fields) => {
            if (!fields.length) return new Map();
            const values = await redis.eval('return redis.call("HMGET", KEYS[1], unpack(ARGV))', [key], fields);
            return new Map(fields.map((field, index) => [field, values[index] ?? null]));
        },
        write: async (before, updates) => {
            if (updates.size === 0 || [...updates.keys()].some((field) => !before.has(field))) throw new Error("INVALID_CAS_WRITE");
            const args = [before.size, ...[...before].flatMap(([field, value]) => [field, value ?? ""]),
                ...[...updates].flatMap(([field, value]) => [field, JSON.stringify(value)])];
            return guardedResult(await redis.eval(commit, [key, gate], args)) === 1;
        },
        limit: async (scope, seconds = 60) => guardedResult(await redis.eval(limit, [`${key}:limit:${scope}`, gate], [seconds]))
    };
};

export const record = (snapshot, field) => JSON.parse(snapshot.get(field) ?? "null");
