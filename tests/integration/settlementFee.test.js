import { expect, it } from "vitest";

import { RULES_VERSION } from "../../server/game/engine.js";
import { withApi } from "../fixtures/http.js";
import { memoryRepository } from "../fixtures/memory.js";

const [one, two] = ["PLAYER_ONE", "PLAYER_TWO"];
const ranksDeck = (ranks) => () => ranks.map((rank) => ({ rank, suit: "♠" })).reverse();
const hand = (data, id) => data.game.round.hands[id][0];
const chips = (data, id) => data.players.find((player) => player.id === id).chips;
const action = (context, cookie, data, action, amount) => context.command("game/action", cookie, data, { action, amount });

const deal = async (context, amount, setup) => {
    const { start, command, request } = context;
    const { a, b, started } = await start();
    await setup?.();
    const current = setup ? await request("game/state", a.cookie) : started;
    const offer = await command("game/bet/propose", a.cookie, current.data, { amount });
    const accepted = await command("game/bet/accept", b.cookie, offer.data);
    expect(accepted.status).toBe(200);
    return { a, b, view: accepted.data };
};

it.each([
    ["일반 승리", ["9", "8", "K", "8"], "WIN", 100, 0, 100, 5, 21],
    ["상대 버스트", ["9", "8", "K", "8", "K"], "WIN", 10, 0, 10, 1, 21],
    ["내추럴 블랙잭", ["A", "8", "K", "8"], "BLACKJACK", 100, 0, 150, 7, 21],
    ["내추럴 타겟", ["A", "8", "A", "8"], "PERFECT_HAND", 100, 0, 150, 7, 22],
    ["행운의 숫자", ["9", "8", "K", "8"], "WIN", 10, 5, 15, 1, 21],
    ["내추럴과 행운의 숫자 중첩", ["A", "8", "10", "8"], "BLACKJACK", 100, 50, 200, 10, 21],
    ["무승부", ["9", "9", "8", "8"], "PUSH", 100, 0, 0, 0, 21],
    ["양쪽 버스트 무승부", ["K", "9", "9", "8", "K", "K"], "PUSH", 100, 0, 0, 0, 21]
])("%s의 실제 지급액과 수수료", (_label, ranks, result, bet, bonus, profit, fee, target) => withApi(async (context) => {
    const { request } = context;
    const luckyRank = ranks[0] === "A" ? 10 : 9;
    const setup = bonus ? () => context.seed((state) => {
        state.game.round.event = { type: "luckyNumber", luckyNumber: luckyRank };
    }) : undefined;
    const { a, b, view } = await deal(context, bet, setup);
    let current = view;
    if (ranks.length === 6) current = (await action(context, a.cookie, current, "hit")).data;
    current = (await action(context, a.cookie, current, "stand")).data;
    if (ranks.length >= 5) current = (await action(context, b.cookie, current, "hit")).data;
    const settled = await action(context, b.cookie, current, "stand");
    expect(settled.status).toBe(200);
    expect(settled.data.game.round.rulesVersion).toBe(RULES_VERSION);
    expect(hand(settled.data, one)).toMatchObject({
        result, paid: bet + profit - fee, settlement: { returnedPrincipal: bet, winningProfit: profit, grossPayout: bet + profit, fee }
    });
    expect(hand(settled.data, one).luckyBonus ?? 0).toBe(bonus);
    expect(hand(settled.data, two).settlement.fee).toBe(0);
    expect(chips(settled.data, one)).toBe(1200 + profit - fee);
    expect(settled.data.players[0].profit).toBe(profit - fee);
    expect(settled.data.players[0].peak).toBe(1200 + profit - fee);
    expect(settled.data.players[0].gold).toBe(result === "PUSH" ? 0 : 1);
    if ((result === "WIN" && !bonus) || result === "PUSH") {
        expect(settled.data.players.reduce((sum, { chips: balance }) => sum + balance, 0)).toBe(2400 - fee);
    }
    const history = await request("statistics/history", a.cookie);
    expect(history.data.rows.find(({ playerId }) => playerId === one).hands[0]).toEqual(hand(settled.data, one));
}, { deckFactory: ranksDeck(ranks), randomRound: (max) => max === 21 ? target - 15 : max - 1 }));

