import { createHash, createHmac, randomUUID, timingSafeEqual } from "node:crypto";

import { isChipAmount } from "../../shared/settings.js";
import { ACHIEVEMENT_DEFINITIONS, compileAchievements } from "../achievements/registry.js";
import { createAchievements } from "../achievements/service.js";
import { IDS } from "../game/engine.js";
import { createAccounts, MEMBER_COOKIE, SESSION_SECONDS } from "../multiplayer/accounts.js";
import { createMemberAchievements } from "../multiplayer/achievements.js";
import { createGames } from "../multiplayer/games.js";
import { memberStatistics, readCompletedGames, readMemberHistory } from "../multiplayer/history.js";
import { createRooms } from "../multiplayer/rooms.js";
import { createRoomSpectator, ROOM_SPECTATOR_COOKIE, ROOM_SPECTATOR_SECONDS } from "../multiplayer/spectator.js";
import { createMemberShop, memberReceipt } from "../multiplayer/wallet.js";
import { redisMultiplayer } from "../repositories/multiplayer.js";
import { redisRepository } from "../repositories/redis.js";
import { createBroadcast } from "../services/broadcast.js";
import { createRoom } from "../services/room.js";
import { cosmeticCatalog } from "../services/cosmetics.js";
import { RoomError } from "../services/roomAuth.js";
import { createShop, shopCatalog } from "../services/shop.js";

const WEEK = 7 * 24 * 60 * 60;
const isUuid = (value) => typeof value === "string" && /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i.test(value);
const SHOP = {
    "GET shop/inventory": "inventory", "POST shop/purchase": "purchase", "POST shop/exchange": "exchange", "POST shop/rescue": "rescue",
    "POST shop/animal": "animal", "POST shop/equip": "equip"
};
const COMMANDS = {
    "POST room/ready": "ready", "PATCH room/settings": "settings", "POST room/start": "start", "POST player/refill": "refill",
    "POST game/bet/propose": "propose", "POST game/bet/accept": "accept", "POST game/bet/cancel": "cancel", "POST game/action": "action",
    "POST game/ability/use": "ability", "POST game/ability/choose": "choose", "POST game/ability/reroll": "abilityReroll",
    "POST game/next": "next", "POST game/lobby": "lobby", "POST game/end": "end",
    "POST auth/logout": "leave", "POST room/leave": "leave", "POST game/leave": "leave",
    "PATCH settings/chips": "setChips", "POST settings/reset/statistics": "resetStatistics", "POST settings/reset/all": "resetAll"
};
const hash = (value) => createHash("sha256").update(value).digest();
const equals = (a, b) => timingSafeEqual(hash(a), hash(b));
const signed = (payload, secret) => createHmac("sha256", secret).update(payload).digest("base64url");
const cookieName = "blackjack_session";
const spectatorCookie = "blackjack_spectator";
const spectatorLifetime = 24 * 60 * 60;
const MULTIPLAYER_ROOM_ACTIONS = new Set(["ready", "settings", "cede", "remove", "start", "leave", "close"]);
const cookieValue = (req, name) => req.headers.cookie?.split(";").map((item) => item.trim())
    .find((item) => item.startsWith(name + "="))?.slice(name.length + 1);
const spectatorToken = (expires, id, secret) => `${expires}.${id}.${signed(`spectate:${expires}:${id}`, secret)}`;
const canSpectate = (req, secret, now) => {
    const token = cookieValue(req, spectatorCookie);
    const [timestamp, id] = token?.split(".") ?? [];
    const expires = Number(timestamp);
    return Number.isSafeInteger(expires) && expires > now && isUuid(id) && equals(token, spectatorToken(expires, id, secret));
};

const readSession = (req, secret, now) => {
    const raw = cookieValue(req, cookieName);
    const [payload, signature] = raw?.split(".") ?? [];
    if (!signature || !equals(signature, signed(payload, secret))) return null;
    try {
        const actor = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
        return IDS.includes(actor.id) && now < actor.expires && typeof actor.sid === "string" ? actor : null;
    } catch {
        return null;
    }
};

