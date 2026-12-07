import { IDS, opponentOf } from "../game/betting.js";
import { accrueChips, chipCreditLimit, creditChips } from "../services/economy.js";
import { authenticate, demand, RoomError } from "../services/roomAuth.js";
import { walletFor } from "../services/shop.js";
import { advanceBackfill, historyComplete, metricTotals } from "./backfill.js";
import { add, addCurrentMetrics, ensureAchievements, recordWallet } from "./metrics.js";

const matches = (value, operator, target) => value !== null &&
    (operator === "GTE" ? value >= target : operator === "LTE" ? value <= target : value === target);
const readMetric = (metrics, metric) => Object.hasOwn(metrics, metric) ? metrics[metric] : null;
const inRange = (value) => Math.max(-Number.MAX_SAFE_INTEGER, Math.min(Number.MAX_SAFE_INTEGER, value));
const instanceFor = (ledger, definition, id) => definition.scope === "PERSONAL" ? ledger.personal[id] : ledger.cooperative.progress;
const claimsFor = (ledger, id) => ledger.claims?.[id];

const progressPercent = (value, target, operator, achieved) => {
    if (achieved) return 100;
    if (value === null) return 0;
    const ratio = operator === "GTE" && target > 0 ? value / target
        : 1 - Math.abs(value - target) / Math.max(1, Math.abs(value), Math.abs(target));
    return Math.max(0, Math.min(99, Math.floor(ratio * 100)));
};

export const evaluateCondition = (definition, facts, playerId) => {
    const { metric, operator, target, source } = definition.condition;
    if (definition.evaluate) {
        const result = definition.evaluate(playerId ? { players: { [playerId]: facts.players[playerId] }, playerId } : facts);
        if (!result || (result.value !== null && !Number.isSafeInteger(result.value)) || typeof result.achieved !== "boolean") {
            throw new TypeError("INVALID_ACHIEVEMENT_PROGRESS");
        }
        const contributions = Object.fromEntries(IDS.filter((id) => Number.isSafeInteger(result.contributions?.[id]))
            .map((id) => [id, result.contributions[id]]));
        return { value: result.value, achieved: result.achieved, contributions };
    }
    const read = (metrics) => readMetric(metrics, metric) ?? (operator === "GTE" && target > 0 ? 0 : null);
    if (source === "SELF" || source === "GROUP") {
        const value = read(source === "SELF" ? facts.players[playerId] : facts.group);
        return { value, achieved: matches(value, operator, target) };
    }
    const contributions = Object.fromEntries(IDS.map((id) => [id, read(facts.players[id])]));
    const values = Object.values(contributions);
    if (source === "SUM") {
        const value = values.every((value) => value === null) ? null : inRange(values.reduce((sum, value) => sum + (value ?? 0), 0));
        return { value, achieved: matches(value, operator, target), contributions };
    }
    const value = values.includes(null) ? null : values.reduce((a, b) =>
        operator === "GTE" ? Math.min(a, b) : operator === "LTE" ? Math.max(a, b) : Math.abs(a - target) >= Math.abs(b - target) ? a : b);
    return { value, achieved: values.every((part) => matches(part, operator, target)), contributions };
};

const getFacts = (state, { gold, inventories }, retroactive) => {
    const totals = metricTotals(state.achievements, retroactive);
    const players = Object.fromEntries(IDS.map((id) => {
        const metrics = addCurrentMetrics(totals.players[id], state.players[id], gold[id], inventories[id]);
        for (const kind of ["win", "loss"]) {
            metrics[`streak.${kind}.current`] = totals.streaks[id]?.[kind].last ?? 0;
            metrics[`streak.${kind}.max`] = totals.streaks[id]?.[kind].max ?? 0;
        }
        return [id, Object.freeze(metrics)];
    }));
    return { players: Object.freeze(players), group: Object.freeze(totals.group) };
};

