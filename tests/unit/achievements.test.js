import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

import { ACHIEVEMENT_DEFINITIONS, compileAchievements } from "../../server/achievements/registry.js";
import { evaluateCondition } from "../../server/achievements/service.js";
import { ACHIEVEMENT_CATEGORIES } from "../../shared/achievements.js";
import { achievementFixture as fixture } from "../fixtures/achievements.js";

it("운영 목록이 공개되고 두 유형 모두 같은 15개 분류를 사용할 수 있다", () => {
    expect(ACHIEVEMENT_DEFINITIONS).toHaveLength(182);
    expect(Object.keys(ACHIEVEMENT_CATEGORIES)).toHaveLength(15);
    expect(ACHIEVEMENT_CATEGORIES).toMatchObject({ ABILITY: "랜덤 능력", SPECIAL_ABILITY: "스페셜 능력" });
    const definitions = Object.keys(ACHIEVEMENT_CATEGORIES).flatMap((category) => [
        fixture({ id: `${category}_ONE`, category }), fixture({ id: `${category}_TWO`, category, scope: "COOPERATIVE" })
    ]);
    expect(compileAchievements(definitions)).toHaveLength(30);
});

it("같은 지표의 단계 업적은 각각의 ID를 쓰고 공통식과 개별 평가를 함께 등록한다", () => {
    const one = fixture({ id: "TIER_1", order: 1 });
    const two = fixture({ id: "TIER_2", order: 2, target: 12 });
    const custom = fixture({ id: "JOINT", scope: "COOPERATIVE", order: 0, evaluate: () => ({ achieved: false, value: 0 }) });
    expect(compileAchievements([two, one, custom]).map(({ id }) => id)).toEqual(["JOINT", "TIER_1", "TIER_2"]);
    expect(() => compileAchievements([one, { ...two, id: one.id }])).toThrow(TypeError);
});

it.each([{ amount: 0 }, { amount: -1 }, { amount: 2.5 }, { amount: 2 ** 54 }, { reward: { type: "GOLD", amount: 1 } },
    { category: "UNKNOWN" }, { id: "__proto__" }, { scope: "UNKNOWN" }, { scope: "PERSONAL", source: "GROUP" }])(
    "권한 범위나 보상 정책이 잘못된 정의는 거부한다 %j", (invalid) => {
        expect(() => compileAchievements([fixture({ id: "TEST", ...invalid })])).toThrow(TypeError);
    }
);

// The original product tables are independent of the runtime catalog.
const requirements = readFileSync(new URL("../../docs/ACHIEVEMENTS_V2_REQUIREMENTS.md", import.meta.url), "utf8");
const tables = requirements.split("# 4. 개인 업적 — 플레이")[1].split("# 23. Achievement Registry")[0];
const expected = tables.split(/\r?\n/).map((line) => /^\| ([^|]+) \| ([^|]+) \| (\d+) \|$/.exec(line)).filter(Boolean);
const definitions = compileAchievements(ACHIEVEMENT_DEFINITIONS);
it("원본의 142개 개인 및 40개 공동 정의가 빠짐없이 고유 순서와 ID를 갖는다", () => {
    expect(expected).toHaveLength(182);
    expect(definitions.filter((d) => d.scope === "PERSONAL")).toHaveLength(142);
    expect(definitions.filter((d) => d.scope === "COOPERATIVE")).toHaveLength(40);
    expect(new Set(definitions.map((d) => d.order)).size).toBe(182);
    expect(new Set(definitions.map((d) => d.id)).size).toBe(182);
});
it.each(expected.map(([,name, description, chips], index) => [name, description, Number(chips), index]))(
    "요구사항의 %s 조건·보상과 평가 경계를 확인한다", (name, description, amount, index) => {
        const entry = definitions[index];
        const updated = updatedDefinitions[name];
        expect(entry).toMatchObject({ name, enabled: true, version: updated?.version ?? 1, scope: index < 142 ? "PERSONAL" : "COOPERATIVE",
            reward: { type: "CHIPS", amount } });
        const goal = updated?.target ?? expectedTargets[index];
        expect(entry.condition.target).toBe(goal);
        const currentDescription = description.replace("특수 능력", "랜덤 능력").replace("일반·스페셜 능력", "랜덤·스페셜 능력");
        expect(entry.description).toBe(updated?.description ?? descriptionOverrides[name] ?? currentDescription);
        if (updated) expect(entry).toMatchObject({ id: updated.id, category: updated.category });
        if (!entry.evaluate) {
            for (const n of [goal - 1, goal, goal + 1]) {
                const metrics = { [entry.condition.metric]: n };
                const other = entry.condition.source === "SUM" ? {} : metrics;
                const result = evaluateCondition(entry, { players: { PLAYER_ONE: metrics, PLAYER_TWO: other }, group: metrics }, "PLAYER_ONE");
                expect(result.achieved).toBe(n >= goal);
            }
        } else {
            const zero = { PLAYER_ONE: {}, PLAYER_TWO: {} };
            expect(entry.evaluate({ players: zero, group: {}, playerId: "PLAYER_ONE" })).toMatchObject({ achieved: false, value: 0 });
        }
    });