const cookie = (value, maxAge, secure, name = cookieName) => `${name}=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${secure ? "; Secure" : ""}`;
const badBody = () => new RoomError("INVALID_BODY", "요청 형식을 확인해 주세요.", 400);
const readBody = async (req) => {
    if (req.headers["content-type"]?.split(";")[0] !== "application/json") throw badBody();
    let body = req.body;
    if (body === undefined) {
        const chunks = [];
        let length = 0;
        for await (const chunk of req) {
            const bytes = Buffer.from(chunk);
            length += bytes.length;
            if (length > 4096) throw badBody();
            chunks.push(bytes);
        }
        body = Buffer.concat(chunks).toString("utf8");
    }
    try {
        if (typeof body === "string") body = JSON.parse(body);
        if (!body || typeof body !== "object" || Array.isArray(body) || Buffer.byteLength(JSON.stringify(body)) > 4096) throw badBody();
        return body;
    } catch {
        throw badBody();
    }
};

export const createHandler = ({ env = process.env, repository, multiplayerRepository, clock = Date.now, deckFactory, randomStarter, randomRound, randomMemberRound, randomAbility, randomEffect,
    randomChipAmount, achievementDefinitions = ACHIEVEMENT_DEFINITIONS } = {}) => {
    const definitions = compileAchievements(achievementDefinitions);
    let storage = repository;
    let achievements;
    let broadcast;
    let accounts;
    let rooms;
    let games;
    let spectators;
    let memberShop;
    let memberAchievements;
    let memberStorage = multiplayerRepository;
    const multiplayer = env.BLACKJACK_MODE !== "legacy";
    const names = { PLAYER_ONE: env.PLAYER_ONE_NAME || "Player 1", PLAYER_TWO: env.PLAYER_TWO_NAME || "Player 2" };
    return async (req, res) => {
        const send = (status, payload) => {
            res.statusCode = status;
            res.setHeader("Cache-Control", "no-store");
            res.setHeader("Content-Type", "application/json; charset=utf-8");
            res.setHeader("X-Content-Type-Options", "nosniff");
            res.end(JSON.stringify(payload));
        };
        try {
            const secure = env.VERCEL === "1" || env.NODE_ENV === "production";
            const origin = env.APP_ORIGIN || `${secure ? "https" : "http"}://${req.headers.host}`;
            const url = new URL(req.url, "http://localhost");
            const path = (url.pathname === "/api/index" ? url.searchParams.get("endpoint") || "" : url.pathname.slice(5)).replace(/^\/+|\/+$/g, "");
            const route = `${req.method} ${path}`;
            if (route === "GET service") return send(200, { success: true, data: { multiplayer } });
            if (route === "GET shop/catalog") return send(200, { success: true, data: { products: shopCatalog() } });
            if (route === "GET shop/cosmetics") return send(200, { success: true, data: { products: cosmeticCatalog() } });
            const maintenance = env.BLACKJACK_MAINTENANCE || "open";
            if (!["open", "drain"].includes(maintenance) || maintenance === "drain" &&
                ["POST room/start", "POST rooms/start", "POST auth/register", "POST game/next"].includes(route)) {
                throw new RoomError("MAINTENANCE", "서비스 전환을 준비 중입니다. 잠시 후 다시 이용해 주세요.", 503);
            }
            if (multiplayer) {
                if (req.method !== "GET" && (req.headers.origin !== origin || req.headers["x-blackjack-request"] !== "1")) {
                    throw new RoomError("ORIGIN", "허용되지 않은 요청입니다.", 403);
                }
                const roomCommand = req.method === "POST" && path.startsWith("rooms/") ? path.slice(6) : null;
                const roomRoute = route === "GET rooms/current" || ["create", "join", "heartbeat"].includes(roomCommand) || MULTIPLAYER_ROOM_ACTIONS.has(roomCommand);
                const gameRoute = ["GET games/current", "POST games/action"].includes(route);
                const spectatorRoute = ["POST spectate/auth", "POST spectate/logout", "GET spectate/state"].includes(route);
                const memberShopRoute = Object.hasOwn(SHOP, route);
                const memberAchievementRoute = ["GET achievements", "POST achievements/claim", "POST achievements/claim-all"].includes(route);
                if (!roomRoute && !gameRoute && !spectatorRoute && !memberShopRoute && !memberAchievementRoute &&
                    !["POST auth/register", "POST auth/login", "GET auth/session", "POST auth/logout", "POST auth/profile", "POST auth/password", "GET statistics", "GET statistics/history", "GET statistics/games",
                        "GET transactions/receipt", "POST settings/reset/statistics"].includes(route)) {
                    throw new RoomError("NOT_FOUND", "API를 찾을 수 없습니다.", 404);
                }
                if (!multiplayerRepository && (!env.UPSTASH_REDIS_REST_URL || !env.UPSTASH_REDIS_REST_TOKEN)) {
                    throw new RoomError("CONFIG", "서버 환경 변수 설정을 확인해 주세요.", 503);
                }
                memberStorage ??= redisMultiplayer(env);
                const source = (env.VERCEL === "1" ? req.headers["x-vercel-forwarded-for"] : null) || req.socket.remoteAddress || "unknown";
                if (spectatorRoute) {
                    if (route === "POST spectate/logout") {
                        res.setHeader("Set-Cookie", cookie("", 0, secure, ROOM_SPECTATOR_COOKIE));
                        return send(200, { success: true, data: {} });
                    }
                    spectators ??= createRoomSpectator({ repository: memberStorage, secret: env.SESSION_SECRET, clock });
                    if (route === "POST spectate/auth") {
                        const issued = await spectators.join(await readBody(req), source);
                        res.setHeader("Set-Cookie", cookie(issued, ROOM_SPECTATOR_SECONDS, secure, ROOM_SPECTATOR_COOKIE));
                        return send(200, { success: true, data: {} });
                    }
                    const data = await spectators.read(cookieValue(req, ROOM_SPECTATOR_COOKIE), url.searchParams.get("roomId"), url.searchParams.get("gameId"),
                        url.searchParams.get("cursor"), url.searchParams.get("revision"));
                    return send(200, { success: true, data });
                }
                accounts ??= createAccounts({ repository: memberStorage, initialChips: Number(env.INITIAL_CHIPS || 1000), clock });
                const token = cookieValue(req, MEMBER_COOKIE);
                if (route === "GET transactions/receipt") {
                    const actor = await accounts.actor(token);
                    return send(200, { success: true, data: await memberReceipt(memberStorage, actor, url.searchParams.get("scope"), url.searchParams.get("requestId")) });
                }
                if (memberAchievementRoute) {
                    memberAchievements ??= createMemberAchievements({ repository: memberStorage, clock });
                    const actor = await accounts.actor(token);
                    const data = req.method === "GET" ? await memberAchievements.list(actor) : await memberAchievements.claim(actor,
                        await readBody(req), route === "POST achievements/claim-all");
                    return send(200, { success: true, data });
                }
                if (memberShopRoute) {
                    memberShop ??= createMemberShop({ repository: memberStorage, clock });
                    const actor = await accounts.actor(token);
                    const kind = SHOP[route];
                    const data = kind === "inventory" ? await memberShop.inventory(actor) : await memberShop.trade(actor, kind, await readBody(req));
                    return send(200, { success: true, data });
                }
                if (gameRoute) {
                    games ??= createGames({ repository: memberStorage, clock, deckFactory, randomAbility });
                    const body = req.method === "POST" ? await readBody(req) : null;
                    if (maintenance === "drain" && body?.action === "next") throw new RoomError("MAINTENANCE", "게임 전환을 준비 중입니다.", 503);
                    const actor = await accounts.actor(token);
                    const data = route === "GET games/current" ? await games.get(actor, url.searchParams.get("roomId"), url.searchParams.get("gameId")) :
                        await games.command(actor, body);
                    return send(200, { success: true, data });
                }
                if (roomRoute) {
                    rooms ??= createRooms({ repository: memberStorage, clock, random: randomMemberRound, randomAbility });
                    const actor = await accounts.actor(token);
                    const body = req.method === "POST" ? await readBody(req) : null;
                    const data = body === null ? await rooms.current(actor, url.searchParams.get("roomId")) :
                        roomCommand === "heartbeat" ? await rooms.heartbeat(actor, body.roomId) :
                        ["create", "join"].includes(roomCommand) ? await rooms[roomCommand](actor, body) : await rooms.command(actor, roomCommand, body);
                    return send(200, { success: true, data });
                }
                if (route === "GET auth/session") return send(200, { success: true, data: (await accounts.actor(token)).data });
                if (route === "POST auth/profile") return send(200, { success: true, data: await accounts.updateProfile(await accounts.actor(token), await readBody(req)) });
                if (route === "POST auth/password") {
                    await accounts.changePassword(await accounts.actor(token, { accrueChips: false }), await readBody(req));
                    res.setHeader("Set-Cookie", cookie("", 0, secure, MEMBER_COOKIE));
                    return send(200, { success: true, data: {} });
                }
                if (route === "POST settings/reset/statistics") {
                    return send(200, { success: true, data: await accounts.resetStatistics(await accounts.actor(token), await readBody(req)) });
                }
                if (route === "GET statistics") return send(200, { success: true, data: await memberStatistics(memberStorage, await accounts.actor(token)) });
                if (route === "GET statistics/games") return send(200, { success: true, data: await readCompletedGames(memberStorage, await accounts.actor(token),
                    Number(url.searchParams.get("offset") ?? 0)) });
                if (route === "GET statistics/history") {
                    const actor = await accounts.actor(token);
                    return send(200, { success: true, data: await readMemberHistory(memberStorage, actor, Number(url.searchParams.get("offset") ?? 0)) });
                }
                if (route === "POST auth/logout") {
                    const data = await accounts.logout(token);
                    res.setHeader("Set-Cookie", cookie("", 0, secure, MEMBER_COOKIE));
                    return send(200, { success: true, data });
                }
                const body = await readBody(req);
                const next = await accounts[route === "POST auth/register" ? "register" : "login"](body, source);
                res.setHeader("Set-Cookie", cookie(next.token, SESSION_SECONDS, secure, MEMBER_COOKIE));
                return send(route === "POST auth/register" ? 201 : 200, { success: true, data: next.data });
            }
            if (route === "GET auth/profiles") {
                if (!storage && env.UPSTASH_REDIS_REST_URL && env.UPSTASH_REDIS_REST_TOKEN) storage = redisRepository(env);
                const gold = await storage?.readGold().catch(() => null);
                return send(200, { success: true, data: IDS.map((id) => ({ id, name: names[id], ...(gold && { gold: gold[id] }) })) });
            }
            if (req.method !== "GET" && (req.headers.origin !== origin || req.headers["x-blackjack-request"] !== "1")) {
                throw new RoomError("ORIGIN", "허용되지 않은 요청입니다.", 403);
            }
            const initialChips = Number(env.INITIAL_CHIPS || 1000);
            const secret = env.SESSION_SECRET;
            if (!env.ROOM_PASSWORD || !secret || Buffer.byteLength(secret) < 32 || !isChipAmount(initialChips) || initialChips < 100) {
                throw new RoomError("CONFIG", "서버 환경 변수 설정을 확인해 주세요.", 503);
            }
            const now = clock();
            const verifyPassword = async (password) => {
                const ip = (env.VERCEL === "1" ? req.headers["x-vercel-forwarded-for"] : null) || req.socket.remoteAddress || "unknown";
                if (await storage.limit(hash(ip).toString("hex")) > 10) throw new RoomError("RATE_LIMIT", "입장 시도가 너무 많습니다. 잠시 후 다시 시도해 주세요.", 429);
                if (typeof password !== "string") throw badBody();
                if (!equals(password, env.ROOM_PASSWORD)) throw new RoomError("BAD_PASSWORD", "입장 암호가 올바르지 않습니다.", 403);
            };
            if (path.startsWith("spectate/")) {
                if (route === "POST spectate/logout") {
                    res.setHeader("Set-Cookie", cookie("", 0, secure, spectatorCookie));
                    return send(200, { success: true, data: {} });
                }
                if (route === "POST spectate/auth") {
                    const { password } = await readBody(req);
                    storage ??= redisRepository(env);
                    await verifyPassword(password);
                    res.setHeader("Set-Cookie", cookie(spectatorToken(now + spectatorLifetime * 1000, randomUUID(), secret), spectatorLifetime, secure, spectatorCookie));
                    return send(200, { success: true, data: {} });
                }
                if (route !== "GET spectate/state") throw new RoomError("NOT_FOUND", "API를 찾을 수 없습니다.", 404);
                if (!canSpectate(req, secret, now)) throw new RoomError("UNAUTHORIZED", "관전 비밀번호를 입력해 주세요.", 401);
                storage ??= redisRepository(env);
                broadcast ??= createBroadcast(storage, names, secret);
                const data = await broadcast.read(url.searchParams.get("cursor"), now);
                return send(200, { success: true, data });
            }
            const actor = readSession(req, secret, now);
            if (!actor && route !== "POST auth/join") throw new RoomError("UNAUTHORIZED", "다시 입장해 주세요.", 401);
            storage ??= redisRepository(env);
            let resetAuthorization;
            const authorizeReset = (id, password) => resetAuthorization ??= (async () => {
                if (await storage.limit(hash(`reset:${id}`).toString("hex")) > 10) throw new RoomError("RATE_LIMIT", "암호 확인 시도가 너무 많습니다. 잠시 후 다시 시도해 주세요.", 429);
                if (!equals(password, env.ROOM_PASSWORD)) throw new RoomError("BAD_PASSWORD", "입장 암호가 올바르지 않습니다.", 403);
            })();
            achievements ??= createAchievements({ repository: storage, names, clock, definitions, randomChipAmount });
            broadcast ??= createBroadcast(storage, names, secret);
            const room = createRoom({ repository: storage, names, initialChips, clock, deckFactory, randomStarter, randomRound, randomAbility, randomEffect,
                randomChipAmount, authorizeReset, achievements, broadcast });
            let data;
            if (route === "POST auth/join") {
                const body = await readBody(req);
                await verifyPassword(body.password);
                if (!IDS.includes(body.playerId)) throw badBody();
                const next = { id: body.playerId, sid: actor?.id === body.playerId ? actor.sid : randomUUID(), expires: clock() + WEEK * 1000 };
                data = await room.join(next);
                const payload = Buffer.from(JSON.stringify(next)).toString("base64url");
                res.setHeader("Set-Cookie", cookie(`${payload}.${signed(payload, secret)}`, WEEK, secure));
            } else if (["GET room", "GET game/state", "GET auth/session", "GET statistics"].includes(route)) {
                data = await room.read(actor);
                if ((route === "GET room" || route === "GET game/state") && url.searchParams.get("revision") === String(data.revision) && url.searchParams.get("presence") === data.players.map((player) => Number(player.connected)).join("")) {
                    data = { unchanged: true, version: data.version, revision: data.revision };
                }
            } else if (route === "POST room/heartbeat") {
                data = await room.read(actor, true);
            } else if (route === "GET settings") {
                data = await room.settings(actor);
            } else if (route === "GET achievements") {
                data = await achievements.list(actor);
            } else if (route === "POST achievements/claim" || route === "POST achievements/claim-all") {
                data = await achievements.claim(actor, await readBody(req), route === "POST achievements/claim-all");
            } else if (Object.hasOwn(SHOP, route)) {
                const shop = createShop({ repository: storage, names, clock, randomChipAmount, achievements });
                data = await shop[SHOP[route]](actor, req.method === "POST" ? await readBody(req) : undefined);
            } else if (route === "GET statistics/history") {
                const offset = Number(url.searchParams.get("offset") ?? 0);
                if (!Number.isSafeInteger(offset) || offset < 0) throw badBody();
                data = await room.history(actor, offset);
            } else if (Object.hasOwn(COMMANDS, route)) {
                const body = await readBody(req);
                const command = COMMANDS[route];
                if (typeof body.requestId !== "string" || !/^[\da-f-]{36}$/i.test(body.requestId) || !Number.isSafeInteger(body.expectedVersion) || body.expectedVersion < 0 || !(body.roundId === null || typeof body.roundId === "string")) throw badBody();
                if (["end", "ability", "choose", "abilityReroll"].includes(command) && (!isUuid(body.gameId) || !isUuid(body.roundId))) throw badBody();
                if (command === "abilityReroll" && (!isUuid(body.requestId) ||
                    Object.keys(body).some((field) => !["requestId", "expectedVersion", "roundId", "gameId"].includes(field)))) throw badBody();
                const cardList = (length) => Array.isArray(body.cardIds) && body.cardIds.length === length && body.cardIds.every(isUuid);
                if (command === "ability") {
                    const normal = isUuid(body.abilityId) && body.specialId === undefined;
                    const special = body.abilityId === undefined && typeof body.specialId === "string";
                    if ((!normal && !special) || [body.cardId, body.otherCardId].some((value) => value !== undefined && !isUuid(value)) ||
                        (body.cardIds !== undefined && (!cardList(2) || body.specialId !== "fusion"))) throw badBody();
                }
                if (command === "choose" && !(body.cardIds === undefined ? isUuid(body.cardId) : body.cardId === undefined && cardList(3))) throw badBody();
                data = await room.command(actor, command, body);
                if (command === "leave") res.setHeader("Set-Cookie", cookie("", 0, secure));
            } else {
                throw new RoomError("NOT_FOUND", "API를 찾을 수 없습니다.", 404);
            }
            return send(200, { success: true, data });
        } catch (error) {
            if (error instanceof RoomError) return send(error.status, { success: false, error: { code: error.code, message: error.message } });
            return send(503, { success: false, error: { code: "SERVICE_UNAVAILABLE", message: "게임 상태를 불러오거나 저장할 수 없습니다. 잠시 후 다시 시도해 주세요." } });
        }
    };
};
