import { describe, expect, test } from "vitest";

import { fieldsFor } from "../../server/multiplayer/accounts.js";
import { record } from "../../server/repositories/multiplayer.js";
import { withApi } from "../fixtures/http.js";
import { localMultiplayer, testRedisPort } from "../fixtures/localRedis.js";
import { memoryMultiplayer } from "../fixtures/multiplayer.js";

const mode = { BLACKJACK_MODE: "multiplayer", INITIAL_CHIPS: "1200" };
const password = "fixture only password";
const registration = { login: "First_Player", nickname: "테스트 계정", password, confirmation: password };
const open = (multiplayerRepository, exercise) => withApi(exercise, { env: mode, multiplayerRepository });

test.each(["legacy", "multiplayer"])("%s 전환 동결은 GET을 포함한 모든 데이터 접근 전에 적용된다", async (service) => {
    const repo = memoryMultiplayer();
    const env = { BLACKJACK_MODE: service, BLACKJACK_MAINTENANCE: "frozen" };
    await withApi(async ({ request }) => {
        for (const [path, verb] of [["auth/session", "GET"], ["achievements", "GET"], ["games/current", "GET"],
            ["auth/register", "POST"], ["shop/purchase", "POST"], ["game/end", "POST"]]) {
            expect((await request(path, null, verb, verb === "GET" ? undefined : {})).error.code).toBe("MAINTENANCE");
        }
        env.BLACKJACK_MAINTENANCE = "drain";
        expect((await request(service === "legacy" ? "room/start" : "rooms/start", null, "POST", {})).error.code).toBe("MAINTENANCE");
        expect((await request("service")).status).toBe(200);
        expect(repo.records.size).toBe(0);
    }, { env, multiplayerRepository: repo });
});

describe.each([
    { label: "메모리", create: memoryMultiplayer, enabled: true },
    { label: "격리 Redis", create: localMultiplayer, enabled: !!testRedisPort }
])("$label 회원 API", ({ create, enabled }) => {
    test.runIf(enabled)("동시 회원가입에서 계정과 초기 칩을 한 번만 생성한다", async () => {
        const repo = create();
        await open(repo, async ({ request }) => {
            const results = await Promise.all([
                request("auth/register", null, "POST", registration),
                request("auth/register", null, "POST", { ...registration, login: "first_player" })
            ]);
            expect(results.map(({ status }) => status).sort()).toEqual([201, 409]);
            const created = results.find(({ status }) => status === 201);
            expect(created.data).toEqual({ profile: { id: expect.any(String), name: "테스트 계정" }, wallet: { chips: 1200, gold: 0 } });
            expect(created.cookie).toMatch(/^blackjack_member=/);
            expect(JSON.stringify(created.data)).not.toMatch(/credential|digest|password|salt/);
            const id = created.data.profile.id;
            const keys = fieldsFor(id);
            const entries = await repo.read([keys.user, keys.wallet, keys.inventory, keys.achievements, "login:first_player"]);
            expect(record(entries, "login:first_player")).toBe(id);
            expect(record(entries, keys.wallet)).toMatchObject({ chips: 1200, gold: 0, lastChipHour: 0 });
            expect(record(entries, keys.inventory).cosmetics.ownedAnimals).toEqual([]);
            expect(record(entries, keys.achievements).claims).toEqual({});
            expect(record(entries, keys.user).credential).toMatchObject({ algorithm: "scrypt-v1", hash: expect.stringMatching(/^[a-f0-9]{64}$/) });
        });
    }, 15_000);

    test.runIf(enabled)("신규 세션 교체·로그아웃·만료를 검증하고 공용 암호와 위조 가입을 거부한다", async () => {
        await open(create(), async ({ request, advance }) => {
            expect((await request("service")).data).toEqual({ multiplayer: true });
            expect((await request("auth/join", null, "POST", { playerId: "PLAYER_ONE", password })).status).toBe(404);
            expect((await request("auth/register", null, "POST", { ...registration, playerId: "PLAYER_ONE" })).status).toBe(400);
            expect((await request("auth/register", null, "POST", registration, "https://other.example")).status).toBe(403);
            const first = await request("auth/register", null, "POST", registration);
            const second = await request("auth/register", null, "POST", { ...registration, login: "second_player" });
            expect(second.data.profile.id).not.toBe(first.data.profile.id);
            expect((await request("auth/session", first.cookie)).data).toEqual(first.data);
            const mismatch = await request("auth/login", null, "POST", { login: registration.login, password: "incorrect" });
            const unknown = await request("auth/login", null, "POST", { login: "absent_player", password: "incorrect" });
            expect(mismatch.error).toEqual(unknown.error);
            const login = () => request("auth/login", null, "POST", { login: "FIRST_PLAYER", password });
            const current = await login();
            expect(current.data).toEqual(first.data);
            expect(current.cookie).not.toBe(first.cookie);
            expect((await request("auth/session", first.cookie)).status).toBe(401);
            expect((await request("auth/logout", current.cookie, "POST", {})).status).toBe(200);
            expect((await request("auth/session", current.cookie)).status).toBe(401);
            expect((await request("auth/session", second.cookie)).data).toEqual(second.data);
            const expiry = await login();
            advance(8 * 24 * 60 * 60 * 1000);
            expect((await request("auth/session", expiry.cookie)).status).toBe(401);
        });
    }, 15_000);
});

test("생산 쿠키가 HttpOnly·Secure·SameSite이고 가입 Rate Limit이 적용된다", async () => {
    await withApi(async ({ request }) => {
        const invalid = { ...registration, confirmation: "different" };
        for (let index = 0; index < 5; index++) expect((await request("auth/register", null, "POST", invalid)).status).toBe(400);
        expect((await request("auth/register", null, "POST", registration)).status).toBe(429);
    }, { env: mode, multiplayerRepository: memoryMultiplayer() });

    const secureEnv = { ...mode, NODE_ENV: "production", APP_ORIGIN: "https://fixture.example" };
    await withApi(async ({ request }) => {
        const created = await request("auth/register", null, "POST", registration, secureEnv.APP_ORIGIN);
        expect(created.status).toBe(201);
        expect(created.setCookie).toMatch(/; HttpOnly; SameSite=Strict; Max-Age=604800; Secure$/);
    }, { env: secureEnv, multiplayerRepository: memoryMultiplayer() });
}, 15_000);
