import { expect, test } from "@playwright/test";

test("모바일에서 회원가입하고 새로고침, 로그아웃, 로그인으로 같은 지갑을 확인한다", async ({ page, request }, info) => {
    expect((await request.post("/__browser/reset?scenario=members")).ok()).toBe(true);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");
    await expect(page.getByRole("heading", { name: "로그인" })).toBeVisible();
    await page.getByRole("button", { name: "회원가입" }).click();
    await page.getByLabel("아이디").fill("Sample_Player");
    await page.getByLabel("닉네임").fill("새 카드 친구");
    await page.getByLabel("비밀번호", { exact: true }).fill("browser fixture only");
    await page.getByLabel("비밀번호 확인").fill("different fixture password");
    await page.getByRole("button", { name: "계정 만들기" }).click();
    await expect(page.getByRole("alert")).toHaveText("비밀번호 확인이 일치하지 않습니다.");
    await page.getByLabel("비밀번호 확인").fill("browser fixture only");
    await page.getByRole("button", { name: "계정 만들기" }).click();
    const heading = page.getByRole("heading", { name: "새 카드 친구님의 블랙잭" });
    await expect(heading).toBeVisible();
    await expect(page.getByText("1,000칩", { exact: true })).toBeVisible();
    await page.screenshot({ path: info.outputPath("member-home.jpg"), type: "jpeg" });
    await page.reload();
    await expect(heading).toBeVisible();
    await page.getByRole("button", { name: "로그아웃" }).click();
    await page.getByLabel("아이디").fill("sample_player");
    await page.getByLabel("비밀번호", { exact: true }).fill("browser fixture only");
    await page.getByRole("button", { name: "로그인" }).click();
    await expect(heading).toBeVisible();
});

test("다인용 가이드가 베팅 예시와 재접속 안내, 기존 능력 딥링크를 표시한다", async ({ page, request }, info) => {
    expect((await request.post("/__browser/reset?scenario=members")).ok()).toBe(true);
    await page.setViewportSize({ width: 360, height: 860 });
    await page.goto("/guide/betting");
    await expect(page.getByText("400칩 → 550칩")).toBeVisible();
    await page.getByRole("link", { name: "턴과 카드" }).click();
    await expect(page.getByText(/카드 행동, 베팅 응답, 필수 선택의 제한은 90초/)).toBeVisible();
    await page.goto("/guide/special-abilities#goldenGrace");
    await expect(page.getByRole("heading", { name: "황금의 권능", exact: true })).toBeInViewport();
    await page.goto("/guide/abilities#forcedDraw");
    await expect(page.getByText("17점 → 20점")).toBeVisible();
    await expect(page.getByRole("img", { name: "3 ♠" })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360);
    await page.screenshot({ path: info.outputPath("multiplayer-guide.jpg"), type: "jpeg" });
});