it("추가 확정 원금으로 한 번 정산하고 보험 및 6배 골드, 업적과 관전 순손익을 반영한다", () => withApi(async (context) => {
    const { request, repository, command, commandBody } = context;
    const { a, b, view } = await deal(context, 100);
    const gameId = view.game.id;
    const spec = (await request("spectate/auth", null, "POST", { password: "test-room" })).cookie;
    const grace = await command("game/ability/use", a.cookie, view, { gameId, specialId: "goldenGrace" });
    const blessing = await command("game/ability/use", a.cookie, grace.data, { gameId, abilityId: grace.data.game.abilities.items[0].id });
    expect(blessing.status).toBe(200);
    const offer = await action(context, a.cookie, blessing.data, "bet", 300);
    const call = await action(context, b.cookie, offer.data, "call");
    const stood = await action(context, a.cookie, call.data, "stand");
    const insurance = await command("game/ability/use", b.cookie, stood.data, { gameId, specialId: "insurance" });
    expect(insurance.status).toBe(200);
    const body = commandBody(insurance.data, { action: "stand" });
    const send = () => request("game/action", b.cookie, "POST", body);
    const results = await Promise.all([send(), send(), action(context, b.cookie, insurance.data, "stand")]);
    expect(results.filter(({ status }) => status === 200).length).toBeGreaterThanOrEqual(1);
    expect((await send()).status).toBe(200);
    const data = (await request("game/state", a.cookie)).data;
    expect(hand(data, one)).toMatchObject({ bet: 300, paid: 585, settlement: { returnedPrincipal: 300, winningProfit: 300, grossPayout: 600, fee: 15 } });
    expect(hand(data, two)).toMatchObject({ paid: 150, insuranceRefund: 150, settlement: { returnedPrincipal: 0, winningProfit: 0, grossPayout: 150, fee: 0 } });
    expect(data.game.round.goldReward).toEqual({ playerId: one, amount: 6 });
    expect(data.players.map(({ chips: balance, profit, gold }) => [balance, profit, gold])).toEqual([[1485, 285, 6], [1050, -150, 0]]);
    const history = await request("statistics/history", a.cookie);
    expect(history.data.rows).toHaveLength(2);
    const metrics = JSON.parse(await repository.read()).achievements.live.players;
    expect(metrics[one]).toMatchObject({ "bet.net": 285, "wallet.peakChips": 1485, "wallet.goldEarned": 6 });
    expect(metrics[two]["bet.net"]).toBe(-150);
    const spectator = await request("spectate/state", spec);
    expect(spectator.data.game.round.result[one]).toMatchObject({ paid: 585, net: 285, gold: 6, winningProfit: 300, settlementFee: 15 });
}, { randomAbility: () => 5, deckFactory: ranksDeck(["9", "8", "K", "8"]),
    repository: memoryRepository({}, { [one]: { specialAbilities: { goldenGrace: 1 } }, [two]: { specialAbilities: { insurance: 1 } } }) }));

it.each(["fold", "end", "version9"])("%s의 미수락 차액과 이전 기록을 보존한다", (mode) => withApi(async (context) => {
    const { command, request } = context;
    const { a, b, view } = await deal(context, 100, mode === "version9" ? () => context.seed((state) => { state.game.round.rulesVersion = 9; }) : undefined);
    const offer = await action(context, a.cookie, view, "bet", 150);
    const raised = await action(context, b.cookie, offer.data, "raise", 200);
    if (mode === "end") {
        const ended = await command("game/end", a.cookie, raised.data, { gameId: view.game.id });
        expect(ended.data.players.map(({ chips: balance }) => balance)).toEqual([1200, 1200]);
        expect((await request("statistics/history", a.cookie)).data.rows).toEqual([]);
        return;
    }
    const result = await action(context, a.cookie, raised.data, "fold");
    expect(result.status).toBe(200);
    const winner = hand(result.data, two);
    const fee = mode === "fold" ? 7 : 0;
    expect(winner).toMatchObject({ result: "FOLD_WIN", bet: 150, paid: 300 - fee });
    expect(result.data.players.map(({ chips: balance }) => balance)).toEqual([1050, 1350 - fee]);
    expect(result.data.game.round.goldReward).toEqual({ playerId: two, amount: 1 });
    const history = await request("statistics/history", a.cookie);
    const row = history.data.rows.find(({ playerId }) => playerId === two);
    if (mode === "version9") {
        expect(row.rulesVersion).toBe(9);
        expect(row.hands[0]).not.toHaveProperty("settlement");
    } else {
        expect(row.hands[0].settlement).toEqual({ returnedPrincipal: 150, winningProfit: 150, grossPayout: 300, fee: 7 });
    }
}, { deckFactory: ranksDeck(["9", "8", "K", "8"]) }));
