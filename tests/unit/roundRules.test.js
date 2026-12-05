import { expect, it } from "vitest";

import { cardPoints, chooseRoundRules, eventCandidates, hasCardRoom, luckyBonus, natural, score } from "../../server/game/roundRules.js";
import { GAME_DEFAULTS } from "../../shared/settings.js";

const cards = (...ranks) => ranks.map((rank, index) => ({ id: String(index), rank, suit: "♠" }));
const sequence = (...values) => (bound) => {
    const value = values.shift();
    expect(value).toBeGreaterThanOrEqual(0);
    expect(value).toBeLessThan(bound);
    return value;
};

it.each(Array.from({ length: 21 }, (_, index) => index + 15))("정수 목표 %i를 추첨하고 에이스와 마이너스를 해당 목표로 계산한다", (target) => {
    expect(chooseRoundRules({ ...GAME_DEFAULTS, eventChance: 0 }, {}, sequence(target - 15))).toEqual({ targetScore: target, event: null });
    const hand = cards("A", "A", "K", "-2");
    expect(score(hand, target)).toEqual({ total: target < 20 ? 10 : target < 30 ? 20 : 30, soft: target >= 20 });
    expect(score(cards("K", "K", "K", "K"), target)).toEqual({ total: 40, soft: false });
});

it.each([10, 30, 50])("%i%% 발생 여부에 정확한 경계를 적용한다", (eventChance) => {
    const settings = { ...GAME_DEFAULTS, eventChance };
    expect(chooseRoundRules(settings, {}, sequence(0, eventChance - 1, 0)).event).toEqual({ type: "negativeDay" });
    expect(chooseRoundRules(settings, {}, sequence(20, eventChance)).event).toBeNull();
});

it("100%에서는 실제 설정과 남은 인벤토리로 후보를 균등하게 추첨한다", () => {
    const settings = { ...GAME_DEFAULTS, eventChance: 100 };
    const inventory = { PLAYER_ONE: [{ type: "undo" }], PLAYER_TWO: [] };
    const candidates = eventCandidates(settings, inventory);
    expect(candidates).toEqual(["negativeDay", "goldenCard", "luckyNumber", "limitedChoice", "abilityLock"]);
    for (const [index, type] of candidates.entries()) {
        expect(chooseRoundRules(settings, inventory, sequence(20, 99, index, 0)).event.type).toBe(type);
    }
    const eligible = ["goldenCard", "luckyNumber", "limitedChoice"];
    expect(eventCandidates({ ...settings, negativeCards: false }, {})).toEqual(eligible);
    expect(eventCandidates({ ...settings, negativeCardCounts: { "-1": 0, "-2": 0, "-3": 0 } }, {})).toEqual(eligible);
    expect(eventCandidates({ ...settings, abilities: false }, inventory)).not.toContain("abilityLock");
});

it.each(Array.from({ length: 9 }, (_, index) => index + 2))("행운의 숫자 %i는 실제 숫자 카드만 인정한다", (luckyNumber) => {
    const { event } = chooseRoundRules({ ...GAME_DEFAULTS, eventChance: 100 }, {}, sequence(0, 0, 2, luckyNumber - 2));
    const rank = String(luckyNumber);
    const original = cards(rank, "J", "Q", "K", rank, rank);
    original[4].reversed = true;
    original[5].copy = true;
    expect(event).toEqual({ type: "luckyNumber", luckyNumber });
    expect(luckyBonus({ cards: original, bet: 105 }, event)).toBe(105);
    expect(luckyBonus({ cards: [original[0]], bet: 105 }, event)).toBe(52);
    expect(luckyBonus({ cards: [...original.slice(1, 4), original[5]], bet: 105 }, event)).toBe(0);
    expect(luckyBonus({ cards: cards(...Array(8).fill(rank)), bet: 105 }, event)).toBe(315);
});

it("마이너스의 날과 반전은 카드 효과를 한 번씩 적용하고 에이스를 다시 계산한다", () => {
    const event = { type: "negativeDay" };
    const negatives = cards("-1", "-2", "-3");
    expect(negatives.map((card) => cardPoints(card, event))).toEqual([-2, -4, -6]);
    expect(negatives.map((card) => cardPoints({ ...card, reversed: true, copy: true }, event))).toEqual([2, 4, 6]);
    const hand = cards("A", "K", "8", "-3");
    expect(score(hand, 25, event).total).toBe(23);
    expect(score(hand, 25).total).toBe(16);
});

it("황금 카드는 모든 무늬의 7을 14점으로 계산해 25점과 28점의 두 장 특별 배당을 허용한다", () => {
    const event = { type: "goldenCard" };
    for (const suit of ["♠", "♥", "♦", "♣"]) {
        expect(cardPoints({ rank: "7", suit }, event)).toBe(14);
        expect(cardPoints({ rank: "7", suit, reversed: true, copy: true }, event)).toBe(-14);
        expect(cardPoints({ rank: "8", suit }, event)).toBe(8);
    }
    expect(natural(cards("A", "7"), 25, event)).toBe(true);
    expect(natural(cards("7", "7"), 28, event)).toBe(true);
    expect(natural(cards("7", "7"), 28)).toBe(false);
    expect(natural(cards("7", "7"), 21, event)).toBe(false);
    expect(natural(cards("A", "K"), 21, event)).toBe(true);
});

it("제한된 선택은 최초 카드도 포함하고 이벤트가 없는 다음 라운드는 제한하지 않는다", () => {
    const hand = { cards: cards("K", "8", "2", "3", "-1") };
    const round = { event: { type: "limitedChoice" } };
    expect(hasCardRoom(round, hand)).toBe(false);
    expect(hasCardRoom(round, hand, 0)).toBe(true);
    hand.cards.pop();
    expect(hasCardRoom(round, hand)).toBe(true);
    expect(hasCardRoom({ event: null }, hand, 3)).toBe(true);
});
