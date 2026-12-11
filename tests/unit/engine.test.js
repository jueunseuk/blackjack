import { describe, expect, it } from "vitest";

import { act, actionsFor, deal, DEFAULTS, IDS, isAmount, makeDeck, natural, NEGATIVE_RANKS, newRound, normalizeSettings, payout, publicHands, refundBets, RULES_VERSION, score, SUITS, validSettings } from "../../server/game/engine.js";
import { publicEvents } from "../../server/game/events.js";
import { deckComposition } from "../../shared/settings.js";
import { seedLegacyHands } from "../fixtures/legacy.js";

const [one, two] = IDS;
const cards = (...ranks) => ranks.map((rank, index) => ({ id: `${rank}-${index}`, rank, suit: "♠" }));
const setup = (ranks, { bet = 100, settings = {}, starter = 0, event = null } = {}) => {
    const { targetScore = 21, ...gameSettings } = settings;
    const round = newRound(1, 0, undefined, () => starter, { settings: { ...DEFAULTS, eventChance: 0 }, random: () => targetScore - 15 });
    round.event = event;
    round.initialBet = bet;
    round.bets = Object.fromEntries(IDS.map((id) => [id, bet]));
    const players = Object.fromEntries(IDS.map((id) => [id, { chips: 1000, peak: 1000, rounds: 0, hands: 0, wins: 0, losses: 0, pushes: 0, blackjacks: 0, busts: 0, wagered: 0, profit: 0 }]));
    const state = { players, game: { id: "test", round, settings: { ...DEFAULTS, ...gameSettings } } };
    expect(deal(state, 0, cards(...ranks).reverse())).toEqual([]);
    return { state, round, players };
};

const play = (state, ...actions) => actions.reduce((history, action, index) => {
    expect(history).toHaveLength(0);
    const { id } = state.game.round.turn;
    expect(actionsFor(state, id)).toContain(action);
    return act(state, id, action, index + 1);
}, []);

const results = (round) => IDS.map((id) => round.hands[id].map((hand) => hand.result));

