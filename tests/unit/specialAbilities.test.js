import { expect, it } from "vitest";

import { abilityView, chooseCard, useAbility } from "../../server/game/abilities.js";
import { act, actionsFor, deal, newRound, publicHands, RULES_VERSION } from "../../server/game/engine.js";
import { publicEvents } from "../../server/game/events.js";
import { eventCandidates, scoreHand, SINGLE_HAND_RULES_VERSION } from "../../server/game/roundRules.js";
import { specialRefund } from "../../server/game/specialEffects.js";
import { ABILITY_REWORK_VERSION, PRECISION_VALUES, SPECIAL_CHOICE } from "../../shared/abilities.js";
import { GAME_DEFAULTS, TARGET_SCORE_RANGE } from "../../shared/settings.js";

const [one, two] = ["PLAYER_ONE", "PLAYER_TWO"];
const targets = Array.from({ length: TARGET_SCORE_RANGE.max - TARGET_SCORE_RANGE.min + 1 }, (_, index) => TARGET_SCORE_RANGE.min + index);
const fixture = (ranks, { a = [], b = [], event = null, target = 21, enabled = true, rulesVersion = SINGLE_HAND_RULES_VERSION } = {}) => {
    const settings = { ...GAME_DEFAULTS, eventChance: 0, abilities: enabled };
    const inventories = Object.fromEntries([[one, a], [two, b]].map(([id, types]) => [id, types.map((type) => ({ id: id + type, type }))]));
    const assets = Object.fromEntries([one, two].map((id) => [id, {
        specialAbilities: { precision: 2, nullify: 2, insurance: 2, ...(rulesVersion === RULES_VERSION && { [SPECIAL_CHOICE]: 2 }),
            ...(rulesVersion >= ABILITY_REWORK_VERSION && { steal: 2, surgicalRemoval: 2 }) }
    }]));
    const round = newRound(1, 0, undefined, () => 0, { settings, inventories, random: () => target - 15 });
    Object.assign(round, { rulesVersion, event, initialBet: 100, bets: { [one]: 100, [two]: 100 } });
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
    const normal = (id, type, input, options) => useAbility(game, id, { abilityId: id + type, ...input }, round.events.length, options);
    return { game, state, round, action, normal, special, assets };
};

it.each([
    { name: "목표 달성 또는 초과", own: ["K", "9", "4"], candidates: ["4", "8", "-2"], expected: [27, 31, 21] },
    { name: "J·Q·K", own: ["8", "9"], candidates: ["J", "Q", "K"], expected: [27, 27, 27] },
    { name: "복수 에이스·마이너스", own: ["A", "A"], candidates: ["-1", "8", "A"], expected: [21, 20, 13], target: 21 },
    { name: "황금 카드", own: ["A", "7"], candidates: ["7", "2", "-3"], expected: [29, 27, 22], event: { type: "goldenCard" } },
    { name: "마이너스의 날로 초과 복구", own: ["K", "Q", "9"], candidates: ["-1", "-2", "-3"], expected: [27, 25, 23], event: { type: "negativeDay" } },
    { name: "복제·반전·보정 반영", own: ["A", "K", "6", "-2"], candidates: ["A", "7", "10"], expected: [27, 23, 26], modified: true },
    { name: "가이드의 30점 복구", own: ["10", "K", "Q"], candidates: ["5", "-1", "-3"], expected: [35, 29, 27] },
    { name: "가이드의 원하는 후보가 없는 경우", own: ["10", "K", "6"], candidates: ["5", "8", "10"], expected: [31, 34, 36] }
])("스페셜 선택은 $name 예상 점수를 현재 핸드 기준으로 계산한다", ({ own, candidates, expected, modified, event, target = 27 }) => {
    const { game, round, action, special, assets } = fixture([own[0], "5", own[1], "6", ...own.slice(2), ...candidates],
        { rulesVersion: RULES_VERSION, target, event });
    for (let i = 2; i < own.length; i++) action(one, "hit");
    const hand = round.hands[one][0];
    if (modified) {
        hand.cards[2].reversed = true;
        hand.cards[3].copy = true;
        hand.precision = 3;
    }
    const wallet = assets[one];
    expect(special(one, SPECIAL_CHOICE)).toBeNull();
    const choices = abilityView(game, one, false, wallet).choice.options;
    expect(choices.map(({ rank, previewScore }) => [rank, previewScore])).toEqual(candidates.map((rank, i) => [rank, expected[i]]));
    expect(abilityView(game, two, false).choice).toEqual({ playerId: one, ability: SPECIAL_CHOICE });
    expect(round.hands[two][0].cards).toHaveLength(2);
    expect(wallet.specialAbilities[SPECIAL_CHOICE]).toBe(1);
    expect(chooseCard(game, one, choices[1].id, 42)).toBeNull();
    expect(scoreHand(hand, target, event).total).toBe(expected[1]);
    expect(round.discard.map(({ id }) => id)).toEqual([choices[0].id, choices[2].id]);
    expect(round.hands[two][0].cards).toHaveLength(2);
    expect(round.turn.id).toBe(one);
    expect(wallet.specialAbilities[SPECIAL_CHOICE]).toBe(1);
});

