import { createHash } from "node:crypto";

import { SPECIAL_ABILITIES } from "../../shared/abilities.js";
import { ANIMALS, DEFAULT_CARD_STYLE, STYLE_SLOTS } from "../../shared/cosmetics.js";
import { advanceBackfill, historyComplete, metricTotals } from "../achievements/backfill.js";
import { ensureAchievements } from "../achievements/metrics.js";
import { IDS } from "../game/betting.js";
import { record } from "../repositories/multiplayer.js";
import { fieldsFor, initialAccount, loginName } from "./accounts.js";
import { mergedLegacyProgress, oldTableProgress } from "./achievements.js";

const marker = "migration:legacy";
const legacyField = (key) => `migration:legacy:source:${key}`;
const hash = (value) => createHash("sha256").update(JSON.stringify(value)).digest("hex");
const corrupt = (code) => { throw new Error(code); };
const count = (value) => Number.isSafeInteger(value) && value >= 0;
const object = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
const validInventory = (item) => {
    if (!object(item)) return false;
    const { specialAbilities = {}, cosmetics = {} } = item;
    if (!object(specialAbilities) || Object.entries(specialAbilities).some(([id, n]) => !Object.hasOwn(SPECIAL_ABILITIES, id) || !count(n)) || !object(cosmetics)) return false;
    const { ownedAnimals = [], equippedCardStyles = {}, styleVersion = 0 } = cosmetics;
    return Array.isArray(ownedAnimals) && new Set(ownedAnimals).size === ownedAnimals.length && ownedAnimals.every((id) => Object.hasOwn(ANIMALS, id)) &&
        count(styleVersion) && object(equippedCardStyles) && Object.entries(equippedCardStyles).every(([slot, id]) => STYLE_SLOTS.includes(slot) &&
            (id === DEFAULT_CARD_STYLE || ownedAnimals.includes(id) && ANIMALS[id].supportedStyles.includes(slot)));
};
const keysInOrder = (fields) => Object.keys(fields).sort();
const byKeys = (object, keys) => Object.fromEntries(keys.filter((key) => Object.hasOwn(object, key)).map((key) => [key, object[key]]));
const parse = (fields, key, fallback = null) => fields[key] === undefined ? fallback : JSON.parse(fields[key]);

export const legacyBackup = (entries) => {
    const fields = Object.fromEntries(entries);
    const digest = hash(keysInOrder(fields).map((key) => [key, fields[key]]));
    return { version: 1, digest, fields };
};

export const extractLegacy = async (redis, prefix) => {
    if (!prefix) corrupt("MISSING_LEGACY_PREFIX");
    const key = `${prefix}:room`;
    const readState = () => redis.eval('return {redis.call("HGET", KEYS[1], "state"), redis.call("HLEN", KEYS[1])}', [key], []);
    const [state, length] = await readState();
    if (!state) corrupt("LEGACY_SOURCE_MISSING");
    const entries = new Map();
    let cursor = "0";
    do {
        const page = await redis.eval('return redis.call("HSCAN", KEYS[1], ARGV[1], "COUNT", 100)', [key], [cursor]);
        cursor = String(page[0]);
        for (let index = 0; index < page[1].length; index += 2) entries.set(page[1][index], page[1][index + 1]);
    } while (cursor !== "0");
    const [currentState, currentLength] = await readState();
    if (state !== currentState || entries.get("state") !== state || entries.size !== Number(length) || Number(length) !== Number(currentLength)) {
        corrupt("LEGACY_SOURCE_CHANGED");
    }
    return legacyBackup(entries);
};

const inspectManifest = (mapping) => {
    const mapped = IDS.map((legacy) => {
        const value = mapping?.[legacy] ?? {};
        const login = loginName(value.login);
        const name = typeof value.name === "string" ? value.name.trim().normalize("NFC") : "";
        if (typeof value.id !== "string" || !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(value.id) ||
            !login || !/^[\p{L}\p{N} _-]{2,16}$/u.test(name)) corrupt("INVALID_LEGACY_MAPPING");
        return { legacy, id: value.id, login, name };
    });
    if (new Set(mapped.map(({ id }) => id)).size !== 2 || new Set(mapped.map(({ login }) => login)).size !== 2) corrupt("DUPLICATE_LEGACY_MAPPING");
    return mapped;
};

