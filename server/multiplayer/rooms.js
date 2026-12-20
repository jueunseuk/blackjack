import { createHash, randomInt, randomUUID } from "node:crypto";

import { CODE_ALPHABET, formatRoomCode, isMultiplayerId, MAX_PLAYERS, MAX_ROUNDS, MIN_PLAYERS, MODE_LABELS, normalizeRoomCode, RECONNECT_SECONDS } from "../../shared/multiplayer.js";
import { GAME_DEFAULTS, TARGET_SCORE_RANGE } from "../../shared/settings.js";
import { normalizeSettings, validSettings } from "../game/engine.js";
import { record } from "../repositories/multiplayer.js";
import { OFFLINE } from "../services/broadcast.js";
import { demand } from "../services/roomAuth.js";
import { fieldsFor } from "./accounts.js";
import { canWager } from "./actions.js";
import { createMultiplayerGame } from "./round.js";

const attempts = 12;
const pingInterval = 5000;
const versionedCommands = new Set(["settings", "cede", "remove", "start", "close"]);
export const roomKey = (id) => `room:${id}`;
export const gameKey = (id) => `game:${id}`;
export const membershipKey = (id) => `membership:${id}`;
const codeKey = (code) => `code:${code}`;
const banKey = (roomId, userId) => `room-ban:${roomId}:${userId}`;
const actionKey = (id, actionId) => `room-action:${id}:${actionId}`;
const hash = (value) => createHash("sha256").update(value).digest("hex");

const settingsFor = (body) => {
    const { maxPlayers = MAX_PLAYERS, mode = "fixed", fixedTarget = null, specialAbilities = true, rules: input = {} } = body;
    const rounds = mode === "fixed" ? body.rounds ?? 5 : null;
    demand(Number.isInteger(maxPlayers) && maxPlayers >= MIN_PLAYERS && maxPlayers <= MAX_PLAYERS && Object.hasOwn(MODE_LABELS, mode) &&
        (rounds === null || Number.isInteger(rounds) && rounds > 0 && rounds <= MAX_ROUNDS) &&
        (fixedTarget === null || Number.isInteger(fixedTarget) && fixedTarget >= TARGET_SCORE_RANGE.min && fixedTarget <= TARGET_SCORE_RANGE.max) &&
        typeof specialAbilities === "boolean" && input && typeof input === "object" && !Array.isArray(input) &&
        Object.keys(input).every((key) => Object.hasOwn(GAME_DEFAULTS, key) && input[key] != null),
        "INVALID_SETTINGS", "정원, 종료 모드 및 게임 설정을 확인해 주세요.", 400);
    const rules = { ...normalizeSettings(input), ...input };
    demand(validSettings(rules), "INVALID_SETTINGS", "덱과 베팅 설정을 확인해 주세요.", 400);
    return { maxPlayers, mode, rounds, fixedTarget, specialAbilities, rules };
};
const roomName = (input) => {
    const value = typeof input === "string" ? input.trim().normalize("NFC") : "";
    demand(/^[\p{L}\p{N} _-]{2,30}$/u.test(value), "INVALID_ROOM_NAME", "방 이름은 한글, 영문, 숫자와 공백 등 2~30자로 입력해 주세요.", 400);
    return value;
};
const checkSession = (before, actor, now) => {
    demand(before.get(actor.fields.session) === actor.session && record(before, actor.fields.session)?.expiresAt > now,
        "UNAUTHORIZED", "다시 로그인해 주세요.", 401);
};
const checkRoom = (room, userId) => {
    demand(room && room.status !== "CLOSED" && Object.hasOwn(room.members, userId), "ROOM_NOT_FOUND", "참가 중인 방을 찾을 수 없습니다.", 404);
};
const checkOpen = (room) => demand(room.status === "OPEN", "GAME_IN_PROGRESS", "게임 진행 중에는 대기실을 변경할 수 없습니다.");
const checkHost = (room, id) => demand(room.hostId === id, "HOST_REQUIRED", "방장만 사용할 수 있습니다.", 403);
const checkAction = (body) => demand(isMultiplayerId(body.actionId), "INVALID_ACTION", "요청 식별자를 확인해 주세요.", 400);
const connected = (member, now) => now < member.seenAt + OFFLINE;
const seat = (actor, now) => ({ name: actor.data.profile.name, joinedAt: now, seenAt: now, ready: false });
const unready = (room) => Object.values(room.members).forEach((member) => { member.ready = false; });