describe("블랙잭 엔진", () => {
    it.each([
        [["7", "K"], 17, false], [["A", "6"], 17, true], [["A", "A", "9"], 21, true],
        [["A", "A", "9", "K"], 21, false], [["A", "6", "K"], 17, false], [["K", "Q", "2"], 22, false],
        [["-1", "-3"], -4, false], [["2", "-2"], 0, false], [["A", "9"], 20, true], [["A", "9", "3"], 13, false],
        [["A", "9", "3", "-2"], 21, true], [["A", "A", "-1", "-2"], 19, true], [["A", "K", "Q", "3"], 24, false]
    ])("%j 점수와 소프트 핸드 판정", (ranks, total, soft) => expect(score(cards(...ranks))).toEqual({ total, soft }));

    it("셔플은 멀티덱의 카드 구성을 보존하고 순서를 바꾼다", () => {
        const settings = { ...DEFAULTS, decks: 2, negativeCards: false };
        const ordered = makeDeck(settings, (size) => size - 1);
        const shuffled = makeDeck(settings, () => 0);
        const faces = (deck) => deck.map(({ rank, suit }) => `${rank}${suit}`);
        expect(ordered).toHaveLength(104);
        expect(new Set(faces(ordered)).size).toBe(52);
        expect(faces(shuffled)).not.toEqual(faces(ordered));
        expect(faces(shuffled).sort()).toEqual(faces(ordered).sort());
    });

    it.each([1, 2, 4, 6, 8])("%i덱에 사용 여부에 따라 52장 또는 64장과 정확한 무늬가 들어간다", (count) => {
        const settings = { ...DEFAULTS, decks: count };
        const standard = makeDeck({ ...settings, negativeCards: false });
        const extended = makeDeck(settings);
        expect(standard).toHaveLength(count * 52);
        expect(extended).toHaveLength(count * 64);
        for (const rank of NEGATIVE_RANKS) {
            expect(standard.filter((card) => card.rank === rank)).toEqual([]);
            const negatives = extended.filter((card) => card.rank === rank);
            expect(negatives).toHaveLength(count * 4);
            for (const suit of SUITS) expect(negatives.filter((card) => card.suit === suit)).toHaveLength(count);
        }
    });

    it.each([
        [1, [0, 0, 0], 52], [1, [6, 6, 6], 70], [2, [6, 3, 0], 122], [2, [4, 3, 6], 130],
        [4, [6, 6, 6], 280], [8, [6, 6, 6], 560]
    ])("%i덱의 종류별 개수 %j, 무늬 균형, 카드 ID를 검증한다", (decks, counts, total) => {
        const settings = { ...DEFAULTS, decks, negativeCardCounts: Object.fromEntries(NEGATIVE_RANKS.map((rank, index) => [rank, counts[index]])) };
        const deck = makeDeck(settings, (size) => size - 1);
        const { byRank, negative, standard, tenPoint } = deckComposition(settings);
        expect(deck).toHaveLength(total);
        expect(deckComposition(settings).total).toBe(total);
        expect(deckComposition({ ...settings, negativeCards: false })).toMatchObject({ total: decks * 52, negative: 0 });
        expect(standard).toBe(decks * 52);
        expect(tenPoint).toBe(deck.filter(({ rank }) => ["10", "J", "Q", "K"].includes(rank)).length);
        expect(negative).toBe(total - standard);
        const ids = deck.map(({ id }) => id);
        expect(new Set(ids).size).toBe(total);
        expect(ids.every((id) => /^[0-9a-f-]{36}$/.test(id))).toBe(true);
        expect(makeDeck({ ...settings, negativeCards: false }).every(({ rank }) => !NEGATIVE_RANKS.includes(rank))).toBe(true);
        const suitCounts = (pack, rank) => SUITS.map((suit) => pack.filter((card) => card.rank === rank && card.suit === suit).length);
        for (const [index, rank] of NEGATIVE_RANKS.entries()) {
            expect(byRank[rank]).toBe(counts[index] * decks);
            const acrossDecks = suitCounts(deck, rank);
            expect(acrossDecks.reduce((sum, count) => sum + count, 0)).toBe(byRank[rank]);
            expect(Math.max(...acrossDecks) - Math.min(...acrossDecks)).toBeLessThanOrEqual(1);
            for (let start = 0; start < deck.length; start += total / decks) {
                const pack = suitCounts(deck.slice(start, start + total / decks), rank);
                expect(pack.reduce((sum, count) => sum + count, 0)).toBe(counts[index]);
                expect(Math.max(...pack) - Math.min(...pack)).toBeLessThanOrEqual(1);
            }
        }
    });

    it("두 플레이어에게만 네 장을 배분하고 서버에서 불투명한 ID를 발급한다", () => {
        const { round } = setup(["A", "9", "6", "8", "J"]);
        expect(round).not.toHaveProperty("dealer");
        expect(round.deck).toMatchObject([{ rank: "J", suit: "♠" }]);
        expect(round.events.filter(({ type }) => type === "CARD_DEALT").map(({ playerId }) => playerId)).toEqual([one, two, one, two]);
        const dealt = IDS.flatMap((id) => round.hands[id][0].cards);
        expect(dealt.map(({ rank }) => rank)).toEqual(["A", "6", "9", "8"]);
        expect(new Set(dealt.map(({ id }) => id)).size).toBe(4);
        expect(dealt.every(({ id }) => /^[0-9a-f-]{36}$/.test(id))).toBe(true);
    });

    it.each([
        [["10", "9", "K", "9"], ["stand", "stand"], ["WIN", "LOSE"]],
        [["10", "J", "7", "9"], ["stand", "stand"], ["LOSE", "WIN"]],
        [["10", "J", "K", "Q"], ["stand", "stand"], ["PUSH", "PUSH"]],
        [["10", "J", "8", "Q", "4"], ["stand", "hit", "stand"], ["WIN", "BUST"]],
        [["10", "J", "K", "7", "4"], ["hit", "stand", "stand"], ["BUST", "WIN"]],
        [["10", "J", "K", "Q", "3", "5"], ["hit", "stand", "hit", "stand"], ["PUSH", "PUSH"]],
        [["A", "10", "J", "8", "3"], ["stand", "hit", "stand"], ["BLACKJACK", "LOSE"]],
        [["10", "A", "8", "J", "3"], ["hit", "stand", "stand"], ["LOSE", "BLACKJACK"]],
        [["A", "A", "K", "Q"], ["stand", "stand"], ["PUSH", "PUSH"]],
        [["-1", "-1", "-1", "-3"], ["stand", "stand"], ["WIN", "LOSE"]],
        [["-1", "-2", "2", "2"], ["stand", "stand"], ["WIN", "LOSE"]],
        [["-2", "-1", "2", "-2"], ["stand", "stand"], ["WIN", "LOSE"]],
        [["-1", "K", "-3", "K", "5"], ["stand", "hit", "stand"], ["WIN", "BUST"]]
    ])("%j 점수로 양쪽 핸드를 비교한다", (ranks, actions, expected) => {
        const { state, round } = setup(ranks);
        const settled = play(state, ...actions);
        expect(round.phase).toBe("ROUND_RESULT");
        expect(round.turn).toBeNull();
        expect(round).not.toHaveProperty("deck");
        expect(results(round)).toEqual(expected.map((result) => [result]));
        expect(settled).toHaveLength(2);
        expect(settled.every((row) => row.rulesVersion === RULES_VERSION && !Object.hasOwn(row, "dealer"))).toBe(true);
        expect(round.events.some(({ type }) => type.startsWith("DEALER"))).toBe(false);
    });

    it("모두 버스트하면 베팅금을 반환하고 각 핸드의 버스트를 집계한다", () => {
        const { state, players } = setup(["10", "J", "K", "Q", "3", "5"]);
        play(state, "hit", "stand", "hit", "stand");
        expect(players[one]).toMatchObject({ chips: 1000, pushes: 1, losses: 0, busts: 1, wagered: 100, profit: 0 });
        expect(players[two]).toMatchObject({ chips: 1000, pushes: 1, losses: 0, busts: 1, wagered: 100, profit: 0 });
    });

    it("두 플레이어 모두 내추럴이면 베팅금을 반환하고 블랙잭을 각자 집계한다", () => {
        const { state, players } = setup(["A", "A", "K", "Q"]);
        play(state, "stand", "stand");
        expect(players[one]).toMatchObject({ chips: 1000, pushes: 1, blackjacks: 1, wagered: 100 });
        expect(players[two]).toMatchObject({ chips: 1000, pushes: 1, blackjacks: 1, wagered: 100 });
        expect(natural(cards("A", "J"))).toBe(true);
        expect(natural(cards("A", "6", "4"))).toBe(false);
    });

    it.each([["WIN", "3:2", 200], ["BLACKJACK", "3:2", 250], ["BLACKJACK", "6:5", 220], ["PUSH", "3:2", 100], ["LOSE", "3:2", 0], ["BUST", "3:2", 0]])(
        "정수 배당 %s %s", (result, rate, total) => expect(payout(result, 100, rate)).toBe(total)
    );

    it("초기 공통 베팅에 설정한 블랙잭 배당을 적용한다", () => {
        const { state, players } = setup(["A", "9", "Q", "9"], { bet: 150, settings: { payout: "6:5" } });
        play(state, "stand", "stand");
        expect(players[one]).toMatchObject({ chips: 1180, wagered: 150, profit: 180, wins: 1, blackjacks: 1 });
        expect(players[two]).toMatchObject({ chips: 850, wagered: 150, profit: -150, losses: 1 });
    });

    it("새 규칙은 매 라운드에 선공 난수를 사용하고 이전 규칙은 교대한다", () => {
        const { round, state } = setup(["9", "8", "9", "8"], { starter: 1 });
        expect(round.starterId).toBe(two);
        expect(round.turn).toEqual({ id: two });
        play(state, "stand");
        expect(round.turn).toEqual({ id: one });
        expect(actionsFor(state, two)).toEqual([]);
        const next = newRound(2, 10, round, () => 1);
        expect(next.starterId).toBe(two);
        expect(newRound(3, 20, next, () => 0).starterId).toBe(one);
        expect(newRound(2, 10, { ...round, rulesVersion: 8 }, () => 1).starterId).toBe(one);
    });

    it.each(["double", "split"])("%s 요청은 새 라운드의 카드, 베팅, 차례에 영향을 주지 않는다", (action) => {
        const { state, round } = setup(["8", "10", "8", "7", "2", "3"]);
        const before = structuredClone(state);
        expect(actionsFor(state, one)).not.toContain(action);
        expect(() => act(state, one, action, 1)).toThrow("UNSUPPORTED_ACTION");
        expect(state).toEqual(before);
        expect(Object.values(round.hands).map((hands) => hands.length)).toEqual([1, 1]);
        expect(round.hands[one][0]).not.toHaveProperty("bet");
        expect(round).not.toHaveProperty("individualBets");
    });

    it("저장된 더블 다운은 베팅과 종료 상태를 보존해 해당 핸드를 다시 열지 않는다", () => {
        const { state, round, players } = setup(["5", "10", "6", "8", "-3"]);
        seedLegacyHands(state, one, { doubled: true });
        expect(players[one].chips).toBe(800);
        expect(round.hands[one][0]).toMatchObject({ bet: 200, done: true });
        expect(round.hands[one][0].cards).toHaveLength(3);
        expect(round.hands[two][0]).toMatchObject({ bet: 100, done: false });
        expect(round.turn).toEqual({ id: two, index: 0 });
        expect(actionsFor(state, one)).toEqual([]);
        expect(publicEvents(round, two).find(({ type }) => type === "CARD_DRAWN")).toMatchObject({ card: { rank: "-3" }, playerId: one });
    });

    it("저장된 스플릿은 각 핸드를 상대의 가장 강한 유효 핸드와 비교한다", () => {
        const { state, round, players } = setup(["10", "K", "10", "Q", "9", "A"]);
        seedLegacyHands(state, one, { split: true });
        expect(actionsFor(state, one)).toEqual(["stand", "fold"]);
        expect(round.turn).toEqual({ id: one, index: 0 });
        expect(play(state, "stand", "stand", "stand")).toHaveLength(2);
        expect(results(round)).toEqual([["LOSE", "WIN"], ["LOSE"]]);
        expect(players[one]).toMatchObject({ chips: 1000, hands: 2, wins: 1, losses: 1, blackjacks: 0, wagered: 200 });
        expect(players[two]).toMatchObject({ chips: 900, hands: 1, losses: 1, wagered: 100 });
    });

    it("상대가 전부 버스트하면 유효한 스플릿 핸드만 승리한다", () => {
        const { state, round, players } = setup(["8", "9", "8", "7", "K", "3", "K", "K"]);
        seedLegacyHands(state, one, { split: true });
        play(state, "hit", "stand", "stand", "hit", "stand");
        expect(results(round)).toEqual([["BUST", "WIN"], ["BUST"]]);
        expect(players[one]).toMatchObject({ chips: 1000, hands: 2, wins: 1, losses: 1, busts: 1 });
        expect(players[two]).toMatchObject({ chips: 900, losses: 1, busts: 1 });
    });

    it("스플릿 에이스는 일반 21에서 카드를 더 받거나 스탠드할 수 있다", () => {
        const { state, round } = setup(["A", "10", "A", "8", "K", "Q", "-3"]);
        seedLegacyHands(state, one, { split: true });
        expect(round.turn).toEqual({ id: one, index: 0 });
        expect(publicHands(round, one, one)).toMatchObject([{ score: 21, natural: false, done: false }, { score: 21, natural: false, done: false }]);
        play(state, "hit", "stand", "stand", "stand");
        expect(round.hands[one].map((hand) => [hand.cards.length, hand.done, hand.result])).toEqual([[3, true, "PUSH"], [2, true, "WIN"]]);
    });

    it("18점에서 23, 22, 19, 21점을 거쳐도 히트가 계속 가능하다", () => {
        const { state, round } = setup(["K", "9", "8", "8", "5", "-1", "-3", "2", "2"]);
        for (const total of [23, 22, 19, 21, 23]) {
            expect(actionsFor(state, one)).toContain("hit");
            play(state, "hit");
            expect(round.turn).toEqual({ id: one });
            expect(publicHands(round, one, one)[0]).toMatchObject({ score: total, done: false, bust: false });
        }
        expect(actionsFor(state, one)).toContain("fold");
        expect(actionsFor(state, one)).not.toContain("hit");
        play(state, "stand");
        expect(publicHands(round, one, one)[0]).toMatchObject({ score: 23, done: true, bust: true });
        expect(publicHands(round, one, two)[0]).not.toHaveProperty("bust");
    });

    it("마이너스 카드가 없어도 내추럴 이후 히트를 허용하고 내추럴을 해제한다", () => {
        const { state, round } = setup(["A", "9", "K", "8", "2", "10"], { settings: { negativeCards: false } });
        expect(publicHands(round, one, one)[0]).toMatchObject({ score: 21, natural: true });
        play(state, "hit", "hit");
        expect(publicHands(round, one, one)[0]).toMatchObject({ score: 23, natural: false, bust: false, done: false });
        expect(round.turn.id).toBe(one);
        play(state, "stand", "stand");
        expect(results(round)).toEqual([["BUST"], ["WIN"]]);
    });

    it("같은 마이너스 카드라도 단일 핸드에서 덱의 마지막 장까지 받을 수 있다", () => {
        const { state, round } = setup(["-1", "9", "-1", "8", "2"]);
        expect(actionsFor(state, one)).toEqual(["stand", "fold", "pass", "hit", "bet"]);
        play(state, "hit");
        expect(actionsFor(state, one)).toEqual(["stand", "fold", "pass", "bet"]);
        expect(publicHands(round, one, one)).toMatchObject([{ score: 0, done: false }]);
    });

    it("저장된 마이너스 스플릿은 점수와 공개 범위를 보존한다", () => {
        const pair = setup(["-3", "9", "-3", "8", "-2", "3"]);
        seedLegacyHands(pair.state, one, { split: true });
        expect(publicHands(pair.round, one, one)).toMatchObject([{ score: -5, done: false }, { score: 0, done: false }]);
        expect(publicHands(pair.round, one, two).map(({ cards: hand }) => hand.map(({ rank }) => rank))).toEqual([[undefined, "-2"], [undefined, "3"]]);
    });

    it("완료된 라운드의 잔액은 수동 조정분을 제외한 최고 보유 칩을 갱신한다", () => {
        const { state, players } = setup(["10", "8", "K", "J"]);
        players[one].chips += 4000;
        players[one].chipAdjustment = 4000;
        play(state, "stand", "stand");
        expect(players[one]).toMatchObject({ chips: 5100, peak: 1100, profit: 100 });
    });

    it("미정산 상태에서는 스플릿과 더블 다운의 추가 베팅도 모두 반환한다", () => {
        const { state, players } = setup(["8", "10", "8", "7", "K", "3", "A"]);
        seedLegacyHands(state, one, { split: true, doubled: true });
        expect(players[one].chips).toBe(700);
        refundBets(state);
        expect(players[one].chips).toBe(1000);
        expect(players[two].chips).toBe(1000);
    });

    it("이전 딜러 설정과 호환되며 새 설정에는 유효한 항목만 남긴다", () => {
        const legacy = { decks: 6, min: 10, max: 500, payout: "3:2", double: true, split: true, soft17: "Hit" };
        expect(validSettings(legacy)).toBe(false);
        expect(normalizeSettings(legacy)).toEqual(DEFAULTS);
        expect(normalizeSettings({ ...legacy, negativeCards: false, negativeCardCounts: { "-2": 0 } })).toMatchObject({
            negativeCards: false, negativeCardCounts: { "-1": 4, "-2": 0, "-3": 4 }
        });
        expect(normalizeSettings(legacy)).not.toHaveProperty("soft17");
        expect(validSettings({ ...DEFAULTS, decks: 3 })).toBe(false);
        expect(validSettings({ ...DEFAULTS, min: 17 })).toBe(false);
        expect(validSettings({ ...DEFAULTS, negativeCards: false })).toBe(true);
        expect(validSettings({ ...DEFAULTS, negativeCards: "false" })).toBe(false);
        expect(isAmount(50, 10, 50)).toBe(true);
        expect(isAmount(55, 10, 100)).toBe(false);
    });
});

