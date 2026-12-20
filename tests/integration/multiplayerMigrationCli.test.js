import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdtemp, rm, rmdir, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";

import { createAccounts } from "../../server/multiplayer/accounts.js";
import { redisMultiplayer } from "../../server/repositories/multiplayer.js";
import { localRedisClient, testRedisPort } from "../fixtures/localRedis.js";

test.runIf(!!testRedisPort)("운영 CLI가 올바른 동결 대상에만 쓰고 UTF-8 인증과 재실행을 검증한다", async () => {
    const redis = localRedisClient(testRedisPort);
    const dir = await mkdtemp(join(tmpdir(), "blackjack-cli-test-"));
    const backup = join(dir, "backup.json");
    const manifest = join(dir, "mapping.json");
    const ids = ["PLAYER_ONE", "PLAYER_TWO"];
    const mapping = Object.fromEntries(ids.map((id, i) => [id, { id: randomUUID(), login: `legacy_${i}`, name: `이전 회원 ${i}` }]));
    const passwords = Object.fromEntries(ids.map((id) => [id, "한" + randomUUID()]));
    const prefix = `blackjack:isolated:cli:${randomUUID()}`;
    const env = { ...process.env, REDIS_KEY_PREFIX: prefix, UPSTASH_REDIS_REST_TOKEN: "fixture-only" };
    const encoded = (value) => Array.isArray(value) ? value.map(encoded) : typeof value === "string" ? Buffer.from(value).toString("base64") : value;
    const server = createServer(async (req, res) => {
        try {
            const parts = [];
            for await (const part of req) parts.push(part);
            const payload = JSON.parse(Buffer.concat(parts));
            const execute = async ([cmd, script, n, ...args]) => {
                if (cmd.toUpperCase() !== "EVAL") throw new Error("UNEXPECTED_COMMAND");
                const value = await redis.eval(script, args.slice(0, Number(n)), args.slice(Number(n)));
                return { result: req.headers["upstash-encoding"] === "base64" ? encoded(value) : value };
            };
            res.end(JSON.stringify(Array.isArray(payload[0]) ? await Promise.all(payload.map(execute)) : await execute(payload)));
        } catch {
            res.statusCode = 500;
            res.end(JSON.stringify({ error: "FIXTURE_REDIS_ERROR" }));
        }
    });
    await new Promise((done) => server.listen(0, "127.0.0.1", done));
    env.UPSTASH_REDIS_REST_URL = `http://127.0.0.1:${server.address().port}`;
    const run = async (script, args, input) => {
        const child = spawn(process.execPath, [`scripts/${script}.mjs`, ...args], { env, windowsHide: true, stdio: "pipe" });
        const exit = new Promise((done, fail) => { child.on("close", done); child.on("error", fail); });
        let output = "";
        child.stdout.on("data", (part) => { output += part; });
        child.stderr.on("data", (part) => { output += part; });
        if (input) {
            const bytes = Buffer.from(JSON.stringify(input));
            const split = bytes.indexOf(Buffer.from("한")) + 1;
            child.stdin.write(bytes.subarray(0, split));
            await new Promise((done) => setTimeout(done, 350));
            child.stdin.end(bytes.subarray(split));
        } else child.stdin.end();
        return { code: await exit, output: output.trim() };
    };
    const migrate = (mode, ...args) => run("migrate-multiplayer", [mode, backup, ...args]);
    const apply = () => run("migrate-multiplayer", ["apply", backup, manifest, "--write"], passwords);
    const gate = (from, to) => run("multiplayer-maintenance", [from, to, "--write"]);
    try {
        const state = { schema: 7, game: null, players: Object.fromEntries(ids.map((id, i) => [id, { chips: 900 + i }])) };
        await redis.eval('return redis.call("HSET", KEYS[1], "state", ARGV[1])', [prefix + ":room"], [JSON.stringify(state)]);
        await writeFile(manifest, JSON.stringify(mapping));
        expect((await migrate("backup")).output).toBe("MIGRATION_FREEZE_REQUIRED");
        expect((await gate("open", "frozen")).code).toBe(0);
        expect((await migrate("backup")).code).toBe(0);
        expect(JSON.parse((await migrate("apply", manifest)).output).authentication).toBe("PLANNED");
        expect(await redis.eval('return redis.call("EXISTS", KEYS[1])', [prefix + ":multiplayer:v1"], [])).toBe(0);
        env.REDIS_KEY_PREFIX = prefix + ":wrong";
        expect((await migrate("verify", manifest)).output).toBe("LEGACY_NAMESPACE_MISMATCH");
        env.REDIS_KEY_PREFIX = prefix;
        expect((await apply()).code).toBe(0);
        expect((await apply()).code).toBe(0);
        expect(JSON.parse((await migrate("verify", manifest, "--before-activation")).output).authentication).toBe("VERIFIED");
        expect((await gate("frozen", "member-open")).code).toBe(0);
        const accounts = createAccounts({ repository: redisMultiplayer(env, redis), initialChips: 1000 });
        for (const [i, id] of ids.entries()) {
            const { data } = await accounts.login({ login: mapping[id].login, password: passwords[id] }, id);
            expect(data.profile.id).toBe(mapping[id].id);
            expect(data.wallet.chips).toBe(900 + i);
        }
        await redis.eval('return redis.call("HSET", KEYS[1], ARGV[1], "null")', [prefix + ":multiplayer:v1"], ["user:" + mapping.PLAYER_ONE.id]);
        expect((await migrate("verify", manifest)).output).toBe("LEGACY_AUTH_MISMATCH");
    } finally {
        await new Promise((done) => server.close(done));
        await Promise.all([backup, manifest].map((file) => rm(file, { force: true })));
        await rmdir(dir);
    }
}, 25_000);
