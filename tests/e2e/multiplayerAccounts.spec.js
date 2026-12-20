import { expect, test } from "@playwright/test";

test("모바일에서 회원가입하고 새로고침, 로그아웃, 로그인으로 같은 지갑을 확인한다", async ({ page, request }, info) => {
    expect((await request.post("/__browser/reset?scenario=members")).ok()).toBe(true);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");
    await expect(page.getByRole("heading", { name: "BLACKJACK" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "로그인" })).toHaveCount(0);
    await page.getByRole("link", { name: "회원가입" }).click();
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
    await page.getByRole("link", { name: "로그인", exact: true }).last().click();
    await page.getByLabel("아이디").fill("sample_player");
    await page.getByLabel("비밀번호", { exact: true }).fill("browser fixture only");
    await page.getByRole("button", { name: "로그인" }).click();
    await expect(heading).toBeVisible();
    await page.goto("/");
    await expect(page.getByRole("link", { name: "게임방으로" })).toBeVisible();
    const menu = page.getByRole("button", { name: "홈" });
    const navigation = page.getByRole("navigation", { name: "주 메뉴" });
    await expect(navigation).toBeHidden();
    await menu.click();
    await expect(navigation.getByRole("link", { name: "홈" })).toHaveAttribute("aria-current", "page");
    await menu.press("Escape");
    await expect(navigation).toBeHidden();
});

test("다인용 가이드가 베팅 예시와 재접속 안내, 기존 능력 딥링크를 표시한다", async ({ page, request }, info) => {
    expect((await request.post("/__browser/reset?scenario=members")).ok()).toBe(true);
    await page.setViewportSize({ width: 360, height: 860 });
    await page.goto("/guide/betting");
    await expect(page.getByText("400칩 → 550칩")).toBeVisible();
    await page.getByRole("combobox", { name: "가이드 주제" }).selectOption("rules");
    await expect(page.getByText(/카드 행동, 베팅 응답, 필수 선택의 제한은 90초/)).toBeVisible();
    await page.goto("/guide/special-abilities#goldenGrace");
    await expect(page.getByRole("heading", { name: "황금의 권능", exact: true })).toBeInViewport();
    await page.goto("/guide/abilities#forcedDraw");
    await expect(page.getByText("17점 → 20점")).toBeVisible();
    await expect(page.getByRole("img", { name: "3 ♠" })).toBeVisible();
    await page.getByRole("link", { name: "복제", exact: true }).click();
    await expect(page.getByRole("heading", { name: "복제", exact: true })).toBeVisible();
    await page.goBack();
    await expect(page.getByRole("heading", { name: "강제 드로우", exact: true })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360);
    await page.screenshot({ path: info.outputPath("multiplayer-guide.jpg"), type: "jpeg" });
});

test("모바일 계정 설정에서 비밀번호를 표시하고 변경한 뒤 새 비밀번호로 로그인한다", async ({ page, request, baseURL }) => {
    expect((await request.post("/__browser/reset?scenario=members")).ok()).toBe(true);
    const login = "password_fixture";
    const password = "browser current password";
    const newPassword = "browser replacement password";
    const registered = await page.request.post("/api/auth/register", {
        data: { login, nickname: "설정 테스트", password, confirmation: password }, headers: { Origin: baseURL, "X-Blackjack-Request": "1" }
    });
    expect(registered.status()).toBe(201);

    await page.setViewportSize({ width: 360, height: 800 });
    await page.goto("/settings");
    const form = page.getByRole("form", { name: "비밀번호 변경" });
    for (const label of ["현재 비밀번호", "새 비밀번호", "새 비밀번호 확인"]) {
        const input = form.getByLabel(label, { exact: true });
        await expect(input).toHaveAttribute("type", "password");
        await form.getByRole("button", { name: `${label} 표시` }).click();
        await expect(input).toHaveAttribute("type", "text");
        await form.getByRole("button", { name: `${label} 숨기기` }).click();
        await expect(input).toHaveAttribute("type", "password");
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360);

    const submit = form.getByRole("button", { name: "비밀번호 변경" });
    const current = form.getByLabel("현재 비밀번호", { exact: true });
    const next = form.getByLabel("새 비밀번호", { exact: true });
    const confirmation = form.getByLabel("새 비밀번호 확인", { exact: true });
    await submit.click();
    await expect(form.getByRole("alert")).toHaveText(/모두 입력/);
    await current.fill(password);
    await next.fill(newPassword);
    await confirmation.fill(password);
    await submit.click();
    await expect(form.getByRole("alert")).toHaveText("새 비밀번호 확인이 일치하지 않습니다.");
    await confirmation.fill(newPassword);
    await current.fill("incorrect browser password");
    await submit.click();
    await expect(form.getByRole("alert")).toHaveText("현재 비밀번호가 일치하지 않습니다.");

    const update = Promise.withResolvers();
    await page.route("**/api/auth/password", async (route) => {
        await update.promise;
        await route.continue();
    });
    await current.fill(password);
    await submit.click();
    try {
        await expect(form.getByRole("button", { name: "변경 중…" })).toBeDisabled();
    } finally {
        update.resolve();
    }
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByRole("status")).toHaveText("비밀번호를 변경했습니다. 새 비밀번호로 로그인해 주세요.");
    expect((await page.request.get("/api/auth/session")).status()).toBe(401);
    await page.getByLabel("아이디").fill(login);
    await page.getByLabel("비밀번호", { exact: true }).fill(newPassword);
    await page.getByRole("button", { name: "로그인", exact: true }).click();
    await expect(page.getByRole("heading", { name: "설정 테스트님의 블랙잭" })).toBeVisible();
});

test("로그인 뒤 보호된 상점과 이전 초대 링크의 목적지를 복구한다", async ({ page, request }) => {
    expect((await request.post("/__browser/reset?scenario=members")).ok()).toBe(true);
    await page.goto("/shop/chips");
    await expect(page.getByRole("heading", { name: "로그인" })).toBeVisible();
    await page.getByRole("button", { name: "회원가입" }).click();
    await expect(page.getByRole("heading", { name: "회원가입" })).toBeVisible();
    await page.getByLabel("아이디").fill("invited_player");
    await page.getByLabel("닉네임").fill("초대 회원");
    await page.getByLabel("비밀번호", { exact: true }).fill("browser invite fixture");
    await page.getByLabel("비밀번호 확인").fill("browser invite fixture");
    await page.getByRole("button", { name: "계정 만들기" }).click();
    await expect(page).toHaveURL(/\/shop\/chips$/);
    await page.getByRole("button", { name: "로그아웃" }).click();
    await page.goto("/#join=ABCD-EFGH-JKLM-NPQR");
    await expect(page.getByRole("heading", { name: "로그인" })).toBeVisible();
    await page.getByLabel("아이디").fill("invited_player");
    await page.getByLabel("비밀번호", { exact: true }).fill("browser invite fixture");
    await page.getByRole("button", { name: "로그인" }).click();
    await expect(page.getByLabel("방 코드")).toHaveValue("ABCD-EFGH-JKLM-NPQR");
});
