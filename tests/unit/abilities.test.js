import { expect, it } from "vitest";

import { abilityView, chooseCard, dealAbilities, useAbility } from "../../server/game/abilities.js";
import { act, actionsFor, deal, newRound, publicHands } from "../../server/game/engine.js";
import { publicEvents } from "../../server/game/events.js";
import { SINGLE_HAND_RULES_VERSION } from "../../server/game/roundRules.js";
import { GAME_DEFAULTS } from "../../shared/settings.js";
import { ABILITIES } from "../../shared/strategy.js";
import { seedLegacyHands } from "../fixtures/legacy.js";

const [one, two] = ["PLAYER_ONE", "PLAYER_TWO"];
const fixture = (ranks, { a = ["undo"], b = [], event = null, target = 21 } = {}) => {
    const settings = { ...GAME_DEFAULTS, eventChance: 0 };
    const inventories = Object.fromEntries([[one, a], [two, b]].map(([id, types]) => [id, types.map((type) => ({ id: id + type, type }))]));
    const round = newRound(1, 0, undefined, () => 0, { settings, inventories, random: () => target - 15 });
    Object.assign(round, { rulesVersion: SINGLE_HAND_RULES_VERSION, event, initialBet: 100, bets: { [one]: 100, [two]: 100 } });
    const players = Object.fromEntries([one, two].map((id) => [id, {
        chips: 1000, peak: 1000, rounds: 0, hands: 0, wins: 0, losses: 0, pushes: 0, blackjacks: 0, busts: 0, wagered: 0, profit: 0
    }]));
    const game = { id: "ability-game", settings, round, inventories };
    const state = { game, players };
    deal(state, 0, ranks.map((rank) => ({ rank, suit: "♠" })).reverse());
    const action = (id, name) => {
        expect(actionsFor(state, id)).toContain(name);
        return act(state, id, name, round.events.length);
    };
    const ability = (id, type, cardId, otherCardId, options) => useAbility(game, id, { abilityId: id + type, cardId, otherCardId }, round.events.length, options);
    return { game, round, state, action, ability };
};

it.each([1, 3, 10])("같은 종류를 포함해 %i개씩 독립 지급하고 인스턴스 ID를 구분한다", (abilityCount) => {
    let index = 0;
    const draw = (bound) => {
        expect(bound).toBe(Object.keys(ABILITIES).length);
        return Math.floor(index++ / abilityCount);
    };
    const settings = { ...GAME_DEFAULTS, abilityCount };
    expect(dealAbilities({ ...settings, abilities: false }, draw)).toEqual({ [one]: [], [two]: [] });
    const inventories = dealAbilities(settings, draw);
    expect(inventories[one].map(({ type }) => type)).toEqual(Array(abilityCount).fill("undo"));
    expect(inventories[two].map(({ type }) => type)).toEqual(Array(abilityCount).fill("redraw"));
    expect(new Set(Object.values(inventories).flat().map(({ id }) => id)).size).toBe(abilityCount * 2);
});

it("열 무작위 지급 위치가 Choice를 제외한 열 종류에 일대일 대응한다", () => {
    let index = 0;
    const items = dealAbilities({ ...GAME_DEFAULTS, abilityCount: 10 }, (bound) => {
        expect(bound).toBe(10);
        return index++ % bound;
    });
    expect(Object.values(items).map((inventory) => inventory.map(({ type }) => type))).toEqual(Array(2).fill(Object.keys(ABILITIES)));
    expect(Object.values(items).flat().map(({ type }) => type)).not.toContain("choice");
});

it("소거는 상대 공개 카드만 무작위로 제거해 버스트와 행운의 숫자를 다시 계산한다", () => {
    const { game, round, action, ability } = fixture(["8", "6", "9", "8", "7", "-1"], { b: ["erase"], event: { type: "luckyNumber", luckyNumber: 7 } });
    expect(ability(two, "erase")).toMatch(/차례/);
    action(one, "hit");
    action(one, "hit");
    action(one, "stand");
    const [hand] = round.hands[one];
    const [first, second, lucky, last] = hand.cards;
    expect(hand.bust).toBe(true);
    expect(abilityView(game, two, false).items[0].targetIds).toEqual([lucky.id, last.id]);
    expect(ability(two, "erase", first.id)).toMatch(/무작위/);
    round.specialUsed[two] = "insurance";
    expect(ability(two, "erase", undefined, undefined, { random: (bound) => { expect(bound).toBe(2); return 0; } })).toBeNull();
    expect(hand.cards).toEqual([first, second, last]);
    expect(hand).toMatchObject({ done: true, bust: false });
    expect(round.turn).toEqual({ id: two });
    expect(round.discard).toEqual([lucky]);
    expect(round.deck).toHaveLength(0);
    const event = publicEvents(round, two).at(-1);
    expect(event).toMatchObject({ ability: "erase", removedCard: { id: lucky.id }, targetIds: [lucky.id, last.id] });
    expect(event.changes[0]).not.toHaveProperty("score");
    expect(event.changes[0].cards.slice(0, 2).every(({ isHidden }) => isHidden)).toBe(true);
    const [winner] = action(two, "stand");
    expect(winner.hands[0]).toMatchObject({ result: "WIN", paid: 200 });
    expect(winner.hands[0]).not.toHaveProperty("luckyBonus");
});

