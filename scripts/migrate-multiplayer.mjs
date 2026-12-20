import { readFile, writeFile } from "node:fs/promises";
import { stdin } from "node:process";
import { Redis } from "@upstash/redis";

import { IDS } from "../server/game/betting.js";
import { passwordCredential } from "../server/multiplayer/accounts.js";
import { applyLegacyMigration, dryRunLegacyMigration, extractLegacy, planLegacyMigration, verifyLegacyArchive } from "../server/multiplayer/migration.js";
import { redisMultiplayer } from "../server/repositories/multiplayer.js";
import { guardedResult, guardedScript } from "../server/repositories/maintenance.js";

const readJson = async (path) => JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(await readFile(path)));
const parseSecrets = async () => {
    if (stdin.isTTY) throw new Error("CREDENTIAL_INPUT_REQUIRES_PROTECTED_STDIN");
    const parts = [];
    let size = 0;
    for await (const chunk of stdin) {
        size += chunk.length;
        if (size > 2048) throw new Error("CREDENTIAL_INPUT_TOO_LARGE");
        parts.push(chunk);
    }
    const secrets = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(parts)));
    if (Object.keys(secrets).length !== IDS.length || new Set(IDS.map((id) => secrets[id])).size !== IDS.length) {
        throw new Error("LEGACY_PASSWORDS_MUST_DIFFER");
    }
    return Object.fromEntries(await Promise.all(IDS.map(async (id) => [id, await passwordCredential(secrets[id])])));
};

const run = async () => {
    const [mode, backupFile, mappingFile, ...flags] = process.argv.slice(2);
    if (!backupFile || !["backup", "dry-run", "verify", "apply"].includes(mode)) {
        throw new Error("USAGE: backup <backup.json> | dry-run|verify|apply <backup.json> <mapping.json> [--write|--before-activation]");
    }
    const { UPSTASH_REDIS_REST_URL: url, UPSTASH_REDIS_REST_TOKEN: token, REDIS_KEY_PREFIX: prefix } = process.env;
    const client = () => new Redis({ url, token, automaticDeserialization: false, retry: false, signal: () => AbortSignal.timeout(10000) });
    const frozenDigest = async (redis) => {
        const gate = () => redis.eval('return redis.call("GET", KEYS[1])', [`${prefix}:maintenance`], []);
        if (await gate() !== "frozen") throw new Error("MIGRATION_FREEZE_REQUIRED");
        const backup = await extractLegacy(redis, prefix);
        if (await gate() !== "frozen") throw new Error("MIGRATION_FREEZE_REQUIRED");
        return backup;
    };
    if (mode === "backup") {
        if (!url || !token || !prefix || mappingFile) throw new Error("LEGACY_BACKUP_CONFIG");
        const backup = await frozenDigest(client());
        backup.namespace = { origin: new URL(url).origin, prefix };
        await writeFile(backupFile, JSON.stringify(backup), { flag: "wx", mode: 0o600 });
        return { fields: Object.keys(backup.fields).length, digest: backup.digest };
    }
    if (!mappingFile) throw new Error("LEGACY_MAPPING_REQUIRED");
    const expectedFlag = mode === "apply" ? "--write" : mode === "verify" ? "--before-activation" : null;
    if (flags.length && (flags.length !== 1 || flags[0] !== expectedFlag)) throw new Error("INVALID_MIGRATION_FLAGS");
    const backup = await readJson(backupFile);
    const plan = planLegacyMigration(backup, await readJson(mappingFile));
    if (mode === "dry-run" || (mode === "apply" && !flags.includes("--write"))) return dryRunLegacyMigration(plan);
    if (!process.env.REDIS_KEY_PREFIX || !process.env.UPSTASH_REDIS_REST_URL || !process.env.UPSTASH_REDIS_REST_TOKEN) throw new Error("LEGACY_TARGET_CONFIG");
    if (backup.namespace?.prefix !== prefix || backup.namespace?.origin !== new URL(url).origin) throw new Error("LEGACY_NAMESPACE_MISMATCH");
    const redis = client();
    const repository = redisMultiplayer(process.env, redis, { migration: true });
    if (mode === "apply" || flags.includes("--before-activation")) {
        if ((await frozenDigest(redis)).digest !== plan.source) throw new Error("LEGACY_SOURCE_CHANGED");
    }
    if (mode === "verify") return verifyLegacyArchive(repository, plan, flags.includes("--before-activation"));
    const credentials = await parseSecrets();
    const initial = JSON.stringify({ source: plan.source, mapping: plan.mapping, cursor: 0, status: "STAGING" });
    const reserved = await redis.eval(guardedScript(`
        if redis.call("HEXISTS", KEYS[1], "migration:legacy") == 1 then return 1 end
        if redis.call("EXISTS", KEYS[1]) == 1 then return 0 end
        return redis.call("HSET", KEYS[1], "migration:legacy", ARGV[1])
    `, "migration"), [`${prefix}:multiplayer:v1`, `${prefix}:maintenance`], [initial]);
    if (guardedResult(reserved) !== 1) throw new Error("LEGACY_TARGET_NOT_EMPTY");
    return applyLegacyMigration(repository, plan, credentials);
};

try {
    process.stdout.write(`${JSON.stringify(await run(), null, 4)}\n`);
} catch (error) {
    const diagnostic = /^[A-Z_]+$/.test(error.message) || error.message.startsWith("USAGE:") ? error.message : "MIGRATION_FAILED";
    process.stderr.write(`${diagnostic}\n`);
    process.exitCode = 1;
}
