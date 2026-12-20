import { BLACKJACK_TARGET, GAME_DEFAULTS } from "../../shared/settings.js";
import { record } from "../repositories/multiplayer.js";
import { demand } from "../services/roomAuth.js";

const metadata = async (repository, actor) => {
    const profile = record(actor.before, actor.fields.profile);
    const stats = record(await repository.read([actor.fields.statistics]), actor.fields.statistics);
    const generation = stats.historyGeneration ?? 0;
    return { stats, profile, generation, live: (stats.historyCount ?? 0) - (stats.historyBase ?? 0), legacy: generation === 0 ? profile.legacyHistoryCount ?? 0 : 0 };
};

export const memberStatistics = async (repository, actor) => {
    const { stats, generation, live, legacy } = await metadata(repository, actor);
    const wallet = record(actor.before, actor.fields.wallet);
    return { player: { ...stats, ...actor.data.profile, chips: wallet.chips, gold: wallet.gold, peak: wallet.peak },
        historyCount: live + legacy, gameHistoryCount: (stats.gameHistoryCount ?? 0) - (stats.gameHistoryBase ?? 0), historyGeneration: generation };
};

export const readCompletedGames = async (repository, actor, offset) => {
    demand(Number.isSafeInteger(offset) && offset >= 0, "INVALID_BODY", "전적 범위를 확인해 주세요.", 400);
    const { stats } = await metadata(repository, actor);
    const count = stats.gameHistoryCount ?? 0;
    const visible = count - (stats.gameHistoryBase ?? 0);
    const length = Math.max(0, Math.min(10, visible - offset));
    if (!length) return { games: [], next: null };
    const keys = Array.from({ length }, (_, index) => `completed-game:${actor.id}:${count - offset - index - 1}`);
    const pointers = await repository.read(keys);
    const references = keys.map((key) => record(pointers, key));
    demand(references.every((key) => typeof key === "string" && key.startsWith("game-summary:")),
        "HISTORY_UNAVAILABLE", "게임 전적을 불러올 수 없습니다.", 503);
    const stored = await repository.read(references);
    const games = references.map((key) => {
        const game = record(stored, key);
        demand(game && Object.hasOwn(game.participants, actor.id), "HISTORY_UNAVAILABLE", "게임 전적을 불러올 수 없습니다.", 503);
        return { id: game.id, startedAt: game.startedAt, endedAt: game.endedAt, reason: game.reason, mode: game.mode, completedRounds: game.completedRounds,
            participants: Object.entries(game.participants).map(([id, player]) => ({ name: player.name, isMe: id === actor.id,
                bankrupt: game.bankruptcy.includes(id), stats: game.score[id] ?? {} })) };
    });
    return { games, next: offset + length < visible ? offset + length : null };
};

const oldHistory = async (repository, profile, offset, length) => {
    if (!length) return [];
    const indexes = Array.from({ length }, (_, index) => `history:legacy:${profile.id}:${offset + index}`);
    const participants = Array.from({ length }, (_, index) => `legacy-participants:${profile.id}:${offset + index}`);
    const references = await repository.read([...indexes, ...participants]);
    const archive = indexes.map((field) => record(references, field));
    demand(archive.every((field) => typeof field === "string" && field.startsWith("migration:legacy:source:history:")),
        "HISTORY_UNAVAILABLE", "전적을 불러올 수 없습니다.", 503);
    const snapshot = await repository.read(archive);
    return archive.map((field, index) => {
        const row = JSON.parse(record(snapshot, field) ?? "null");
        demand(row?.playerId === profile.legacyId && profile.legacyId, "HISTORY_UNAVAILABLE", "전적을 불러올 수 없습니다.", 503);
        return { ...row, rulesVersion: row.rulesVersion ?? 1, targetScore: row.targetScore ?? BLACKJACK_TARGET,
            participantNames: record(references, participants[index]),
            negativeCardCounts: { ...GAME_DEFAULTS.negativeCardCounts, ...row.negativeCardCounts } };
    });
};

export const readMemberHistory = async (repository, actor, offset) => {
    demand(Number.isSafeInteger(offset) && offset >= 0, "INVALID_BODY", "전적 범위를 확인해 주세요.", 400);
    const { profile, stats, generation, live, legacy } = await metadata(repository, actor);
    const length = Math.max(0, Math.min(20, live + legacy - offset));
    const latest = Math.min(length, Math.max(0, live - offset));
    const keys = Array.from({ length: latest }, (_, index) => `history:${actor.id}:${stats.historyCount - 1 - offset - index}`);
    const current = keys.length ? await repository.read(keys) : new Map();
    const rows = keys.map((key) => {
        const row = record(current, key);
        demand(row?.id === actor.id, "HISTORY_UNAVAILABLE", "전적을 불러올 수 없습니다.", 503);
        return { ...row, playerId: actor.id, totalBet: row.bet, additionalBet: row.bet - row.initialBet, goldEarned: row.gold, cardStyles: row.style,
            hands: [{ cards: row.cards, score: row.score, result: row.result, bet: row.bet, paid: row.paid, luckyBonus: row.luckyBonus, insuranceRefund: row.insurance,
                settlement: { returnedPrincipal: row.principal, winningProfit: row.baseProfit + row.naturalBonus + row.luckyBonus, fee: row.fee } }] };
    });
    rows.push(...await oldHistory(repository, profile, Math.max(0, offset - live), length - latest));
    return { historyGeneration: generation, rows, next: offset + length < live + legacy ? offset + length : null };
};