it("제한된 선택은 내 마지막 한 자리만 확인하며 동일 랭크·문양의 실제 후보는 서로 다른 카드로 유지한다", () => {
    const { round, game, action, special, normal, assets } = fixture(["8", "6", "7", "8", "3", "2", "2", "5", "6", "4", "4", "4", "-2"],
        { rulesVersion: RULES_VERSION, event: { type: "limitedChoice" }, b: ["goldenBlessing"] });
    for (let i = 0; i < 3; i++) action(one, "hit");
    expect(special(one, SPECIAL_CHOICE)).toMatch(/한 장/);
    expect(assets[one].specialAbilities[SPECIAL_CHOICE]).toBe(2);
    action(one, "stand");
    action(two, "hit");
    action(two, "hit");
    expect(normal(two, "goldenBlessing")).toBeNull();
    expect(special(two, SPECIAL_CHOICE)).toBeNull();
    const options = round.choice.options;
    expect(options.map(({ rank, suit }) => [rank, suit])).toEqual(Array(3).fill(["4", "♠"]));
    expect(new Set(options.map(({ id }) => id)).size).toBe(3);
    expect(actionsFor({ game, players: {} }, two)).toEqual([]);
    expect(special(two, SPECIAL_CHOICE)).toMatch(/먼저 완료/);
    expect(chooseCard(game, two, options[0].id, 42)).toBeNull();
    expect(round.hands[two][0].cards).toHaveLength(5);
    expect(round.hands[one][0].cards).toHaveLength(5);
    expect(round.deck).toMatchObject([{ rank: "-2" }]);
});

it("후보 부족과 스페셜 사용 제한은 덱·보관함을 유지하며 이전 규칙에는 새 선택을 열지 않는다", () => {
    const stateFor = (extra, event = null, rulesVersion = RULES_VERSION) => fixture(["8", "6", "7", "8", ...extra], { event, rulesVersion });
    const short = stateFor(["4", "7"]);
    expect(short.special(one, SPECIAL_CHOICE)).toMatch(/세 장/);
    expect(short.round.deck).toHaveLength(2);
    expect(short.round.choice).toBeNull();
    expect(short.assets[one].specialAbilities[SPECIAL_CHOICE]).toBe(2);
    const locked = stateFor(["4", "7", "8"], { type: "abilityLock" });
    expect(locked.special(one, SPECIAL_CHOICE)).toMatch(/능력 봉쇄/);
    const old = stateFor(["4", "7", "8"], null, ABILITY_REWORK_VERSION);
    old.assets[one].specialAbilities[SPECIAL_CHOICE] = 1;
    expect(old.special(one, SPECIAL_CHOICE)).toMatch(/규칙/);
    const used = stateFor(["4", "7", "8"]);
    expect(used.special(two, SPECIAL_CHOICE)).toMatch(/자신의 카드/);
    expect(used.special(one, "insurance")).toBeNull();
    expect(used.special(one, SPECIAL_CHOICE)).toMatch(/이미 사용/);
    expect(used.assets[one].specialAbilities[SPECIAL_CHOICE]).toBe(2);
    const wagering = stateFor(["4", "7", "8"]);
    wagering.action(one, "bet", 140);
    expect(wagering.special(one, SPECIAL_CHOICE)).toMatch(/카드 조작/);
    const empty = stateFor(["4", "7", "8"]);
    empty.assets[one].specialAbilities[SPECIAL_CHOICE] = 0;
    expect(empty.special(one, SPECIAL_CHOICE)).toMatch(/보관함/);
    empty.action(one, "stand");
    empty.action(two, "stand");
    expect(empty.special(two, SPECIAL_CHOICE)).toMatch(/카드 조작/);
});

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

