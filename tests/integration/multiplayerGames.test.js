import { randomUUID } from "node:crypto";
import { describe, expect, test } from "vitest";

import { createAccounts, fieldsFor } from "../../server/multiplayer/accounts.js";
import { createGames } from "../../server/multiplayer/games.js";
import { gameKey } from "../../server/multiplayer/rooms.js";
import { record, redisMultiplayer } from "../../server/repositories/multiplayer.js";
import { CHAIN_SWAP } from "../../shared/abilities.js";
import { withApi } from "../fixtures/http.js";
import { localMultiplayer, localRedisClient, testRedisPort } from "../fixtures/localRedis.js";
import { memoryMultiplayer } from "../fixtures/multiplayer.js";

const fixture = async (repository, exercise, startTime = 1000, mode = "fixed", { size = 4, randomAbility } = {}) => {
    const accounts = createAccounts({ repository, initialChips: 1000, clock: () => startTime });
    const members = await Promise.all(Array.from({ length: size }, async (_, index) => {
        const password = "test member fixture";
        const { token, data } = await accounts.register({ login: `member_${index}`, nickname: `게임 회원 ${index + 1}`, password, confirmation: password },
            `member-${index}`);
        return { cookie: `blackjack_member=${token}`, id: data.profile.id };
    }));
    const deckFactory = () => ["10", "10", "8", "8", "7", "7", "8", "7", "4", "3", "2", "6"]
        .map((rank) => ({ id: randomUUID(), rank, suit: "♠" })).reverse();
    await withApi(async ({ request, advance }) => {
        const post = (member, path, body) => request(path, member.cookie, "POST", body);
        const [host] = members;
        const room = (await post(host, "rooms/create", { name: "공동 정산 방", actionId: randomUUID(), rounds: 1, mode, fixedTarget: 21, maxPlayers: 8,
            rules: { eventChance: 0 } })).data;
        for (const member of members.slice(1)) expect((await post(member, "rooms/join", { code: room.code })).status).toBe(200);
        await Promise.all(members.map(async (member) => expect((await post(member, "rooms/ready", { actionId: randomUUID(), roomId: room.id, ready: true })).status).toBe(200)));
        const ready = (await request("rooms/current", host.cookie)).data;
        const started = await post(host, "rooms/start", { actionId: randomUUID(), roomId: room.id, expectedVersion: ready.version });
        expect(started.status).toBe(200);
        const gameId = started.data.gameId;
        const get = (member) => request(`games/current?roomId=${room.id}&gameId=${gameId}`, member.cookie);
        const before = (await get(host)).data;
        const order = before.round.order.map((id) => members.find((member) => member.id === id));
        const body = (game, action, input) => ({ action, actionId: randomUUID(), roomId: room.id, gameId, roundId: game.round.id,
            expectedVersion: game.version, offerVersion: game.round.offerVersion, ...input });
        const submit = (member, game, action, input) => post(member, "games/action", body(game, action, input));
        const confirm = async () => {
            const offered = await submit(order[0], before, "propose", { amount: 100 });
            expect(offered.status).toBe(200);
            const results = await Promise.all(order.slice(1).map((member) => submit(member, offered.data, "accept")));
            expect(results.map(({ status }) => status)).toEqual(Array(members.length - 1).fill(200));
            return (await get(order[0])).data;
        };
        await exercise({ repository, room, gameId, host, order, get, body, submit, post, confirm, advance, request });
    }, { env: { BLACKJACK_MODE: "multiplayer", SESSION_SECRET: "isolated multiplayer test spectator secret" }, multiplayerRepository: repository,
        deckFactory, startTime, randomAbility });
};

test.each([[2, "donate"], [3, CHAIN_SWAP]])("최대 8인 방의 실제 %i인 첫 지급과 유료 재추첨은 같은 후보를 사용한다", async (size, type) => {
    await fixture(memoryMultiplayer(), async ({ order: [member], get, submit }) => {
        const before = (await get(member)).data;
        expect(before.abilities.items.map((item) => item.type)).toEqual(Array(3).fill(type));
        const result = await submit(member, before, "reroll");
        expect(result.status).toBe(200);
        expect(result.data.abilities.items.map((item) => item.type)).toEqual(Array(3).fill(type));
        expect(result.data.wallet.chips).toBe(before.wallet.chips - 50);
    }, 1000, "fixed", { size, randomAbility: (bound) => bound - 1 });
});

