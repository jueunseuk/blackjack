import { recordRoundMetrics, settledFacts } from "../achievements/roundMetrics.js";
import { ACHIEVEMENT_DEFINITIONS, compileAchievements } from "../achievements/registry.js";
import { evaluateCondition } from "../achievements/service.js";
import { add, addCurrentMetrics, mergeCounts } from "../achievements/metrics.js";
import { isMultiplayerId } from "../../shared/multiplayer.js";
import { DEFAULT_CARD_STYLE, STYLE_SLOTS } from "../../shared/cosmetics.js";
import { creditChips } from "../services/economy.js";
import { demand } from "../services/roomAuth.js";
import { record } from "../repositories/multiplayer.js";
import { memberGameScope } from "./wallet.js";

const personal = ACHIEVEMENT_DEFINITIONS.filter(({ scope }) => scope === "PERSONAL");
const grouped = ACHIEVEMENT_DEFINITIONS.filter(({ scope }) => scope === "COOPERATIVE");
const merged = {
    "play.roundsCompleted": "play.roundsCompleted", "score.targetsReached": "score.targetsReached", "bet.initialConfirmed": "bet.initialConfirmed",
    "bet.roundsWithAdditional": "settled.bet.additionalConfirmed", "ability.initial": "ability.initial", "style.bothFilled": "style.filled",
    "style.bothVariety": "style.variety", "wallet.initialAnimals": "wallet.initialAnimals", "result.drawRounds": "result.pushes",
    "event.rounds": "event.rounds", "event.initial": "event.initial", "normal.wins": "normal.wins"
};
const converted = {
    "score.sameValid": ["sameScore", "다른 참가자와 같은 유효 점수로 종료"],
    "score.bothExact": ["sameTarget", "자신과 다른 참가자가 같은 라운드에서 정확한 목표 점수 달성"],
    "score.bothNatural": ["sameNatural", "자신과 다른 참가자가 같은 라운드에서 Natural 달성"],
    "score.bothOneBelow": ["sameBelow", "자신과 다른 참가자가 같은 라운드에서 목표보다 1점 낮게 종료"],
    "score.bothRecovered": ["sameRecovery", "자신과 다른 참가자가 같은 라운드에서 유효 점수로 복구"],
    "ability.bothUsed": ["sameAbility", "자신과 다른 참가자가 같은 라운드에서 랜덤 능력 사용"],
    "special.bothUsed": ["sameSpecial", "자신과 다른 참가자가 같은 라운드에서 스페셜 능력 사용"],
    "ability.bothCombined": ["sameCombined", "자신과 다른 참가자가 같은 라운드에서 랜덤·스페셜 능력 모두 사용"],
    "ability.bothUnused": ["sameUnused", "자신과 다른 참가자가 같은 정상 라운드에서 능력 없이 종료"],
    "style.matches": ["sameStyle", "같은 라운드에서 동일한 문양에 다른 참가자와 같은 동물 장착"],
    "cards.bothSeven": ["sameSeven", "자신과 다른 참가자가 같은 라운드에서 각각 실제 카드 7장 이상 보유"]
};

export const cooperativeMapping = grouped.map((item) => {
    const { metric, target } = item.condition;
    if (Object.hasOwn(converted, metric)) return { old: item.id, next: item.id.replace(/^COOPERATIVE_/, "PERSONAL_TABLE_"), type: "converted", metric };
    const match = personal.find((entry) => entry.condition.metric === merged[metric] && entry.condition.target === target);
    return { old: item.id, next: match?.id ?? null, type: match ? "merged" : "removed", metric };
});

