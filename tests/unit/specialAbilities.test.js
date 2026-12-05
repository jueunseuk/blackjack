import { expect, it } from "vitest";

import { abilityView, chooseCard, useAbility } from "../../server/game/abilities.js";
import { act, actionsFor, deal, newRound, publicHands } from "../../server/game/engine.js";
import { publicEvents } from "../../server/game/events.js";
import { eventCandidates, scoreHand } from "../../server/game/roundRules.js";
import { specialRefund } from "../../server/game/specialEffects.js";
import { PRECISION_VALUES } from "../../shared/abilities.js";
import { GAME_DEFAULTS, TARGET_SCORE_RANGE } from "../../shared/settings.js";

const [one, two] = ["PLAYER_ONE", "PLAYER_TWO"];
const targets = Array.from({ length: TARGET_SCORE_RANGE.max - TARGET_SCORE_RANGE.min + 1 }, (_, index) => TARGET_SCORE_RANGE.min + index);
const fixture = (ranks, { a = [], b = [], event = null, target = 21, enabled = true } = {}) => {
    const settings = { ...GAME_DEFAULTS, eventChance: 0, abilities: enabled };
    const inventories = Object.fromEntries([[one, a], [two, b]].map(([id, types]) => [id, types.map((type) => ({ id: id + type, type }))]));
    const assets = Object.fromEntries([one, two].map((id) => [id, { specialAbilities: { precision: 2, nullify: 2, insurance: 2 } }]));
    const round = newRound(1, 0, undefined, () => 0, { settings, inventories, random: () => target - 15 });
    Object.assign(round, { event, initialBet: 100, bets: { [one]: 100, [two]: 100 } });
    const players = Object.fromEntries([one, two].map((id) => [id, {
        chips: 1000, peak: 1000, rounds: 0, hands: 0, wins: 0, losses: 0, pushes: 0, blackjacks: 0, busts: 0, wagered: 0, profit: 0
    }]));
    const game = { settings, round, inventories };
    const state = { game, players };
    deal(state, 0, ranks.map((rank) => ({ rank, suit: "♠" })).reverse());
    const action = (id, name, amount) => {
        expect(actionsFor(state, id)).toContain(name);
        return act(state, id, name, round.events.length, amount);
    };
    const special = (id, specialId, input) => useAbility(game, id, { specialId, ...input }, round.events.length, { inventory: assets[id] });
    const normal = (id, type, input) => useAbility(game, id, { abilityId: id + type, ...input }, round.events.length);
    return { game, state, round, action, normal, special, assets };
};

it.each(targets)("목표 %i에서 모든 정밀 보정값과 복수 에이스의 최적점을 계산한다", (target) => {
    const ranks = ["A", "5", "A", "6", "-3", "7"];
    const event = { type: "negativeDay" };
    for (const adjustment of PRECISION_VALUES) {
        const { game, round, action, special } = fixture(ranks, { target, event });
        const [hand] = round.hands[one];
        expect(special(one, "precision", { adjustment })).toBeNull();
        const before = publicHands(round, one, one)[0];
        expect(before.natural).toBe(false);
        expect(publicHands(round, one, two)[0]).not.toHaveProperty("precision");
        action(one, "hit");
        const base = -4 + adjustment;
        const possibilities = [base, base + 10, base + 20];
        expect(scoreHand(hand, target, event).total).toBe(possibilities.findLast((points) => points <= target) ?? base);
        expect(publicHands(round, one, one)[0]).toMatchObject({ precision: adjustment, score: scoreHand(hand, target, event).total });
        expect(game.round.turn.id).toBe(one);
    }
});

it.each([0, -4, 4, "1", 1.5, null, undefined, NaN])("정밀 보정값 %s은 수량과 라운드 상태를 건드리지 않는다", (adjustment) => {
    const { round, special, assets } = fixture(["A", "5", "K", "6"]);
    expect(special(one, "precision", { adjustment })).toMatch(/보정값/);
    expect(assets[one].specialAbilities.precision).toBe(2);
    expect(round.specialUsed).toEqual({});
    expect(publicHands(round, one, one)[0].natural).toBe(true);
});