it.each(targets)("새 규칙 목표 %i에서 무효화는 숨은 카드나 판정 없이 대기하고 상대가 약해지면 0점으로 확정한다", (target) => {
    const { round, special, action, assets } = fixture(["7", "5", "5", "6", "2"], { target, rulesVersion: RULES_VERSION });
    action(one, "hit");
    action(one, "stand");
    const [other] = round.hands[one];
    const id = other.cards.at(-1).id;
    expect(special(two, "nullify", { otherCardId: other.cards[0].id })).toMatch(/공개 카드/);
    expect(special(two, "nullify", { otherCardId: id })).toBeNull();
    expect(assets[two].specialAbilities.nullify).toBe(1);
    expect(round.safeEffects).toEqual([{ playerId: two, targetId: one, type: "nullify", cardId: id }]);
    expect(publicHands(round, one, two)[0]).not.toHaveProperty("score");
    expect(publicHands(round, one, two)[0].cards.at(-1)).not.toHaveProperty("nullified");
    expect(publicEvents(round, two).at(-1)).toMatchObject({ pending: true, changes: [] });
    const [a, b] = action(two, "stand");
    expect(a.hands[0]).toMatchObject({ score: 12, result: "WIN" });
    expect(a.hands[0].cards.at(-1)).toMatchObject({ id, rank: "2", points: 0, nullified: true });
    expect(b.safeEffects[0]).toMatchObject({ status: "applied", cardId: id });
});

it.each([
    [["K", "5", "Q", "8", "4"], "4", "BUST"],
    [["K", "5", "Q", "8", "8", "4"], "4", "BUST"],
    [["8", "5", "7", "8", "-3"], "-3", "LOSE"]
])("상대가 강해지거나 강도가 그대로이면 무효화를 반환 대상으로 기록한다", (ranks, rank, result) => {
    const { round, action, special } = fixture(ranks, { rulesVersion: RULES_VERSION });
    for (let index = 4; index < ranks.length; index++) action(one, "hit");
    action(one, "stand");
    const target = round.hands[one][0].cards.at(-1);
    expect(target.rank).toBe(rank);
    expect(special(two, "nullify", { otherCardId: target.id })).toBeNull();
    const [a, b] = action(two, "stand");
    expect(a.hands[0].result).toBe(result);
    expect(a.hands[0].cards.at(-1)).not.toHaveProperty("nullified");
    expect(b.safeEffects[0]).toMatchObject({ status: "returned", cardId: target.id });
});

it("버전 7 랜덤 선택은 두 카드를 나눈 뒤 상대 버스트와 카드 턴을 그대로 처리한다", () => {
    const { game, action, normal } = fixture(["K", "8", "Q", "9", "4", "3"], {
        b: ["choice"], rulesVersion: ABILITY_REWORK_VERSION
    });
    action(one, "stand");
    expect(normal(two, "choice")).toBeNull();
    const { options } = abilityView(game, two, false).choice;
    expect(abilityView(game, one, false).choice).toEqual({ playerId: two });
    const restored = structuredClone(game);
    expect(chooseCard(restored, two, options[0].id, 0)).toBeNull();
    expect(restored.round.hands[one][0]).toMatchObject({ done: true, bust: true, extraDrawn: true });
    expect(restored.round.hands[one][0].cards.at(-1).id).toBe(options[1].id);
    expect(restored.round.hands[two][0].cards.at(-1).id).toBe(options[0].id);
    expect(restored.round.turn).toEqual({ id: two });
    expect(restored.round.discard).toHaveLength(0);
    expect(chooseCard(restored, two, options[1].id, 0)).toMatch(/선택 중/);
});

