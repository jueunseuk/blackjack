import { randomUUID } from "node:crypto";
import { expect, it } from "vitest";

import { GOLDEN_DOMINION_RULES_VERSION } from "../../shared/abilities.js";
import { withApi } from "../fixtures/http.js";
import { memoryRepository } from "../fixtures/memory.js";

const [one, two] = ["PLAYER_ONE", "PLAYER_TWO"];
const asset = "goldenGrace";
const abilityPath = "game/ability/use";
const deck = () => ["9", "8", "K", "8", "2"].map((rank) => ({ rank, suit: "♠" })).reverse();
const seedInventory = () => memoryRepository({}, { [one]: { specialAbilities: { [asset]: 2 } }, [two]: { specialAbilities: { [asset]: 2 } } });
const startRound = async (context, version) => {
    const { a, b, started } = await context.start();
    if (version) await context.seed((state) => { state.game.round.rulesVersion = version; });
    const offered = await context.command("game/bet/propose", a.cookie, started.data, { amount: 100 });
    const { data } = await context.command("game/bet/accept", b.cookie, offered.data);
    expect(data.game.round.phase).toBe("PLAYER_TURN");
    return { a, b, data };
};

it("각자 활성화한 공통 효과를 재접속과 추가 베팅에서 보존하고 실제 승자에게 한 번 지급한다", () => withApi(async (context) => {
    const { command, commandBody, request, repository, join } = context;
    const { a, b, data } = await startRound(context);
    const gameId = data.game.id;
    const gameData = (cookie) => request("game/state", cookie);
    const action = (actor, view, type, amount) => command("game/action", actor.cookie, view, { action: type, amount });
    const spectator = (await request("spectate/auth", null, "POST", { password: "test-room" })).cookie;
    const withDominion = commandBody(data, { gameId, specialId: asset });
    const activate = () => request(abilityPath, a.cookie, "POST", withDominion);
    const [first, repeated, other] = await Promise.all([activate(), activate(), command(abilityPath, a.cookie, data, { gameId, specialId: asset })]);
    // The distinct request can win the CAS, while a retry of the same ID always returns its own success.
    const applied = [first, other].find(({ status }) => status === 200);
    expect([first, other].filter(({ status }) => status === 200)).toHaveLength(1);
    expect(repeated.status).toBe(first.status);
    expect(applied.data.specialAbilities[asset]).toBe(1);
    expect(applied.data.game.round).toMatchObject({ rulesVersion: GOLDEN_DOMINION_RULES_VERSION, goldMultiplier: 3 });
    const passed = await action(a, applied.data, "pass");
    const bView = (await gameData(b.cookie)).data;
    const card = bView.game.abilities.special.items.find(({ id }) => id === asset);
    expect(card).toMatchObject({ count: 2, reason: expect.stringContaining("이미 황금의 권능") });
    const duplicate = await command(abilityPath, b.cookie, bView, { gameId, specialId: asset });
    expect(duplicate.error).toMatchObject({ code: "INVALID_ABILITY", message: card.reason });
    const blessing = bView.game.abilities.items[0];
    const boosted = await command(abilityPath, b.cookie, passed.data, { gameId, abilityId: blessing.id });
    expect(boosted.data.specialAbilities[asset]).toBe(2);
    expect(boosted.data.game.round.goldMultiplier).toBe(6);
    expect((await request("spectate/state", spectator)).data.game.round.goldMultiplier).toBe(6);

    expect((await command("auth/logout", a.cookie, boosted.data)).status).toBe(200);
    const resumed = await join(one);
    expect(resumed.data.game.round.goldMultiplier).toBe(6);
    expect(resumed.data.specialAbilities[asset]).toBe(1);
    const proposed = await action(b, resumed.data, "bet", 200);
    const called = await action(resumed, proposed.data, "call");
    expect(called.data.game.round.goldMultiplier).toBe(6);
    const passedBack = await action(b, called.data, "pass");
    const blessingAgain = (await gameData(resumed.cookie)).data.game.abilities.items[0];
    expect(blessingAgain.reason).toContain("황금의 축복이 이미");
    const refused = await command(abilityPath, resumed.cookie, passedBack.data, { gameId, abilityId: blessingAgain.id });
    expect(refused.error.code).toBe("INVALID_ABILITY");
    expect((await gameData(resumed.cookie)).data.game.abilities.items[0].id).toBe(blessingAgain.id);
    const final = commandBody(passedBack.data, { action: "fold" });
    const fold = () => request("game/action", resumed.cookie, "POST", final);
    const [settled, reply] = await Promise.all([fold(), fold()]);
    expect(settled.status).toBe(200);
    expect(reply.data).toEqual(settled.data);
    expect(settled.data.game.round.goldReward).toEqual({ playerId: two, amount: 6 });
    expect(await repository.readGold()).toEqual({ [one]: 0, [two]: 6 });
    expect(settled.data.game.round.hands[two][0]).toMatchObject({ paid: 390, settlement: { winningProfit: 200, fee: 10 } });
    const history = (await request("statistics/history", resumed.cookie)).data.rows;
    expect(history).toHaveLength(2);
    expect(history.find(({ playerId }) => playerId === two)).toMatchObject({ goldEarned: 6, goldRewardMultiplier: 6, ability: "goldenBlessing" });
    expect(history.find(({ playerId }) => playerId === one)).toMatchObject({ goldRewardMultiplier: 6, specialAbility: asset });
    expect(history.find(({ playerId }) => playerId === one)).not.toHaveProperty("goldEarned");
    const broadcast = (await request("spectate/state", spectator)).data;
    expect(broadcast.game.round.result[two]).toMatchObject({ gold: 6, settlementFee: 10, net: 190 });
    expect(broadcast.recent.filter(({ type }) => type === "ABILITY_USED")).toHaveLength(2);
    const metrics = JSON.parse(await repository.read()).achievements.live.players;
    expect(metrics[one]).toMatchObject({ "special.used.goldenGrace": 1, "special.activated.goldenGrace": 1 });
    expect(metrics[one]["wallet.goldEarned"] ?? 0).toBe(0);
    expect(metrics[two]).toMatchObject({ "ability.used.goldenBlessing": 1, "ability.activated.goldenBlessing": 1, "wallet.goldEarned": 6 });
    const agreed = await command("game/next", resumed.cookie, settled.data);
    const next = await command("game/next", b.cookie, agreed.data);
    expect(next.data.game.round).toMatchObject({ number: 2, goldMultiplier: 1 });
}, { deckFactory: deck, randomAbility: () => 5, repository: seedInventory() }));

