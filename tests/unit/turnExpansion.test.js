import { randomUUID } from "node:crypto";
import { expect, it } from "vitest";

import { act, actionsFor, deal, DEFAULTS, IDS, newRound, RULES_VERSION } from "../../server/game/engine.js";
import { abilityView, chooseCard, useAbility } from "../../server/game/abilities.js";
import { publicEvents } from "../../server/game/events.js";
import { scoreHand } from "../../server/game/roundRules.js";
import { cardFacts } from "../../server/achievements/roundMetrics.js";
import { fusionPreview } from "../../shared/scoring.js";

const [a, b] = IDS;
const card = (rank, properties = {}) => ({ id: randomUUID(), rank, suit: "♠", ...properties });
const virtual = (fusionValue) => ({ id: randomUUID(), fusionValue });

const setup = ({ ranks = ["K", "8", "9", "7", "8", "3", "-3", "4", "5", "6"], target = 27, event, version = RULES_VERSION } = {}) => {
    const settings = { ...DEFAULTS, eventChance: 0 };
    const round = newRound(1, 0, undefined, () => 0, { settings });
    Object.assign(round, { rulesVersion: version, targetScore: target, event, initialBet: 10, bets: { [a]: 10, [b]: 10 } });
    const inventories = Object.fromEntries(IDS.map((id) => [id, []]));
    const game = { id: randomUUID(), settings, round, inventories };
    const players = Object.fromEntries(IDS.map((id) => [id, { chips: 100, rounds: 0, peak: 100, hands: 0, wagered: 0, profit: 0, wins: 0, losses: 0, pushes: 0, busts: 0 }]));
    const state = { game, players };
    const assets = Object.fromEntries(IDS.map((id) => [id, { specialAbilities: {} }]));
    deal(state, 0, ranks.map((rank) => card(rank)).reverse());
    const hand = (id) => round.hands[id][0];
    const actions = (id) => actionsFor(state, id);
    const play = (id, action, amount) => {
        expect(actions(id)).toContain(action);
        return act(state, id, action, 1, amount);
    };
    const special = (id, type, body = {}) => {
        assets[id].specialAbilities[type] ??= 2;
        return useAbility(game, id, { specialId: type, ...body }, 2, { inventory: assets[id] });
    };
    const normal = (id, type, random = () => 0) => {
        const item = { type, id: randomUUID() };
        inventories[id].push(item);
        return useAbility(game, id, { abilityId: item.id }, 2, { random });
    };
    return { round, hand, actions, play, special, normal, game, assets };
};

it("패스는 두 번까지 가능하고 베팅·실패한 요청은 횟수를 유지하며 실제 변경만 초기화한다", () => {
    const f = setup();
    const own = f.hand(a);
    f.play(a, "pass");
    expect(f.round.turn.id).toBe(b);
    f.play(b, "pass");
    expect(f.round.turn.id).toBe(a);
    expect(f.actions(a)).not.toContain("pass");
    expect(f.actions(a)).toEqual(expect.arrayContaining(["hit", "stand", "fold"]));
    expect(f.normal(a, "reroll")).toContain("공개 카드");
    f.play(a, "bet", 20);
    expect(f.actions(b)).not.toContain("pass");
    f.play(b, "call");
    expect(f.round.passStreak).toBe(2);
    expect(f.round.turn.id).toBe(a);
    f.play(a, "hit");
    expect(f.round.turn.id).toBe(a);
    expect(f.round.passStreak).toBe(0);
    expect(f.normal(a, "goldenBlessing")).toBeNull();
    f.play(a, "pass");
    f.play(b, "pass");
    expect(f.normal(a, "redraw")).toContain("이미 사용");
    expect(f.round.passStreak).toBe(2);
    expect(f.hand(a)).toBe(own);
});

