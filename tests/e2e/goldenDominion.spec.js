import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";

const button = (scope, name) => scope.getByRole("button", { name, exact: true });
const dialog = (page, name) => page.getByRole("dialog", { name, exact: true });
const state = async (page) => (await (await page.request.get("/api/game/state")).json()).data;
const post = async (page, path, data) => {
    const response = await page.request.post(`/api/${path}`, { data, headers: { Origin: new URL(page.url()).origin, "X-Blackjack-Request": "1" } });
    const body = await response.json();
    expect(response.ok(), JSON.stringify(body.error)).toBe(true);
    return body.data;
};
const command = async (page, path, data) => {
    const current = await state(page);
    return post(page, path, { requestId: randomUUID(), expectedVersion: current.version, roundId: current.game?.round.id ?? null, ...data });
};
const closeSpotlight = async (page, name, text) => {
    const layer = dialog(page, name);
    await expect(layer).toBeVisible();
    if (text) await expect(layer).toContainText(text);
    await button(layer, "닫기").click();
};

test("황금의 권능 카드, 양쪽과 관전의 공통 배율, 승자 보상과 가이드를 확인한다", async ({ browser, baseURL, request }, info) => {
    test.setTimeout(90_000);
    expect((await request.post("/__browser/reset?scenario=goldenDominion")).ok()).toBe(true);
    const contexts = await Promise.all([
        browser.newContext({ baseURL, viewport: { width: 390, height: 844 } }),
        browser.newContext({ baseURL, viewport: { width: 1120, height: 880 } }),
        browser.newContext({ baseURL, viewport: { width: 1920, height: 1080 } })
    ]);
    try {
        const [a, b, tv] = await Promise.all(contexts.map((context) => context.newPage()));
        const capture = (page, name, animations = "disabled") => page.screenshot({ path: info.outputPath(`${name}.jpg`), type: "jpeg", quality: 85, animations });
        await Promise.all([a, b, tv].map((page) => page.goto("/")));
        await post(a, "auth/join", { playerId: "PLAYER_ONE", password: "browser-fixture" });
        await Promise.all([
            post(b, "auth/join", { playerId: "PLAYER_TWO", password: "browser-fixture" }),
            post(tv, "spectate/auth", { password: "browser-fixture" })
        ]);
        await Promise.all([a.goto("/shop/inventory"), b.goto("/shop/special-abilities"), tv.goto("/spectate")]);
        const card = a.locator("article").filter({ hasText: "Golden Dominion" });
        await expect(card).toContainText("황금의 권능");
        await expect(card).toContainText("영웅");
        await expect(card).toContainText("×1");
        await expect(card.locator("radialGradient")).toHaveCount(1);
        await card.scrollIntoViewIfNeeded();
        await capture(a, "dominion-inventory");
        await button(b, "황금의 권능 도움말").click();
        const details = dialog(b, "황금의 권능 도움말");
        await expect(details).toContainText("상대방이 이기면 상대방이 받습니다.");
        await expect(details).toContainText("영웅 · 2 골드 / 개");
        await button(details, "닫기").click();
        await button(b, "황금의 권능 구매").click();
        const purchase = dialog(b, "황금의 권능 구매");
        await expect(purchase).toContainText("총 결제 2 골드");
        await button(purchase, "구매 확정").click();
        await expect(b.getByText("황금의 권능 1개 구매 완료")).toBeVisible();

        await Promise.all([a.goto("/lobby"), b.goto("/lobby")]);
        await command(a, "room/ready", { ready: true });
        await command(b, "room/ready", { ready: true });
        await command(a, "room/start");
        await Promise.all([expect(a).toHaveURL(/game$/), expect(b).toHaveURL(/game$/)]);
        await command(a, "game/bet/propose", { amount: 100 });
        await command(b, "game/bet/accept");
        await expect(button(a, "스탠드")).toBeEnabled();
        await button(a, "스페셜 능력").click();
        await button(a, "황금의 권능").click();
        await button(a, "스페셜 능력 사용").click();
        const spotlight = "Player 1 스페셜 능력 사용";
        await expect(dialog(a, spotlight)).toContainText("라운드 공통 · 승리 골드 ×3");
        await expect.poll(() => dialog(a, spotlight).evaluate((layer) => getComputedStyle(layer).opacity)).toBe("1");
        await capture(a, "dominion-spotlight", "allow");
        await Promise.all([a, b, tv].map((page) => closeSpotlight(page, spotlight, "Golden Dominion")));
        await Promise.all([a, b, tv].map((page) => expect(page.getByText("승리 골드 ×3", { exact: true })).toBeVisible()));
        await button(a, "패스").click();
        await expect(button(b, "스탠드")).toBeEnabled();
        await button(b, "스페셜 능력").click();
        await expect(button(b, "황금의 권능")).toBeDisabled();
        await button(b, "황금의 권능 도움말").click();
        const blocked = dialog(b, "황금의 권능 도움말");
        await expect(blocked).toContainText("이번 라운드에는 이미 황금의 권능 효과가 적용되어 있습니다.");
        await button(blocked, "닫기").click();
        const rival = await state(b);
        expect(rival.specialAbilities.goldenGrace).toBe(1);
        const blessing = rival.game.abilities.items.find(({ type }) => type === "goldenBlessing");
        await command(b, "game/ability/use", { gameId: rival.game.id, abilityId: blessing.id });
        await Promise.all([a, b, tv].map((page) => closeSpotlight(page, "Player 2 랜덤 능력 사용")));
        await Promise.all([a, b, tv].map((page) => expect(page.getByText("승리 골드 ×6", { exact: true })).toBeVisible()));
        await capture(tv, "dominion-live-board");
        await command(b, "game/action", { action: "pass" });
        await expect(button(a, "스탠드")).toBeEnabled();
        await command(a, "game/action", { action: "fold" });
        const winner = b.getByRole("region", { name: "내 자리" });
        await expect(winner).toContainText("골드 코인 +6개");
        await expect(winner).toContainText("적용 배율 ×6");
        await expect(tv.getByText("+95칩 · +6골드", { exact: true })).toBeVisible();
        await capture(tv, "dominion-settlement");
        await expect.poll(() => a.evaluate(() => document.documentElement.scrollWidth)).toBe(390);

        await b.goto("/statistics");
        await expect(b.getByText(/골드 코인 \+6개 · 적용 배율 ×6/)).toBeVisible();
        await expect(b.getByText(/스페셜 능력 · 황금의 권능 사용/)).toBeVisible();
        await a.goto("/guide/special-abilities#goldenGrace");
        const guide = a.getByRole("region", { name: "황금의 권능 (Golden Dominion)", exact: true });
        await expect(guide.getByText("서로 다른 플레이어가 하나씩 사용")).toBeVisible();
        await expect(guide.getByText("공통 배율이 있는 무승부")).toBeVisible();
        await capture(a, "dominion-guide");
    } finally {
        await Promise.all(contexts.map((context) => context.close()));
    }
});
