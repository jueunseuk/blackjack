import { randomUUID } from "node:crypto";
import { expect, test } from "vitest";

import { fieldsFor, initialAccount } from "../../server/multiplayer/accounts.js";
import { createGames } from "../../server/multiplayer/games.js";
import { createRooms, gameKey } from "../../server/multiplayer/rooms.js";
import { createRoomSpectator } from "../../server/multiplayer/spectator.js";
import { localMultiplayer, testRedisPort } from "../fixtures/localRedis.js";

test.runIf(!!testRedisPort)("같은 Redis 해시의 두 8인 방에서 동시 베팅·관전·능력·정산을 격리한다", async () => {
    const storage = localMultiplayer();
    const metrics = { reads: 0, writes: 0, conflicts: 0, maxGameBytes: 0 };
    const repository = { ...storage, read: (keys) => { metrics.reads++; return storage.read(keys); },
        write: async (before, updates) => {
            metrics.writes++;
            const committed = await storage.write(before, updates);
            if (!committed) metrics.conflicts++;
            return committed;
        } };
    const rooms = createRooms({ repository });
    const games = createGames({ repository });
    const watch = createRoomSpectator({ repository, secret: randomUUID() });
    const runRoom = async (index) => {
        const members = [];
        for (let seat = 0; seat < 8; seat++) {
            const id = randomUUID();
            const name = `회원 ${index} ${seat}`;
            const fields = fieldsFor(id);
            const now = Date.now();
            const session = { expiresAt: now + 3600000, digest: randomUUID() };
            const updates = initialAccount(id, name, `load_${index}_${seat}`, {}, 1000, now);
            updates.set(fields.session, session);
            updates.set(fields.inventory, { specialAbilities: { goldenGrace: 1 } });
            expect(await storage.write(await storage.read([...updates.keys()]), updates)).toBe(true);
            members.push({ id, fields, session: JSON.stringify(session), data: { profile: { name } } });
        }
        const [host] = members;
        const room = await rooms.create(host, { name: `부하 방 ${index}`, actionId: randomUUID(), rounds: 1, rules: { eventChance: 0 } });
        await Promise.all(members.slice(1).map((member) => rooms.join(member, { code: room.code })));
        await Promise.all(members.map((member) => rooms.command(member, "ready", { roomId: room.id, actionId: randomUUID(), ready: true })));
        const ready = await rooms.current(host);
        const { gameId } = await rooms.command(host, "start", { roomId: room.id, expectedVersion: ready.version, actionId: randomUUID() });
        const seats = new Map(members.map((member) => [member.id, member]));
        const send = (view, member, action, args = {}) => games.command(member, { roomId: room.id, gameId, roundId: view.round.id, expectedVersion: view.version,
            offerVersion: view.round.offerVersion, actionId: randomUUID(), action, ...args });
        let state = await games.get(host, room.id, gameId);
        const offer = await send(state, host, "propose", { amount: 100 });
        await Promise.all(members.slice(1).map((member) => send(offer, member, "accept")));
        state = await games.get(host, room.id, gameId);
        const tokens = await Promise.all(members.map((member) => watch.join({ code: room.code }, member.id)));
        const [next, ...views] = await Promise.all([send(state, seats.get(state.round.turn.id), "ability", { specialId: "goldenGrace" }),
            ...tokens.map((token) => watch.read(token, room.id))]);
        expect(views.every((dto) => dto.game.id === gameId && dto.game.round.players.every((player) => player.cards.every((card) => card.isHidden)))).toBe(true);
        state = next;
        const field = gameKey(gameId);
        metrics.maxGameBytes = Math.max(metrics.maxGameBytes, Buffer.byteLength((await storage.read([field])).get(field)));
        for (const id of state.round.order) state = await send(state, seats.get(id), "stand");
        const { rows, fee } = state.round.result;
        const bonus = rows.reduce((sum, row) => sum + row.luckyBonus + row.naturalBonus + row.insurance, 0);
        const wallets = await storage.read(members.map((member) => member.fields.wallet));
        expect([...wallets.values()].reduce((sum, raw) => sum + JSON.parse(raw).chips, 0)).toBe(8000 + bonus - fee);
        expect(state.completedRounds).toBe(1);
        return gameId;
    };
    const start = Date.now();
    const gamesPlayed = await Promise.all([runRoom(0), runRoom(1)]);
    expect(new Set(gamesPlayed).size).toBe(2);
    console.info("격리 Redis 2개 방", { ...metrics, elapsedMs: Date.now() - start });
}, 30000);