const updatedDefinitions = {
    "만능 플레이어": { id: "PERSONAL_ABILITY_INITIAL_10", category: "ABILITY", version: 2, target: 9, description: "선택을 제외한 랜덤 능력 9종 모두 사용" },
    "능력의 정복자": { id: "COOPERATIVE_ABILITY_INITIAL_10", category: "ABILITY", version: 2, target: 9, description: "두 사람 각각 선택을 제외한 랜덤 능력 9종 모두 사용" },
    "선택의 순간": { id: "PERSONAL_SETTLED_ABILITY_CHOICE_10", category: "SPECIAL_ABILITY", version: 2, target: 10, description: "이전 랜덤 선택과 스페셜 선택을 합산해 10회 사용" }
};
const descriptionOverrides = {
    "위기를 기회로": "목표 점수를 초과한 뒤 실제 마이너스 카드로 복구하여 정상 승리 10회", "역전의 달인": "목표 점수를 초과한 뒤 실제 마이너스 카드로 복구하여 정상 승리 50회",
    "완벽한 호흡": "같은 정상 정산 라운드에서 두 사람 모두 목표 점수 정확히 달성 10회", "환상의 호흡": "같은 정상 정산 라운드에서 두 사람 모두 목표 점수 정확히 달성 50회"
};
// 요구사항 4~22절 순서. 단일 사건은 1, 집합은 충족할 종류 수를 사용한다.
const expectedTargets = [
    1,10,50,100,500,1000,5000, 1,10,50,100,500,1000,10,100,10,50,
    2,3,5,7,10,3,5, 1,10,50,100,500,1,1,10,50,21,1,1,1,
    1,50,500,1,20,100,50,50,1000,10000,100000,1000000,
    1,100,1000,1,10,1,1,1,1,1,1, 1,50,500,1,1,10,50,1,
    1,10,50,100,500,5,10,10,50,10,10,10,10,10,10,10,10,10,10,
    1,10,50,100,5,5,5,5,5,5,1, 1,50,200,5,10,10,10,10,10,
    1,10,50,100,10,50,100,1000, 1,10,100,1000,1,100,1000,10000,1,1000,5000,10000,50000,10,50,100,24,168,720,
    1,3,6,1,5,5,5,5, 1,10,50,100,500,1000,5000, 1,1,10,50,1,1,1,100,
    1,20,100,10000,100000, 1,20,1,10,1,50,10, 1,5,5,5,3,6, 10,50,100,5,1,100,500
];

it("고정 능력·목표 점수의 종류와 두 사람의 장착·소유 교집합을 실제 원소별로 평가한다", () => {
    const one = {}, two = {}, group = {};
    const players = { PLAYER_ONE: one, PLAYER_TWO: two };
    const evaluate = (name) => evaluateCondition(definitions.find((entry) => entry.name === name),
        { players, group }, definitions.find((entry) => entry.name === name).scope === "PERSONAL" ? "PLAYER_ONE" : undefined);
    for (const score of Array.from({ length: 20 }, (_, i) => i + 15)) one[`score.exact.${score}`] = 2;
    one["score.exact.36"] = 1;
    expect(evaluate("숫자의 정복자")).toMatchObject({ value: 20, achieved: false });
    one["score.exact.35"] = 1;
    expect(evaluate("숫자의 정복자").achieved).toBe(true);
    const abilities = ["undo", "redraw", "reverse", "swap", "copy", "erase", "goldenBlessing", "forcedDraw", "donate"];
    for (const type of abilities) one[`settled.ability.${type}`] = 1;
    expect(evaluate("만능 플레이어")).toMatchObject({ achieved: true, value: 9 });
    delete one["settled.ability.donate"];
    one["settled.ability.choice"] = 7;
    one["settled.ability.futureAbility"] = 99;
    expect(evaluate("만능 플레이어")).toMatchObject({ achieved: false, value: 8 });
    one["settled.ability.donate"] = 1;
    one["settled.special.specialChoice"] = 2;
    expect(evaluate("선택의 순간")).toMatchObject({ achieved: false, value: 9 });
    one["settled.special.specialChoice"]++;
    expect(evaluate("선택의 순간")).toMatchObject({ achieved: true, value: 10 });
    const originals = ["insurance", "nullify", "surgicalRemoval", "precision", "steal"];
    for (const id of [...originals.slice(0, -1), "specialChoice"]) {
        one[`settled.special.${id}`] = 3;
        one[`wallet.specialOwned.${id}`] = 1;
    }
    expect(evaluate("모든 가능성")).toMatchObject({ achieved: false, value: 4 });
    expect(evaluate("능력 보관함")).toMatchObject({ achieved: false, value: 4 });
    one["settled.special.steal"] = 1;
    one["wallet.specialOwned.steal"] = 1;
    expect(evaluate("모든 가능성")).toMatchObject({ achieved: true, value: 5 });
    expect(evaluate("능력 보관함")).toMatchObject({ achieved: true, value: 5 });
    two["settled.ability.copy"] = 5;
    expect(evaluate("능력의 정복자")).toMatchObject({ value: 1, achieved: false, contributions: { PLAYER_ONE: 9, PLAYER_TWO: 1 } });
    for (const type of abilities) two[`settled.ability.${type}`] = 1;
    expect(evaluate("능력의 정복자").achieved).toBe(true);
    for (const m of [one, two]) {
        for (const animal of ["PUPPY","OTTER","CHICK"]) m[`wallet.animalOwned.${animal}`] = 1;
        for (const slot of ["HEART","DIAMOND","SPADE","CLUB","NEGATIVE"]) m[`wallet.equipped.${slot}.DEFAULT`] = 1;
    }
    expect(evaluate("귀여움은 두 배").achieved).toBe(true);
    expect(evaluate("커플 카드").value).toBe(0);
    for (const [i, slot] of ["HEART","DIAMOND","SPADE","CLUB","NEGATIVE"].entries()) {
        for (const m of [one,two]) m[`wallet.equipped.${slot}.${["PUPPY","OTTER","CHICK","RABBIT","HAMSTER"][i]}`] = 1;
    }
    expect(evaluate("커플 덱")).toMatchObject({ achieved: true, value: 5 });
    expect(evaluate("각자의 취향")).toMatchObject({ achieved: true, value: 5 });
    expect(evaluate("통일된 취향")).toMatchObject({ achieved: false, value: 1 });
});