it("같은 점수의 실제 교환도 스탠드를 해제하고 기존 턴을 유지한다", () => {
    const f = setup();
    f.hand(a).cards.push(card("4"));
    f.hand(b).cards.push(card("4", { suit: "♥" }));
    f.play(a, "stand");
    expect(f.actions(b)).not.toContain("pass");
    expect(f.normal(b, "swap")).toBeNull();
    expect(f.hand(a).cards.at(-1).suit).toBe("♥");
    expect(f.hand(a).done).toBe(false);
    expect(f.round.turn.id).toBe(b);
    f.play(b, "stand");
    expect(f.round.turn.id).toBe(a);
    expect(f.play(a, "stand")).toHaveLength(2);
    expect(f.round.events.filter(({ type }) => type === "HAND_REOPENED")).toHaveLength(1);
});

it.each(["erase", "swap"])("보호막이 %s의 무작위 대상을 막으면 스탠드와 양쪽 카드가 유지된다", (ability) => {
    const f = setup();
    f.play(a, "hit");
    const target = f.hand(a).cards.at(-1);
    expect(f.special(a, "shield", { cardId: target.id })).toBeNull();
    f.play(a, "stand");
    f.play(b, "hit");
    const ids = IDS.map((id) => f.hand(id).cards.map(({ id: key }) => key));
    expect(f.normal(b, ability)).toBeNull();
    expect(IDS.map((id) => f.hand(id).cards.map(({ id: key }) => key))).toEqual(ids);
    expect(f.hand(a).done).toBe(true);
    expect(f.hand(a).cards.at(-1).shielded).toBe(true);
    expect(f.round.abilityUsed[b]).toBe(ability);
    expect(f.special(b, "nullify", { otherCardId: target.id })).toContain("보호막");
    expect(f.assets[b].specialAbilities.nullify).toBe(2);
    f.play(b, "stand");
    expect(f.hand(a).cards.at(-1).shielded).toBeUndefined();
});

it.each(["nullify", "steal"])("정상 정산은 예약한 %s를 보호막으로 막고 스탠드를 다시 열지 않는다", (type) => {
    const f = setup();
    f.play(a, "hit");
    const { id } = f.hand(a).cards.at(-1);
    f.play(a, "pass");
    expect(f.special(b, type, { otherCardId: id })).toBeNull();
    f.play(b, "pass");
    expect(f.special(a, "shield", { cardId: id })).toBeNull();
    f.play(a, "stand");
    f.play(b, "stand");
    expect(f.round.safeResults).toMatchObject([{ type, status: "returned", blocked: true }]);
    expect(f.round.phase).toBe("ROUND_RESULT");
    expect(f.round.events.some(({ type: event }) => event === "HAND_REOPENED")).toBe(false);
});

it("보호막은 강제 드로우를 막지 않으며 버전 8은 변경으로 스탠드를 해제하지 않는다", () => {
    for (const version of [8, RULES_VERSION]) {
        const f = setup({ version });
        f.play(a, "hit");
        if (version === RULES_VERSION) expect(f.special(a, "shield", { cardId: f.hand(a).cards.at(-1).id })).toBeNull();
        f.play(a, "stand");
        expect(f.normal(b, "forcedDraw")).toBeNull();
        expect(f.hand(a).cards).toHaveLength(4);
        expect(f.hand(a).done).toBe(version === 8);
    }
});

it("리롤은 보호된 실제 카드와 복제·융합 카드를 모두 교체하고 최초 카드와 카드 수를 보존한다", () => {
    const f = setup({ event: { type: "limitedChoice" } });
    const own = f.hand(a);
    const held = own.cards.slice();
    expect(f.normal(a, "reroll")).toContain("공개 카드");
    const guarded = card("4", { shielded: true, reversed: true });
    own.cards.push(guarded, card("8", { copy: true }), virtual(-2));
    own.precision = 1;
    const next = f.round.deck.slice(-3).reverse().map(({ id }) => id);
    expect(f.normal(a, "reroll")).toBeNull();
    expect(own.cards.slice(0, 2)).toEqual(held);
    expect(own.cards.slice(2).map(({ id }) => id)).toEqual(next);
    expect(f.round.discard).toEqual([{ ...guarded, shielded: undefined }]);
    expect(own.precision).toBe(1);
    expect(f.actions(a)).not.toContain("hit");
    expect(f.normal(a, "reroll")).toContain("이미 사용");
    const short = setup({ ranks: ["K", "9", "8", "7"] });
    short.hand(a).cards.push(card("8"));
    expect(short.normal(a, "reroll")).toContain("덱");
    expect(short.round.abilityUsed[a]).toBeUndefined();
});

