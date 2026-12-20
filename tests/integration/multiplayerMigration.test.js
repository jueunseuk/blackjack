import { randomUUID } from "node:crypto";
import { describe, expect, test } from "vitest";

import { ensureAchievements } from "../../server/achievements/metrics.js";
import { fieldsFor, passwordCredential } from "../../server/multiplayer/accounts.js";
import { applyLegacyMigration, extractLegacy, legacyBackup, planLegacyMigration, verifyLegacyArchive } from "../../server/multiplayer/migration.js";
import { record } from "../../server/repositories/multiplayer.js";
import { withApi } from "../fixtures/http.js";
import { localMultiplayer, localRedisClient, testRedisPort } from "../fixtures/localRedis.js";
import { memoryMultiplayer } from "../fixtures/multiplayer.js";

const ids = ["PLAYER_ONE", "PLAYER_TWO"];
const fixture = () => {
    const [one, two] = ids;
    const state = {
        schema: 7, game: null, historyGeneration: 1, historyCount: 2,
        chipAccrualPolicy: { cutoverAt: 5000, seed: "11".repeat(32) },
        players: {
            [one]: { chips: 857, peak: 900, lastChipHour: 9, accruedChipSlots: 7, freeChipsReceived: 16, wins: 3 },
            [two]: { chips: 532, lastChipAccrualAt: 2048, peak: 671, losses: 3 }
        }
    };
    const ledger = ensureAchievements(state, 2000);
    ledger.claims = { [one]: { WIN_3: { chips: 50 }, COOPERATIVE_PLAY_ROUNDS_COMPLETED_1: { chips: 5 } } };
    ledger.personal[two].FOLD_1 = { confirmedAt: 85 };
    ledger.cooperative.progress.COOPERATIVE_PLAY_ROUNDS_COMPLETED_1 = { confirmedAt: 100 };
    const first = { playerId: one, gameId: "old", roundId: "old-round", rulesVersion: 11, targetScore: 31, totalBet: 100,
        hands: [{ result: "WIN", paid: 195, settlement: { returnedPrincipal: 100, winningProfit: 100, fee: 5 } }], goldEarned: 6 };
    const second = { playerId: two, gameId: "old", roundId: "old-round", rulesVersion: 11, totalBet: 100, hands: [{ result: "LOSE", paid: 0 }] };
    const inventory = { specialAbilities: { goldenGrace: 2, shield: 3 },
        cosmetics: { ownedAnimals: ["PUPPY"], equippedCardStyles: { SPADE: "PUPPY" }, styleVersion: 5 } };
    const requestId = randomUUID();
    const receipt = { requestId, productId: "goldenGrace", unitPrice: 2, quantity: 1 };
    const records = {
        state: JSON.stringify(state), "gold:balance:PLAYER_ONE": "35", "gold:balance:PLAYER_TWO": "19",
        "gold:paid:old-round": "PLAYER_ONE:6", "history:0": JSON.stringify({ ...first, rulesVersion: 3 }),
        "history:1:0": JSON.stringify(first), "history:1:1": JSON.stringify(second), "inventory:PLAYER_ONE": JSON.stringify(inventory),
        [`shop:receipt:PLAYER_ONE:${requestId}`]: JSON.stringify(receipt),
        [`achievement:credited:v2:shop:receipt:PLAYER_ONE:${requestId}`]: "1",
        ...Object.fromEntries(Array.from({ length: 40 }, (_, index) => [`shop:purchase:PLAYER_ONE:${index}`, JSON.stringify({ index })]))
    };
    const mapping = Object.fromEntries(ids.map((id, index) => [id, { id: randomUUID(), login: `legacy_player_${index}`, name: `옛 회원 ${index + 1}` }]));
    return { state, first, second, inventory, requestId, receipt, records, mapping };
};

const passwords = ["fixture legacy player one", "fixture legacy player two"];
const credentials = async () => Object.fromEntries(await Promise.all(ids.map(async (id, index) => [id, await passwordCredential(passwords[index])])));
const planOf = ({ records, mapping }) => planLegacyMigration(legacyBackup(Object.entries(records)), mapping);