it("소거는 공개 카드가 없으면 소모하지 않고 공개 복제 카드를 실제 버림 더미에 추가하지 않는다", () => {
    const { game, round, action, ability } = fixture(["4", "6", "7", "8", "2"], { a: ["copy"], b: ["erase"] });
    action(one, "hit");
    const [hand] = round.hands[one];
    const original = hand.cards.at(-1);
    expect(ability(one, "copy", original.id)).toBeNull();
    const copy = hand.cards.at(-1);
    action(one, "stand");
    const cards = hand.cards.splice(2);
    expect(ability(two, "erase")).toMatch(/공개 카드/);
    expect(game.inventories[two]).toHaveLength(1);
    hand.cards.push(...cards);
    expect(ability(two, "erase", undefined, undefined, { random: () => 1 })).toBeNull();
    expect(hand.cards.at(-1)).toBe(original);
    expect(hand.cards).not.toContain(copy);
    expect(round.discard).toEqual([]);
    expect(game.inventories[two]).toEqual([]);
});

it("되돌리기는 공개 카드만 제거하고 에이스를 재계산하며 내추럴 자격을 되살리지 않는다", () => {
    const { game, round, action, ability } = fixture(["A", "9", "K", "7", "7"]);
    expect(ability(one, "undo")).toMatch(/공개 카드/);
    action(one, "hit");
    const last = round.hands[one][0].cards.at(-1);
    expect(ability(one, "undo")).toBeNull();
    expect(round.discard).toEqual([last]);
    expect(round.deck).toHaveLength(0);
    expect(round.turn).toEqual({ id: one });
    expect(publicHands(round, one, one)[0]).toMatchObject({ score: 21, natural: false });
    expect(abilityView(game, one, false).items).toHaveLength(0);
    action(one, "stand");
    expect(action(two, "stand")[0].hands[0]).toMatchObject({ result: "WIN", paid: 200 });
});

it("재추첨은 덱 한 장을 제자리에서 교체하고 행운의 숫자에서 제거한 카드를 제외한다", () => {
    const { game, round, action, ability } = fixture(["K", "8", "5", "7", "7", "5"], { a: ["redraw"], target: 25, event: { type: "luckyNumber", luckyNumber: 7 } });
    action(one, "hit");
    const before = [...round.hands[one][0].cards];
    expect(ability(one, "redraw")).toBeNull();
    expect(round.discard[0]).toBe(before.at(-1));
    expect(round.hands[one][0].cards).toMatchObject([before[0], before[1], { rank: "5", initial: false }]);
    expect(publicEvents(round, two).at(-1).changes[0].cards[2].rank).toBe("5");
    expect(round.deck).toHaveLength(0);
    expect(game.inventories[one]).toHaveLength(0);
    action(one, "stand");
    expect(action(two, "stand")[0].hands[0]).not.toHaveProperty("luckyBonus");
});

it("덱이 부족하면 선택과 재추첨을 거절하고 Ace 반전도 소모하지 않는다", () => {
    const { game, round, action, ability } = fixture(["K", "8", "6", "7", "A"], { a: ["choice", "redraw", "reverse"] });
    expect(ability(one, "choice")).toMatch(/두 장/);
    action(one, "hit");
    expect(ability(one, "redraw")).toMatch(/덱/);
    expect(ability(one, "reverse")).toMatch(/에이스/);
    expect(game.inventories[one]).toHaveLength(3);
    expect(round.abilityUsed).toEqual({});
});

it.each([
    ["negativeDay", "-3", 6], ["goldenCard", "7", -14], [null, "8", -8], [null, "-1", 1]
])("%s 효과에서 %s의 유효 점수를 %i로 반전한다", (type, rank, points) => {
    const { round, action, ability } = fixture(["9", "8", "6", "7", rank], { a: ["reverse"], event: type && { type } });
    action(one, "hit");
    expect(ability(one, "reverse")).toBeNull();
    expect(publicHands(round, one, two)[0].cards.at(-1)).toMatchObject({ rank, points, reversed: true });
    expect(publicHands(round, one, one)[0].score).toBe(15 + points);
});