it.each(["choice", "forcedDraw", "donate"])("제한된 선택의 상대 카드 수 제한으로 %s가 잠긴다", (type) => {
    const { game, round, action, normal } = fixture(["8", "6", "7", "8", "2", "2", "-1", "4", "2", "3"], {
        b: [type], event: { type: "limitedChoice" }, rulesVersion: type === "choice" ? ABILITY_REWORK_VERSION : RULES_VERSION
    });
    for (let index = 0; index < 3; index++) action(one, "hit");
    action(one, "stand");
    action(two, "hit");
    expect(normal(two, type)).toMatch(/상대/);
    expect(round.hands[one][0].cards).toHaveLength(5);
    expect(game.inventories[two]).toHaveLength(1);
});

it("강제 드로우는 상대에게 새 카드를 공개하고 덱이 빈 요청에서는 소모하지 않는다", () => {
    const active = fixture(["K", "8", "Q", "8", "4"], { b: ["forcedDraw"], rulesVersion: RULES_VERSION });
    active.action(one, "stand");
    expect(active.normal(two, "forcedDraw")).toBeNull();
    const [hit] = publicEvents(active.round, two).findLast(({ type }) => type === "ABILITY_USED").changes;
    expect(hit.cards.at(-1).rank).toBe("4");
    expect(hit).not.toHaveProperty("score");
    expect(active.round.hands[one][0]).toMatchObject({ bust: false, done: false });
    expect(active.round.turn.id).toBe(two);
    const empty = fixture(["K", "8", "Q", "8"], { a: ["forcedDraw"], rulesVersion: RULES_VERSION });
    expect(empty.normal(one, "forcedDraw")).toMatch(/덱/);
    expect(empty.game.inventories[one]).toHaveLength(1);
});

it.each(["undo", "reverse", "copy", "donate"])("%s는 서버가 공개된 후보 중 한 장을 고르고 상태와 차감을 함께 확정한다", (type) => {
    const { round, action, normal } = fixture(["5", "6", "7", "8", "2", "3"], { a: [type], rulesVersion: RULES_VERSION });
    action(one, "hit");
    action(one, "hit");
    const [hand] = round.hands[one];
    const [first, last] = hand.cards.slice(2);
    expect(normal(one, type, { cardId: last.id })).toMatch(/무작위/);
    const selectFirst = (bound) => { expect(bound).toBe(2); return 0; };
    expect(normal(one, type, {}, { random: selectFirst })).toBeNull();
    expect(round.turn.id).toBe(one);
    expect(round.abilityUsed[one]).toBe(type);
    expect(publicEvents(round, two).at(-1)).toMatchObject({ targetIds: [first.id, last.id], selectedIds: [first.id] });
    if (type === "undo") expect(round.discard).toEqual([first]);
    if (type === "reverse") expect(hand.cards[2]).toMatchObject({ id: first.id, reversed: true });
    if (type === "copy") expect(hand.cards.at(-1)).toMatchObject({ rank: first.rank, copy: true, id: expect.not.stringMatching(first.id) });
    if (type === "donate") {
        expect(round.hands[two][0].cards.at(-1)).toBe(first);
        expect(hand.cards.map(({ id }) => id)).not.toContain(first.id);
    }
});

it("새 교환은 양쪽 후보에서 난수를 독립적으로 적용하고 카드의 ID와 효과를 보존한다", () => {
    const { round, action, normal } = fixture(["8", "6", "8", "8", "-3", "3", "2", "-1"], { b: ["swap"], rulesVersion: RULES_VERSION });
    action(one, "hit");
    action(one, "hit");
    action(one, "stand");
    action(two, "hit");
    action(two, "hit");
    const [other] = round.hands[one];
    const [own] = round.hands[two];
    const take = other.cards[2];
    take.reversed = true;
    const give = own.cards[3];
    const picks = [1, 0];
    expect(normal(two, "swap", {}, { random: () => picks.shift() })).toBeNull();
    expect(own.cards.at(-1)).toBe(take);
    expect(other.cards.at(-1)).toBe(give);
    expect(other.done).toBe(false);
    expect(round.turn.id).toBe(two);
});