const evaluate = (state, assets, now, definitions, { live = false, only, domains, announce } = {}) => {
    const ledger = state.achievements;
    const evidence = new Map();
    const filled = historyComplete(ledger);
    for (const definition of definitions) {
        const { id, condition, retroactive, scope, version } = definition;
        if (domains && !definition.domains.some((domain) => domains.includes(domain))) continue;
        if (!evidence.has(retroactive)) evidence.set(retroactive, getFacts(state, assets, retroactive));
        const ids = scope === "PERSONAL" ? only ? [only] : IDS : [undefined];
        for (const playerId of ids) {
            const records = instanceFor(ledger, definition, playerId);
            const previous = records[id];
            if (previous?.confirmedAt != null) continue;
            const ready = !retroactive || filled;
            let progress;
            try {
                progress = evaluateCondition(definition, evidence.get(retroactive), playerId);
            } catch {
                continue;
            }
            // A positive threshold proved by settled facts can be claimed while older pages are still loading.
            const complete = progress.achieved && (ready || condition.operator === "GTE" && condition.target > 0);
            const occurred = complete && live && filled && previous?.version === version && previous.ready;
            const next = { version, value: progress.value, target: condition.target, ready,
                percent: progressPercent(progress.value, condition.target, condition.operator, complete),
                ...(progress.contributions && { contributions: progress.contributions }),
                ...(complete && { confirmedAt: now, completedAt: occurred ? now : null }) };
            if (occurred && definition.domains.includes("game")) announce?.push({ id, name: definition.name, ...(playerId && { playerId }) });
            if (JSON.stringify(next) !== JSON.stringify(previous)) records[id] = next;
        }
    }
};

const definitionView = (ledger, definition, id, names) => {
    const { id: key, scope, category, name, description, icon, reward, condition } = definition;
    const record = instanceFor(ledger, definition, id)[key];
    const claim = claimsFor(ledger, id)?.[key];
    const completed = record?.confirmedAt != null || Boolean(claim);
    const previousCompletion = completed && record?.version !== definition.version;
    const target = condition.target;
    const contributions = record?.contributions;
    const other = opponentOf(id);
    return { id: key, scope, category, name, description, icon, source: condition.source, reward: claim ? { type: "CHIPS", amount: claim.chips } : reward,
        value: previousCompletion ? target : record?.value ?? null, target, percent: completed ? 100 : record?.percent ?? 0,
        status: claim ? "CLAIMED" : completed ? "COMPLETED" : "IN_PROGRESS",
        ...(record?.confirmedAt != null && { completedAt: record.completedAt, confirmedAt: record.confirmedAt }),
        ...(claim && { claimedAt: claim.time }),
        ...(scope === "COOPERATIVE" && { groupId: ledger.cooperative.id,
            members: IDS.map((member) => ({ id: member, name: names[member],
                value: previousCompletion && contributions?.[member] != null ? Math.min(target, contributions[member]) : contributions?.[member] ?? null })),
            partnerClaimed: Boolean(claimsFor(ledger, other)?.[key]) }) };
};

const listView = (ledger, id, names, definitions) => {
    const items = definitions.map((entry) => definitionView(ledger, entry, id, names));
    const total = items.length;
    const claims = items.filter(({ status }) => status === "CLAIMED").length;
    const available = items.filter(({ status }) => status === "COMPLETED");
    const unclaimed = available.length;
    const unclaimedChips = available.reduce((sum, item) => sum + item.reward.amount, 0);
    return { items, summary: { total, completed: unclaimed + claims, claimed: claims, unclaimed, unclaimedChips, percent: total ? Math.round((unclaimed + claims) * 100 / total) : 0 },
        backfillPending: !historyComplete(ledger) };
};

const validRequest = (body, all) => body && typeof body === "object" && (all || typeof body.id === "string") &&
    typeof body.requestId === "string" && /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i.test(body.requestId) &&
    Object.keys(body).every((key) => (!all && key === "id") || key === "requestId");