it.each([
    ["negativeDay", "-3", -6], ["goldenCard", "7", 14], ["luckyNumber", "7", 7], [null, "A", 1]
])("%s 효과에서 공개 %s를 가상 카드로 복제한다", (type, rank, points) => {
    const event = type && { type, ...(type === "luckyNumber" && { luckyNumber: 7 }) };
    const { round, action, ability } = fixture(["5", "2", "5", "3", rank], { a: ["copy"], event, target: 35 });
    action(one, "hit");
    const hand = round.hands[one][0];
    const source = hand.cards.at(-1);
    expect(ability(one, "copy", hand.cards[0].id)).toMatch(/공개 카드/);
    expect(ability(one, "copy", source.id)).toBeNull();
    expect(hand.cards.at(-1)).toMatchObject({ rank, copy: true, initial: false });
    expect(hand.cards.at(-1).id).not.toBe(source.id);
    expect(round.deck).toHaveLength(0);
    expect(publicHands(round, one, one)[0].score).toBe(10 + points * 2 + (rank === "A" ? 20 : 0));
    action(one, "stand");
    const [winner] = action(two, "stand");
    if (type === "luckyNumber") expect(winner.hands[0]).toMatchObject({ paid: 250, luckyBonus: 50 });
});

it("복제는 반전된 이벤트 카드의 효과를 유지하되 가상 카드 자체를 대상으로 삼을 수 없다", () => {
    const { round, game, action, ability } = fixture(["K", "8", "6", "7", "7"], { a: ["copy"], event: { type: "goldenCard" } });
    action(one, "hit");
    const source = round.hands[one][0].cards.at(-1);
    Object.assign(source, { reversed: true, copy: true });
    expect(abilityView(game, one, false).items[0].reason).toMatch(/실제 공개/);
    delete source.copy;
    expect(ability(one, "copy", source.id)).toBeNull();
    expect(publicHands(round, one, two)[0].cards.slice(-2)).toMatchObject([{ points: -14, reversed: true }, { points: -14, reversed: true, copy: true }]);
});

it("교환은 이미 스탠드한 핸드의 버스트를 다시 계산하고 행운 카드의 실제 새 소유자에게 보상한다", () => {
    const { round, action, ability } = fixture(["K", "7", "Q", "9", "4", "-1"], { b: ["swap"], event: { type: "luckyNumber", luckyNumber: 4 } });
    action(one, "hit");
    action(one, "stand");
    action(two, "hit");
    const [theirHand] = round.hands[one];
    const [ownHand] = round.hands[two];
    const give = ownHand.cards.at(-1);
    const take = theirHand.cards.at(-1);
    expect(theirHand.bust).toBe(true);
    expect(ability(two, "swap", give.id, theirHand.cards[0].id)).toMatch(/공개 카드/);
    expect(ability(two, "swap", give.id, take.id)).toBeNull();
    expect(theirHand).toMatchObject({ done: true, bust: false });
    expect(theirHand.cards.at(-1)).toBe(give);
    expect(ownHand.cards.at(-1)).toBe(take);
    expect(round.turn.id).toBe(two);
    const [opponent, mine] = publicEvents(round, two).at(-1).changes.toReversed();
    expect(opponent).not.toHaveProperty("score");
    expect(opponent).not.toHaveProperty("bust");
    expect(opponent.cards.slice(0, 2).every((card) => card.isHidden)).toBe(true);
    expect(mine.score).toBe(20);
    expect(action(two, "stand")[1].hands[0]).toMatchObject({ result: "WIN", luckyBonus: 50, paid: 250 });
});

it("교환은 반전된 황금 카드를 동일 ID와 점수 그대로 이동한다", () => {
    const { round, action, ability } = fixture(["K", "8", "6", "7", "7", "2"], { a: ["reverse"], b: ["swap"], target: 30, event: { type: "goldenCard" } });
    action(one, "hit");
    expect(ability(one, "reverse")).toBeNull();
    action(one, "stand");
    action(two, "hit");
    const take = round.hands[one][0].cards.at(-1);
    expect(ability(two, "swap", round.hands[two][0].cards.at(-1).id, take.id)).toBeNull();
    expect(publicHands(round, two, one)[0].cards.at(-1)).toMatchObject({ id: take.id, points: -14, reversed: true });
});

