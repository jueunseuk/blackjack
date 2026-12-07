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
        await expect(wallet(a)).toContainText("골드 코인 26개");
        const header = a.getByRole("navigation", { name: "주 메뉴" });
        await expect(header.getByRole("link", { name: "상점" })).toHaveAttribute("aria-current", "page");
        expect(await header.locator("a").evaluateAll((links) => links.map((link) => link.getAttribute("aria-label")))).toEqual([null, null, "업적, 미수령 보상 2개", "상점", "설정"]);

        await category(a, "내 보관함").click();
        await expect(a.getByText("보유한 스페셜 능력이 없습니다.")).toBeVisible();
        await category(a, "꾸미기").click();
        await expect(a.getByRole("heading", { name: "아기 동물 컬렉션" })).toBeVisible();
        await category(a, "칩 충전").click();
        await a.reload();
        await expect(a.getByRole("heading", { name: "골드 코인 교환" })).toBeVisible();
        await category(a, "스페셜 능력").click();
        await action(a, "정밀 보정 도움말").tap();
        await expect(a.getByRole("dialog", { name: "정밀 보정 도움말" })).toBeVisible();
        await action(a, "닫기").tap();

        await a.getByLabel("정밀 보정 구매 수량").fill("2");
        await action(a, "정밀 보정 구매").click();
        const confirm = a.getByRole("dialog", { name: "정밀 보정 구매" });
        await expect(confirm).toContainText("총 결제 6 골드");
        await expect(confirm).toContainText("구매 후 20 골드");
        await action(confirm, "구매 확정").click();
        await expect(a.getByText("정밀 보정 2개 구매 완료")).toBeVisible();
        await expect(wallet(a)).toContainText("골드 코인 20개");
        await a.getByLabel("정밀 제거 구매 수량").fill("11");
        await expect(action(a, "정밀 제거 구매")).toBeDisabled();
        await expect(category(a, "내 보관함")).toContainText("2개");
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
        await header.getByRole("link", { name: /^업적/ }).click();
        await expect(a.getByRole("heading", { level: 1, name: "업적" })).toBeVisible();
        const ongoing = (await (await a.request.get("/api/game/state")).json()).data.game.round;
        expect([ongoing.id, ongoing.phase, ongoing.turn]).toEqual([round.id, round.phase, round.turn]);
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
    await expect(page.getByRole("alert")).toContainText("거래 결과를 확인하지 못했습니다.");
    await page.reload();
    await action(page, "구매 결과 확인").click();
    await action(page, "결과 확인").click();
    await expect(page.getByText("무효화 2개 구매 완료")).toBeVisible();
    await expect(wallet(page)).toContainText("골드 코인 22개");
    await category(page, "내 보관함").click();
    await expect(page.locator("article").filter({ hasText: "무효화" })).toContainText("×2");
    expect((await (await page.request.get("/api/shop/inventory")).json()).data).toMatchObject({ gold: 22, specialAbilities: { nullify: 2 } });
});

