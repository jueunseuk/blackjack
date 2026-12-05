import { expect, test } from "@playwright/test";

const action = (page, name) => page.getByRole("button", { name, exact: true });
const join = async (page, id) => {
    await page.getByLabel("플레이어 프로필").selectOption(id);
    await page.getByLabel("방 암호").fill("browser-fixture");
    await action(page, "테이블 입장").click();
};
const category = (page, name) => page.getByRole("navigation", { name: "상점 카테고리" }).getByRole("link", { name, exact: true });
const wallet = (page) => page.getByLabel("상점 지갑", { exact: true });

test("상점에서 수량을 확인해 구매하고 게임과 내 보관함에 바로 반영한다", async ({ browser, baseURL, request }) => {
    test.setTimeout(75_000);
    expect((await request.post("/__browser/reset?scenario=shop")).ok()).toBe(true);
    const phone = await browser.newContext({ baseURL, viewport: { width: 360, height: 810 }, hasTouch: true, reducedMotion: "reduce" });
    const desktop = await browser.newContext({ baseURL, viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });
    const a = await phone.newPage();
    const b = await desktop.newPage();
    try {
        await a.goto("/shop");
        await expect(a).toHaveURL(/shop\/special-abilities$/);
        await expect(action(a, "정밀 보정 구매")).toBeDisabled();
        await a.getByRole("link", { name: "입장 후 구매" }).click();
        await join(a, "PLAYER_ONE");
        await expect(a).toHaveURL(/shop\/special-abilities$/);
        await expect(wallet(a)).toContainText("골드 코인 16개");
        const header = a.getByRole("navigation", { name: "주 메뉴" });
        await expect(header.getByRole("link", { name: "상점" })).toHaveAttribute("aria-current", "page");
        expect(await header.locator("a").evaluateAll((links) => links.map((link) => link.getAttribute("aria-label")))).toEqual([null, null, "상점", "설정"]);

        await category(a, "내 보관함").click();
        await expect(a.getByText("보유한 스페셜 능력이 없습니다.")).toBeVisible();
        await category(a, "꾸미기").click();
        await expect(a.getByRole("heading", { name: "꾸미기 준비 중" })).toBeVisible();
        await category(a, "칩 충전").click();
        await a.reload();
        await expect(a.getByRole("heading", { name: "칩 충전 준비 중" })).toBeVisible();
        await category(a, "스페셜 능력").click();
        await action(a, "정밀 보정 도움말").tap();
        await expect(a.getByRole("dialog", { name: "정밀 보정 도움말" })).toBeVisible();
        await action(a, "닫기").tap();

        await a.getByLabel("정밀 보정 구매 수량").fill("2");
        await action(a, "정밀 보정 구매").click();
        const confirm = a.getByRole("dialog", { name: "정밀 보정 구매" });
        await expect(confirm).toContainText("총 결제 10 골드");
        await expect(confirm).toContainText("구매 후 6 골드");
        await action(confirm, "구매 확정").click();
        await expect(a.getByText("정밀 보정 2개 구매 완료")).toBeVisible();
        await expect(wallet(a)).toContainText("골드 코인 6개");
        await expect(action(a, "무효화 구매")).toBeDisabled();
        await category(a, "내 보관함").click();
        await expect(a.locator("article").filter({ hasText: "정밀 보정" })).toContainText("×2");

        for (const width of [360, 390, 430, 768, 1024, 1440]) {
            await a.setViewportSize({ width, height: 810 });
            await expect.poll(() => a.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
        }

        await a.goto("/lobby");
        await b.goto("/join");
        await join(b, "PLAYER_TWO");
        await expect(a.getByText("접속 중 · 준비 대기", { exact: true })).toHaveCount(2);
        await Promise.all([action(a, "준비").click(), action(b, "준비").click()]);
        await action(a, "게임 시작").click();
        await action(a, "+100").click();
        await action(a, "베팅 제안").click();
        await action(b, "수락 · 100칩").click();
        const round = (await (await a.request.get("/api/game/state")).json()).data.game.round;
        await a.getByRole("link", { name: "상점", exact: true }).click();
        await action(a, "패배 보험 구매").click();
        await action(a, "구매 확정").click();
        await expect(a.getByText("패배 보험 1개 구매 완료")).toBeVisible();
        await a.getByRole("link", { name: "게임으로 돌아가기" }).click();
        await action(a, "스페셜 능력").click();
        await expect(action(a, "정밀 보정 ×2")).toBeEnabled();
        await expect(action(a, "패배 보험")).toBeEnabled();
        const returned = (await (await a.request.get("/api/game/state")).json()).data;
        expect(returned.game.round.id).toBe(round.id);
        expect(returned.game.round.turn).toEqual(round.turn);
    } finally {
        await phone.close();
        await desktop.close();
    }
});

test("구매 응답 유실 직후 새로고침해도 영수증을 재조회하고 한 번만 차감한다", async ({ page, request }) => {
    expect((await request.post("/__browser/reset?scenario=shop")).ok()).toBe(true);
    await page.goto("/join");
    await join(page, "PLAYER_ONE");
    await page.getByRole("link", { name: "상점", exact: true }).click();
    await page.getByLabel("무효화 구매 수량").fill("2");
    await action(page, "무효화 구매").click();
    await page.route("**/api/shop/purchase", async (route) => {
        expect((await route.fetch()).ok()).toBe(true);
        await route.abort("failed");
    }, { times: 1 });
    await action(page, "구매 확정").click();
    await expect(page.getByRole("alert")).toContainText("결제 결과를 확인하지 못했습니다.");
    await page.reload();
    await action(page, "구매 결과 확인").click();
    await action(page, "결과 확인").click();
    await expect(page.getByText("무효화 2개 구매 완료")).toBeVisible();
    await expect(wallet(page)).toContainText("골드 코인 0개");
    await category(page, "내 보관함").click();
    await expect(page.locator("article").filter({ hasText: "무효화" })).toContainText("×2");
    expect((await (await page.request.get("/api/shop/inventory")).json()).data).toMatchObject({ gold: 0, specialAbilities: { nullify: 2 } });
});