test("상대가 떠나도 기존 연쇄 교환이 남고 새로 재추첨할 때만 현재 인원을 반영한다", async () => {
    await fixture(memoryMultiplayer(), async ({ order: [member, , leaving], get, submit }) => {
        const before = (await get(member)).data;
        expect((await submit(leaving, (await get(leaving)).data, "leave")).status).toBe(200);
        const after = (await get(member)).data;
        expect(after.round.order).toHaveLength(2);
        expect(after.abilities.items.map(({ id, type }) => ({ id, type })))
            .toEqual(before.abilities.items.map(({ id, type }) => ({ id, type })));
        const rerolled = await submit(member, after, "reroll");
        expect(rerolled.status).toBe(200);
        expect(rerolled.data.abilities.items.every(({ type }) => type !== CHAIN_SWAP)).toBe(true);
    }, 1000, "fixed", { size: 3, randomAbility: (bound) => bound - 1 });
});

test.runIf(!!testRedisPort)("세 자리 교환의 동시 재시도, 관전 데이터, 전적을 격리 Redis에서 검증한다", async () => {
    await fixture(localMultiplayer(), async ({ order, confirm, get, submit, body, post, request, room, repository, gameId }) => {
        const [a, b, c] = order;
        await confirm();
        for (const member of order) {
            expect((await submit(member, (await get(member)).data, "hit")).status).toBe(200);
            expect((await submit(member, (await get(member)).data, "pass")).status).toBe(200);
        }
        const before = (await get(a)).data;
        const time = before.version;
        const key = gameKey(gameId);
        const saved = record(await repository.read([key]), key);
        const hidden = saved.round.hands[a.id][0].cards[0].id;
        const action = body(before, "ability", { abilityId: before.abilities.items[0].id, targetPlayerIds: [b.id, c.id] });
        const { cookie: spectator } = await request("spectate/auth", null, "POST", { code: room.code });
        const results = await Promise.all([post(a, "games/action", action), post(a, "games/action", action)]);
        expect(results.map(({ status }) => status)).toEqual([200, 200]);
        const after = (await get(a)).data;
        expect(after.version).toBe(time + 1);
        expect(after.abilities.items).toHaveLength(2);
        expect((await post(a, "games/action", { ...action, actionId: randomUUID() })).status).toBe(409);
        const events = (await request("spectate/state", spectator)).data.events.filter(({ ability }) => ability === CHAIN_SWAP);
        expect(events).toHaveLength(1);
        const { chainSwap } = events[0];
        expect(chainSwap.moves.map(({ fromId, toId, card }) => [fromId, toId, card.rank])).toEqual([
            [chainSwap.playerId, chainSwap.targetPlayerIds[0], "4"], [...chainSwap.targetPlayerIds, "3"],
            [chainSwap.targetPlayerIds[1], chainSwap.playerId, "2"]
        ]);
        expect(chainSwap.targetPlayerIds.every((id) => id.startsWith("seat-"))).toBe(true);
        expect(JSON.stringify(events)).not.toContain(hidden);
        for (const member of order) expect((await submit(member, (await get(member)).data, "stand")).status).toBe(200);
        const stats = (await request("statistics/history", a.cookie)).data.rows;
        expect(stats[0].chainSwap.moves.map(({ card }) => card.rank)).toEqual(["4", "3", "2"]);
    }, 1000, "fixed", { randomAbility: (bound) => bound - 1 });
}, 25_000);

test.runIf(!!testRedisPort)("전원 연결이 끊긴 방을 회원 요청 없이 복구하고 중복 실행에도 한 번만 정산한다", async () => {
    await fixture(localMultiplayer(), async ({ repository, room, gameId, order, confirm }) => {
        const game = await confirm();
        let now = game.round.deadline - 1;
        const recovery = createGames({ repository, clock: () => now });
        expect(await recovery.expireRoom(room.id)).toBe(false);
        for (let i = 1; i < order.length; i++) {
            now += 90_001;
            const runs = await Promise.all([recovery.expireRoom(room.id), recovery.expireRoom(room.id)]);
            expect(runs.sort()).toEqual([false, true]);
        }
        expect(await recovery.expireRoom(room.id)).toBe(false);
        const key = gameKey(gameId);
        const result = record(await repository.read([key]), key);
        expect(result.completedRounds).toBe(1);
        expect(result.round.settlement).toMatchObject({ winners: [order.at(-1).id], pot: 400, fee: 15 });
    });
}, 25_000);