const personalVersions = grouped.flatMap((item, index) => {
    const row = cooperativeMapping[index];
    if (row.type !== "converted") return [];
    const [key, label] = converted[row.metric];
    const target = item.condition.target;
    return [{ ...item, id: row.next, name: item.name.replaceAll("두 사람", "테이블").replaceAll("커플", "테이블"),
        description: `${label}${row.metric === "style.matches" ? ` · ${target}개 문양` : target > 1 ? ` ${target}회` : ""}`,
        scope: "PERSONAL", evaluate: undefined, condition: { metric: `table.${key}`, source: "SELF", operator: "GTE", target } }];
});
const perfectNames = ["완벽한 호흡", "완벽한 삼중주", "완벽한 사중주", "완벽한 오중주", "완벽한 합주", "완벽한 조화", "완벽한 순간"];
const perfect = perfectNames.map((name, index) => ({
    id: `PERSONAL_TABLE_PERFECT_${index + 2}`, name, description: `같은 라운드에서 나와 다른 ${index + 1}명이 퍼펙트 핸드 달성`,
    scope: "PERSONAL", category: "SCORE", condition: { metric: "table.perfectPlayers", target: index + 2 },
    reward: { type: "CHIPS", amount: [20, 25, 30, 35, 40, 45, 50][index] }, order: personal.length + grouped.length + index, version: 1
}));
const definitions = compileAchievements([...personal, ...personalVersions, ...perfect]).filter((definition) => definition.enabled);
const publicRoundCategories = new Set(["PLAY", "RESULT", "STREAK", "SCORE", "BETTING", "CARDS", "NEGATIVE", "ABILITY", "SPECIAL_ABILITY", "EVENT"]);

const factsFor = (row) => {
    const facts = settledFacts(row, row.activity);
    return { ...facts, perfect: facts.target !== 21 && facts.natural && facts.exact && !facts.folded };
};

const tableMetrics = (metrics, own, other, styles) => {
    const active = !own.folded;
    const touched = other.filter((person) => !person.folded);
    const joint = [
        ["sameAbility", own.ability, other.some((person) => person.ability)],
        ["sameSpecial", own.special, other.some((person) => person.special)],
        ["sameCombined", own.ability && own.special, other.some((person) => person.ability && person.special)],
        ["sameUnused", active && own.knownAbilities && !own.ability && !own.special,
            touched.some((person) => person.knownAbilities && !person.ability && !person.special)],
        ["sameScore", active && own.valid.length, touched.some((person) => person.valid.some((score) => own.valid.includes(score)))],
        ["sameTarget", active && own.exact, touched.some((person) => person.exact)],
        ["sameNatural", active && own.natural, touched.some((person) => person.natural)],
        ["sameBelow", active && own.below, touched.some((person) => person.below)],
        ["sameRecovery", active && own.recovered, touched.some((person) => person.recovered)],
        ["sameSeven", active && own.cards.some((facts) => facts.size >= 7), touched.some((person) => person.cards.some((facts) => facts.size >= 7))]
    ];
    for (const [key, qualifies, shared] of joint) if (qualifies && shared) add(metrics, `table.${key}`);
    if (own.perfect) metrics["table.perfectPlayers"] = Math.max(metrics["table.perfectPlayers"] ?? 0, 1 + touched.filter((person) => person.perfect).length);
    if (styles) {
        const matches = other.reduce((max, player) => Math.max(max, STYLE_SLOTS.filter((slot) =>
            styles[own.id]?.[slot] && styles[own.id][slot] !== DEFAULT_CARD_STYLE && styles[own.id][slot] === styles[player.id]?.[slot]).length), 0);
        metrics["table.sameStyle"] = Math.max(metrics["table.sameStyle"] ?? 0, matches);
    }
};

export const observeTable = (ledgers, rows, styles, walletById, inventories, now) => {
    const facts = rows.map(factsFor);
    const awards = [];
    for (const [index, row] of rows.entries()) {
        const own = facts[index];
        const id = row.playerId;
        const ledger = ledgers[id];
        const metrics = (ledger.metrics ??= {});
        const run = (ledger.run ??= {});
        const hands = row.hands ?? [];
        recordRoundMetrics({ players: { [id]: metrics } }, { [id]: run }, row, row.activity,
            hands.some((hand) => !hand.extraDrawn && hand.cards?.length === 2 && hand.cards.every((card) => card.initial)));
        add(metrics, "play.roundsCompleted");
        add(metrics, "bet.initialConfirmed", Number(row.initialBet > 0));
        add(metrics, "bet.wagered", row.totalBet);
        add(metrics, "result.pushes", Number(own.draw));
        add(metrics, "score.targetsReached", Number(own.exact && !own.folded));
        add(metrics, "wallet.goldEarned", row.goldEarned);
        if (own.event) {
            add(metrics, "event.rounds");
            add(metrics, `event.rounds.${own.event}`);
        }
        const bestOther = Math.max(...facts.filter((fact) => fact.id !== id && !fact.folded).flatMap((fact) => fact.valid));
        if (own.winningScores.includes(bestOther + 1)) add(metrics, "score.onePointWins");
        tableMetrics(metrics, own, facts.filter((fact) => fact.id !== id), styles);
        add(metrics, "wallet.peakChips", walletById[id].chips);
        add(metrics, "wallet.peakGold", walletById[id].gold);
        const previous = new Set(Object.keys(ledger.progress ?? {}));
        for (const item of observeMemberAchievements(ledger, walletById[id], inventories[id], id, now)) {
            if (!previous.has(item.id) && ledger.progress[item.id] && publicRoundCategories.has(item.category)) awards.push({ playerId: id, name: item.name });
        }
    }
    return awards;
};

