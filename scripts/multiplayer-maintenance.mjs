import { Redis } from "@upstash/redis";

const changeGate = async () => {
    const { REDIS_KEY_PREFIX: prefix, UPSTASH_REDIS_REST_URL: url, UPSTASH_REDIS_REST_TOKEN: token } = process.env;
    const args = process.argv.slice(2);
    const [from, to, confirm] = args;
    if (!prefix || !url || !token) throw new Error("MAINTENANCE_CONFIG");
    const redis = new Redis({ url, token, automaticDeserialization: false, retry: false });
    const keys = [`${prefix}:maintenance`];
    if (args.length === 1 && from === "status") return redis.eval('return redis.call("GET", KEYS[1]) or "open"', keys, []);
    const transitions = ["open/legacy-open", "open/frozen", "legacy-open/frozen", "frozen/member-open", "member-open/frozen", "frozen/legacy-open"];
    if (args.length !== 3 || confirm !== "--write" || !transitions.includes(`${from}/${to}`)) throw new Error("MAINTENANCE_ARGUMENTS");
    const changed = await redis.eval(`
        if (redis.call("GET", KEYS[1]) or "open") ~= ARGV[1] then return 0 end
        redis.call("SET", KEYS[1], ARGV[2])
        return 1
    `, keys, [from, to]);
    if (Number(changed) !== 1) throw new Error("MAINTENANCE_STATE_CHANGED");
    return to;
};

try {
    process.stdout.write(`${await changeGate()}\n`);
} catch {
    process.stderr.write("MAINTENANCE_CHANGE_FAILED\n");
    process.exitCode = 1;
}