describe.each([
    { label: "메모리", create: memoryMultiplayer, enabled: true },
    { label: "격리 Redis", create: localMultiplayer, enabled: !!testRedisPort }
])("$label 마이그레이션", ({ create, enabled }) => {
    test.runIf(enabled)("원문, 칩·골드, 인벤토리, 수령, 각 계정의 전적과 영수증 참조를 보존한다", async () => {
        const repo = create();
        const data = fixture();
        const plan = planOf(data);
        const result = await applyLegacyMigration(repo, plan, await credentials(), 3000);
        expect(result).toMatchObject({ status: "COMPLETE", accounts: 2, history: 3, activeHistory: 2, receipts: 1 });
        expect(await verifyLegacyArchive(repo, plan, true)).toEqual(result);
        const uuid = data.mapping.PLAYER_ONE.id;
        const fields = fieldsFor(uuid);
        const receiptKey = `legacy-receipt:${uuid}:shop:${data.requestId}`;
        const stored = await repo.read([fields.wallet, fields.inventory, fields.achievements, receiptKey]);
        expect(record(stored, fields.wallet)).toMatchObject({ chips: 857, gold: 35, lastChipHour: 9, freeChipsReceived: 16 });
        expect(record(stored, fields.inventory)).toEqual(data.inventory);
        expect(record(stored, fields.achievements).legacy.claims).toMatchObject({ WIN_3: { chips: 50 }, COOPERATIVE_PLAY_ROUNDS_COMPLETED_1: { chips: 5 } });
        expect(record(stored, fields.achievements).claims.PERSONAL_PLAY_ROUNDS_COMPLETED_1).toEqual({ chips: 5 });
        const archived = record(stored, receiptKey);
        expect(JSON.parse(record(await repo.read([archived]), archived))).toEqual(data.receipt);
        await withApi(async ({ request }) => {
            expect((await request("statistics/history")).status).toBe(401);
            const first = await request("auth/login", null, "POST", { login: data.mapping.PLAYER_ONE.login, password: passwords[0] });
            const second = await request("auth/login", null, "POST", { login: data.mapping.PLAYER_TWO.login, password: passwords[1] });
            expect(first.data.wallet).toEqual({ chips: 857, gold: 35 });
            expect(second.data.wallet).toEqual({ chips: 532, gold: 19 });
            expect((await request("achievements/claim", first.cookie, "POST", { id: "PERSONAL_PLAY_ROUNDS_COMPLETED_1", requestId: randomUUID() })).status).toBe(409);
            const history = await request("statistics/history?userId=" + uuid, second.cookie);
            const participantNames = ["옛 회원 1", "옛 회원 2"];
            expect(history.data.rows).toEqual([expect.objectContaining({ ...data.second, participantNames })]);
            expect((await request("statistics/history", first.cookie)).data.rows).toEqual([expect.objectContaining({ ...data.first, participantNames })]);
            const replay = await request("shop/purchase", first.cookie, "POST", data.receipt);
            expect(replay.data.receipt).toEqual(data.receipt);
            expect(replay.data.wallet.gold).toBe(35);
        }, { env: { BLACKJACK_MODE: "multiplayer" }, multiplayerRepository: repo });
        expect(await applyLegacyMigration(repo, plan)).toEqual(result);
    }, 20_000);

    test.runIf(enabled)("응답 손실 이후 재개하고 완료 후 지갑을 되돌리지 않으며 충돌한 백업을 거부한다", async () => {
        const repo = create();
        const data = fixture();
        const plan = planOf(data);
        const secret = await credentials();
        let writes = 0;
        const unreliable = { ...repo, write: async (...args) => {
            const written = await repo.write(...args);
            if (++writes === 1) throw new Error("SIMULATED_RESPONSE_LOSS");
            return written;
        } };
        await expect(applyLegacyMigration(unreliable, plan, secret, 2000)).rejects.toThrow("SIMULATED_RESPONSE_LOSS");
        expect(record(await repo.read(["migration:legacy"]), "migration:legacy")).toMatchObject({ cursor: 32, status: "STAGING" });
        expect((await applyLegacyMigration(repo, plan, secret, 3000)).status).toBe("COMPLETE");
        const key = fieldsFor(data.mapping.PLAYER_ONE.id).wallet;
        const wallet = await repo.read([key]);
        await repo.write(wallet, new Map([[key, { ...record(wallet, key), chips: 900 }]]));
        expect((await applyLegacyMigration(repo, plan)).status).toBe("COMPLETE");
        expect(record(await repo.read([key]), key).chips).toBe(900);
        await expect(verifyLegacyArchive(repo, plan, true)).rejects.toThrow("LEGACY_ASSETS_MISMATCH");
        data.mapping.PLAYER_TWO.login = "different_login";
        await expect(applyLegacyMigration(repo, planOf(data), secret)).rejects.toThrow("LEGACY_MIGRATION_CONFLICT");
    }, 20_000);
});

test.runIf(!!testRedisPort)("격리 Redis의 실제 기존 키에서 전체 원문 백업을 추출한다", async () => {
    const { records } = fixture();
    const client = localRedisClient(testRedisPort);
    const prefix = `blackjack:isolated:legacy:${randomUUID()}`;
    await client.eval('return redis.call("HSET", KEYS[1], unpack(ARGV))', [`${prefix}:room`], Object.entries(records).flat());
    expect(await extractLegacy(client, prefix)).toEqual(legacyBackup(Object.entries(records)));
});