export const oldTableProgress = (rows, oldId) => {
    const byRound = new Map();
    for (const row of rows) {
        if (!row.roundId || !row.gameId) continue;
        const key = `${row.gameId}:${row.roundId}`;
        const group = byRound.get(key) ?? new Map();
        group.set(row.playerId, row);
        byRound.set(key, group);
    }
    const metrics = {};
    for (const group of byRound.values()) {
        if (group.size !== 2 || !group.has(oldId)) continue;
        const settled = [...group.values()].map(factsFor);
        tableMetrics(metrics, settled.find(({ id }) => id === oldId), settled.filter(({ id }) => id !== oldId));
    }
    return metrics;
};

export const mergedLegacyProgress = (state, id, metrics) => {
    const legacy = state.achievements;
    const progress = { ...legacy?.personal?.[id] };
    const claims = { ...legacy?.claims?.[id] };
    for (const mapping of cooperativeMapping) {
        if (!mapping.next) continue;
        const existing = legacy?.cooperative?.progress?.[mapping.old];
        const claim = legacy?.claims?.[id]?.[mapping.old];
        if (existing?.confirmedAt != null && progress[mapping.next]?.confirmedAt == null) progress[mapping.next] = existing;
        if (claim && !claims[mapping.next]) claims[mapping.next] = claim;
        if (mapping.type === "converted" && Number.isSafeInteger(existing?.value)) {
            const condition = definitions.find(({ id }) => id === mapping.next).condition;
            metrics[condition.metric] = Math.max(metrics[condition.metric] ?? 0, existing.value);
        }
    }
    return { progress, claims };
};

const listItems = (ledger, wallet, inventory, id) => {
    const baseline = { ...ledger.baseline };
    mergeCounts(baseline, ledger.metrics ?? {});
    baseline["normal.winStreak"] = Math.max(baseline["normal.winStreak"] ?? 0, ledger.run?.max ?? 0);
    baseline["normal.recovery"] = Math.max(baseline["normal.recovery"] ?? 0, ledger.run?.recovery ?? 0);
    add(baseline, "wallet.peakChips", wallet.peak ?? wallet.chips);
    add(baseline, "wallet.peakGold", wallet.gold);
    const metrics = addCurrentMetrics(baseline, wallet, wallet.gold, inventory);
    return definitions.map((entry) => {
        const { id: key, name, description, scope, category, icon, reward, condition: { target, source } } = entry;
        const result = evaluateCondition(entry, { players: { [id]: metrics } }, id);
        const claim = ledger.claims?.[entry.id];
        const prior = ledger.progress?.[entry.id];
        const completed = result.achieved || prior?.confirmedAt != null || !!claim;
        const value = Math.max(prior?.value ?? 0, result.value ?? 0);
        return { id: key, name, description, scope, category, icon, reward, source, target, value,
            percent: completed ? 100 : Math.min(99, Math.floor(value / target * 100)),
            status: claim ? "CLAIMED" : completed ? "COMPLETED" : "IN_PROGRESS",
            ...(prior?.confirmedAt != null && { confirmedAt: prior.confirmedAt, completedAt: prior.completedAt }),
            ...(claim && { claimedAt: claim.time, reward: { type: "CHIPS", amount: claim.chips } }) };
    });
};

export const observeMemberAchievements = (ledger, wallet, inventory, id, now) => {
    const items = listItems(ledger, wallet, inventory, id);
    const progress = (ledger.progress ??= {});
    for (const item of items) {
        if (item.status !== "COMPLETED" || progress[item.id]?.confirmedAt != null) continue;
        progress[item.id] = { confirmedAt: now, completedAt: now, value: item.value };
    }
    return items;
};

