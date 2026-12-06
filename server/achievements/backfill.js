import { IDS } from "../game/betting.js";
import { add, breakStreaks, emptyMetrics, mergeMetrics, recordGroupRound, recordResult, recordShopReceipt } from "./metrics.js";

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

export const metricTotals = (ledger, retroactive) => {
    const totals = emptyMetrics();
    if (retroactive) {
        mergeMetrics(totals, ledger.prior);
        if (ledger.backfill.active) mergeMetrics(totals, withStatistics(ledger.backfill.active, ledger.backfill.statistics));
    }
    return mergeMetrics(totals, ledger.live);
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

const receiptsPage = async (ledger, repository) => {
    const receipts = ledger.backfill.receipts;
    if (receipts.done) return [];
    if (!receipts.pending?.length) {
        const next = await repository.achievementReceiptPage(receipts.cursor, RECEIPT_PAGE_SIZE);
        receipts.pending = next.keys;
        receipts.cursor = next.cursor;
    }
    const keys = [...new Set(receipts.pending.splice(0, RECEIPT_PAGE_SIZE))];
    const old = keys.length ? await repository.uncreditedAchievementReceipts(keys) : [];
    const credited = [];
    for (const { key, id, receipt } of old) {
        if (!IDS.includes(id) || !receipt || receipt.activityVersion === SHOP_ACTIVITY_VERSION || receipt.kind === "achievement") continue;
        recordShopReceipt(ledger.prior.players[id], receipt);
        credited.push(key);
    }
    if (receipts.pending.length === 0 && receipts.cursor === "0") {
        receipts.done = true;
        delete receipts.pending;
    }
    return credited;
};

export const advanceBackfill = async (ledger, repository) => {
    const [, credited] = await Promise.all([historyPage(ledger, repository), receiptsPage(ledger, repository)]);
    ledger.revision++;
    return credited;
};