test.runIf(!!testRedisPort)("동결 중 만료 GET은 확정 팟을 보존하고 해제 후에만 한 번 정산한다", async () => {
    const client = localRedisClient(testRedisPort);
    const prefix = `blackjack:isolated:pending:${randomUUID()}`;
    const repository = redisMultiplayer({ REDIS_KEY_PREFIX: prefix }, client);
    await fixture(repository, async ({ order, gameId, submit, get, advance, confirm }) => {
        let game = await confirm();
        for (const member of order.slice(0, 3)) game = (await submit(member, game, "stand")).data;
        const proof = `settlement:${game.round.id}`;
        const fields = [gameKey(gameId), proof, ...order.map((member) => fieldsFor(member.id).wallet)];
        const prior = await repository.read(fields);
        advance(90_001);
        const gate = (value) => client.eval('return redis.call("SET", KEYS[1], ARGV[1])', [prefix + ":maintenance"], [value]);
        await gate("frozen");
        expect((await get(order[0])).error.code).toBe("MAINTENANCE");
        expect((await get(order[1])).error.code).toBe("MAINTENANCE");
        expect(await repository.read(fields)).toEqual(prior);
        await gate("member-open");
        const views = await Promise.all([get(order[0]), get(order[1])]);
        expect(views.map(({ data }) => data.completedRounds)).toEqual([1, 1]);
        expect(views[0].data.round.result.pot).toBe(400);
        expect(record(await repository.read([proof]), proof).roundId).toBe(game.round.id);
    });
}, 25_000);

test("정산 뒤 마지막 미응답자가 나가면 이미 동의한 세 명으로 다음 라운드를 시작한다", async () => {
    await fixture(memoryMultiplayer(), async ({ order, submit, confirm }) => {
        let view = await confirm();
        for (const member of order) view = (await submit(member, view, "stand")).data;
        for (const member of order.slice(0, 3)) view = (await submit(member, view, "next")).data;
        const advanced = await submit(order[3], view, "leave");
        expect(advanced.status).toBe(200);
        expect(advanced.data.round).toMatchObject({ number: 2, phase: "BETTING" });
        expect(advanced.data.round.order.toSorted()).toEqual(order.slice(0, 3).map((member) => member.id).sort());
    }, 1000, "endless");
});

test("이전 게임의 재추첨 영수증과 같은 요청 ID는 신규 게임의 칩을 차감하지 않는다", async () => {
    await fixture(memoryMultiplayer(), async ({ repository, order, get, submit }) => {
        const [member] = order;
        const actionId = randomUUID();
        const key = `legacy-receipt:${member.id}:game:${actionId}`;
        await repository.write(await repository.read([key]), new Map([[key, "migration:legacy:source:archived"]]));
        const initial = (await get(member)).data;
        expect((await submit(member, initial, "reroll", { actionId })).error.code).toBe("ACTION_CONFLICT");
        expect((await get(member)).data.wallet).toEqual(initial.wallet);
    });
});

