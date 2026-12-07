import { expect, test } from "@playwright/test";

const button = (page, name) => page.getByRole("button", { name, exact: true });
const join = async (page, id) => {
    await page.getByLabel("플레이어 프로필").selectOption(id);
    await page.getByLabel("방 암호").fill("browser-fixture");
    await button(page, "테이블 입장").click();
};
const balance = async (page) => (await (await page.request.get("/api/shop/inventory")).json()).data.chips;
const type = (page, name) => page.getByRole("navigation", { name: "업적 유형" }).getByRole("link", { name });
const card = (page, name) => page.getByRole("article", { name, exact: true });
const achievementToast = (page, name) => page.getByRole("status").filter({ hasText: `업적 달성 · ${name}` });

test("헤더와 직접 주소로 운영 업적에 접근하고 검색·필터·정렬·일괄 수령과 가이드를 사용한다", async ({ page, request }) => {
    await request.post("/__browser/reset");
    await page.setViewportSize({ width: 320, height: 820 });
    await page.goto("/");
    const nav = page.getByRole("navigation", { name: "주 메뉴" });
    await expect(nav.getByRole("link", { name: "업적", exact: true })).toBeVisible();
    expect(await nav.locator('a[href="/achievements"] + a[href="/shop"]').count()).toBe(1);
    await page.goto("/achievements?scope=COOPERATIVE");
    await expect(page).toHaveURL(/join$/);
    await join(page, "PLAYER_ONE");
    await expect(page).toHaveURL(/achievements\?scope=COOPERATIVE$/);
    await expect(type(page, "함께 업적")).toHaveAttribute("aria-current", "page");
    await expect(page.getByRole("article")).toHaveCount(40);
    await expect(type(page, "개인 업적")).toContainText("1 / 142");
    await expect(nav.getByRole("link", { name: "업적, 미수령 보상 1개" })).toBeVisible();
    await page.getByLabel("카테고리").selectOption("SCORE");
    await page.getByLabel("상태").selectOption("COMPLETED");
    await page.reload();
    await expect(page.getByLabel("카테고리")).toHaveValue("SCORE");
    await expect(page.getByLabel("상태")).toHaveValue("COMPLETED");
    await type(page, "개인 업적").click();
    await expect(type(page, "개인 업적")).toHaveAttribute("aria-current", "page");
    await page.getByLabel("카테고리").selectOption("");
    await page.getByLabel("상태", { exact: true }).selectOption("");
    await expect(page.getByRole("article")).toHaveCount(142);
    const category = page.getByLabel("카테고리");
    await expect(category.getByRole("option", { name: /^랜덤 능력/ })).toBeAttached();
    await category.selectOption("ABILITY");
    await expect(card(page, "새로운 가능성")).toContainText("랜덤 능력 1회 사용");
    await page.getByLabel("업적 검색").fill("  reDRAW ");
    await expect(card(page, "새로운 기회")).toBeVisible();
    await expect(page.getByRole("article")).toHaveCount(1);
    await page.getByLabel("정렬").selectOption("progress");
    await page.getByLabel("업적 검색").fill("검색 결과 없음");
    await expect(page.getByText("조건에 맞는 업적이 없습니다.")).toBeVisible();
    await button(page, "모두 받기").click();
    await expect(button(page, "모두 받기")).toBeDisabled();
    await expect(nav.getByRole("link", { name: "업적", exact: true })).toBeVisible();
    await page.getByLabel("업적 검색").fill("");
    await category.selectOption("");
    await page.getByLabel("정렬").selectOption("available");
    await page.getByLabel("상태", { exact: true }).selectOption("CLAIMED");
    await expect(card(page, "작은 저축")).toBeVisible();
    for (const width of [320, 390, 768, 1440]) {
        await page.setViewportSize({ width, height: 820 });
        await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    }
    await page.getByRole("link", { name: "업적 가이드" }).click();
    await expect(page.getByRole("heading", { name: "업적 이용 방법", exact: true })).toBeVisible();
    await expect(page.getByRole("heading", { name: "이전 플레이 기록" })).toBeVisible();
});

