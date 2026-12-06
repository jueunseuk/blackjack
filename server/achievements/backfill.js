import { IDS } from "../game/betting.js";
import { appendRun, recordPairMetrics, recordRoundMetrics, runTotals } from "./roundMetrics.js";
import { stylesOf, styleCounts, pairStyles } from "./collectionMetrics.js";
import { add, mergeCounts, recordShopV2, breakStreaks, emptyMetrics, mergeMetrics, recordGroupRound, recordResult, recordShopReceipt } from "./metrics.js";

export const HISTORY_PAGE_SIZE = 40;
export const RECEIPT_PAGE_SIZE = 40;
export const SHOP_ACTIVITY_VERSION = 1;
export const backfillDone = ({ history, receipts }) => Boolean(history.done && receipts.done);

const withStatistics = (active, statistics) => {
    const totals = mergeMetrics(emptyMetrics(), active);
    for (const id of IDS) {
        const metrics = totals.players[id];
        const rows = metrics["play.roundsCompleted"] ?? 0;
        for (const [metric, value] of Object.entries(statistics[id])) {
            if (metric === "bet.net") {
                if ((statistics[id]["play.roundsCompleted"] ?? 0) >= rows || !Object.hasOwn(metrics, metric)) metrics[metric] = value;
            } else metrics[metric] = Math.max(metrics[metric] ?? 0, value);
        }
    }
    return totals;
};

export const historyComplete = (ledger) => backfillDone(ledger.backfill) && ledger.v2.historyDone && ledger.v2.receipts.done;

export const metricTotals = (ledger, retroactive) => {
    const totals = emptyMetrics();
    if (retroactive) {
        mergeMetrics(totals, ledger.prior);
        if (ledger.backfill.active) mergeMetrics(totals, withStatistics(ledger.backfill.active, ledger.backfill.statistics));
    }
    if (retroactive) mergeMetrics(totals, ledger.v2.prior);
    mergeMetrics(totals, ledger.live);
    for (const id of IDS) {
        const metrics = totals.players[id];
        const past = retroactive ? ledger.v2.prior.players[id] : {};
        const runs = runTotals(retroactive && ledger.v2.historyDone ? ledger.v2.priorRuns[id] : {}, ledger.v2.liveRuns[id]);
        metrics["normal.winStreak"] = Math.max(runs.win, retroactive ? ledger.v2.priorRuns[id].max ?? 0 : 0);
        metrics["normal.recovery"] = Math.max(runs.recovery, retroactive ? ledger.v2.priorRuns[id].recovery ?? 0 : 0);
        for (const key of ["cards.hits", "bet.calls", "bet.raises", "bet.additionalConfirmed", "negative.gained"]) {
            const historical = Math.max(past[`settled.${key}`] ?? 0, (past[`cutover.${key}`] ?? 0) + (past[`before.${key}`] ?? 0));
            metrics[`settled.${key}`] = historical + (ledger.live.players[id][`settled.${key}`] ?? 0);
        }
        if (historyComplete(ledger)) {
            for (const [key, folded] of [["wins", "foldWins"], ["losses", "foldLosses"]]) {
                metrics[`normal.${key}`] = Math.max(metrics[`normal.${key}`] ?? 0, (metrics[`result.${key}`] ?? 0) - (metrics[`result.${folded}`] ?? 0));
            }
        }
        metrics["shop.products"] = (metrics["shop.specialPurchases"] ?? 0) + (metrics["shop.animalPurchases"] ?? 0);
    }
    return totals;
};

const historyPage = async (ledger, repository) => {
    const { history, active, statistics } = ledger.backfill;
    if (history.done) return;
    const { generation, index, targetGeneration, targetCount } = history;
    const atCutover = generation === targetGeneration;
    const length = atCutover ? Math.min(HISTORY_PAGE_SIZE, targetCount - index) : HISTORY_PAGE_SIZE;
    const bucket = atCutover ? active : ledger.prior;
    const rows = length ? await repository.achievementHistory(generation, index, length) : [];
    let lastFound = -1;
    for (const [offset, row] of rows.entries()) {
        if (!row) {
            if (history.lastRound && !history.gap) breakStreaks(bucket);
            history.gap = true;
            continue;
        }
        history.gap = false;
        lastFound = offset;
        if (!IDS.includes(row.playerId)) continue;
        const roundId = typeof row.roundId === "string" ? row.roundId : null;
        const gameId = typeof row.gameId === "string" ? row.gameId : null;
        if (!roundId || history.lastRound !== roundId) history.lastPlayers = [];
        if (gameId && history.lastGame !== gameId) {
            history.lastGame = gameId;
            history.gamePlayers = [];
        }
        if (!history.lastPlayers.includes(row.playerId)) {
            recordResult(bucket, row, { legacy: true });
            if (gameId && !history.gamePlayers.includes(row.playerId)) {
                add(bucket.players[row.playerId], "play.gamesPlayed");
                history.gamePlayers.push(row.playerId);
            }
            history.lastPlayers.push(row.playerId);
            if (roundId && history.lastPlayers.length === IDS.length) {
                recordGroupRound(bucket, row);
                if (gameId && history.groupGame !== gameId) {
                    add(bucket.group, "play.gamesPlayed");
                    history.groupGame = gameId;
                }
            }
        }
        history.lastRound = roundId;
    }
    history.index += length;
    if (atCutover && history.index >= targetCount) {
        if (IDS.some((id) => (statistics[id]["play.roundsCompleted"] ?? 0) > (active.players[id]["play.roundsCompleted"] ?? 0))) breakStreaks(active);
        mergeMetrics(ledger.prior, withStatistics(active, statistics));
        ledger.backfill.active = null;
        ledger.backfill.statistics = null;
        history.done = true;
    } else if (!atCutover && lastFound + 1 < length) {
        // Older generations were written with contiguous indexes and have no saved count.
        history.generation++;
        history.index = 0;
        history.lastRound = null;
        history.lastGame = null;
        history.groupGame = null;
        history.gap = false;
        breakStreaks(bucket);
    }
};