test("홈 적립 카운트다운과 칩 교환의 보너스·재전송·반응형 배치를 확인한다", async ({ page, request }) => {
    test.setTimeout(55_000);
    expect((await request.post("/__browser/reset?scenario=market")).ok()).toBe(true);
    await page.goto("/join");
    await join(page, "PLAYER_ONE");
    await expect(page).toHaveURL(/lobby$/);
    await page.getByRole("link", { name: "Blackjack" }).click();
    const timer = page.getByRole("timer", { name: "다음 무료 칩까지 남은 시간" });
    await expect(timer).toHaveText(/^(00:30:00|00:29:\d\d)$/);
    await expect(page.getByText("10:00 KST")).toBeVisible();
    const first = await timer.textContent();
    await expect(timer).not.toHaveText(first);
    expect((await request.post("/__browser/advance?ms=7500000")).ok()).toBe(true);
    await page.reload();
    await expect(page.getByText("미접속 시간 적립 +6", { exact: true })).toBeVisible();
    await expect(page.getByText("12:00 KST")).toBeVisible();
    await expect(timer).toHaveText(/^00:(24|25):\d\d$/);
    await page.getByRole("link", { name: "상점", exact: true }).click();
    await category(page, "칩 충전").click();
    await expect(page.getByText("미접속 시간 적립 +6", { exact: true })).toHaveCount(0);
    await expect(page.getByText("최근 지급 +3칩 · 2회 누적 +6칩")).toBeVisible();
    await expect(page.getByRole("region", { name: "재화 현황" })).toContainText("1,006칩");
    await expect(action(page, "파산 구제 신청")).toBeDisabled();

    for (const width of [320, 390, 768, 1440]) {
        await page.setViewportSize({ width, height: 900 });
        await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
        const right = await category(page, "내 보관함").boundingBox();
        const nav = await page.getByRole("navigation", { name: "상점 카테고리" }).boundingBox();
        expect(Math.abs(right.x + right.width - (nav.x + nav.width))).toBeLessThan(2);
    }

    await page.getByRole("button", { name: /^10 골드/ }).click();
    const firstQuote = page.getByRole("dialog", { name: "골드 10개 교환" });
    await expect(firstQuote).toContainText("보너스 10%");
    await expect(firstQuote).toContainText("1,006 → 2,106");
    await action(firstQuote, "교환하기").click();
    await expect(page.getByText("교환 완료 · +1,100칩")).toBeVisible();

    const input = page.getByLabel("교환할 골드 수량");
    await input.fill("2.5");
    await expect(action(page, "교환 확인")).toBeDisabled();
    await input.fill("20");
    await action(page, "교환 확인").click();
    const secondQuote = page.getByRole("dialog", { name: "골드 20개 교환" });
    await expect(secondQuote).toContainText("190 → 170");
    await expect(secondQuote).toContainText("2,106 → 4,406");
    await page.route("**/api/shop/exchange", async (route) => {
        expect((await route.fetch()).ok()).toBe(true);
        await route.abort("failed");
    }, { times: 1 });
    await action(secondQuote, "교환하기").click();
    await expect(page.getByRole("dialog", { name: "거래 결과를 확인할까요?" }).getByRole("alert")).toContainText("거래 결과를 확인하지 못했습니다.");
    await page.reload();
    await action(page, "거래 결과 확인").click();
    await action(page, "결과 확인").click();
    await expect(page.getByText("교환 완료 · +2,300칩")).toBeVisible();
    await expect(page.getByRole("region", { name: "재화 현황" })).toContainText("4,406칩");
    await expect(wallet(page)).toContainText("골드 코인 170개");
});

test("미정산 라운드에서 파산 구제를 막고 정산 뒤 구제한 칩으로 다음 라운드를 준비한다", async ({ browser, baseURL, request }) => {
    test.setTimeout(55_000);
    expect((await request.post("/__browser/reset?scenario=relief")).ok()).toBe(true);
    const first = await browser.newContext({ baseURL, viewport: { width: 390, height: 850 }, reducedMotion: "reduce" });
    const second = await browser.newContext({ baseURL, reducedMotion: "reduce" });
    const a = await first.newPage();
    const b = await second.newPage();
    try {
        await Promise.all([a.goto("/join"), b.goto("/join")]);
        await join(a, "PLAYER_ONE");
        await expect(a).toHaveURL(/lobby$/);
        await join(b, "PLAYER_TWO");
        await expect(a.getByText("접속 중 · 준비 대기", { exact: true })).toHaveCount(2);
        await Promise.all([action(a, "준비").click(), action(b, "준비").click()]);
        await action(a, "게임 시작").click();
        await action(a, "+100").click();
        await action(a, "베팅 제안").click();
        await action(b, "수락 · 100칩").click();
        await a.getByRole("link", { name: "상점", exact: true }).click();
        await category(a, "칩 충전").click();
        await expect(a.getByRole("region", { name: "파산 구제" })).toContainText("라운드의 베팅과 정산이 끝나면");
        await expect(action(a, "파산 구제 신청")).toBeDisabled();
        await a.getByRole("link", { name: "게임으로 돌아가기" }).click();
        await action(a, "스탠드").click();
        await action(b, "스탠드").click();
        await a.getByRole("link", { name: "칩 충전", exact: true }).click();
        await action(a, "파산 구제 신청").click();
        await action(a, "신청 확정").click();
        await expect(a.getByText("파산 구제 완료 · +100칩")).toBeVisible();
        await expect(action(a, "파산 구제 신청")).toBeDisabled();
        await a.getByRole("link", { name: "게임으로 돌아가기" }).click();
        await expect(action(a, "다음 라운드")).toBeEnabled();
    } finally {
        await first.close();
        await second.close();
    }
});