it.each([
    [null, "K", false], ["goldenCard", "7", false], ["negativeDay", "-3", false], [null, "-1", false],
    ["goldenCard", "7", true], [null, "A", false]
])("%s의 공개 %s를 보존하면서 무효화하고 스탠드가 끝난 차례를 유지한다", (kind, rank, reversed) => {
    const { round, special, action, assets } = fixture(["8", "7", "5", "7", rank, "4"], { event: kind && { type: kind } });
    action(one, "hit");
    const [hand] = round.hands[one];
    const id = hand.cards.at(-1).id;
    hand.cards.at(-1).reversed = reversed;
    action(one, "stand");
    expect(special(two, "nullify", { otherCardId: hand.cards[0].id })).toMatch(/공개 카드/);
    expect(assets[two].specialAbilities.nullify).toBe(2);
    expect(special(two, "nullify", { otherCardId: id })).toBeNull();
    expect(publicHands(round, one, two)[0]).not.toHaveProperty("score");
    expect(publicHands(round, one, two)[0].cards.at(-1)).toMatchObject({ id, rank, nullified: true, points: 0 });
    expect(publicHands(round, one, one)[0]).toMatchObject({ score: 13, soft: false, bust: false, done: true });
    expect(round.turn).toEqual({ id: two });
});

it.each([
    ["undo", 14], ["redraw", 11], ["choice", 18], ["copy", 28], ["reverse", 7]
])("정밀 보정과 %s를 같은 라운드에서 사용해도 점수 효과가 한 번씩만 적용된다", (type, expected) => {
    const { game, round, action, normal, special, assets } = fixture(["9", "5", "8", "6", "7", "-3", "4"], { a: [type] });
    action(one, "hit");
    expect(special(one, "precision", { adjustment: -3 })).toBeNull();
    const cardId = round.hands[one][0].cards.at(-1).id;
    expect(normal(one, type, { cardId })).toBeNull();
    if (type === "choice") {
        expect(special(one, "insurance")).toMatch(/먼저 완료/);
        expect(chooseCard(game, one, round.choice.options[0].id, 0)).toBeNull();
    }
    expect(special(one, "insurance")).toMatch(/이미 사용/);
    expect(assets[one].specialAbilities).toEqual({ precision: 1, nullify: 2, insurance: 2 });
    expect(publicHands(round, one, one)[0]).toMatchObject({ precision: -3, score: expected, natural: false });
    action(one, "stand");
    expect(publicHands(round, one, one)[0].bust).toBe(expected > 21);
});

it("제한 카드 수에 도달해도 정밀 보정을 적용하며 이후 스탠드와 새 라운드에서 정확히 처리한다", () => {
    const { game, round, action, special } = fixture(["4", "7", "4", "8", "4", "4", "4"], { event: { type: "limitedChoice" } });
    for (let index = 0; index < 3; index++) action(one, "hit");
    expect(special(one, "precision", { adjustment: 2 })).toBeNull();
    expect(publicHands(round, one, one)[0]).toMatchObject({ score: 22, precision: 2 });
    action(one, "stand");
    const [record] = action(two, "stand");
    expect(record.hands[0]).toMatchObject({ result: "BUST", precision: 2, score: 22 });
    const next = newRound(2, 0, round, undefined, { settings: game.settings, inventories: game.inventories });
    expect(next).toMatchObject({ hands: {}, specialUsed: {} });
});

