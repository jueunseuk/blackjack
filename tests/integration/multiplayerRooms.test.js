import { randomUUID } from "node:crypto";
import { describe, expect, test } from "vitest";

import { createAccounts } from "../../server/multiplayer/accounts.js";
import { gameKey } from "../../server/multiplayer/rooms.js";
import { record } from "../../server/repositories/multiplayer.js";
import { MULTIPLAYER_RULES_VERSION } from "../../shared/multiplayer.js";
import { withApi } from "../fixtures/http.js";
import { localMultiplayer, testRedisPort } from "../fixtures/localRedis.js";
import { memoryMultiplayer } from "../fixtures/multiplayer.js";

const register = async (repo, count) => {
    const members = createAccounts({ repository: repo, initialChips: 1000, clock: () => 1000 });
    return Promise.all(Array.from({ length: count }, async (_, index) => {
        const password = "fixtures only password";
        const { token, data } = await members.register({ login: `seat_${index}`, nickname: `회원 ${index + 1}`, password, confirmation: password }, `fixture-${index}`);
        return { cookie: `blackjack_member=${token}`, id: data.profile.id };
    }));
};
const withRooms = (repo, exercise) => withApi(exercise, { env: { BLACKJACK_MODE: "multiplayer" }, multiplayerRepository: repo });
const create = (request, member, name, settings = {}) => request("rooms/create", member.cookie, "POST", { actionId: randomUUID(), name, ...settings });
const join = (request, member, code) => request("rooms/join", member.cookie, "POST", { code });
const command = (request, member, room, name, fields = {}) => request(`rooms/${name}`, member.cookie, "POST",
    { actionId: randomUUID(), roomId: room.id, expectedVersion: room.version, ...fields });

describe.each([
    { label: "메모리", createRepo: memoryMultiplayer, enabled: true },
    { label: "격리 Redis", createRepo: localMultiplayer, enabled: !!testRedisPort }
])("$label 다인용 방", ({ createRepo, enabled }) => {
    test.runIf(enabled)("정원 마지막 자리와 한 계정의 다른 방 동시 입장을 원자적으로 막는다", async () => {
        const repo = createRepo();
        const [host, a, b, other, attempt] = await register(repo, 5);
        await withRooms(repo, async ({ request }) => {
            const one = await create(request, host, "첫 방", { maxPlayers: 2 });
            const two = await create(request, other, "둘째 방", { maxPlayers: 8 });
            expect(one.data.code).not.toBe(two.data.code);
            const race = await Promise.all([a, b].map((user) => join(request, user, one.data.code.toLowerCase())));
            expect(race.map(({ status }) => status).sort()).toEqual([200, 409]);
            const winner = race[0].status === 200 ? a : b;
            const loser = race[0].status === 200 ? b : a;
            expect((await join(request, winner, one.data.code)).data.members).toHaveLength(2);
            expect((await request(`rooms/current?roomId=${one.data.id}`, loser.cookie)).status).toBe(404);
            await command(request, winner, one.data, "leave");
            const results = await Promise.all([one, two].map(({ data }) => join(request, attempt, data.code)));
            expect(results.map(({ status }) => status).sort()).toEqual([200, 409]);
            expect(results.find(({ status }) => status === 409).error.code).toBe("ALREADY_IN_ROOM");
        });
    }, 25_000);

    test.runIf(enabled)("방 설정, 방장 위임, 준비와 게임 시작을 방별로 검증한다", async () => {
        const repo = createRepo();
        const [host, a, b, outsider] = await register(repo, 4);
        await withRooms(repo, async ({ request }) => {
            const { data: room } = await create(request, host, "열린 방", { mode: "endless", fixedTarget: 27 });
            const { data: joined } = await join(request, a, room.code);
            await join(request, b, room.code);
            expect((await command(request, a, joined, "settings")).status).toBe(403);
            const all = (await request("rooms/current", host.cookie)).data;
            expect((await command(request, host, all, "settings", { name: "새 이름", maxPlayers: 2 })).error.code).toBe("CAPACITY_TOO_SMALL");
            await command(request, host, all, "ready", { ready: true });
            const before = (await request("rooms/current", host.cookie)).data;
            const { data: renamed } = await command(request, host, before, "settings", { name: "다인용 방", fixedTarget: 27, maxPlayers: 8 });
            expect(renamed.members.every((member) => !member.ready)).toBe(true);
            await Promise.all([host, a, b].map((member) => command(request, member, renamed, "ready", { ready: true })));
            const ready = (await request("rooms/current", host.cookie)).data;
            const { data: ceded } = await command(request, host, ready, "cede", { targetId: a.id });
            expect(ceded.hostId).toBe(a.id);
            const race = await Promise.all([command(request, a, ceded, "start"), command(request, a, ceded, "start")]);
            expect(race.map(({ status }) => status).sort()).toEqual([200, 409]);
            const active = race.find(({ status }) => status === 200).data;
            const gameField = gameKey(active.gameId);
            const game = record(await repo.read([gameField]), gameField);
            expect(game.round).toMatchObject({ targetScore: 27, rulesVersion: MULTIPLAYER_RULES_VERSION, phase: "BETTING" });
            expect(game.round.order.toSorted()).toEqual([host.id, a.id, b.id].toSorted());
            expect((await join(request, outsider, room.code)).error.code).toBe("GAME_IN_PROGRESS");
            expect((await command(request, a, active, "remove", { targetId: host.id })).error.code).toBe("GAME_IN_PROGRESS");
            expect((await create(request, outsider, "별도 방")).data.status).toBe("OPEN");
        });
    }, 25_000);
});

test("추방한 회원의 재입장을 차단하고 빈 방 코드의 입장을 닫는다", async () => {
    const repo = memoryMultiplayer();
    const [host, a] = await register(repo, 2);
    await withRooms(repo, async ({ request }) => {
        const { data: room } = await create(request, host, "임시 방");
        const { data: joined } = await join(request, a, room.code);
        const removed = await command(request, host, joined, "remove", { targetId: a.id });
        expect(removed.data.members).toHaveLength(1);
        expect((await join(request, a, room.code)).status).toBe(404);
        expect((await command(request, host, removed.data, "leave")).status).toBe(200);
        expect((await join(request, a, room.code)).status).toBe(404);
    });
}, 15_000);
