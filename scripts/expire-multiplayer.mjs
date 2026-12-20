import { Redis } from "@upstash/redis";

import { createGames } from "../server/multiplayer/games.js";
import { redisMultiplayer } from "../server/repositories/multiplayer.js";

const sweep = async () => {
    const { REDIS_KEY_PREFIX: prefix, UPSTASH_REDIS_REST_URL: url, UPSTASH_REDIS_REST_TOKEN: token } = process.env;
    if (!prefix || !url || !token || process.env.BLACKJACK_MODE !== "multiplayer" ||
        (process.env.BLACKJACK_MAINTENANCE || "open") !== "open" || process.argv.slice(2).join(" ") !== "--write") {
        throw new Error("RECOVERY_CONFIG");
    }
    const redis = new Redis({ url, token, automaticDeserialization: false, retry: false, signal: () => AbortSignal.timeout(10000) });
    const games = createGames({ repository: redisMultiplayer(process.env, redis) });
    let cursor = "0";
    let advanced = 0;
    do {
        const page = await redis.eval(`
            local page = redis.call("HSCAN", KEYS[1], ARGV[1], "MATCH", "room:*", "COUNT", 100)
            local playing = {}
            for i = 1, #page[2], 2 do
                if cjson.decode(page[2][i + 1]).status == "PLAYING" then playing[#playing + 1] = string.sub(page[2][i], 6) end
            end
            return {page[1], playing}
        `, [`${prefix}:multiplayer:v1`], [cursor]);
        cursor = String(page[0]);
        for (const id of page[1]) if (await games.expireRoom(id)) advanced++;
    } while (cursor !== "0");
    return { advanced };
};

try {
    process.stdout.write(`${JSON.stringify(await sweep())}\n`);
} catch {
    process.stderr.write("TIMEOUT_RECOVERY_FAILED\n");
    process.exitCode = 1;
}
