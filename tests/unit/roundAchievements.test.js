import { expect, it } from "vitest";
import { emptyMetrics } from "../../server/achievements/metrics.js";
import { appendRun, cardFacts, newRuns, recordPairMetrics, recordRoundMetrics, runTotals } from "../../server/achievements/roundMetrics.js";

it("원래 랭크와 일반 문양에서 복제 카드를 제외한다", () => {
    const cards = ["7", "7", "7", "-1", "-2", "-3"].map((rank, i) => ({ rank, suit: ["♠","♥","♦","♣"][i % 4], reversed: true }));
    expect(cardFacts([...cards, { rank: "7", copy: true }])).toMatchObject({ size: 6, tripleSevens: true, fourOfAKind: false, allSuits: false, trio: true });
});
it("확인한 연패 뒤 승리를 두 수집 구간에 걸쳐 연결하고 공백에서 끊는다", () => {
    const a = {}, b = {};
    for (const kind of ["loss","loss","loss"]) appendRun(a, kind);
    for (const kind of ["loss","loss","win","win"]) appendRun(b, kind);
    expect(runTotals(a, b)).toEqual({ recovery: 5, win: 2 });
    appendRun(a, "gap");
    expect(runTotals(a, b).recovery).toBe(2);
});
it("공동 점수에는 정상 유효 핸드만, 능력에는 양쪽의 같은 라운드 사용만 센다", () => {
    const bucket = emptyMetrics(), runs = newRuns();
    const round = (id, score, result, fields) => recordRoundMetrics(bucket, runs,
        { playerId: id, rulesVersion: 7, hands: [{ score, result }], ...fields });
    recordPairMetrics(bucket, round("PLAYER_ONE", 22, "PUSH", { ability: "copy" }), round("PLAYER_TWO", 22, "PUSH", {}));
    expect(bucket.group["score.sameValid"]).toBeUndefined();
    recordPairMetrics(bucket, round("PLAYER_ONE", 21, "BLACKJACK", {}), round("PLAYER_TWO", 20, "LOSE", { ability: "undo" }));
    expect(bucket.group["ability.bothUsed"]).toBeUndefined();
    expect(bucket.players.PLAYER_ONE).toMatchObject({ "score.naturalWins": 1, "score.onePointWins": 1 });
    round("PLAYER_ONE", 21, "FOLD_WIN", { specialAbility: "insurance" });
    expect(bucket.players.PLAYER_ONE["score.exact.21"]).toBe(1);
});

it("보존된 실제 마이너스 카드는 과거 획득의 하한이고 같은 카드의 실시간 획득과 겹치지 않는다", () => {
    const row = { playerId: "PLAYER_ONE", hands: [{ result: "WIN", cards: [
        { rank: "-1" }, { rank: "-1", copy: true }, { rank: "-2" }
    ] }] };
    const bucket = emptyMetrics();
    recordRoundMetrics(bucket, newRuns(), row);
    expect(bucket.players.PLAYER_ONE["settled.negative.gained"]).toBe(2);
    recordRoundMetrics(bucket, newRuns(), row, { "negative.gained": 3 });
    expect(bucket.players.PLAYER_ONE["settled.negative.gained"]).toBe(5);
});