it("정밀 보정으로 목표를 달성하면 일반 승리를 적용하고 최초 두 장의 특별 배당은 제한한다", () => {
    const { action, special } = fixture(["9", "7", "9", "8"]);
    expect(special(one, "precision", { adjustment: 3 })).toBeNull();
    action(one, "stand");
    const [a, b] = action(two, "stand");
    expect(a).toMatchObject({ specialAbility: "precision", hands: [{ result: "WIN", natural: false, paid: 200 }] });
    expect(b.goldEarned).toBeUndefined();
});

it.each(["undo", "redraw", "reverse", "copy"])("무효화한 실제 카드에 %s의 기존 규칙이 적용된다", (type) => {
    const { round, action, normal } = fixture(["8", "6", "8", "7", "9", "4"], { a: [type] });
    action(one, "hit");
    const [hand] = round.hands[one];
    const card = hand.cards.at(-1);
    card.nullified = true;
    expect(normal(one, type, { cardId: card.id })).toBeNull();
    const cards = publicHands(round, one, one)[0].cards;
    if (type === "undo" || type === "redraw") {
        expect(cards.map(({ id }) => id)).not.toContain(card.id);
        expect(cards.at(-1)).not.toHaveProperty("nullified");
    } else {
        expect(cards.at(-1)).toMatchObject({ nullified: true, points: 0 });
        if (type === "copy") expect(cards.at(-1)).toMatchObject({ copy: true, id: expect.not.stringMatching(card.id) });
    }
});

it.each(["swap", "erase"])("정밀 보정과 무효화가 저장된 채 %s를 적용해도 공개 범위와 종료 상태를 유지한다", (type) => {
    const { round, action, normal, special } = fixture(["8", "6", "8", "7", "6", "3"], { b: [type] });
    expect(special(one, "precision", { adjustment: -2 })).toBeNull();
    action(one, "hit");
    action(one, "stand");
    action(two, "hit");
    const [other] = round.hands[one];
    const card = other.cards.at(-1);
    expect(special(two, "nullify", { otherCardId: card.id })).toBeNull();
    expect(normal(two, type, type === "swap" ? { otherCardId: card.id, cardId: round.hands[two][0].cards.at(-1).id } : {})).toBeNull();
    expect(other).toMatchObject({ precision: -2, done: true, bust: false });
    expect(round.turn.id).toBe(two);
    if (type === "swap") expect(publicHands(round, two, one)[0].cards.at(-1)).toMatchObject({ id: card.id, nullified: true, points: 0 });
    else expect(round.discard.at(-1)).toMatchObject({ id: card.id, nullified: true });
    expect(publicEvents(round, two).at(-1).changes.find(({ playerId }) => playerId === one)).not.toHaveProperty("score");
});

it("공개 복제 카드도 무효화할 수 있고 원래 숫자 랭크의 행운 보상은 실제 카드만 센다", () => {
    const { round, action, normal, special } = fixture(["9", "5", "8", "6", "7"], { a: ["copy"], event: { type: "luckyNumber", luckyNumber: 7 }, target: 32 });
    action(one, "hit");
    const [hand] = round.hands[one];
    expect(normal(one, "copy", { cardId: hand.cards.at(-1).id })).toBeNull();
    action(one, "stand");
    expect(special(two, "nullify", { otherCardId: hand.cards.at(-1).id })).toBeNull();
    const [winner] = action(two, "stand");
    expect(winner.hands[0]).toMatchObject({ paid: 250, luckyBonus: 50 });
    expect(winner.hands[0].cards.at(-1)).toMatchObject({ rank: "7", nullified: true, copy: true, points: 0 });

    const actual = fixture(["9", "5", "8", "6", "7"], { event: { type: "luckyNumber", luckyNumber: 7 } });
    actual.action(one, "hit");
    actual.action(one, "stand");
    expect(actual.special(two, "nullify", { otherCardId: actual.round.hands[one][0].cards.at(-1).id })).toBeNull();
    expect(actual.action(two, "stand")[0].hands[0]).toMatchObject({ result: "WIN", paid: 250, luckyBonus: 50 });
});