const receiptsPage = async (ledger, repository, v2 = false) => {
    const receipts = v2 ? ledger.v2.receipts : ledger.backfill.receipts;
    const prefix = v2 ? "v2:" : "";
    if (receipts.done) return [];
    if (!receipts.pending?.length) {
        const next = await repository.achievementReceiptPage(receipts.cursor, RECEIPT_PAGE_SIZE);
        receipts.pending = next.keys;
        receipts.cursor = next.cursor;
    }
    const keys = [...new Set(receipts.pending.splice(0, RECEIPT_PAGE_SIZE))];
    const old = keys.length ? await repository.uncreditedAchievementReceipts(keys, prefix) : [];
    const credited = [];
    for (const { key, id, receipt } of old) {
        if (!IDS.includes(id) || !receipt || !["purchase", "animal", "exchange", "rescue", "equip"].includes(receipt.kind ?? "purchase")) continue;
        if (v2 ? receipt.metricVersion === 2 : receipt.activityVersion === SHOP_ACTIVITY_VERSION) continue;
        if (v2) recordShopV2(ledger.v2.prior.players[id], receipt);
        else recordShopReceipt(ledger.prior.players[id], receipt);
        credited.push(prefix + key);
    }
    if (receipts.pending.length === 0 && receipts.cursor === "0") {
        receipts.done = true;
        delete receipts.pending;
    }
    return credited;
};

const historyPageV2 = async (ledger, repository) => {
    const cursor = ledger.v2;
    if (cursor.historyDone) return;
    const active = cursor.generation === cursor.targetGeneration;
    const length = active ? Math.min(HISTORY_PAGE_SIZE, cursor.targetCount - cursor.index) : HISTORY_PAGE_SIZE;
    const rows = length ? await repository.achievementHistory(cursor.generation, cursor.index, length) : [];
    const end = active ? length : rows.findLastIndex(Boolean) + 1;
    const gap = () => {
        for (const id of IDS) appendRun(cursor.priorRuns[id], "gap");
        delete cursor.previous;
    };
    const finishPair = () => {
        if (!cursor.previous) return;
        for (const member of IDS) {
            if (!cursor.previous.ids.includes(member)) appendRun(cursor.priorRuns[member], "gap");
        }
    };
    for (let i = 0; i < end; i++) {
        const row = rows[i];
        if (!row || !IDS.includes(row.playerId)) { gap(); continue; }
        const old = cursor.previous;
        const paired = row.roundId && old?.roundId === row.roundId && old.gameId === row.gameId;
        if (paired && old.ids.includes(row.playerId)) continue;
        if (!paired) finishPair();
        const metrics = cursor.prior.players[row.playerId];
        const previousNegative = metrics["settled.negative.gained"] ?? 0;
        const facts = recordRoundMetrics(cursor.prior, cursor.priorRuns, row);
        const first = ledger.backfill.history;
        if (cursor.generation < first.targetGeneration || (cursor.generation === first.targetGeneration && cursor.index + i < first.targetCount)) {
            if (row.additionalBet > 0) add(metrics, "before.bet.additionalConfirmed");
            add(metrics, "before.negative.gained", (metrics["settled.negative.gained"] ?? 0) - previousNegative);
        }
        const styles = row.cardStyles && stylesOf(row.cardStyles);
        if (styles) mergeCounts(metrics, styleCounts(styles));
        if (paired) {
            recordPairMetrics(cursor.prior, old.facts, facts);
            if (styles && old.styles) mergeCounts(cursor.prior.group, pairStyles(styles, old.styles));
            old.ids.push(row.playerId);
        } else cursor.previous = { roundId: row.roundId, gameId: row.gameId, ids: [row.playerId], facts, styles };
    }
    cursor.index += length;
    if (active && cursor.index >= cursor.targetCount) {
        finishPair();
        cursor.historyDone = true;
        delete cursor.previous;
    } else if (!active && end < length) {
        gap();
        cursor.generation++;
        cursor.index = 0;
    }
};

export const advanceBackfill = async (ledger, repository) => {
    const [, credited, , newer] = await Promise.all([historyPage(ledger, repository), receiptsPage(ledger, repository),
        historyPageV2(ledger, repository), receiptsPage(ledger, repository, true)]);
    ledger.revision++;
    return [...credited, ...newer];
};