export const planLegacyMigration = (backup, mapping) => {
    const { fields } = backup;
    if (backup.version !== 1 || !fields || Object.values(fields).some((value) => typeof value !== "string") ||
        legacyBackup(Object.entries(fields)).digest !== backup.digest) corrupt("INVALID_LEGACY_BACKUP");
    const state = parse(fields, "state");
    if (!Number.isInteger(state?.schema) || state.schema < 1 || state.schema > 7) corrupt("INVALID_LEGACY_SCHEMA");
    if (state.game !== null && state.game !== undefined) corrupt("LEGACY_GAME_ACTIVE");
    const mapped = inspectManifest(mapping);
    if (!object(state.players) || Object.keys(state.players).length !== IDS.length) corrupt("INVALID_LEGACY_PLAYERS");
    if (state.achievements != null && (!object(state.achievements.live) || !object(state.achievements.backfill) ||
        state.achievements.version !== 1 || state.achievements.v2 && state.achievements.v2.version !== 2)) corrupt("INVALID_LEGACY_ACHIEVEMENTS");
    const generation = state.historyGeneration ?? 0;
    const historyCount = state.historyCount ?? 0;
    if (!count(generation) || !count(historyCount)) corrupt("INVALID_LEGACY_HISTORY");
    const snapshots = mapped.map((user) => {
        const player = state.players?.[user.legacy];
        const goldValue = fields[`gold:balance:${user.legacy}`] ?? "0";
        const gold = Number(goldValue);
        const inventory = parse(fields, `inventory:${user.legacy}`, { specialAbilities: {} });
        if (!count(player?.chips) || !/^\d+$/.test(goldValue) || !count(gold) || !validInventory(inventory)) corrupt("INVALID_LEGACY_ASSETS");
        return { ...user, player, gold, inventory, history: [], receipts: [] };
    });
    const owners = new Map(snapshots.map((user) => [user.legacy, user]));
    const keys = keysInOrder(fields);
    for (const key of keys) {
        if (key === "state") continue;
        if (key.startsWith("history:")) {
            const match = key.match(/^history:(?:(\d+):)?(\d+)$/);
            const row = parse(fields, key);
            const owner = owners.get(row?.playerId);
            if (!match || !owner) corrupt("INVALID_LEGACY_HISTORY_REFERENCE");
            if (Number(match[1] ?? 0) === generation) owner.history.push({ key, index: Number(match[2]) });
            continue;
        }
        const receipt = key.match(/^(shop|game):receipt:([^:]+):([^:]+)$/);
        if (receipt) {
            const owner = owners.get(receipt[2]);
            const stored = parse(fields, key);
            if (!owner || !object(stored) || stored.requestId?.toLowerCase() !== receipt[3].toLowerCase()) corrupt("INVALID_LEGACY_RECEIPT_REFERENCE");
            owner.receipts.push({ key, scope: receipt[1], requestId: receipt[3] });
            continue;
        }
        if (/^(inventory|gold:balance):(PLAYER_ONE|PLAYER_TWO)$/.test(key)) continue;
        if (/^gold:paid:[^:]+$/.test(key) && /^(PLAYER_ONE|PLAYER_TWO)(:[1236])?$/.test(fields[key])) continue;
        if (/^achievement:credited:(v2:)?shop:receipt:(PLAYER_ONE|PLAYER_TWO):[^:]+$/.test(key) &&
            fields[key] === "1" && Object.hasOwn(fields, key.replace(/^achievement:credited:(v2:)?/, ""))) continue;
        if (/^shop:(purchase|exchange|rescue|animal|equip|achievement|achievementAll):(PLAYER_ONE|PLAYER_TWO):[^:]+$/.test(key) && object(parse(fields, key))) continue;
        corrupt("UNEXPECTED_LEGACY_FIELD");
    }
    const active = snapshots.flatMap(({ history }) => history).map(({ index }) => index).sort((a, b) => a - b);
    if (active.length !== historyCount || active.some((index, offset) => index !== offset)) corrupt("LEGACY_HISTORY_GAP");
    const mappingDigest = hash(mapped);
    return { source: backup.digest, mapping: mappingDigest, schema: state.schema, state, fields, keys, snapshots,
        summary: { source: backup.digest, mapping: mappingDigest, schema: state.schema, accounts: snapshots.length, fields: keys.length,
            history: keys.filter((key) => key.startsWith("history:")).length, activeHistory: historyCount,
            receipts: snapshots.reduce((total, user) => total + user.receipts.length, 0) } };
};