it("권능 사용자가 진 경우 승자에게 3골드를 집계하고 재구매 없이 기존 영수증을 사용한다", () => withApi(async (context) => {
    const { command, request, repository } = context;
    const { a, b, data } = await startRound(context);
    const receipt = { kind: "purchase", requestId: randomUUID(), productId: asset, quantity: 2, unitPrice: 2, total: 4, gold: 0, owned: 2, time: 1000, metricVersion: 2 };
    const before = await repository.read();
    expect(await repository.commit(before, before, [], null, { transaction: { id: one, receipt } })).toBe(true);
    const replay = await request("shop/purchase", a.cookie, "POST", { productId: asset, quantity: 2, unitPrice: 2, requestId: receipt.requestId });
    expect(replay.data.receipt).toEqual(receipt);
    expect(replay.data.wallet.specialAbilities[asset]).toBe(2);
    const product = (await request("shop/catalog")).data.products.find(({ id }) => id === asset);
    expect(product).toMatchObject({ name: "황금의 권능", english: "Golden Dominion", price: 2, rarity: "epic" });
    const used = await command(abilityPath, a.cookie, data, { gameId: data.game.id, specialId: asset });
    const stood = await command("game/action", a.cookie, used.data, { action: "stand" });
    const result = await command("game/action", b.cookie, stood.data, { action: "stand" });
    expect(result.data.game.round.goldReward).toEqual({ playerId: two, amount: 3 });
    expect(result.data.game.round.hands[two][0]).toMatchObject({ result: "BLACKJACK", paid: 243, settlement: { fee: 7 } });
    const metrics = JSON.parse(await repository.read()).achievements.live.players;
    expect(metrics[one]).toMatchObject({ "special.used.goldenGrace": 1, "special.activated.goldenGrace": 1 });
    expect(metrics[one]["wallet.goldEarned"] ?? 0).toBe(0);
    expect(metrics[two]["wallet.goldEarned"]).toBe(3);
}, { deckFactory: () => ["9", "A", "8", "K"].map((rank) => ({ rank, suit: "♠" })).reverse(), repository: seedInventory() }));

it.each(["version10", "cancel"])("%s에서 저장한 배율과 기존 재화 정책을 적용한다", (mode) => withApi(async (context) => {
    const { command, request, repository } = context;
    const { a, b, data } = await startRound(context, mode === "version10" ? 10 : undefined);
    const gameId = data.game.id;
    const used = await command(abilityPath, a.cookie, data, { gameId, specialId: asset });
    expect(used.status).toBe(200);
    if (mode === "cancel") {
        const ended = await command("game/end", b.cookie, used.data, { gameId });
        expect(ended.data.players.map(({ chips, gold }) => [chips, gold])).toEqual([[1200, 0], [1200, 0]]);
        expect((await request("game/state", a.cookie)).data.specialAbilities[asset]).toBe(1);
        expect((await request("statistics/history", a.cookie)).data.rows).toEqual([]);
        return;
    }
    expect(used.data.game.round.goldMultipliers).toEqual({ [one]: 3, [two]: 1 });
    expect(used.data.game.round).not.toHaveProperty("goldMultiplier");
    const ended = await command("game/action", a.cookie, used.data, { action: "fold" });
    expect(ended.data.game.round.goldReward).toEqual({ playerId: two, amount: 1 });
    expect(ended.data.game.round.hands[two][0]).toMatchObject({ paid: 195, settlement: { fee: 5 } });
    const agreed = await command("game/next", a.cookie, ended.data);
    const next = await command("game/next", b.cookie, agreed.data);
    expect(next.data.game.round).toMatchObject({ number: 2, rulesVersion: 10, goldMultipliers: { [one]: 1, [two]: 1 } });
    expect(await repository.readGold()).toEqual({ [one]: 0, [two]: 1 });
}, { deckFactory: deck, repository: seedInventory() }));