test.runIf(!!testRedisPort)("이전 도중이던 두 업적 백필에서 처리된 거래와 남은 거래를 한 번씩 이어 간다", async () => {
    const data = fixture();
    delete data.state.achievements;
    const ledger = ensureAchievements(data.state, 2000);
    const [legacyId] = ids;
    const creditedKey = `shop:receipt:${legacyId}:${data.requestId}`;
    const pendingKey = `shop:receipt:${legacyId}:${randomUUID()}`;
    data.records[creditedKey] = JSON.stringify({ ...data.receipt, kind: "purchase", total: 2 });
    data.records[pendingKey] = JSON.stringify({ ...data.receipt, requestId: pendingKey.split(":").at(-1), kind: "purchase", total: 2 });
    data.records[`achievement:credited:${creditedKey}`] = "1";
    ledger.prior.players[legacyId]["shop.specialPurchases"] = 1;
    ledger.v2.prior.players[legacyId]["shop.productGold"] = 2;
    ledger.backfill.receipts = { cursor: "5", pending: [pendingKey], done: false };
    ledger.v2.receipts = { cursor: "5", pending: [pendingKey], done: false };
    data.records.state = JSON.stringify(data.state);
    const repository = localMultiplayer();
    const plan = planOf(data);
    await applyLegacyMigration(repository, plan, await credentials(), 3000);
    const key = fieldsFor(data.mapping[legacyId].id).achievements;
    const records = await repository.read([key, "migration:legacy"]);
    expect(record(records, key).baseline).toMatchObject({ "shop.specialPurchases": 2, "shop.productGold": 4 });
    expect(record(records, "migration:legacy").backfill).toMatchObject({ completed: true, receiptCount: 2 });
    expect((await applyLegacyMigration(repository, plan)).status).toBe("COMPLETE");
    expect(record(await repository.read([key]), key).baseline).toEqual(record(records, key).baseline);
}, 20_000);

test("Dry Run이 활성 게임, 훼손된 백업, 전적 누락을 탐지한다", () => {
    const data = fixture();
    const backup = legacyBackup(Object.entries(data.records));
    const invalid = { ...backup, fields: { ...backup.fields, extra: "changed" } };
    expect(() => planLegacyMigration(invalid, data.mapping)).toThrow("INVALID_LEGACY_BACKUP");
    const active = { ...data.records, state: JSON.stringify({ ...data.state, game: { round: { phase: "PLAYER_TURN" } } }) };
    expect(() => planLegacyMigration(legacyBackup(Object.entries(active)), data.mapping)).toThrow("LEGACY_GAME_ACTIVE");
    delete data.records["history:1:0"];
    expect(() => planOf(data)).toThrow("LEGACY_HISTORY_GAP");
});

test("이전할 수 없는 보관함, 알 수 없는 필드와 손상된 업적 원장을 거부한다", () => {
    const data = fixture();
    for (const inventory of [{ specialAbilities: [] }, { cosmetics: { ownedAnimals: {} } },
        { cosmetics: { equippedCardStyles: { SPADE: "PUPPY" } } }]) {
        expect(() => planOf({ ...data, records: { ...data.records, "inventory:PLAYER_ONE": JSON.stringify(inventory) } })).toThrow("INVALID_LEGACY_ASSETS");
    }
    expect(() => planOf({ ...data, records: { ...data.records, "unmapped:value": "1" } })).toThrow("UNEXPECTED_LEGACY_FIELD");
    delete data.state.achievements.live;
    expect(() => planOf({ ...data, records: { ...data.records, state: JSON.stringify(data.state) } })).toThrow("INVALID_LEGACY_ACHIEVEMENTS");
});

test.runIf(!!testRedisPort)("활성화 전 회원 인증 레코드까지 검증하고 원본 백업으로 빈 격리 방을 복원한다", async () => {
    const data = fixture();
    const client = localRedisClient(testRedisPort);
    const backup = legacyBackup(Object.entries(data.records));
    const restored = `blackjack:isolated:restore:${randomUUID()}`;
    await client.eval('if redis.call("EXISTS", KEYS[1]) == 0 then return redis.call("HSET", KEYS[1], unpack(ARGV)) end', [restored + ":room"], Object.entries(backup.fields).flat());
    const copy = await extractLegacy(client, restored);
    expect(copy).toEqual(backup);
    const plan = planLegacyMigration(copy, data.mapping);
    const repo = localMultiplayer();
    await applyLegacyMigration(repo, plan, await credentials(), 3000);
    const first = data.mapping.PLAYER_ONE;
    const second = data.mapping.PLAYER_TWO;
    const key = fieldsFor(first.id).user;
    const user = record(await repo.read([key]), key);
    for (const [field, wrong] of [[key, null], [key, { ...user, credential: { ...user.credential, hash: "0".repeat(64) } }],
        [`login:${first.login}`, second.id], [`login:${second.login}`, null]]) {
        const before = await repo.read([field]);
        await repo.write(before, new Map([[field, wrong]]));
        await expect(verifyLegacyArchive(repo, plan, true)).rejects.toThrow("LEGACY_AUTH_MISMATCH");
        await expect(applyLegacyMigration(repo, plan)).rejects.toThrow("LEGACY_AUTH_MISMATCH");
        await repo.write(await repo.read([field]), new Map([[field, record(before, field)]]));
    }
    expect((await verifyLegacyArchive(repo, plan, true)).authentication).toBe("VERIFIED");
    first.login = second.login.toUpperCase();
    expect(() => planOf(data)).toThrow("DUPLICATE_LEGACY_MAPPING");
});