describe.each([
    { label: "메모리", create: memoryMultiplayer, enabled: true },
    { label: "격리 Redis", create: localMultiplayer, enabled: !!testRedisPort }
])("$label 다인용 정산", ({ create, enabled }) => {
    test.runIf(enabled)("베팅 버전, 동시 수락과 공동 정산, 응답 재시도를 하나의 CAS에서 처리한다", async () => {
        await fixture(create(), async ({ repository, room, gameId, order, get, body, submit, post, confirm, request }) => {
            const [a, b, c, d] = order;
            let current = await confirm();
            const { cookie: spectator } = await request("spectate/auth", null, "POST", { code: room.code });
            const observed = (await request("spectate/state", spectator)).data;
            expect(observed.events.some(({ awards }) => awards)).toBe(false);
            expect(current.round.phase).toBe("PLAYER_TURN");
            expect(current.wallet.chips).toBe(900);
            const other = current.round.players.find(({ id }) => id === b.id);
            expect(other.cards.every((card) => card.isHidden && card.rank === undefined)).toBe(true);
            expect(other.score).toBeUndefined();
            expect(current).not.toHaveProperty("inventories");
            expect(current.round).not.toHaveProperty("deck");
            expect(current.round).not.toHaveProperty("aliasSeed");
            expect((await submit(a, current, "bet", { roundId: randomUUID(), amount: 150 })).status).toBe(409);
            const offered = await submit(a, current, "bet", { amount: 150 });
            const raised = await submit(c, offered.data, "raise", { amount: 160 });
            expect((await submit(b, offered.data, "call")).error.code).toBe("STALE_GAME");
            const results = await Promise.all([a, b, d].map((member) => submit(member, raised.data, "call")));
            expect(results.map(({ status }) => status)).toEqual([200, 200, 200]);
            current = (await get(a)).data;
            expect(current.round.players.every(({ bet }) => bet === 160)).toBe(true);
            for (const member of [a, b, c]) {
                const result = await submit(member, current, "stand");
                expect(result.status).toBe(200);
                current = result.data;
            }
            const finish = body(current, "stand", {});
            const settled = await post(d, "games/action", finish);
            expect(settled.status).toBe(200);
            expect(settled.data.round.result).toMatchObject({ winners: [a.id, b.id], pot: 640, fee: 16 });
            expect(settled.data.ended.reason).toBe("ROUND_LIMIT");
            expect((await post(d, "games/action", finish)).data.round.result).toEqual(settled.data.round.result);
            const balances = await Promise.all(order.map(async (member) => (await get(member)).data.wallet));
            expect(balances).toEqual([{ chips: 1152, gold: 1 }, { chips: 1152, gold: 1 }, { chips: 840, gold: 0 }, { chips: 840, gold: 0 }]);
            expect(balances.reduce((sum, wallet) => sum + wallet.chips, 0)).toBe(4000 - 16);
            const game = record(await repository.read([gameKey(gameId)]), gameKey(gameId));
            expect(game.completedRounds).toBe(1);
            const statsKey = fieldsFor(a.id).statistics;
            expect(record(await repository.read([statsKey]), statsKey)).toMatchObject({ games: 1, rounds: 1, sharedWins: 1, goldEarned: 1 });
            const archived = await request(`statistics/games?userId=${b.id}`, a.cookie);
            expect(archived.status).toBe(200);
            expect(archived.data).toMatchObject({ next: null, games: [{ id: gameId, reason: "ROUND_LIMIT", completedRounds: 1 }] });
            const [{ participants }] = archived.data.games;
            expect(participants).toHaveLength(4);
            expect(participants.filter(({ isMe }) => isMe)).toEqual([expect.objectContaining({ stats: expect.objectContaining({ sharedWins: 1 }) })]);
            expect(participants.every((participant) => !("id" in participant))).toBe(true);
            expect((await request("statistics/games?offset=1", a.cookie)).data).toEqual({ games: [], next: null });
            const publicResults = await request(`spectate/state?cursor=${observed.cursor}&revision=${observed.revisions}`, spectator);
            expect(publicResults.data.events.find(({ type }) => type === "ACHIEVEMENTS").awards).toEqual(expect.arrayContaining([
                expect.objectContaining({ playerId: expect.stringMatching(/^seat-\d+$/) })
            ]));
            for (const award of publicResults.data.events.find(({ type }) => type === "ACHIEVEMENTS").awards) {
                expect(Object.keys(award).sort()).toEqual(["name", "playerId"]);
                expect(award.name).not.toBe("작은 저축");
            }
            const reset = { requestId: randomUUID(), password: "test member fixture" };
            expect((await post(a, "settings/reset/statistics", { ...reset, password: "different valid password" })).error.code).toBe("BAD_CREDENTIALS");
            const [firstReset, secondReset] = await Promise.all([post(a, "settings/reset/statistics", reset), post(a, "settings/reset/statistics", reset)]);
            expect(firstReset.data).toEqual({ historyGeneration: 1 });
            expect(secondReset.data).toEqual(firstReset.data);
            expect((await request("statistics/history", a.cookie)).data).toMatchObject({ historyGeneration: 1, rows: [] });
            expect((await request("statistics/games", a.cookie)).data.games).toHaveLength(0);
            expect((await request("statistics/games", b.cookie)).data.games).toHaveLength(1);
            expect((await get(a)).data.wallet).toEqual(balances[0]);
            expect((await request("achievements", a.cookie)).data.summary.completed).toBeGreaterThan(0);
        });
    }, 25_000);

    test.runIf(enabled)("카드 차례 기한을 넘긴 참가자만 Fold하고 원금은 팟에 남긴다", async () => {
        await fixture(create(), async ({ order, get, submit, confirm, advance }) => {
            const current = await confirm();
            advance(90_001);
            const [late, observed] = await Promise.all([submit(order[0], current, "hit"), get(order[1])]);
            expect(["ACTION_EXPIRED", "STALE_GAME"]).toContain(late.error.code);
            const latest = observed.data;
            expect(latest.round.players.find(({ id }) => id === order[0].id)).toMatchObject({ folded: true, bet: 100 });
            expect(latest.round.turn.id).toBe(order[1].id);
            expect(latest.round.result).toBeNull();
        });
    }, 25_000);
});

