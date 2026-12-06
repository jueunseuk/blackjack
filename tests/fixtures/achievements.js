export const achievementFixture = ({ id, scope = "PERSONAL", category = "PLAY", metric = "play.roundsCompleted",
    target = 1, source, operator = "GTE", amount = 7, ...extra }) => ({
    id, scope, category, name: id, description: "격리된 테스트의 진행도를 확인합니다.",
    version: 1, reward: { type: "CHIPS", amount }, condition: { metric, target, source, operator }, ...extra
});

export const browserAchievements = [
    achievementFixture({ id: "DEMO_ANIMAL", name: "테스트 동물 수집", category: "COLLECTION", metric: "shop.animalPurchases", amount: 9, icon: "collection" }),
    achievementFixture({ id: "DEMO_ROUNDS", name: "테스트 함께 플레이", scope: "COOPERATIVE", metric: "play.roundsCompleted", source: "EACH", amount: 12, icon: "team" })
];