export const createAchievements = ({ repository, names, definitions, clock, randomChipAmount }) => {
    const active = definitions.filter(({ enabled }) => enabled);
    const catalog = new Map(active.map((definition) => [definition.id, definition]));
    const transact = async (actor, body) => {
        const all = body && !Object.hasOwn(body, "id");
        const lookup = body && { id: actor?.id, requestId: body.requestId.toLowerCase() };
        for (let attempt = 0; attempt < 12; attempt++) {
            const assets = await repository.readSnapshot(lookup);
            const state = JSON.parse(assets.before ?? "null");
            const id = authenticate(state, actor);
            const now = clock();
            const opened = !state.achievements;
            const ledger = ensureAchievements(state, now);
            if (opened) recordWallet(state, assets.gold);
            let transaction;
            let creditedReceipts;
            let receipt = assets.receipt;
            if (!body) {
                if (!historyComplete(ledger)) creditedReceipts = await advanceBackfill(ledger, repository);
                evaluate(state, assets, now, active, { only: id });
            } else if (receipt) {
                demand(all ? receipt.kind === "achievementAll" : receipt.kind === "achievement" && receipt.achievementId === body.id, "TRANSACTION_CONFLICT", "이미 다른 거래에 사용한 요청입니다.");
            } else {
                const definition = all ? null : catalog.get(body.id);
                demand(all || definition, "ACHIEVEMENT_UNAVAILABLE", "현재 받을 수 있는 업적이 아닙니다.", 404);
                if (!all) demand(!claimsFor(ledger, id)?.[body.id], "ACHIEVEMENT_CLAIMED", "이미 보상을 받았습니다.");
                const accrued = accrueChips(state, now, id, randomChipAmount);
                if (accrued) recordWallet(state, assets.gold);
                const candidates = all ? active : [definition];
                evaluate(state, assets, now, candidates, { only: id });
                const eligible = candidates.filter((entry) => instanceFor(ledger, entry, id)[entry.id]?.confirmedAt != null && !claimsFor(ledger, id)?.[entry.id]);
                if (!all && !eligible.length) {
                    demand(!definition.retroactive || historyComplete(ledger), "ACHIEVEMENT_BACKFILL_PENDING", "이전 플레이 기록을 반영하는 중입니다.");
                    throw new RoomError("ACHIEVEMENT_IN_PROGRESS", "업적 조건을 충족하면 보상을 받을 수 있습니다.");
                }
                const chips = eligible.reduce((sum, entry) => sum + entry.reward.amount, 0);
                const player = state.players[id];
                demand(Number.isSafeInteger(chips) && chips <= chipCreditLimit(state.game) - player.chips, "CHIP_OVERFLOW", "지급할 칩이 안전하게 처리할 수 있는 범위를 초과합니다.", 400);
                if (eligible.length) {
                    creditChips(player, chips);
                    add(ledger.live.players[id], "wallet.achievementClaims", eligible.length);
                    add(ledger.live.players[id], "wallet.achievementChips", chips);
                }
                const claims = (ledger.claims ??= {});
                const personal = (claims[id] ??= {});
                const awards = eligible.map(({ id: key, version, reward }) => {
                    personal[key] = { chips: reward.amount, time: now, requestId: lookup.requestId };
                    return { achievementId: key, version, chips: reward.amount };
                });
                receipt = { ...(all ? { kind: "achievementAll", awards } : { kind: "achievement", ...awards[0] }),
                    chips, balance: player.chips, time: now, requestId: lookup.requestId };
                transaction = { id, receipt };
                recordWallet(state, assets.gold);
                evaluate(state, assets, now, active, { live: true, domains: ["wallet"] });
            }
            if (transaction || JSON.stringify(state) !== assets.before) {
                state.revision = (state.revision ?? 0) + 1;
                if (!await repository.commit(assets.before, JSON.stringify(state), [], null, { transaction, creditedReceipts })) continue;
            }
            const listing = listView(ledger, id, names, active);
            return body ? { ...listing, receipt, wallet: walletFor(state, id, names[id], assets, now) } : listing;
        }
        throw new RoomError("RETRY", "요청이 많습니다. 잠시 후 다시 시도해 주세요.", 503);
    };
    return {
        list: (actor) => transact(actor),
        claim: (actor, body, all = false) => {
            demand(validRequest(body, all), "INVALID_BODY", "업적 보상 요청을 확인해 주세요.", 400);
            return transact(actor, body);
        },
        observe: (state, assets, now, domains, broadcast = false) => {
            const announce = broadcast ? [] : undefined;
            if (active.length) evaluate(state, assets, now, active, { live: true, domains, announce });
            return announce;
        },
        unclaimed: (state, id) => active.reduce((count, entry) => count + Number(
            instanceFor(state.achievements, entry, id)[entry.id]?.confirmedAt != null && !claimsFor(state.achievements, id)?.[entry.id]), 0),
        notices: (state, id, now) => active.flatMap((definition) => {
            const record = instanceFor(state.achievements, definition, id)[definition.id];
            return record?.completedAt != null && record.completedAt >= (state.seats[id]?.joinedAt ?? 0) &&
                now - record.completedAt < 30_000 && !claimsFor(state.achievements, id)?.[definition.id]
                ? [{ id: definition.id, name: definition.name }] : [];
        })
    };
};