it.each([[4, 8, 6], [3, 8, 5], [8, -2, 3], [-1, -2, -1], [-2, -3, -2], [3, -3, 0], [0, -3, -1]])(
    "융합 %i와 %i의 예상 및 저장 값은 %i다", (first, second, value) => {
        const f = setup();
        const pair = [first === 0 ? virtual(0) : card(String(first)), card(String(second))];
        const own = f.hand(a);
        own.cards.push(...pair);
        const ids = pair.map(({ id }) => id);
        expect(f.special(a, "fusion", { cardIds: [ids[0], ids[0]] })).toContain("서로 다른");
        expect(f.special(a, "fusion", { cardIds: [ids[0], f.hand(b).cards[0].id] })).toContain("공개 카드");
        const preview = fusionPreview(own.cards, ids, 27);
        expect(preview.fusionValue).toBe(value);
        expect(f.special(a, "fusion", { cardIds: ids })).toBeNull();
        expect(own.cards.at(-1)).toEqual({ id: expect.any(String), fusionValue: value });
        expect(scoreHand(own, 27).total).toBe(preview.total);
        expect(cardFacts(own.cards).size).toBe(2);
        expect(f.round.discard).toHaveLength(first === 0 ? 1 : 2);
    }
);

it("융합은 핸드 순서의 에이스 기여도와 이벤트·반전을 실제로 계산한다", () => {
    const first = card("A", { copy: true });
    const second = card("A");
    const seven = card("7", { reversed: true });
    const fused = virtual(-2);
    const hand = [first, second, seven, fused];
    expect(fusionPreview(hand, [first.id, seven.id], 15, { type: "goldenCard" }, 3)).toMatchObject({ points: [11, -14], fusionValue: -1 });
    const minus = card("-3");
    expect(fusionPreview([...hand, minus], [minus.id, fused.id], 27, { type: "negativeDay" })).toMatchObject({ points: [-6, -2], fusionValue: -4 });
});

it.each([
    [24, "2", true], [24, "3", true], [24, "8", false], [29, "-3", true], [29, "-1", false], [29, "5", false]
])("안전장치가 %i점에서 %s를 받으면 유지=%s", (before, rank, kept) => {
    const f = setup({ ranks: ["K", "8", "9", "7", rank, "2"] });
    const own = f.hand(a);
    own.precision = before - 19;
    expect(f.special(a, "failSafe")).toBeNull();
    f.play(a, "pass");
    f.play(b, "pass");
    expect(f.round.failSafe[a]).toBe(true);
    f.play(a, "hit");
    expect(f.round.failSafe[a]).toBeUndefined();
    expect(own.cards).toHaveLength(kept ? 3 : 2);
    expect(f.round.discard).toHaveLength(kept ? 0 : 1);
    if (!kept) {
        expect(publicEvents(f.round, a).at(-1)).toMatchObject({ card: { rank }, attempted: before + Number(rank) });
        expect(publicEvents(f.round, b).at(-1)).not.toHaveProperty("card");
        expect(publicEvents(f.round, b).at(-1)).not.toHaveProperty("attempted");
    }
    f.play(a, "hit");
    expect(own.cards.at(-1).rank).toBe("2");
});

it("안전장치는 강제 드로우가 써 버리지 못하고 보유 상한을 먼저 확인한다", () => {
    const f = setup({ event: { type: "limitedChoice" } });
    f.hand(a).cards.push(card("3"), card("5"));
    expect(f.special(a, "failSafe")).toBeNull();
    f.play(a, "pass");
    expect(f.normal(b, "forcedDraw")).toBeNull();
    f.play(b, "pass");
    expect(f.actions(a)).not.toContain("hit");
    expect(f.round.failSafe[a]).toBe(true);
    f.play(a, "stand");
    f.play(b, "stand");
    expect(f.round.failSafe).toBeUndefined();
});