test("무한 모드는 공동 정산 뒤 계속하고 진행 중 종료와 일반 참가자 종료를 막는다", async () => {
    await fixture(memoryMultiplayer(), async ({ host, order, get, submit, confirm }) => {
        let current = await confirm();
        expect((await submit(host, current, "end")).error.code).toBe("ROUND_IN_PROGRESS");
        for (const player of order) current = (await submit(player, current, "stand")).data;
        expect(current.ended).toBeNull();
        expect((await submit(order.find(({ id }) => id !== host.id), current, "end")).error.code).toBe("HOST_REQUIRED");
        for (const player of order) expect((await submit(player, current, "next")).status).toBe(200);
        const next = (await get(host)).data;
        expect(next.round).toMatchObject({ number: 2, phase: "BETTING" });
        const offered = (await submit(host, next, "propose", { amount: 100 })).data;
        for (const player of order.filter(({ id }) => id !== host.id)) await submit(player, offered, "accept");
        current = (await get(host)).data;
        for (const id of current.round.order) current = (await submit(order.find((player) => player.id === id), current, "stand")).data;
        expect((await submit(host, current, "end")).data.ended.reason).toBe("HOST_ENDED");
    }, 1000, "endless");
}, 25_000);

test.runIf(!!testRedisPort)("선택 시간을 넘기면 후보를 폐기하고 동시 조회에도 능력과 폴드를 한 번만 확정한다", async () => {
    await fixture(localMultiplayer(), async ({ repository, gameId, order, get, submit, confirm, advance }) => {
        const [a, b, c] = order;
        const { inventory } = fieldsFor(a.id);
        const before = await repository.read([inventory]);
        await repository.write(before, new Map([[inventory, { ...record(before, inventory), specialAbilities: { specialChoice: 1 } }]]));
        const current = await confirm();
        const used = await submit(a, current, "ability", { specialId: "specialChoice" });
        const cards = used.data.abilities.choice.options;
        expect(cards).toHaveLength(3);
        expect((await get(b)).data.abilities.choice.options).toBeUndefined();
        advance(90_001);
        const observed = await Promise.all([get(b), get(c)]);
        expect(observed.every(({ data }) => data.round.players.find(({ id }) => id === a.id).folded)).toBe(true);
        const currentData = observed.at(-1).data;
        expect(currentData.round.events.filter(({ type }) => type === "ROUND_FOLDED")).toHaveLength(1);
        expect((await submit(a, currentData, "choose", { cardId: cards[0].id })).error.code).toBe("ABILITY_UNAVAILABLE");
        const field = gameKey(gameId);
        const stored = await repository.read([field, inventory]);
        expect(record(stored, field).round.discard.map(({ id }) => id)).toEqual(cards.map(({ id }) => id));
        expect(record(stored, inventory).specialAbilities.specialChoice).toBe(0);
    });
}, 25_000);

test.runIf(!!testRedisPort)("Redis에서 동시 Raise·Call, 두 사람 Fold와 추가 베팅 확정이 서로 덮어쓰지 않는다", async () => {
    await fixture(localMultiplayer(), async ({ order, get, submit, confirm }) => {
        const [a, b, c, d] = order;
        const current = await confirm();
        const { data: offer } = await submit(a, current, "bet", { amount: 150 });
        const raced = await Promise.all([submit(b, offer, "call"), submit(c, offer, "raise", { amount: 160 })]);
        expect(raced.some(({ status }) => status === 200)).toBe(true);
        const fresh = (await get(a)).data;
        const amount = fresh.round.offer.amount;
        const folded = await Promise.all([c, d].map((actor) => submit(actor, fresh, "fold")));
        expect(folded.map(({ status }) => status)).toEqual([200, 200]);
        const pending = (await get(a)).data;
        for (const actor of [a, b]) {
            const state = (await get(actor)).data;
            if (state.round.offer && !state.round.offer.accepted.includes(actor.id)) expect((await submit(actor, state, "call")).status).toBe(200);
        }
        expect(pending.round.players.filter(({ folded }) => folded)).toHaveLength(2);
        const final = (await get(a)).data;
        expect(final.round.phase).toBe("PLAYER_TURN");
        expect(final.round.players.filter(({ folded }) => !folded).map(({ bet }) => bet)).toEqual([amount, amount]);
        expect(final.round.players.filter(({ folded }) => folded).map(({ bet }) => bet)).toEqual([100, 100]);
    });
}, 25_000);