export const roomView = (room, actor, now) => ({
    id: room.id, version: room.version, name: room.name, code: formatRoomCode(room.code), status: room.status,
    hostId: room.hostId, gameId: room.gameId, lastGameId: room.lastGameMembers?.includes(actor.id) ? room.lastGameId : null, settings: room.settings,
    memberId: actor.id,
    members: Object.entries(room.members).map(([id, member]) => ({ id, name: member.name, ready: member.ready, connected: connected(member, now) })),
    canStart: room.status === "OPEN" && room.hostId === actor.id && Object.keys(room.members).length >= MIN_PLAYERS &&
        Object.values(room.members).every((member) => member.ready && connected(member, now))
});

export const createRooms = ({ repository, clock = Date.now, random = randomInt, randomAbility }) => {
    const current = async (actor, expectedId) => {
        const key = membershipKey(actor.id);
        const initial = record(await repository.read([key]), key);
        if (!initial) {
            demand(!expectedId, "ROOM_NOT_FOUND", "참가 중인 방을 찾을 수 없습니다.", 404);
            return null;
        }
        demand(!expectedId || expectedId === initial, "ROOM_NOT_FOUND", "참가 중인 방을 찾을 수 없습니다.", 404);
        const field = roomKey(initial);
        const before = await repository.read([actor.fields.session, key, field]);
        const now = clock();
        checkSession(before, actor, now);
        demand(record(before, key) === initial, "ROOM_NOT_FOUND", "방 참가 상태를 다시 확인해 주세요.", 404);
        const room = record(before, field);
        checkRoom(room, actor.id);
        return roomView(room, actor, now);
    };

    const create = async (actor, body) => {
        checkAction(body);
        const settings = settingsFor(body);
        const name = roomName(body.name);
        const key = membershipKey(actor.id);
        const receipt = actionKey(actor.id, body.actionId);
        const payload = hash(JSON.stringify({ name, settings }));
        for (let attempt = 0; attempt < attempts; attempt++) {
            const id = randomUUID();
            const code = Array.from({ length: 16 }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join("");
            const field = roomKey(id);
            const index = codeKey(code);
            const before = await repository.read([actor.fields.session, key, field, index, receipt]);
            const now = clock();
            checkSession(before, actor, now);
            const saved = record(before, receipt);
            if (saved) {
                demand(saved.command === "create" && saved.payload === payload, "ACTION_CONFLICT", "다른 요청에 사용된 식별자입니다.");
                return current(actor, saved.roomId);
            }
            demand(!record(before, key), "ALREADY_IN_ROOM", "현재 방에서 먼저 나가 주세요.");
            if (before.get(field) !== null || before.get(index) !== null) continue;
            const room = { id, code, name, version: 0, status: "OPEN", createdAt: now, hostId: actor.id, settings, members: { [actor.id]: seat(actor, now) }, gameId: null };
            const updates = new Map([[field, room], [index, { roomId: id, active: true }], [key, id],
                [receipt, { command: "create", payload, roomId: id }]]);
            if (await repository.write(before, updates)) return roomView(room, actor, now);
        }
        return retry();
    };

    const join = async (actor, body) => {
        demand(await repository.limit(`room-join:${actor.id}`) <= 15, "RATE_LIMIT", "입장 요청이 너무 많습니다. 잠시 후 다시 시도해 주세요.", 429);
        const code = normalizeRoomCode(body.code);
        demand(code.length === 16 && [...code].every((character) => CODE_ALPHABET.includes(character)),
            "INVALID_CODE", "방 코드를 확인해 주세요.", 400);
        const index = codeKey(code);
        const roomId = record(await repository.read([index]), index)?.roomId;
        demand(roomId, "ROOM_NOT_FOUND", "입장 가능한 방을 찾을 수 없습니다.", 404);
        const field = roomKey(roomId);
        const key = membershipKey(actor.id);
        const banned = banKey(roomId, actor.id);
        for (let attempt = 0; attempt < attempts; attempt++) {
            const before = await repository.read([actor.fields.session, index, key, field, banned]);
            const now = clock();
            checkSession(before, actor, now);
            const room = record(before, field);
            demand(room && record(before, index)?.active && room.status !== "CLOSED", "ROOM_NOT_FOUND", "입장 가능한 방을 찾을 수 없습니다.", 404);
            const membership = record(before, key);
            if (membership === roomId && Object.hasOwn(room.members, actor.id)) return roomView(room, actor, now);
            demand(!membership, "ALREADY_IN_ROOM", "현재 방에서 먼저 나가 주세요.");
            demand(!record(before, banned), "ROOM_NOT_FOUND", "입장 가능한 방을 찾을 수 없습니다.", 404);
            checkOpen(room);
            demand(Object.keys(room.members).length < room.settings.maxPlayers, "ROOM_FULL", "방 정원이 모두 찼습니다.");
            room.members[actor.id] = seat(actor, now);
            room.version++;
            if (await repository.write(before, new Map([[field, room], [key, roomId]]))) return roomView(room, actor, now);
        }
        return retry();
    };

    const heartbeat = async (actor, id) => {
        demand(isMultiplayerId(id), "INVALID_ROOM_ID", "방 식별자를 확인해 주세요.", 400);
        const field = roomKey(id);
        const key = membershipKey(actor.id);
        for (let attempt = 0; attempt < attempts; attempt++) {
            const before = await repository.read([actor.fields.session, field, key]);
            const now = clock();
            checkSession(before, actor, now);
            const room = record(before, field);
            demand(record(before, key) === id, "ROOM_NOT_FOUND", "참가 중인 방을 찾을 수 없습니다.", 404);
            checkRoom(room, actor.id);
            if (now < room.members[actor.id].seenAt + pingInterval) return roomView(room, actor, now);
            room.members[actor.id].seenAt = now;
            const host = room.members[room.hostId];
            if (host && now >= host.seenAt + OFFLINE + RECONNECT_SECONDS * 1000) {
                room.hostId = Object.keys(room.members).find((id) => connected(room.members[id], now)) ?? room.hostId;
                room.version++;
            }
            if (await repository.write(before, new Map([[field, room]]))) return roomView(room, actor, now);
        }
        return retry();
    };

    const command = async (actor, operation, body) => {
        checkAction(body);
        const id = body.roomId;
        demand(isMultiplayerId(id), "INVALID_ROOM_ID", "방 식별자를 확인해 주세요.", 400);
        const field = roomKey(id);
        const key = membershipKey(actor.id);
        const receipt = actionKey(actor.id, body.actionId);
        const payload = hash(JSON.stringify(body));
        let identity;
        const choices = new Map();
        const abilityChoices = [];
        for (let attempt = 0; attempt < attempts; attempt++) {
            const base = await repository.read([actor.fields.session, key, field, receipt]);
            const now = clock();
            checkSession(base, actor, now);
            const saved = record(base, receipt);
            if (saved) {
                demand(saved.command === operation && saved.payload === payload, "ACTION_CONFLICT", "다른 요청에 사용된 식별자입니다.");
                if (["leave", "close"].includes(operation)) return null;
                return current(actor, id);
            }
            const room = record(base, field);
            demand(record(base, key) === id, "ROOM_NOT_FOUND", "참가 중인 방을 찾을 수 없습니다.", 404);
            checkRoom(room, actor.id);
            checkOpen(room);
            if (versionedCommands.has(operation)) {
                checkHost(room, actor.id);
                demand(room.version === body.expectedVersion, "STALE_ROOM", "대기실이 변경되었습니다. 최신 정보를 확인해 주세요.");
            }
            const ids = Object.keys(room.members);
            const target = body.targetId;
            if (["cede", "remove"].includes(operation)) {
                demand(isMultiplayerId(target) && target !== actor.id && Object.hasOwn(room.members, target),
                    "INVALID_MEMBER", "방 참가자를 확인해 주세요.", 400);
            }
            let extra = new Map();
            const updates = new Map([[receipt, { command: operation, payload, roomId: id }]]);
            if (operation === "ready") {
                demand(typeof body.ready === "boolean", "INVALID_BODY", "준비 상태를 확인해 주세요.", 400);
                room.members[actor.id].ready = body.ready;
                room.members[actor.id].seenAt = now;
            } else if (operation === "settings") {
                const settings = settingsFor(body);
                demand(settings.maxPlayers >= ids.length, "CAPACITY_TOO_SMALL", "현재 참가 인원보다 정원을 줄일 수 없습니다.");
                room.name = roomName(body.name);
                room.settings = settings;
                unready(room);
            } else if (operation === "cede") {
                room.hostId = target;
            } else if (operation === "close" || (operation === "leave" && ids.length === 1)) {
                const index = codeKey(room.code);
                const members = ids.map(membershipKey);
                extra = await repository.read([index, ...members.filter((member) => member !== key)]);
                demand(members.every((member) => record(member === key ? base : extra, member) === id), "STALE_ROOM", "방 참가 상태를 확인해 주세요.");
                for (const member of members) updates.set(member, null);
                updates.set(index, { active: false, roomId: id });
                room.status = "CLOSED";
                room.members = {};
            } else if (operation === "leave" || operation === "remove") {
                const removed = operation === "leave" ? actor.id : target;
                const slot = membershipKey(removed);
                const ban = banKey(id, removed);
                if (operation === "remove") {
                    extra = await repository.read([slot, ban]);
                    demand(record(extra, slot) === id, "STALE_ROOM", "방 참가 상태를 확인해 주세요.");
                    updates.set(ban, true);
                }
                updates.set(slot, null);
                delete room.members[removed];
                if (room.hostId === removed) room.hostId = Object.keys(room.members)[0];
            } else if (operation === "start") {
                demand(ids.length >= MIN_PLAYERS && ids.length <= room.settings.maxPlayers &&
                    Object.values(room.members).every((member) => member.ready && connected(member, now)),
                    "ROOM_NOT_READY", "연결된 참가자 두 명 이상이 모두 준비해야 합니다.");
                const keys = ids.map(fieldsFor);
                extra = await repository.read(keys.flatMap(({ wallet, inventory, statistics }) => [wallet, inventory, statistics]));
                demand(keys.every(({ wallet }) => canWager(record(extra, wallet), 0, room.settings.rules.min, room.settings.rules.max)),
                    "INSUFFICIENT_CHIPS", "최소 베팅을 할 수 있는 참가자만 시작할 수 있습니다.");
                let cursor = 0;
                let abilityIndex = 0;
                const preparedGame = createMultiplayerGame(room, Object.fromEntries(ids.map((member, index) => [member, record(extra, keys[index].inventory)])), now, (bound) => {
                    const choice = `${cursor++}:${bound}`;
                    if (!choices.has(choice)) choices.set(choice, random(bound));
                    return choices.get(choice);
                }, randomAbility && ((bound) => {
                    const index = abilityIndex++;
                    return abilityChoices[index] ??= randomAbility(bound);
                }));
                if (identity) {
                    preparedGame.id = identity.game;
                    preparedGame.round.id = identity.round;
                } else {
                    identity = { game: preparedGame.id, round: preparedGame.round.id };
                }
                const gameField = gameKey(preparedGame.id);
                extra = new Map([...extra, ...await repository.read([gameField])]);
                demand(extra.get(gameField) === null, "GAME_CONFLICT", "게임을 다시 시작해 주세요.");
                room.gameId = preparedGame.id;
                room.status = "PLAYING";
                updates.set(gameField, preparedGame);
                for (const { statistics } of keys) {
                    const stats = record(extra, statistics);
                    updates.set(statistics, { ...stats, games: (stats.games ?? 0) + 1 });
                }
            }
            room.version++;
            updates.set(field, room);
            if (await repository.write(new Map([...base, ...extra]), updates)) {
                return ["leave", "close"].includes(operation) ? null : roomView(room, actor, now);
            }
        }
        return retry();
    };

    return { current, create, join, heartbeat, command };
};

const retry = () => demand(false, "RETRY", "요청이 많습니다. 잠시 후 다시 시도해 주세요.", 503);
