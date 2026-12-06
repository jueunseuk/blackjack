import { expect, it } from "vitest";

import { ACHIEVEMENT_DEFINITIONS, compileAchievements } from "../../server/achievements/registry.js";
import { ACHIEVEMENT_CATEGORIES } from "../../shared/achievements.js";
import { achievementFixture as fixture } from "../fixtures/achievements.js";

it("운영 목록은 비어 있고 두 유형 모두 같은 15개 분류를 사용할 수 있다", () => {
    expect(ACHIEVEMENT_DEFINITIONS).toEqual([]);
    expect(Object.keys(ACHIEVEMENT_CATEGORIES)).toHaveLength(15);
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