test.runIf(!!testRedisPort)("Redis에서 스페셜 소비·구매 경합과 동일 능력 요청 두 번의 원장을 검증한다", async () => {
    await fixture(localMultiplayer(), async ({ repository, order, get, body, post, confirm }) => {
        const [actor] = order;
        const { inventory, wallet } = fieldsFor(actor.id);
        const before = await repository.read([inventory, wallet]);
        await repository.write(before, new Map([[inventory, { ...record(before, inventory), specialAbilities: { goldenGrace: 1 } }],
            [wallet, { ...record(before, wallet), gold: 2 }]]));
        const state = await confirm();
        const action = body(state, "ability", { specialId: "goldenGrace" });
        const purchase = { requestId: randomUUID(), productId: "goldenGrace", unitPrice: 2, quantity: 1 };
        const results = await Promise.all([post(actor, "games/action", action), post(actor, "games/action", action), post(actor, "shop/purchase", purchase)]);
        expect(results.map(({ status }) => status)).toEqual([200, 200, 200]);
        const saved = await repository.read([inventory, wallet]);
        expect(record(saved, inventory).specialAbilities.goldenGrace).toBe(1);
        expect(record(saved, wallet).gold).toBe(0);
        expect((await get(actor)).data.round.goldMultiplier).toBe(3);
    });
}, 25_000);

test.runIf(!!testRedisPort)("Redis에서 정각 적립·업적 수령·베팅 차감이 동시에 각 한 번씩 적용된다", async () => {
    await fixture(localMultiplayer(), async ({ order, get, submit, advance, request }) => {
        const [a, b, c, d] = order;
        const { data: offer } = await submit(a, (await get(a)).data, "propose", { amount: 100 });
        for (const actor of [b, c]) expect((await submit(actor, offer, "accept")).status).toBe(200);
        expect((await submit(d, offer, "accept", { expectedVersion: offer.version + 100 })).error.code).toBe("STALE_GAME");
        advance(1500);
        const outcomes = await Promise.all([
            submit(d, offer, "accept"),
            request("shop/inventory", d.cookie),
            request("achievements/claim", d.cookie, "POST", { id: "PERSONAL_WALLET_PEAK_CHIPS_1000", requestId: randomUUID() })
        ]);
        expect(outcomes.map(({ status }) => status)).toEqual([200, 200, 200]);
        const { data: wallet } = await request("shop/inventory", d.cookie);
        expect(wallet.economy.accruedChipSlots).toBe(1);
        expect(wallet.chips).toBe(905 + wallet.economy.freeChipsReceived);
        expect((await get(d)).data.round.players.find(({ id }) => id === d.id).bet).toBe(100);
    }, 3_599_000);
}, 25_000);

test.runIf(!!testRedisPort)("Redis에서 마지막 초기 수락과 랜덤 능력 전체 재추첨을 하나씩 순서대로 반영한다", async () => {
    await fixture(localMultiplayer(), async ({ order, get, submit, post, body }) => {
        const [a, b, c, d] = order;
        const { data: offer } = await submit(a, (await get(a)).data, "propose", { amount: 100 });
        for (const actor of [b, c]) expect((await submit(actor, offer, "accept")).status).toBe(200);
        const latest = (await get(a)).data;
        const draw = body(latest, "reroll", {});
        const outcomes = await Promise.all([submit(d, latest, "accept"), post(a, "games/action", draw)]);
        expect(outcomes[0].status).toBe(200);
        const rerolled = outcomes[1].status === 200;
        const dealt = (await get(a)).data;
        expect(dealt.wallet.chips).toBe(rerolled ? 850 : 900);
        expect(dealt.round.phase).toBe("PLAYER_TURN");
        if (rerolled) expect((await post(a, "games/action", draw)).data.rerollReceipt).toEqual(outcomes[1].data.rerollReceipt);
    });
}, 25_000);
