import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

import { CODE_ALPHABET, isMultiplayerId, normalizeRoomCode } from "../../shared/multiplayer.js";
import { record } from "../repositories/multiplayer.js";
import { demand } from "../services/roomAuth.js";
import { gameView } from "./games.js";
import { gameKey, roomKey } from "./rooms.js";

export const ROOM_SPECTATOR_COOKIE = "blackjack_room_spectator";
export const ROOM_SPECTATOR_SECONDS = 24 * 60 * 60;
const hash = (value) => createHash("sha256").update(value).digest("hex");

export const createRoomSpectator = ({ repository, secret, clock = Date.now }) => {
    demand(typeof secret === "string" && Buffer.byteLength(secret) >= 32, "CONFIG", "관전 설정을 확인해 주세요.", 503);
    const sign = (message) => createHmac("sha256", secret).update(`room-spectator:${message}`).digest("base64url");
    const authorize = (token) => {
        const parts = typeof token === "string" ? token.split(".") : [];
        const [id, expiry, nonce, signature] = parts;
        const expires = Number(expiry);
        demand(parts.length === 4 && isMultiplayerId(id) && Number.isSafeInteger(expires) && expires > clock() && /^[A-Za-z0-9_-]{24}$/.test(nonce) &&
            /^[A-Za-z0-9_-]{43}$/.test(signature) && timingSafeEqual(Buffer.from(signature), Buffer.from(sign(parts.slice(0, -1).join(".")))),
            "SPECTATOR_UNAUTHORIZED", "관전하려는 방 코드를 입력해 주세요.", 401);
        return id;
    };
    const join = async (body, source) => {
        demand(await repository.limit(`room-spectate:${hash(source)}`) <= 15, "RATE_LIMIT", "관전 요청이 너무 많습니다. 잠시 후 다시 시도해 주세요.", 429);
        const code = normalizeRoomCode(body.code);
        demand(code.length === 16 && [...code].every((character) => CODE_ALPHABET.includes(character)), "INVALID_CODE", "방 코드를 확인해 주세요.", 400);
        const key = `code:${code}`;
        const scope = record(await repository.read([key]), key);
        demand(scope?.active, "ROOM_NOT_FOUND", "관전 가능한 방을 찾을 수 없습니다.", 404);
        const field = roomKey(scope.roomId);
        const room = record(await repository.read([field]), field);
        demand(room && room.status !== "CLOSED", "ROOM_NOT_FOUND", "관전 가능한 방을 찾을 수 없습니다.", 404);
        const payload = `${room.id}.${clock() + ROOM_SPECTATOR_SECONDS * 1000}.${randomBytes(18).toString("base64url")}`;
        return `${payload}.${sign(payload)}`;
    };

    const read = async (token, requestedRoom, requestedGame, cursor, revision) => {
        const id = authorize(token);
        demand(!requestedRoom || requestedRoom === id, "SPECTATOR_SCOPE", "관전 권한이 없는 방입니다.", 403);
        const field = roomKey(id);
        for (let attempt = 0; attempt < 4; attempt++) {
            const before = record(await repository.read([field]), field);
            demand(before && before.status !== "CLOSED", "SPECTATOR_ROOM_CLOSED", "방이 종료되었습니다.", 410);
            const gameId = before.gameId ?? before.lastGameId;
            demand(!requestedGame || gameId === requestedGame, "SPECTATOR_SCOPE", "관전 권한이 없는 게임입니다.", 403);
            if (!gameId) return { roomName: before.name, revisions: String(before.version), members: Object.values(before.members).map(({ name }) => ({ name })),
                game: null, cursor: null, events: [], reset: true };
            const gameField = gameKey(gameId);
            const records = await repository.read([field, gameField]);
            const room = record(records, field);
            if ((room?.gameId ?? room?.lastGameId) !== gameId || room.status === "CLOSED") continue;
            const game = record(records, gameField);
            demand(game?.roomId === id, "SPECTATOR_ROOM_CLOSED", "현재 게임을 찾을 수 없습니다.", 410);
            const { round, participants } = game;
            const [cursorGame, cursorRound, sequence] = typeof cursor === "string" ? cursor.split(".") : [];
            const from = Number(sequence);
            const head = round.events?.at(-1)?.sequence ?? 0;
            const reset = cursorGame !== gameId || cursorRound !== round.id || !Number.isSafeInteger(from) || from > head || from < (round.events?.[0]?.sequence ?? 1) - 1;
            const nextCursor = `${gameId}.${round.id}.${head}`;
            const versions = `${room.version}.${gameId}.${game.version}`;
            if (!reset && revision === versions && from === head) return { unchanged: true, cursor: nextCursor, revisions: versions };
            const publicView = gameView(game, null, clock());
            const players = Object.fromEntries(Object.keys(participants).map((key, index) => [key, `seat-${index + 1}`]));
            const identify = (key) => players[key];
            const { events, ...roundView } = publicView.round;
            const result = roundView.result;
            return {
                roomName: room.name, revisions: versions, cursor: nextCursor, reset,
                members: Object.values(room.members).map(({ name }) => ({ name })),
                events: (reset ? events : events.filter((event) => event.sequence > from)).map((event) => ({
                    ...event, playerId: identify(event.playerId), targetPlayerId: identify(event.targetPlayerId),
                    ...(event.chainSwap && { chainSwap: {
                        playerId: identify(event.chainSwap.playerId), targetPlayerIds: event.chainSwap.targetPlayerIds.map(identify),
                        blockedPlayerId: identify(event.chainSwap.blockedPlayerId),
                        moves: event.chainSwap.moves.map(({ fromId, toId, card }) => ({ fromId: identify(fromId), toId: identify(toId), card }))
                    } }),
                    ...(event.awards && { awards: event.awards.map((award) => ({ ...award, playerId: identify(award.playerId) })) }),
                    ...(event.changes && { changes: event.changes.map((change) => ({ ...change, playerId: identify(change.playerId) })) })
                })),
                game: {
                    id: gameId, completedRounds: game.completedRounds, observedAt: publicView.observedAt,
                    ended: game.ended && { ...game.ended, bankruptcy: game.ended.bankruptcy.map(identify) },
                    participants: publicView.participants.map(({ id: key, name }) => ({ id: identify(key), name, stats: game.score?.[key] })),
                    round: { ...roundView, order: roundView.order.map(identify), turn: roundView.turn && { id: identify(roundView.turn.id) },
                        offer: roundView.offer && { ...roundView.offer, playerId: identify(roundView.offer.playerId), accepted: roundView.offer.accepted.map(identify) },
                        players: roundView.players.map((player) => ({ ...player, id: identify(player.id) })),
                        ...(roundView.safeEffects && { safeEffects: roundView.safeEffects.map((effect) => ({
                            ...effect, playerId: identify(effect.playerId), targetId: identify(effect.targetId)
                        })) }),
                        result: result && { ...result, winners: result.winners.map(identify), losers: result.losers.map(identify),
                            folded: result.folded.map(identify), pushes: result.pushes.map(identify),
                            rows: result.rows.map((row) => ({ ...row, id: identify(row.id) })) } }
                }
            };
        }
        demand(false, "RETRY", "관전 상태를 다시 불러와 주세요.", 503);
    };

    return { join, read };
};
