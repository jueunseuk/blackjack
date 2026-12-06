import { expect, it } from "vitest";

import { createBroadcast, recordScore, summarizeRound } from "../../server/services/broadcast.js";

const [a, b] = ["PLAYER_ONE", "PLAYER_TWO"];
const names = { [a]: "하나", [b]: "둘" };
const gold = { [a]: 0, [b]: 0 };
const stateOf = () => ({ seats: {}, players: { [a]: { chips: 100 }, [b]: { chips: 100 } }, ready: {} });
const rows = (outcome, other, paid, secondPaid) => [
    { playerId: a, totalBet: 50, goldEarned: 2, hands: [{ result: outcome, paid, luckyBonus: 5 }] },
    { playerId: b, totalBet: 50, hands: [{ result: other, paid: secondPaid, insuranceRefund: 25 }] }
];

it("확정 지급에서 원금을 제외하며 정상·폴드 승리와 공동 푸시를 집계한다", () => {
    const result = summarizeRound(rows("BLACKJACK", "LOSE", 130, 25));
    const score = { rounds: 0, draws: 0, wins: { [a]: 0, [b]: 0 }, net: { [a]: 0, [b]: 0 } };
    expect(result[a]).toMatchObject({ bet: 50, paid: 130, net: 80, gold: 2, lucky: 5 });
    expect(result[b]).toMatchObject({ net: -25, insurance: 25 });
    recordScore(score, result);
    recordScore(score, summarizeRound(rows("FOLD_LOSS", "FOLD_WIN", 0, 100)));
    recordScore(score, summarizeRound(rows("PUSH", "PUSH", 50, 50)));
    expect(score).toEqual({ rounds: 3, draws: 1, wins: { [a]: 1, [b]: 1 }, net: { [a]: 30, [b]: 25 } });
});

it("오래된 공개 커서는 192건으로 잘린 로그를 재생하지 않고 최신 스냅샷으로 복구한다", async () => {
    let state = stateOf();
    const broadcast = createBroadcast({ readBroadcast: async () => ({ before: JSON.stringify(state), gold }) }, names, "isolated");
    let first;
    for (let now = 1; now <= 250; now++) {
        const before = state;
        state = structuredClone(state);
        state.ready[a] = !state.ready[a];
        await broadcast.update(before, state, { now, rows: [] });
        if (!first) first = (await broadcast.read(null, now)).cursor;
    }
    expect(state.broadcast.events).toHaveLength(192);
    const recovered = await broadcast.read(first, 250);
    expect(recovered).toMatchObject({ reset: true, sequence: 250, events: [] });
    expect(recovered.recent).toHaveLength(192);
    expect((await broadcast.read(recovered.cursor, 250)).events).toEqual([]);
});