describe("라운드 목표 점수", () => {
    it.each([
        [["A", "K"], [21, 21, 21]], [["A", "A"], [12, 22, 22]], [["A", "K", "4"], [15, 25, 25]],
        [["A", "K", "8"], [19, 19, 29]], [["A", "K", "8", "-3"], [16, 16, 26]]
    ])("%j에서 목표 21·25·30별로 에이스를 다시 계산한다", (ranks, totals) => {
        expect([21, 25, 30].map((targetScore) => score(cards(...ranks), targetScore).total)).toEqual(totals);
    });

    const naturalPairs = {
        15: ["K", "5"], 16: ["Q", "6"], 17: ["A", "6"], 18: ["K", "8"], 19: ["A", "8"], 20: ["K", "Q"], 21: ["A", "K"], 22: ["A", "A"]
    };

    it.each(Array.from({ length: 21 }, (_, index) => index + 15))("목표 %i점에서 점수 비교와 실제 배당을 확인한다", (targetScore) => {
        const pair = naturalPairs[targetScore];
        const [first, second] = pair ?? ["K", "Q"];
        const extra = pair ? [] : targetScore <= 30 ? [String(targetScore - 20)] : ["K", targetScore === 31 ? "A" : String(targetScore - 30)];
        const ranks = [first, "2", second, "3", ...extra];
        const settings = { targetScore, payout: "6:5" };
        const { state, round, players } = setup(ranks, { settings });
        expect(publicHands(round, one, one, targetScore)[0].natural).toBe(Boolean(pair));
        const actions = [...extra.map(() => "hit"), "stand", "stand"];
        const resolved = play(state, ...actions);
        const result = pair ? targetScore === 21 ? "BLACKJACK" : "PERFECT_HAND" : "WIN";
        expect(resolved[0]).toMatchObject({ targetScore, hands: [{ score: targetScore, result, paid: pair ? 220 : 200 }] });
        expect(players[one].chips).toBe(pair ? 1120 : 1100);
        expect(players[two].chips).toBe(900);
    });

    it("목표 25점 초과에서 마이너스 카드와 에이스로 복구한 뒤에도 턴을 유지한다", () => {
        const targetScore = 25;
        const { state, round } = setup(["K", "9", "Q", "8", "8", "-1", "-3", "A", "2"], { settings: { targetScore } });
        for (const points of [28, 27, 24, 25, 27]) {
            play(state, "hit");
            expect(round.turn.id).toBe(one);
            expect(publicHands(round, one, one, targetScore)[0]).toMatchObject({ score: points, done: false, bust: false });
        }
        play(state, "stand");
        expect(publicHands(round, one, one, targetScore)[0]).toMatchObject({ score: 27, done: true, bust: true });
        play(state, "stand");
        expect(results(round)).toEqual([["BUST"], ["WIN"]]);
    });

    it.each([
        [["K", "K", "Q", "Q", "4", "3"], ["hit", "stand", "hit", "stand"], [24, 23], ["WIN", "LOSE"]],
        [["K", "K", "Q", "Q", "5", "4"], ["hit", "stand", "hit", "stand"], [25, 24], ["WIN", "LOSE"]],
        [["K", "K", "Q", "Q", "5", "5"], ["hit", "stand", "hit", "stand"], [25, 25], ["PUSH", "PUSH"]],
        [["K", "K", "Q", "Q", "8", "7"], ["hit", "stand", "hit", "stand"], [28, 27], ["PUSH", "PUSH"]],
        [["-1", "-1", "-1", "-2"], ["stand", "stand"], [-2, -3], ["WIN", "LOSE"]]
    ])("목표 25점에서 %j의 결과를 정산한다", (ranks, actions, totals, expected) => {
        const { state, round } = setup(ranks, { settings: { targetScore: 25 } });
        const resolved = play(state, ...actions);
        expect(resolved.map((row) => row.hands[0].score)).toEqual(totals);
        expect(results(round)).toEqual(expected.map((result) => [result]));
        if (totals.every((total) => total > 25)) expect(resolved.every((row) => row.hands[0].bust && row.hands[0].paid === 100)).toBe(true);
    });

    it("목표 22점에서 최초 두 장의 22점이 히트로 만든 22점에 우선한다", () => {
        const { state, round, players } = setup(["A", "K", "A", "Q", "2"], { settings: { targetScore: 22 } });
        const resolved = play(state, "stand", "hit", "stand");
        expect(results(round)).toEqual([["PERFECT_HAND"], ["LOSE"]]);
        expect(resolved.map((row) => row.hands[0])).toMatchObject([{ score: 22, natural: true, paid: 250 }, { score: 22, natural: false, paid: 0 }]);
        expect(players[one]).toMatchObject({ perfectHands: 1, blackjacks: 0, wins: 1 });
    });

    it.each([false, true])("퍼펙트 핸드에 추가 카드를 받으면 일반 배당을 적용한다(저장된 더블 다운=%s)", (doubled) => {
        const targetScore = 20;
        const { state, round } = setup(["K", "9", "Q", "7", "-1"], { settings: { targetScore } });
        expect(publicHands(round, one, one, targetScore)[0].natural).toBe(true);
        if (doubled) seedLegacyHands(state, one, { doubled });
        const record = play(state, ...(doubled ? ["stand"] : ["hit", "stand", "stand"]));
        expect(record[0].hands[0]).toMatchObject({ natural: false, score: 19, result: "WIN", paid: doubled ? 400 : 200 });
    });

    it("스플릿 핸드는 사용자 지정 목표를 따르며 두 장으로 달성해도 일반 배당을 받는다", () => {
        const targetScore = 20;
        const { state, round } = setup(["10", "9", "10", "8", "J", "8"], { settings: { targetScore } });
        seedLegacyHands(state, one, { split: true });
        expect(publicHands(round, one, one, targetScore)).toMatchObject([{ score: 20, natural: false }, { score: 18, natural: false }]);
        expect(play(state, "stand", "stand", "stand")[0].hands).toMatchObject([{ result: "WIN", paid: 200 }, { result: "WIN", paid: 200 }]);
    });

    it("목표가 25점인 스플릿 에이스는 각 핸드의 점수를 독립적으로 계산한다", () => {
        const targetScore = 25;
        const { state, round } = setup(["A", "10", "A", "9", "K", "4", "4"], { settings: { targetScore } });
        seedLegacyHands(state, one, { split: true });
        play(state, "hit");
        expect(publicHands(round, one, one, targetScore)).toMatchObject([{ score: 25, natural: false }, { score: 15, natural: false }]);
        expect(play(state, "stand", "stand", "stand")[0].hands).toMatchObject([{ result: "WIN" }, { result: "LOSE" }]);
    });

    it("두 장의 목표 달성으로 비기거나 폴드로 이기면 특별 배당을 지급하지 않는다", () => {
        const settings = { targetScore: 20 };
        const tied = setup(["K", "10", "Q", "J"], { settings });
        expect(play(tied.state, "stand", "stand").map((row) => row.hands[0])).toMatchObject(
            [{ natural: true, result: "PUSH", paid: 100 }, { natural: true, result: "PUSH", paid: 100 }]
        );
        const folded = setup(["K", "8", "Q", "7"], { settings });
        expect(play(folded.state, "stand", "fold")[0].hands[0]).toMatchObject({ natural: true, result: "FOLD_WIN", paid: 200 });
    });
});