test("개인 업적 보상 응답을 잃어도 새로고침 후 수령 결과를 복구하고 전체 초기화 안내를 표시한다", async ({ page, request }) => {
    await request.post("/__browser/reset?scenario=achievements");
    await page.setViewportSize({ width: 390, height: 820 });
    await page.goto("/achievements");
    await join(page, "PLAYER_ONE");
    const animal = "테스트 동물 수집";
    await expect(card(page, animal)).toContainText("진행 중");
    await page.getByLabel("카테고리").selectOption("SCORE");
    await expect(page.getByText("조건에 맞는 업적이 없습니다.")).toBeVisible();
    await page.getByRole("link", { name: "상점", exact: true }).click();
    await page.getByRole("navigation", { name: "상점 카테고리" }).getByRole("link", { name: "꾸미기", exact: true }).click();
    await button(page, "강아지 구매").click();
    await button(page.getByRole("dialog", { name: "강아지 구매" }), "구매 확정").click();
    await expect(achievementToast(page, animal)).toBeVisible();
    await page.goto("/achievements");
    await expect(achievementToast(page, animal)).toHaveCount(0);
    await page.getByLabel("카테고리").selectOption("COLLECTION");
    await page.getByLabel("상태").selectOption("COMPLETED");
    await expect(card(page, animal)).toContainText("100%");
    const before = await balance(page);
    await page.route("**/api/achievements/claim", async (route) => {
        expect((await route.fetch()).ok()).toBe(true);
        await route.abort("failed");
    }, { times: 1 });
    await button(card(page, animal), `${animal} 보상 받기`).click();
    await expect(page.getByRole("alert")).toContainText("보상 수령 결과를 확인하지 못했습니다.");
    await page.reload();
    await button(page, "보상 수령 결과 확인").click();
    await expect(page.getByRole("status").filter({ hasText: "업적 보상 +9칩을 받았습니다." })).toBeVisible();
    await page.getByLabel("상태").selectOption("CLAIMED");
    await expect(card(page, animal)).toContainText("수령 완료");
    expect(await balance(page)).toBe(before + 9);
    for (const width of [320, 390, 768, 1440]) {
        await page.setViewportSize({ width, height: 840 });
        await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    }
    await page.getByRole("link", { name: "설정", exact: true }).click();
    await button(page, "전체 초기화").click();
    await expect(page.getByRole("dialog")).toContainText("미수령 보상과 수령 기록도 유지됩니다.");
});

test("실제 라운드 정산 뒤 공동 기여도를 공개하고 두 플레이어가 각자 보상을 받는다", async ({ browser, baseURL, request }) => {
    test.setTimeout(55_000);
    await request.post("/__browser/reset?scenario=achievements");
    const mobile = await browser.newContext({ baseURL, viewport: { width: 390, height: 820 }, reducedMotion: "reduce" });
    const desktop = await browser.newContext({ baseURL, viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });
    const a = await mobile.newPage();
    const b = await desktop.newPage();
    try {
        await Promise.all([a.goto("/join"), b.goto("/join")]);
        await join(a, "PLAYER_ONE");
        await join(b, "PLAYER_TWO");
        await expect(a.getByText("접속 중 · 준비 대기", { exact: true })).toHaveCount(2);
        await Promise.all([button(a, "준비").click(), button(b, "준비").click()]);
        await button(a, "게임 시작").click();
        await button(a, "+100").click();
        await button(a, "베팅 제안").click();
        await button(b, "수락 · 100칩").click();
        const team = "테스트 함께 플레이";
        await expect(achievementToast(a, team)).toHaveCount(0);
        await button(a, "스탠드").click();
        await button(b, "스탠드").click();
        await expect(achievementToast(a, team)).toBeVisible();
        await expect(achievementToast(b, team)).toBeVisible();
        await Promise.all([a.goto("/achievements?scope=COOPERATIVE"), b.goto("/achievements?scope=COOPERATIVE")]);
        for (const page of [a, b]) {
            await expect(card(page, team).getByRole("progressbar")).toHaveAttribute("value", "100");
            await expect(card(page, team).getByText("Player 1", { exact: true })).toBeVisible();
            await expect(card(page, team).getByText("Player 2", { exact: true })).toBeVisible();
        }
        const [beforeA, beforeB] = await Promise.all([balance(a), balance(b)]);
        await button(card(a, team), `${team} 보상 받기`).click();
        await expect(card(a, team)).toContainText("Player 2 보상 미수령");
        await button(b, "업적 새로고침").click();
        await expect(card(b, team)).toContainText("Player 1 보상 수령 완료");
        await button(card(b, team), `${team} 보상 받기`).click();
        await expect(b.getByText("업적 보상 +12칩을 받았습니다.")).toBeVisible();
        await expect(card(b, team)).toContainText("내 보상 수령 완료");
        expect(await balance(a)).toBe(beforeA + 12);
        expect(await balance(b)).toBe(beforeB + 12);
    } finally {
        await mobile.close();
        await desktop.close();
    }
});

test("과거 라운드를 나누어 반영하고 새 플레이 없이 공동 보상을 받는다", async ({ page, request }) => {
    await request.post("/__browser/reset");
    await page.goto("/join");
    await join(page, "PLAYER_ONE");
    expect((await request.post("/__browser/achievement-history")).status()).toBe(204);
    let release;
    const afterNotice = new Promise((resolve) => { release = resolve; });
    let pages = 0;
    await page.route("**/api/achievements", async (route) => {
        if (pages++ > 0) await afterNotice;
        await route.continue();
    });
    await page.goto("/achievements?scope=COOPERATIVE&q=함께하는", { waitUntil: "commit" });
    try {
        await expect(page.getByText("이전 플레이 기록을 반영하고 있습니다. 일부 업적의 진행도가 변경될 수 있습니다.")).toBeVisible();
    } finally {
        release();
    }
    await expect(page.getByText("이전 플레이 기록을 반영하고 있습니다. 일부 업적의 진행도가 변경될 수 있습니다.")).toBeHidden();
    await expect(card(page, "함께하는 시간")).toContainText("보상 받기");
    await button(page, "모두 받기").click();
    await expect(card(page, "함께하는 시간")).toContainText("내 보상 수령 완료");
    await expect(card(page, "함께하는 시간")).toContainText("Player 2 보상 미수령");
});