const stageEntries = (plan) => {
    const staged = new Map(plan.keys.map((key) => [legacyField(key), plan.fields[key]]));
    const participants = new Map();
    const identity = ({ gameId, roundId }) => typeof gameId === "string" && typeof roundId === "string" ? JSON.stringify([gameId, roundId]) : null;
    for (const owner of plan.snapshots) for (const { key } of owner.history) {
        const round = identity(parse(plan.fields, key));
        if (!round) continue;
        const pair = participants.get(round) ?? new Map();
        pair.set(owner.legacy, owner.name);
        participants.set(round, pair);
    }
    for (const owner of plan.snapshots) {
        const sorted = owner.history.toSorted((a, b) => b.index - a.index);
        sorted.forEach(({ key }, index) => {
            staged.set(`history:legacy:${owner.id}:${index}`, legacyField(key));
            const names = participants.get(identity(parse(plan.fields, key)));
            if (names?.size === IDS.length) staged.set(`legacy-participants:${owner.id}:${index}`, [...names.values()]);
        });
        for (const { key, scope, requestId } of owner.receipts) staged.set(`legacy-receipt:${owner.id}:${scope}:${requestId}`, legacyField(key));
    }
    return [...staged];
};

const readArchivedMetrics = async (plan, now) => {
    const state = structuredClone(plan.state);
    const ledger = ensureAchievements(state, now);
    const receipts = plan.keys.filter((key) => key.startsWith("shop:receipt:"));
    const credited = new Set();
    const scanned = [ledger.backfill.receipts, ledger.v2.receipts];
    for (const cursor of scanned) {
        if (cursor.done) continue;
        cursor.cursor = "0";
        cursor.pending = [];
    }
    const archive = {
        achievementHistory: async (generation, start, length) => Array.from({ length }, (_, offset) => {
            const index = start + offset;
            return parse(plan.fields, generation === 0 ? `history:${index}` : `history:${generation}:${index}`);
        }),
        achievementReceiptPage: async (cursor, count) => {
            const start = Number(cursor);
            const end = start + count;
            return { cursor: end < receipts.length ? String(end) : "0", keys: receipts.slice(start, end) };
        },
        uncreditedAchievementReceipts: async (keys, prefix = "") => keys.flatMap((key) =>
            credited.has(prefix + key) || Object.hasOwn(plan.fields, `achievement:credited:${prefix}${key}`) ? [] :
                [{ key, id: key.split(":")[2], receipt: parse(plan.fields, key) }])
    };
    for (let step = 0; !historyComplete(ledger); step++) {
        if (step === 1_000_000) corrupt("LEGACY_BACKFILL_LIMIT");
        for (const key of await advanceBackfill(ledger, archive)) credited.add(key);
    }
    return { metrics: metricTotals(ledger, true), credited: [...credited].sort() };
};