describe("이벤트 정산", () => {
    it("황금 카드로 목표 25점을 처음 두 장으로 달성하면 특별 배당을 적용한다", () => {
        const { state, round } = setup(["A", "K", "7", "9"], { settings: { targetScore: 25 }, event: { type: "goldenCard" } });
        expect(publicHands(round, one, two)[0].cards.every((card) => card.isHidden && !Object.hasOwn(card, "points"))).toBe(true);
        expect(play(state, "stand", "stand")[0]).toMatchObject({
            targetScore: 25, event: { type: "goldenCard" }, hands: [{ natural: true, result: "PERFECT_HAND", paid: 250, score: 25 }]
        });
    });

    it("행운의 숫자는 특별 배당과 합산하고 패자는 받지 않는다", () => {
        const event = { type: "luckyNumber", luckyNumber: 10 };
        const { state } = setup(["A", "10", "10", "9"], { event });
        const [win, lose] = play(state, "stand", "stand");
        expect(win.hands[0]).toMatchObject({ result: "BLACKJACK", paid: 300, luckyBonus: 50 });
        expect(lose.hands[0]).toMatchObject({ result: "LOSE", paid: 0 });
        expect(lose.hands[0]).not.toHaveProperty("luckyBonus");
    });

    it.each(["stand", "fold"])("행운 카드가 있어도 무승부 또는 폴드(%s)에는 추가 배당이 없다", (action) => {
        const { state } = setup(["K", "Q", "10", "10"], { event: { type: "luckyNumber", luckyNumber: 10 } });
        const ledger = play(state, "stand", action);
        expect(ledger.every((row) => !Object.hasOwn(row.hands[0], "luckyBonus"))).toBe(true);
        expect(ledger.map((row) => row.hands[0].paid)).toEqual(action === "stand" ? [100, 100] : [200, 0]);
    });

    it("행운 보상은 저장된 더블 다운의 실제 베팅액과 카드에 적용한다", () => {
        const { state } = setup(["K", "8", "6", "7", "5"], { event: { type: "luckyNumber", luckyNumber: 5 } });
        seedLegacyHands(state, one, { doubled: true });
        const [winner] = play(state, "stand");
        expect(winner.hands[0]).toMatchObject({ result: "WIN", bet: 200, luckyBonus: 100, paid: 500 });
    });

    it("행운 보상은 벳·레이즈·콜로 맞춘 금액에서 저장된 스플릿의 승리 핸드에 지급한다", () => {
        const { round, state } = setup(["7", "6", "7", "9", "9", "3"], { event: { type: "luckyNumber", luckyNumber: 7 } });
        act(state, one, "bet", 1, 150);
        act(state, two, "raise", 2, 200);
        act(state, one, "call", 3);
        seedLegacyHands(state, one, { split: true });
        const [winner] = play(state, "stand", "stand", "stand");
        expect(winner.hands).toMatchObject([{ result: "WIN", bet: 200, luckyBonus: 100, paid: 500 }, { result: "LOSE", bet: 200, paid: 0 }]);
        expect(winner.hands[1]).not.toHaveProperty("luckyBonus");
        expect(round.goldReward).toEqual({ playerId: one, amount: 1 });
    });

    it("제한된 선택에서 다섯 장에 도달해도 카드 차례를 유지한다", () => {
        const { state, round } = setup(["8", "5", "8", "6", "7", "2", "-1", "2"], { event: { type: "limitedChoice" } });
        play(state, "hit", "hit", "hit");
        expect(actionsFor(state, one)).not.toContain("hit");
        expect(round.turn).toEqual({ id: one });
        expect(round.hands[one]).toHaveLength(1);
        expect(round.hands[one][0].cards).toHaveLength(5);
        play(state, "stand", "hit");
        expect(round.hands[two][0].cards).toHaveLength(3);
    });

    it("제한된 선택은 저장된 스플릿에서도 핸드마다 5장으로 제한한다", () => {
        const { state, round } = setup(["8", "5", "8", "6", "7", "2", "-1", "2", "3", "4"], { event: { type: "limitedChoice" } });
        seedLegacyHands(state, one, { split: true });
        play(state, "hit", "hit", "hit");
        expect(actionsFor(state, one)).not.toContain("hit");
        expect(round.turn).toEqual({ id: one, index: 0 });
        expect(round.hands[one].map((hand) => hand.cards.length)).toEqual([5, 2]);
        play(state, "stand", "hit");
        expect(round.hands[one][1].cards).toHaveLength(3);
    });
});