it("마이너스 카드 무효화는 스탠드한 상대를 버스트 상태로 바꾼다", () => {
    const { round, action, special } = fixture(["K", "6", "Q", "7", "4", "-3"]);
    action(one, "hit");
    action(one, "hit");
    action(one, "stand");
    expect(round.hands[one][0].bust).toBe(false);
    expect(special(two, "nullify", { otherCardId: round.hands[one][0].cards.at(-1).id })).toBeNull();
    expect(publicHands(round, one, one)[0]).toMatchObject({ score: 24, bust: true, done: true });
});

it("일반 능력 설정이 꺼져도 충분한 보유량이 있으면 스페셜 능력을 쓸 수 있고 봉쇄에서는 두 종류가 모두 잠긴다", () => {
    const { game, round, normal, special, assets } = fixture(["8", "8", "9", "5"], { a: ["goldenBlessing"], enabled: false });
    expect(eventCandidates(game.settings, {}, true)).toContain("abilityLock");
    expect(eventCandidates(game.settings, {}, false)).not.toContain("abilityLock");
    expect(normal(one, "goldenBlessing")).toMatch(/사용하지 않습니다/);
    round.event = { type: "abilityLock" };
    expect(special(one, "insurance")).toMatch(/봉쇄/);
    expect(assets[one].specialAbilities.insurance).toBe(2);
    game.settings.abilities = true;
    expect(normal(one, "goldenBlessing")).toMatch(/봉쇄/);
    game.settings.abilities = false;
    round.event = null;
    expect(special(one, "insurance")).toBeNull();
    expect(abilityView(game, one, false, assets[one]).special).toMatchObject({ used: { [one]: "insurance" } });
});

it("보험은 최종 확정 원금에만 적용하고 특별 배당과 황금의 축복을 그대로 지급한다", () => {
    const { round, action, normal, special } = fixture(["5", "A", "4", "K"], { a: ["goldenBlessing"] });
    expect(normal(one, "goldenBlessing")).toBeNull();
    expect(special(one, "insurance")).toBeNull();
    action(one, "bet", 180);
    expect(special(two, "insurance")).toMatch(/차례/);
    action(two, "raise", 300);
    action(one, "call");
    action(one, "stand");
    expect(special(two, "insurance")).toBeNull();
    const [a, b] = action(two, "stand");
    expect(a).toMatchObject({ specialAbility: "insurance", totalBet: 300, hands: [{ result: "LOSE", paid: 150, insuranceRefund: 150 }] });
    expect(b).toMatchObject({ specialAbility: "insurance", hands: [{ result: "BLACKJACK", paid: 750 }], goldEarned: 2 });
    expect(b.hands[0]).not.toHaveProperty("insuranceRefund");
    expect(round.goldReward).toEqual({ playerId: two, amount: 2 });
});

it("폴드에는 보험을 적용하지 않고 미수락 차액은 제안자에게 돌려준다", () => {
    const { state, action, special } = fixture(["6", "8", "9", "K"]);
    expect(special(one, "insurance")).toBeNull();
    action(one, "bet", 140);
    action(two, "raise", 300);
    const [a, b] = action(one, "fold");
    expect(a.hands[0]).toMatchObject({ result: "FOLD_LOSS", paid: 0 });
    expect(a.hands[0]).not.toHaveProperty("insuranceRefund");
    expect(b.hands[0]).toMatchObject({ result: "FOLD_WIN", paid: 280 });
    expect(state.players[two].chips).toBe(1140);
});

it.each([["LOSE", 50], ["BUST", 50], ["WIN", 0], ["PUSH", 0], ["BLACKJACK", 0], ["FOLD_WIN", 0], ["FOLD_LOSS", 0]])(
    "확정 베팅 101칩인 %s 결과의 보험은 %i칩이다", (result, amount) => expect(specialRefund("insurance", result, 101)).toBe(amount)
);
