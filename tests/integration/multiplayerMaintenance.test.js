import { randomUUID } from "node:crypto";
import { expect, test } from "vitest";

import { redisRepository } from "../../server/repositories/redis.js";
import { redisMultiplayer } from "../../server/repositories/multiplayer.js";
import { withApi } from "../fixtures/http.js";
import { localRedisClient, testRedisPort } from "../fixtures/localRedis.js";

test.runIf(!!testRedisPort)("동결 직전 시작된 정각 적립과 이전 모드 CAS를 Redis에서 거부하고 해제 후 한 번만 적립한다", async () => {
    const client = localRedisClient(testRedisPort);
    const prefix = `blackjack:isolated:freeze:${randomUUID()}`;
    const env = { REDIS_KEY_PREFIX: prefix, BLACKJACK_MODE: "multiplayer" };
    const store = redisMultiplayer(env, client);
    const old = redisRepository(env, client);
    const gateKey = prefix + ":maintenance";
    const gate = (value) => client.eval('return redis.call("SET", KEYS[1], ARGV[1])', [gateKey], [value]);
    const dump = () => client.eval('return {redis.call("HGETALL", KEYS[1]),redis.call("HGETALL", KEYS[2])}', [prefix + ":multiplayer:v1", prefix + ":room"], []);
    const started = Promise.withResolvers();
    const release = Promise.withResolvers();
    let pause = false;
    const repository = { ...store, write: async (...args) => {
        if (pause) { started.resolve(); await release.promise; }
        return store.write(...args);
    } };
    const raw = JSON.stringify({ schema: 7, game: null });
    expect(await old.commit(null, raw, [])).toBe(true);
    await withApi(async ({ request, advance }) => {
        const password = randomUUID();
        const signup = await request("auth/register", null, "POST", { login: "freeze_check", nickname: "동결 확인", password, confirmation: password });
        expect(signup.status).toBe(201);
        advance(3_600_000);
        const before = await dump();
        pause = true;
        const pending = request("auth/session", signup.cookie);
        await started.promise;
        try {
            await gate("frozen");
            env.BLACKJACK_MAINTENANCE = "frozen";
        } finally { release.resolve(); }
        expect((await pending).error.code).toBe("MAINTENANCE");
        for (const path of ["games/current", "achievements", "auth/session", "statistics/history", "shop/inventory"]) {
            expect((await request(path, signup.cookie)).status).toBe(503);
        }
        expect((await request("shop/catalog")).status).toBe(200);
        await expect(old.commit(raw, JSON.stringify({ schema: 7, game: null, revision: 1 }), [])).rejects.toMatchObject({ code: "MAINTENANCE" });
        await expect(old.limit("old")).rejects.toMatchObject({ code: "MAINTENANCE" });
        expect(await dump()).toEqual(before);
        await gate("member-open");
        await expect(old.commit(raw, "{}", [])).rejects.toMatchObject({ code: "MAINTENANCE" });
        env.BLACKJACK_MAINTENANCE = "open";
        const first = await request("auth/session", signup.cookie);
        expect(first.data.wallet.chips).toBeGreaterThan(signup.data.wallet.chips);
        expect(first.data.wallet.chips).toBeLessThanOrEqual(signup.data.wallet.chips + 3);
        expect((await request("auth/session", signup.cookie)).data.wallet).toEqual(first.data.wallet);
    }, { env, multiplayerRepository: repository });
}, 15_000);