describe("플레이어별 카드 공개", () => {
    it("상대의 초기 카드와 점수를 조회 및 행동 이벤트에서 숨기고 추가 카드는 공개한다", () => {
        const { state, round } = setup(["A", "10", "5", "8", "-3", "8"]);
        const own = publicHands(round, one, one)[0];
        const hidden = own.cards.map(({ id }) => ({ id, isHidden: true }));
        expect(own).toMatchObject({ cards: [{ rank: "A" }, { rank: "5" }], score: 16, soft: true, natural: false });
        expect(publicHands(round, one, two)[0]).toEqual({ cards: hidden, bet: 100, done: false });
        play(state, "hit", "hit", "stand");
        const reloaded = JSON.parse(JSON.stringify(round));
        expect(publicHands(reloaded, one, two)[0]).toEqual({ cards: [...hidden, { id: round.hands[one][0].cards[2].id, rank: "-3", suit: "♠" }, { id: round.hands[one][0].cards[3].id, rank: "8", suit: "♠" }], bet: 100, done: true });
        const privateLog = publicEvents(reloaded, two).filter(({ playerId }) => playerId === one);
        expect(privateLog.filter(({ type }) => type === "CARD_DEALT").map(({ card }) => card)).toEqual(hidden);
        expect(privateLog.filter(({ type }) => type === "CARD_DRAWN").map(({ card }) => card.rank)).toEqual(["-3", "8"]);
        expect(privateLog.filter(({ type }) => type === "HAND_STOOD")).toEqual([{ sequence: expect.any(Number), type: "HAND_STOOD", at: 3, playerId: one, handIndex: 0 }]);
        expect(privateLog.every((event) => ["score", "reason", "natural"].every((key) => !Object.hasOwn(event, key)))).toBe(true);
        expect(publicEvents(reloaded, one).find(({ type }) => type === "HAND_STOOD")).toMatchObject({ score: 21, reason: "stand" });
        expect(actionsFor(state, one)).toEqual([]);
        expect(actionsFor(state, two)).toContain("stand");
    });

    it("스플릿으로 이동한 초기 카드는 계속 가리고 새 카드만 공개한다", () => {
        const { state, round } = setup(["8", "10", "8", "7", "3", "K"]);
        const originals = publicHands(round, one, two)[0].cards;
        seedLegacyHands(state, one, { split: true });
        const handCards = publicHands(round, one, two).map(({ cards: hand }) => hand);
        expect(handCards).toEqual([[originals[0], { id: expect.any(String), rank: "3", suit: "♠" }], [originals[1], { id: expect.any(String), rank: "K", suit: "♠" }]]);
        const added = publicEvents(round, two).filter(({ type, card, playerId }) => type === "CARD_DEALT" && playerId === one && !card.isHidden);
        expect(added.map(({ card, handIndex }) => [card.rank, handIndex])).toEqual([["3", 0], ["K", 1]]);
        play(state, "stand", "stand", "stand");
        const reveals = publicEvents(round, two).filter(({ type, playerId }) => type === "CARD_REVEALED" && playerId === one);
        expect(reveals.map(({ card, handIndex }) => [card.id, card.rank, handIndex])).toEqual([[originals[0].id, "8", 0], [originals[1].id, "8", 1]]);
        expect(publicEvents(round, two).at(-1).type).toBe("ROUND_SETTLED");
        expect(publicHands(round, one, two).map((hand) => [hand.score, hand.cards[0].rank, hand.cards[0].isHidden])).toEqual([[11, "8", undefined], [18, "8", undefined]]);
    });

    it("내추럴 블랙잭도 자발적으로 핸드를 마칠 때까지 비공개 카드가 유지된다", () => {
        const { state, round } = setup(["A", "A", "K", "Q"]);
        expect(publicHands(round, one, one)[0]).toMatchObject({ natural: true, score: 21, done: false });
        expect(publicHands(round, one, two)[0]).not.toHaveProperty("natural");
        expect(round.events.some(({ type }) => type === "CARD_REVEALED")).toBe(false);
        play(state, "stand", "stand");
        const events = publicEvents(round, two).filter(({ playerId, type }) => playerId === one && type !== "BET_DEBIT");
        expect(events[0].card).toEqual({ id: expect.any(String), isHidden: true });
        expect(events[1].card).toEqual({ id: expect.any(String), isHidden: true });
        expect(events[2]).toMatchObject({ type: "TURN_CHANGED" });
        expect(events[2]).not.toHaveProperty("reason");
        expect(events.filter(({ type }) => type === "CARD_REVEALED").map(({ card }) => card.rank)).toEqual(["A", "K"]);
    });
});