it.each([[false, false, 1], [true, false, 2], [false, true, 3], [true, true, 6]])("축복=%s 권능=%s이면 승리 골드는 %i", (blessing, grace, amount) => {
    const f = setup();
    if (blessing) expect(f.normal(a, "goldenBlessing")).toBeNull();
    if (grace) expect(f.special(a, "goldenGrace")).toBeNull();
    f.play(a, "stand");
    const rows = f.play(b, "stand");
    expect(rows.map(({ goldEarned }) => goldEarned ?? 0)).toEqual([amount, 0]);
    expect(rows.map(({ hands }) => hands[0].paid)).toEqual([19, 0]);
});

it.each([[9, 1], [10, 1], [RULES_VERSION, 3]])("규칙 %i에서 권능 사용자가 폴드하면 상대가 골드 %i개를 받는다", (version, amount) => {
    const loss = setup({ version });
    expect(loss.special(a, "goldenGrace")).toBeNull();
    expect(loss.play(a, "fold").map(({ goldEarned }) => goldEarned ?? 0)).toEqual([0, amount]);
});

it("라운드 공통 배율은 폴드 승리와 무승부의 보상 정책을 따른다", () => {
    const win = setup();
    expect(win.normal(a, "goldenBlessing")).toBeNull();
    expect(win.special(a, "goldenGrace")).toBeNull();
    win.play(a, "pass");
    expect(win.play(b, "fold")[0].goldEarned).toBe(6);
    const push = setup({ ranks: ["K", "Q", "9", "9", "2"] });
    expect(push.special(a, "goldenGrace")).toBeNull();
    push.play(a, "stand");
    expect(push.play(b, "stand").every(({ goldEarned }) => !goldEarned)).toBe(true);
});

it.each([["goldenBlessing", 2], ["goldenGrace", 3], ["both", 6]])("패스 이후 %s의 보상을 사용자의 상대가 받는다", (effect, amount) => {
    const f = setup({ ranks: ["8", "K", "7", "A"], target: 21 });
    if (effect !== "goldenGrace") expect(f.normal(a, "goldenBlessing")).toBeNull();
    if (effect === "goldenGrace") expect(f.special(a, "goldenGrace")).toBeNull();
    f.play(a, "pass");
    if (effect === "both") expect(f.special(b, "goldenGrace")).toBeNull();
    f.play(b, "stand");
    const rows = f.play(a, "stand");
    expect(rows.map(({ goldEarned }) => goldEarned ?? 0)).toEqual([0, amount]);
});

it("스탠드한 상대를 배율로 깨우지 않고 실제 카드가 바뀐 뒤 배율을 유지한다", () => {
    const f = setup();
    f.play(a, "stand");
    expect(f.special(b, "goldenGrace")).toBeNull();
    expect(f.hand(a).done).toBe(true);
    expect(f.normal(b, "forcedDraw")).toBeNull();
    expect(f.hand(a).done).toBe(false);
    expect(f.round.goldenDominion).toBe(true);
    f.play(b, "stand");
    expect(f.play(a, "stand").map(({ goldEarned }) => goldEarned ?? 0)).toEqual([3, 0]);
});

it("재배치는 원래 순서로 확정할 수 있고 덱이 부족할 때 소비하지 않는다", () => {
    const short = setup({ ranks: ["K", "9", "8", "7", "8", "9"] });
    expect(short.special(a, "reorder")).toContain("세 장");
    expect(short.assets[a].specialAbilities.reorder).toBe(2);
    const f = setup();
    const original = f.round.deck.map(({ id }) => id);
    expect(f.special(a, "reorder")).toBeNull();
    const ids = f.round.choice.options.map(({ id }) => id);
    expect(f.actions(a)).toEqual([]);
    expect(abilityView(f.game, b, false).choice).toEqual({ playerId: a, ability: "reorder" });
    expect(chooseCard(f.game, a, undefined, 3, ids)).toBeNull();
    expect(f.round.deck.map(({ id }) => id)).toEqual(original);
    expect(f.assets[a].specialAbilities.reorder).toBe(1);
});
