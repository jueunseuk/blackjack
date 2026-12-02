import { describe, expect, it } from "vitest";

import { act, actionsFor, deal, DEFAULTS, IDS, isAmount, makeDeck, natural, newRound, outcome, payout, score, validSettings } from "../../server/game/engine.js";

const cards = (...ranks) => ranks.map((rank, index) => ({ id: index, rank, suit: "♠" }));
const setup = (ranks, settings = {}) => {
    const round = newRound(1, 0);
    for (const id of IDS) round.bets[id] = 100;
    const players = Object.fromEntries(IDS.map((id) => [id, { chips: 1000, peak: 1000, rounds: 0, hands: 0, wins: 0, losses: 0, pushes: 0, blackjacks: 0, busts: 0, wagered: 0, profit: 0 }]));
    const state = { players, game: { id: "test", round, settings: { ...DEFAULTS, ...settings } } };
    const history = deal(state, 0, cards(...ranks).reverse());
    return { state, round, players, history };
};

describe("블랙잭 엔진", () => {
    it.each([
        [["7", "K"], 17, false], [["A", "6"], 17, true], [["A", "A", "9"], 21, true],
        [["A", "A", "9", "K"], 21, false], [["A", "6", "K"], 17, false], [["K", "Q", "2"], 22, false]
    ])("%j 점수와 소프트 여부", (ranks, total, soft) => expect(score(cards(...ranks))).toEqual({ total, soft }));

    it("덱 수와 카드 ID, 재현 가능한 셔플", () => {
        const ordered = makeDeck(2, (size) => size - 1);
        const shuffled = makeDeck(2, () => 0);
        expect(new Set(ordered.map(({ id }) => id)).size).toBe(104);
        expect(shuffled).not.toEqual(ordered);
        expect(shuffled.map(({ id }) => id).sort()).toEqual(ordered.map(({ id }) => id).sort());
    });

    it("내추럴과 일반 21, 버스트, 무승부 우선순위", () => {
        expect(natural(cards("A", "J"))).toBe(true);
        expect(natural(cards("A", "6", "4"))).toBe(false);
        expect(outcome({ cards: cards("A", "K"), split: true }, cards("A", "Q"))).toBe("LOSE");
        expect(outcome({ cards: cards("A", "K") }, cards("A", "Q"))).toBe("PUSH");
        expect(outcome({ cards: cards("K", "K", "3") }, cards("J", "J", "2"))).toBe("BUST");
    });

    it.each([["WIN", "3:2", 200], ["BLACKJACK", "3:2", 250], ["BLACKJACK", "6:5", 220], ["PUSH", "3:2", 100], ["LOSE", "3:2", 0]])("정수 배당 %s %s", (result, rate, total) => expect(payout(result, 100, rate)).toBe(total));

    it("히트로 21 자동 종료, 스탠드로 다음 차례", () => {
        const { state, round } = setup(["8", "10", "10", "3", "8", "7", "K"]);
        expect(round.turn.id).toBe(IDS[0]);
        act(state, IDS[0], "hit", 1);
        expect(round.turn.id).toBe(IDS[1]);
        expect(act(state, IDS[1], "stand", 2)).toHaveLength(2);
        expect(round.hands[IDS[0]][0].result).toBe("WIN");
    });

    it("더블 다운은 추가 차감 후 한 장만 받음", () => {
        const { state, round, players } = setup(["5", "10", "10", "6", "8", "7", "K"]);
        act(state, IDS[0], "double", 1);
        expect(players[IDS[0]].chips).toBe(800);
        expect(round.hands[IDS[0]][0]).toMatchObject({ bet: 200, done: true });
        expect(round.hands[IDS[0]][0].cards).toHaveLength(3);
    });

    it("스플릿 핸드를 별도로 진행하고 정산", () => {
        const { state, round, players } = setup(["8", "10", "10", "8", "8", "7", "K", "5"]);
        act(state, IDS[0], "split", 1);
        expect(actionsFor(state, IDS[0])).toEqual(["hit", "stand", "double"]);
        expect(round.turn.index).toBe(0);
        act(state, IDS[0], "stand", 2);
        expect(round.turn.index).toBe(1);
        act(state, IDS[0], "stand", 3);
        act(state, IDS[1], "stand", 4);
        expect(round.hands[IDS[0]].map((hand) => hand.result)).toEqual(["WIN", "LOSE"]);
        expect(players[IDS[0]]).toMatchObject({ chips: 1000, hands: 2, wins: 1, losses: 1 });
    });

    it("스플릿 에이스는 한 장만 받고 21도 일반 승리", () => {
        const { state, round } = setup(["A", "10", "10", "A", "8", "7", "K", "Q"]);
        act(state, IDS[0], "split", 1);
        expect(round.turn.id).toBe(IDS[1]);
        act(state, IDS[1], "stand", 2);
        expect(round.hands[IDS[0]].map((hand) => [hand.cards.length, hand.done, hand.result])).toEqual([[2, true, "WIN"], [2, true, "WIN"]]);
    });

    it.each([["Hit", 3], ["Stand", 2]])("딜러 소프트 17 %s", (soft17, length) => {
        const { state, round } = setup(["10", "10", "A", "8", "8", "6", "2"], { soft17 });
        act(state, IDS[0], "stand", 1);
        act(state, IDS[1], "stand", 2);
        expect(round.dealer).toHaveLength(length);
    });

    it("딜러 내추럴을 플레이어 차례 전에 정산", () => {
        const { round, history } = setup(["A", "10", "A", "K", "8", "Q"]);
        expect(round.phase).toBe("ROUND_RESULT");
        expect(history.map(({ hands }) => hands[0].result)).toEqual(["PUSH", "LOSE"]);
    });

    it("설정 및 베팅 범위 검증", () => {
        expect(validSettings(DEFAULTS)).toBe(true);
        expect(validSettings({ ...DEFAULTS, decks: 3 })).toBe(false);
        expect(validSettings({ ...DEFAULTS, min: 17 })).toBe(false);
        expect(isAmount(50, 10, 50)).toBe(true);
        expect(isAmount(55, 10, 100)).toBe(false);
    });
});