it("정밀 제거는 공개한 복제 카드를 정확히 지정할 수 있고 두 장의 특별 배당을 되살리지 않는다", () => {
    const { round, special, normal, action } = fixture(["A", "7", "K", "8", "5"], { a: ["copy"], rulesVersion: RULES_VERSION });
    action(one, "hit");
    const [hand] = round.hands[one];
    const actual = hand.cards.at(-1);
    expect(normal(one, "copy")).toBeNull();
    const copy = hand.cards.at(-1);
    expect(special(one, "surgicalRemoval", { cardId: hand.cards[0].id })).toMatch(/공개 카드/);
    expect(special(one, "surgicalRemoval", { cardId: copy.id })).toBeNull();
    expect(hand.cards.at(-1)).toBe(actual);
    expect(round.discard).toHaveLength(0);
    const second = fixture(["A", "7", "K", "8", "5"], { rulesVersion: RULES_VERSION });
    second.action(one, "hit");
    const id = second.round.hands[one][0].cards.at(-1).id;
    expect(second.special(one, "surgicalRemoval", { cardId: id })).toBeNull();
    expect(publicHands(second.round, one, one)[0]).toMatchObject({ score: 21, natural: false });
});

it("양쪽이 예약한 강탈은 사용 순서대로 평가하고 첫 효과를 반영한 다음 두 번째 효과를 판정한다", () => {
    const { game, round, action, normal, special } = fixture(["4", "7", "4", "7", "6", "5"], {
        a: ["choice"], rulesVersion: ABILITY_REWORK_VERSION, event: { type: "luckyNumber", luckyNumber: 6 }
    });
    expect(normal(one, "choice")).toBeNull();
    const [six, five] = round.choice.options;
    expect(chooseCard(game, one, six.id, 0)).toBeNull();
    expect(special(one, "steal", { otherCardId: five.id })).toBeNull();
    action(one, "stand");
    expect(special(two, "steal", { otherCardId: six.id })).toBeNull();
    expect(round.hands[two][0].cards.at(-1).id).toBe(five.id);
    const [a, b] = action(two, "stand");
    expect(round.safeResults.map(({ playerId, status }) => [playerId, status])).toEqual([[one, "applied"], [two, "applied"]]);
    expect(a.hands[0]).toMatchObject({ score: 13, cards: [expect.any(Object), expect.any(Object), expect.objectContaining({ id: five.id })] });
    expect(b.hands[0]).toMatchObject({ score: 20, luckyBonus: 50, paid: 250 });
    expect(b.hands[0].cards.at(-1).id).toBe(six.id);
});

it("스탠드한 상대의 공개 카드를 강탈할 수 있고 내추럴을 잃는 강탈은 반환한다", () => {
    const { round, action, special } = fixture(["8", "A", "8", "K", "3"], { rulesVersion: RULES_VERSION });
    action(one, "hit");
    action(one, "stand");
    const [target] = round.hands[one];
    const cardId = target.cards.at(-1).id;
    expect(special(two, "steal", { otherCardId: cardId })).toBeNull();
    const [, b] = action(two, "stand");
    expect(b.safeEffects[0]).toMatchObject({ status: "returned" });
    expect(b.hands[0]).toMatchObject({ result: "BLACKJACK", paid: 250 });
});

it("안전 발동 예약의 대상이 사라지거나 폴드하면 예약 당시 카드에 효과를 덧붙이지 않는다", () => {
    const make = () => fixture(["4", "7", "4", "7", "6", "5"], { a: ["choice"], b: ["undo"], rulesVersion: ABILITY_REWORK_VERSION });
    const active = make();
    const prepare = ({ normal, special, round, game }) => {
        expect(normal(one, "choice")).toBeNull();
        const [six, five] = round.choice.options;
        expect(chooseCard(game, one, six.id, 0)).toBeNull();
        expect(special(one, "steal", { otherCardId: five.id })).toBeNull();
        return five.id;
    };
    const removed = prepare(active);
    active.action(one, "stand");
    expect(active.normal(two, "undo")).toBeNull();
    expect(active.action(two, "stand")[0].safeEffects[0]).toMatchObject({ cardId: removed, status: "returned" });
    const folded = make();
    prepare(folded);
    expect(folded.action(one, "fold")[0].safeEffects[0]).toMatchObject({ status: "skipped" });
});