const accountRecords = (plan, credentials, now, legacyMetrics) => new Map(plan.snapshots.flatMap((owner) => {
    const { id, login, name, player, gold, inventory, legacy } = owner;
    const credential = credentials?.[legacy];
    if (credential?.algorithm !== "scrypt-v1" || !/^[a-f0-9]{32}$/.test(credential.salt) || !/^[a-f0-9]{64}$/.test(credential.hash)) {
        corrupt("LEGACY_CREDENTIAL_REQUIRED");
    }
    const fields = fieldsFor(id);
    const records = initialAccount(id, name, login, credential, player.chips, now);
    records.set(fields.profile, { ...records.get(fields.profile), legacyId: legacy, legacyHistoryCount: owner.history.length });
    const economy = byKeys(player, ["peak", "chipAdjustment", "lastChipHour", "lastChipAccrualAt", "freeChipsReceived", "accruedChipSlots", "recentChipAccrual"]);
    const wallet = { chips: player.chips, gold, peak: player.chips, ...economy, accrualId: legacy };
    if (plan.state.chipAccrualPolicy) wallet.accrualPolicy = plan.state.chipAccrualPolicy;
    records.set(fields.wallet, wallet);
    records.set(fields.inventory, inventory);
    records.set(fields.statistics, byKeys(player, Object.keys(player).filter((key) => key !== "chips" && !Object.hasOwn(economy, key))));
    const old = plan.state.achievements;
    const rows = plan.keys.filter((key) => key.startsWith("history:")).map((key) => parse(plan.fields, key));
    const baseline = legacyMetrics.players[legacy];
    Object.assign(baseline, oldTableProgress(rows, legacy));
    const converted = mergedLegacyProgress(plan.state, legacy, baseline);
    records.set(fields.achievements, { ...records.get(fields.achievements), baseline, ...converted, legacy: {
        archive: legacyField("state"), id: legacy, personal: old?.personal?.[legacy] ?? {},
        claims: old?.claims?.[legacy] ?? {}, live: old?.live?.players?.[legacy] ?? {}, prior: old?.prior?.players?.[legacy] ?? {},
        v2Prior: old?.v2?.prior?.players?.[legacy] ?? {}
    } });
    return [...records];
}));

const samePlan = (status, plan) => status?.source === plan.source && status.mapping === plan.mapping;
const stages = function* (entries) {
    let batch = [];
    let size = 0;
    for (const entry of entries) {
        const bytes = Buffer.byteLength(JSON.stringify(entry));
        if (bytes > 4_000_000) corrupt("LEGACY_FIELD_EXCEEDS_BATCH_LIMIT");
        if (batch.length && (batch.length >= 32 || size + bytes > 4_000_000)) {
            yield batch;
            batch = [];
            size = 0;
        }
        batch.push(entry);
        size += bytes;
    }
    if (batch.length) yield batch;
};

const assetChecksum = (entries) => hash([...entries].sort(([left], [right]) => left.localeCompare(right, "en")));

export const dryRunLegacyMigration = async (plan) => {
    const backfill = await readArchivedMetrics(plan, 0);
    const batches = [...stages(stageEntries(plan))].length;
    return { ...plan.summary, batches, creditedReceipts: backfill.credited.length, authentication: "PLANNED", status: "DRY_RUN" };
};

const authFields = (plan) => plan.snapshots.flatMap(({ id, login }) => [`login:${login}`, fieldsFor(id).user, fieldsFor(id).profile]);
const authProof = (plan, get) => hash(plan.snapshots.map(({ id, legacy, login }) => {
    const user = get(fieldsFor(id).user);
    const profile = get(fieldsFor(id).profile);
    if (get(`login:${login}`) !== id || profile?.id !== id || profile.legacyId !== legacy || user?.schema !== 1 ||
        user.credential?.algorithm !== "scrypt-v1" || !/^[a-f0-9]{32}$/.test(user.credential.salt) ||
        !/^[a-f0-9]{64}$/.test(user.credential.hash)) corrupt("LEGACY_AUTH_MISMATCH");
    return [legacy, login, id, user];
}));

