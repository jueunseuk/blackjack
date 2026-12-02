import { expect, test } from "@playwright/test";

const fits = async (page, width) => {
    await page.setViewportSize({ width, height: 850 });
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
};

test("두 브라우저에서 입장, 스플릿, 리로드, 정산과 전적을 확인한다", async ({ browser, baseURL }) => {
    test.setTimeout(60_000);
    const one = await browser.newContext({ baseURL, viewport: { width: 320, height: 850 } });
    const two = await browser.newContext({ baseURL, viewport: { width: 1280, height: 850 } });
    const a = await one.newPage();
    const b = await two.newPage();
    try {
        await Promise.all([a.goto("/join"), b.goto("/join")]);
        const pick = async (page, id, password = "browser-fixture") => {
            await page.getByLabel("플레이어 프로필").selectOption(id);
            await page.getByLabel("방 암호").fill(password);
            await page.getByRole("button", { name: "테이블 입장" }).click();
        };
        await pick(a, "PLAYER_ONE", "wrong");
        await expect(a.getByRole("alert")).toContainText("올바르지 않습니다");
        await pick(a, "PLAYER_ONE");
        await expect(a).toHaveURL(/\/lobby$/);
        await pick(b, "PLAYER_TWO");
        await expect(b).toHaveURL(/\/lobby$/);
        await expect(a.getByText("접속 중 · 준비 대기", { exact: true })).toHaveCount(2);
        await fits(a, 320);
        await fits(a, 360);
        await a.getByLabel("카드 덱 수").selectOption("1");
        await a.getByRole("button", { name: "설정 저장" }).click();
        await expect(b.getByLabel("카드 덱 수")).toHaveValue("1");
        await Promise.all([a.getByRole("button", { name: "준비", exact: true }).click(), b.getByRole("button", { name: "준비", exact: true }).click()]);
        await a.getByRole("button", { name: "게임 시작" }).click();
        await expect(b).toHaveURL(/\/game$/);
        await fits(a, 390);
        await fits(b, 768);
        for (const page of [a, b]) {
            await page.getByRole("button", { name: "+100", exact: true }).click();
            await page.getByRole("button", { name: "베팅 확정" }).click();
        }
        await expect(a.getByRole("img", { name: "비공개 카드" })).toBeVisible();
        await expect(b.getByRole("button", { name: "히트", exact: true })).toBeDisabled();
        await a.getByRole("button", { name: "스플릿", exact: true }).click();
        await expect(a.getByText("핸드 2", { exact: true })).toBeVisible();
        await fits(a, 320);
        await a.reload();
        await expect(a.getByText("내 차례", { exact: true })).toBeVisible();
        await one.setOffline(true);
        await expect(b.getByText(/상대 플레이어의 재접속을 기다리고 있습니다/)).toBeVisible({ timeout: 37_000 });
        await one.setOffline(false);
        await a.reload();
        await expect(a.getByText("내 차례", { exact: true })).toBeVisible();
        await expect(b.getByText(/상대 플레이어의 재접속을 기다리고 있습니다/)).toBeHidden();
        for (let index = 0; index < 2; index++) await a.getByRole("button", { name: "스탠드", exact: true }).click();
        await b.getByRole("button", { name: "스탠드", exact: true }).click();
        await expect(a.getByText("정산 완료")).toBeVisible();
        await b.getByRole("link", { name: "전적", exact: true }).click();
        await expect(b.getByRole("heading", { name: "게임 전적" })).toBeVisible();
        await expect(b.getByText(/핸드 2 · 패배/)).toBeVisible();
        await fits(b, 1280);
    } finally {
        await one.close();
        await two.close();
    }
});