it("제한된 선택에서 다섯 장을 가진 양쪽 핸드의 교환을 허용한다", () => {
    const ranks = ["K", "7", "Q", "8", "2", "-1", "4", "-2", "5", "3"];
    const { round, action, ability } = fixture(ranks, { b: ["swap"], event: { type: "limitedChoice" } });
    for (let index = 0; index < 3; index++) action(one, "hit");
    action(one, "stand");
    for (let index = 0; index < 3; index++) action(two, "hit");
    const from = round.hands[two][0].cards.at(-1);
    const to = round.hands[one][0].cards.at(-1);
    expect(ability(two, "swap", from.id, to.id)).toBeNull();
    expect(round.hands[one][0].cards).toHaveLength(5);
    expect(round.hands[two][0].cards).toHaveLength(5);
});

it("제한된 선택의 5장에서는 되돌리기와 재추첨을 허용하고 선택·복제를 막는다", () => {
    const ranks = ["K", "8", "6", "7", "2", "3", "4", "5", "6"];
    const options = { a: ["undo", "redraw", "choice", "copy"], event: { type: "limitedChoice" } };
    const f = fixture(ranks, options);
    for (let index = 0; index < 3; index++) f.action(one, "hit");
    expect(actionsFor(f.state, one)).not.toContain("hit");
    expect(actionsFor(f.state, one)).toContain("stand");
    expect(f.ability(one, "choice")).toMatch(/최대 5장/);
    expect(f.ability(one, "copy")).toMatch(/최대 5장/);
    expect(abilityView(f.game, one, false).items.find(({ type }) => type === "redraw")).not.toHaveProperty("reason");
    expect(f.ability(one, "undo")).toBeNull();
    f.action(one, "hit");
    expect(f.round.hands[one][0].cards).toHaveLength(5);
    expect(f.round.turn.id).toBe(one);
});

it("저장된 스플릿은 다음 핸드에서도 라운드당 한 번의 능력 제한을 유지한다", () => {
    const { state, game, round, action, ability } = fixture(["8", "7", "8", "6", "5", "4", "2"], { a: ["redraw", "reverse"] });
    seedLegacyHands(state, one, { split: true });
    expect(ability(one, "redraw")).toBeNull();
    action(one, "stand");
    expect(round.turn).toEqual({ id: one, index: 1 });
    expect(ability(one, "reverse")).toMatch(/이미 사용/);
    expect(abilityView(game, one, false).items[0].reason).toMatch(/이미 사용/);
});

it("능력 봉쇄·비활성 차례·일시 정지에서는 인벤토리를 유지한다", () => {
    const { game, ability } = fixture(["K", "8", "6", "7"], { a: ["goldenBlessing"], b: ["goldenBlessing"], event: { type: "abilityLock" } });
    expect(ability(one, "goldenBlessing")).toMatch(/능력 봉쇄/);
    expect(abilityView(game, one, true).items[0].reason).toMatch(/연결/);
    game.round.event = null;
    expect(ability(two, "goldenBlessing")).toMatch(/자신의 카드 조작/);
    expect(game.inventories[one]).toHaveLength(1);
    expect(game.inventories[two]).toHaveLength(1);
});

it("선택은 후보 두 장을 고정하고 한 장만 공개한 뒤 다시 카드 차례를 돌려준다", () => {
    const { game, round, state, action, ability } = fixture(["K", "8", "Q", "9", "7", "-1", "3"], {
        a: ["choice", "redraw"], b: ["copy"], target: 25, event: { type: "limitedChoice" }
    });
    expect(ability(one, "choice")).toBeNull();
    expect(round.choice).not.toHaveProperty("handIndex");
    const { options } = abilityView(game, one, false).choice;
    expect(options.map((card) => card.rank)).toEqual(["7", "-1"]);
    expect(abilityView(game, two, false).choice).toEqual({ playerId: one });
    expect(publicEvents(round, two).at(-1).changes).toEqual([]);
    expect(abilityView(JSON.parse(JSON.stringify(game)), one, false).choice.options).toEqual(options);
    expect(actionsFor(state, one)).toEqual([]);
    expect(ability(one, "redraw")).toMatch(/먼저 완료/);
    expect(chooseCard(game, two, options[0].id, 1)).toMatch(/본인/);
    expect(chooseCard(game, one, "missing", 1)).toMatch(/두 카드/);
    expect(chooseCard(game, one, options[1].id, 2)).toBeNull();
    expect(round.choice).toBeNull();
    expect(round.discard[0]).toMatchObject(options[0]);
    expect(JSON.stringify(publicEvents(round, two))).not.toContain(options[0].id);
    expect(publicHands(round, one, two)[0].cards.at(-1)).toEqual(options[1]);
    action(one, "hit");
    expect(round.hands[one][0].cards).toHaveLength(4);
});