const verifyArchive = async (repository, plan, beforeActivation, staging) => {
    const mark = record(await repository.read([marker]), marker);
    if (!samePlan(mark, plan)) corrupt("LEGACY_MIGRATION_CONFLICT");
    if (mark.status !== "COMPLETE" && !staging) corrupt("LEGACY_MIGRATION_INCOMPLETE");
    for (const batch of stages(stageEntries(plan))) {
        const before = await repository.read(batch.map(([field]) => field));
        if (batch.some(([field, value]) => before.get(field) !== JSON.stringify(value))) corrupt("LEGACY_ARCHIVE_MISMATCH");
    }
    if (mark.status === "COMPLETE") {
        const auth = await repository.read(authFields(plan));
        if (authProof(plan, (field) => record(auth, field)) !== mark.auth) corrupt("LEGACY_AUTH_MISMATCH");
    }
    if (beforeActivation) {
        const fields = plan.snapshots.flatMap(({ id, login }) => [`login:${login}`, ...Object.entries(fieldsFor(id))
            .filter(([kind]) => kind !== "session").map(([, field]) => field)]);
        const data = await repository.read(fields);
        if (assetChecksum(fields.map((field) => [field, record(data, field)])) !== mark.values) corrupt("LEGACY_ASSETS_MISMATCH");
        const credentials = Object.fromEntries(plan.snapshots.map(({ legacy, id }) => [legacy, record(data, fieldsFor(id).user)?.credential]));
        const backfill = await readArchivedMetrics(plan, mark.completedAt);
        if (assetChecksum(accountRecords(plan, credentials, mark.completedAt, backfill.metrics)) !== mark.values) corrupt("LEGACY_ASSETS_MISMATCH");
    }
    return { ...plan.summary, status: mark.status, authentication: mark.status === "COMPLETE" ? "VERIFIED" : "PLANNED" };
};

export const verifyLegacyArchive = (repository, plan, beforeActivation = false) => verifyArchive(repository, plan, beforeActivation, false);

export const applyLegacyMigration = async (repository, plan, credentials, now = Date.now()) => {
    const first = record(await repository.read([marker]), marker);
    if (first && !samePlan(first, plan)) corrupt("LEGACY_MIGRATION_CONFLICT");
    if (first?.status === "COMPLETE") return verifyLegacyArchive(repository, plan);
    const backfill = await readArchivedMetrics(plan, now);
    const accounts = accountRecords(plan, credentials, now, backfill.metrics);
    const staged = stageEntries(plan);
    const creditedDigest = hash(backfill.credited);
    let cursor = 0;
    for (const batch of stages(staged)) {
        const end = cursor + batch.length;
        const fields = [marker, ...batch.map(([field]) => field)];
        let committed = false;
        for (let attempt = 0; attempt < 8 && !committed; attempt++) {
            const before = await repository.read(fields);
            const saved = record(before, marker);
            if (saved && !samePlan(saved, plan)) corrupt("LEGACY_MIGRATION_CONFLICT");
            if ((saved?.cursor ?? 0) >= end) {
                if (batch.some(([field, value]) => before.get(field) !== JSON.stringify(value))) corrupt("LEGACY_ARCHIVE_MISMATCH");
                committed = true;
            } else {
                if ((saved?.cursor ?? 0) !== cursor || batch.some(([field]) => before.get(field) !== null)) corrupt("LEGACY_MIGRATION_COLLISION");
                committed = await repository.write(before, new Map([...batch, [marker, { source: plan.source, mapping: plan.mapping, cursor: end, status: "STAGING" }]]));
            }
        }
        if (!committed) corrupt("LEGACY_MIGRATION_RETRY");
        cursor = end;
    }
    await verifyArchive(repository, plan, false, true);
    for (let attempt = 0; attempt < 8; attempt++) {
        const before = await repository.read([marker, ...accounts.keys()]);
        const saved = record(before, marker);
        if (!samePlan(saved, plan) || saved.cursor !== staged.length) corrupt("LEGACY_MIGRATION_CONFLICT");
        if (saved.status === "COMPLETE") return verifyLegacyArchive(repository, plan);
        if ([...accounts.keys()].some((field) => before.get(field) !== null)) corrupt("LEGACY_ACCOUNT_COLLISION");
        const updates = new Map([...accounts, [marker, { ...saved, status: "COMPLETE", completedAt: now,
            values: assetChecksum([...accounts]), auth: authProof(plan, (field) => accounts.get(field)),
            backfill: { completed: true, receiptCount: backfill.credited.length, creditedDigest } }]]);
        if (await repository.write(before, updates)) return verifyLegacyArchive(repository, plan, true);
    }
    return corrupt("LEGACY_MIGRATION_RETRY");
};
