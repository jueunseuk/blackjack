import { describe, expect, test } from "vitest";

import { CHIP_ACCRUAL_INTERVAL } from "../../shared/economy.js";
import { fieldsFor } from "../../server/multiplayer/accounts.js";
import { record } from "../../server/repositories/multiplayer.js";
import { withApi } from "../fixtures/http.js";
import { localMultiplayer, testRedisPort } from "../fixtures/localRedis.js";
import { memoryMultiplayer } from "../fixtures/multiplayer.js";

const mode = { BLACKJACK_MODE: "multiplayer", INITIAL_CHIPS: "1200" };
const password = "fixture only password";
const changedPassword = "가".repeat(42) + "ab";
const change = { currentPassword: password, newPassword: changedPassword, confirmation: changedPassword };
const registration = { login: "First_Player", nickname: "테스트 계정", password, confirmation: password };
const open = (multiplayerRepository, exercise) => withApi(exercise, { env: mode, multiplayerRepository });

test.each(["legacy", "multiplayer"])("%s 전환 동결은 GET을 포함한 모든 데이터 접근 전에 적용된다", async (service) => {
    const repo = memoryMultiplayer();
    const env = { BLACKJACK_MODE: service, BLACKJACK_MAINTENANCE: "frozen" };
    await withApi(async ({ request }) => {
        for (const [path, verb] of [["auth/session", "GET"], ["achievements", "GET"], ["games/current", "GET"],
            ["auth/register", "POST"], ["auth/password", "POST"], ["shop/purchase", "POST"], ["game/end", "POST"]]) {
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
    test.runIf(enabled)("비밀번호와 세션만 원자적으로 변경하고 128바이트 새 비밀번호로 다시 로그인한다", async () => {
        const repo = create();
        await open(repo, async ({ request, advance }) => {
            const member = await request("auth/register", null, "POST", registration);
            const { id } = member.data.profile;
            const fields = fieldsFor(id);
            const history = `history:${id}:0`;
            const completedGame = `completed-game:${id}:0`;
            const summary = "game-summary:fixture";
            const dataFields = [fields.profile, fields.wallet, fields.inventory, fields.achievements, fields.statistics, history, completedGame, summary,
                `login:${registration.login.toLowerCase()}`];
            const fixture = await repo.read(dataFields);
            expect(await repo.write(fixture, new Map([
                [fields.wallet, { ...record(fixture, fields.wallet), chips: 900, gold: 8 }],
                [fields.inventory, { ...record(fixture, fields.inventory), specialAbilities: { goldenGrace: 1 } }],
                [fields.achievements, { ...record(fixture, fields.achievements), claims: { fixture: true } }],
                [fields.statistics, { ...record(fixture, fields.statistics), historyCount: 1, gameHistoryCount: 1 }],
                [history, { id, bet: 100, result: "WIN" }], [completedGame, summary],
                [summary, { id: "fixture", completedRounds: 1, participants: { [id]: { name: registration.nickname } }, bankruptcy: [], score: {} }]
            ]))).toBe(true);
            const dataBefore = await repo.read(dataFields);
            const beforeUser = record(await repo.read([fields.user]), fields.user);
            advance(CHIP_ACCRUAL_INTERVAL);

            const changed = await request("auth/password", member.cookie, "POST", change);
            expect(changed).toMatchObject({ status: 200, data: {}, cookie: "blackjack_member=" });
            expect(changed.setCookie).toMatch(/; HttpOnly; SameSite=Strict; Max-Age=0$/);
            const account = await repo.read([fields.user, fields.session]);
            const afterUser = record(account, fields.user);
            expect(afterUser).toEqual({ ...beforeUser, credential: { algorithm: "scrypt-v1", salt: expect.any(String), hash: expect.any(String) } });
            expect(afterUser.credential.salt).not.toBe(beforeUser.credential.salt);
            expect(record(account, fields.session)).toBeNull();
            expect(await repo.read(dataFields)).toEqual(dataBefore);
            expect((await request("auth/session", member.cookie)).status).toBe(401);
            expect((await request("auth/login", null, "POST", { login: registration.login, password })).error.code).toBe("BAD_CREDENTIALS");
            const login = await request("auth/login", null, "POST", { login: registration.login, password: changedPassword });
            expect(login).toMatchObject({ status: 200, data: { profile: member.data.profile, wallet: { chips: 900, gold: 8 } } });
            expect(await repo.read(dataFields)).toEqual(dataBefore);
            expect(await request("statistics/games", login.cookie)).toMatchObject({ status: 200, data: { games: [{ id: "fixture", completedRounds: 1 }] } });
        });
    }, 15_000);

    test.runIf(enabled)("비밀번호 입력, Origin, 다른 회원 대상 지정과 반복된 현재 비밀번호 오류를 차단한다", async () => {
        await open(create(), async ({ request }) => {
            const member = await request("auth/register", null, "POST", registration);
            const otherPassword = "other member fixture password";
            const other = await request("auth/register", null, "POST", { ...registration, login: "second_player", password: otherPassword, confirmation: otherPassword });
            const update = (body, cookie = member.cookie, origin) => request("auth/password", cookie, "POST", body, origin);
            expect(await update(change, null)).toMatchObject({ status: 401, error: { code: "UNAUTHORIZED" } });
            expect(await update(change, member.cookie, "https://other.example")).toMatchObject({ status: 403, error: { code: "ORIGIN" } });
            expect(await update({ ...change, userId: member.data.profile.id }, other.cookie)).toMatchObject({ status: 400, error: { code: "INVALID_BODY" } });
            expect(await update(change, other.cookie)).toMatchObject({ status: 403, error: { code: "CURRENT_PASSWORD_MISMATCH" } });
            expect(await update({ ...change, currentPassword: "" })).toMatchObject({ status: 400, error: { code: "INVALID_BODY" } });
            expect(await update({ ...change, confirmation: "different fixture" })).toMatchObject({ status: 400, error: { code: "PASSWORD_CONFIRMATION" } });
            for (const value of ["short", "가".repeat(43)]) {
                expect(await update({ ...change, newPassword: value, confirmation: value })).toMatchObject({ status: 400, error: { code: "INVALID_PASSWORD" } });
            }
            expect(await update({ ...change, newPassword: password, confirmation: password })).toMatchObject({ status: 400, error: { code: "PASSWORD_UNCHANGED" } });
            const wrong = { ...change, currentPassword: otherPassword };
            for (let attempt = 0; attempt < 4; attempt++) {
                expect(await update(wrong)).toMatchObject({ status: 403, error: { code: "CURRENT_PASSWORD_MISMATCH" } });
            }
            expect(await update(wrong)).toMatchObject({ status: 429, error: { code: "RATE_LIMIT" } });
            expect((await request("auth/session", member.cookie)).status).toBe(200);
            expect((await request("auth/session", other.cookie)).status).toBe(200);
            expect((await request("auth/login", null, "POST", { login: "second_player", password: otherPassword })).status).toBe(200);
        });
    }, 15_000);

    test.runIf(enabled)("같은 세션에서 동시에 비밀번호를 바꾸면 한 요청만 확정한다", async () => {
        await open(create(), async ({ request }) => {
            const member = await request("auth/register", null, "POST", registration);
            const candidates = [changedPassword, "another fixture password"];
            const results = await Promise.all(candidates.map((next) => request("auth/password", member.cookie, "POST",
                { ...change, newPassword: next, confirmation: next })));
            expect(results.map(({ status }) => status).sort()).toEqual([200, 401]);
            const login = (index) => request("auth/login", null, "POST", { login: registration.login, password: candidates[index] });
            expect((await login(results.findIndex(({ status }) => status === 401))).status).toBe(401);
            expect((await login(results.findIndex(({ status }) => status === 200))).status).toBe(200);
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