const listing = (items) => {
    const available = items.filter(({ status }) => status === "COMPLETED");
    const claimed = items.filter(({ status }) => status === "CLAIMED").length;
    const completed = claimed + available.length;
    return { items, summary: { total: items.length, completed, claimed, unclaimed: available.length,
        unclaimedChips: available.reduce((sum, item) => sum + item.reward.amount, 0), percent: Math.round(100 * completed / items.length) }, backfillPending: false };
};

export const createMemberAchievements = ({ repository, clock = Date.now }) => {
    const run = async (actor, body, all) => {
        const { id, fields } = actor;
        demand(!body || isMultiplayerId(body.requestId) && (all || typeof body.id === "string") &&
            Object.keys(body).every((key) => key === "requestId" || !all && key === "id"),
        "INVALID_BODY", "수령 요청을 확인해 주세요.", 400);
        const receiptKey = body ? `achievement-receipt:${id}:${body.requestId}` : null;
        const legacyKey = body ? `legacy-receipt:${id}:shop:${body.requestId}` : null;
        for (let attempt = 0; attempt < 12; attempt++) {
            const before = await repository.read([fields.session, fields.achievements, fields.wallet, fields.inventory, ...(body ? [receiptKey, legacyKey] : [])]);
            const now = clock();
            demand(before.get(fields.session) === actor.session && record(before, fields.session)?.expiresAt > now, "UNAUTHORIZED", "다시 로그인해 주세요.", 401);
            const ledger = record(before, fields.achievements);
            const wallet = record(before, fields.wallet);
            const inventory = record(before, fields.inventory);
            const items = observeMemberAchievements(ledger, wallet, inventory, id, now);
            const receipt = receiptKey && record(before, receiptKey);
            const scope = body ? await memberGameScope(repository, id) : null;
            const requested = all ? "*" : body?.id;
            if (receipt) {
                demand(receipt.requested === requested, "TRANSACTION_CONFLICT", "이미 다른 보상 요청에 사용한 거래입니다.");
                return { ...listing(items), receipt };
            }
            const legacy = legacyKey && record(before, legacyKey);
            if (legacy) {
                const archived = JSON.parse(record(await repository.read([legacy]), legacy) ?? "null");
                const oldId = archived?.achievementId;
                const mapped = cooperativeMapping.find(({ old }) => old === oldId)?.next;
                demand(archived && (all ? archived.kind === "achievementAll" : archived.kind === "achievement" &&
                    (requested === oldId || requested === mapped)), "TRANSACTION_CONFLICT", "이미 다른 거래에 사용한 요청입니다.");
                return { ...listing(items), receipt: archived };
            }
            const updates = new Map();
            if (body) {
                const eligible = items.filter((item) => item.status === "COMPLETED" && (all || item.id === requested));
                demand(all || eligible.length, "ACHIEVEMENT_UNAVAILABLE", "수령할 수 있는 업적 보상이 없습니다.");
                const awards = eligible.map((item) => ({ id: item.id, chips: item.reward.amount }));
                const chips = awards.reduce((sum, award) => sum + award.chips, 0);
                const maxBalance = Number.MAX_SAFE_INTEGER - (scope.game?.settings?.max ?? 0) * 6;
                demand(wallet.chips <= maxBalance - chips, "BALANCE_LIMIT", "칩 보상을 지급할 수 있는 범위를 초과합니다.");
                if (chips) {
                    creditChips(wallet, chips);
                    wallet.revision = (wallet.revision ?? 0) + 1;
                    updates.set(fields.wallet, wallet);
                }
                ledger.claims ??= {};
                for (const award of awards) ledger.claims[award.id] = { chips: award.chips, time: now, requestId: body.requestId };
                updates.set(receiptKey, { kind: "achievement", requestId: body.requestId, requested, awards, chips, time: now, balance: wallet.chips });
            }
            if (JSON.stringify(ledger) !== before.get(fields.achievements)) updates.set(fields.achievements, ledger);
            if (updates.size && !await repository.write(new Map([...(scope?.before ?? []), ...before]), updates)) continue;
            return { ...listing(listItems(ledger, wallet, inventory, id)), ...(body && { receipt: updates.get(receiptKey) }) };
        }
        demand(false, "RETRY", "요청이 많습니다. 잠시 후 다시 시도해 주세요.", 503);
    };
    return { list: (actor) => run(actor), claim: (actor, body, all) => run(actor, body, all) };
};
