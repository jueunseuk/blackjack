import { expect, test } from "@playwright/test";

const button = (page, name) => page.getByRole("button", { name, exact: true });
const settings = (page) => page.getByRole("link", { name: "설정", exact: true });
const balances = (page) => page.getByRole("region", { name: "보유 재화" });

const join = async (page, id) => {
    await page.getByLabel("플레이어 프로필").selectOption(id);
    await page.getByLabel("방 암호").fill("browser-fixture");
    await button(page, "테이블 입장").click();
};

const room = async (page) => {
    const response = await page.request.get("/api/room");
    expect(response.ok()).toBe(true);
    return (await response.json()).data;
};

const command = async (page, path, body = {}) => {
    const before = await room(page);
    const response = await page.request.post(`/api/${path}`, {
        data: { ...body, expectedVersion: before.version, requestId: crypto.randomUUID(), roundId: before.game?.round.id ?? null },
        headers: { Origin: new URL(page.url()).origin, "X-Blackjack-Request": "1" }
    });
    expect(response.ok()).toBe(true);
    return (await response.json()).data;
};

test("설정 인증, 반응형 읽기 전용 재화와 오래된 초기화 확인 요청을 검증한다", async ({ browser, baseURL, request }) => {
    expect((await request.post("/__browser/reset")).ok()).toBe(true);
    const mobile = await browser.newContext({ baseURL, viewport: { width: 320, height: 740 } });
    const desktop = await browser.newContext({ baseURL, viewport: { width: 1280, height: 850 } });

    try {
        const a = await mobile.newPage();
        const b = await desktop.newPage();
        await a.goto("/");
        await expect(a.getByRole("main").getByRole("link", { name: "게임 접속", exact: true })).toBeVisible();
        await expect(a.getByRole("main").getByRole("link", { name: "게임 방법", exact: true })).toBeVisible();
        await settings(a).click();
        await expect(a).toHaveURL(/\/join$/);
        await join(a, "PLAYER_ONE");
        await expect(a).toHaveURL(/\/settings$/);
        await expect(balances(a)).toContainText("보유 칩 1,000");
        expect(await a.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
        await b.goto("/settings");
        await join(b, "PLAYER_TWO");
        await expect(b).toHaveURL(/\/settings$/);
        await expect(balances(b)).toContainText("Player 2");
        expect(await b.evaluate(() => document.documentElement.scrollWidth)).toBe(1280);
        await a.reload();
        await expect(a).toHaveURL(/\/settings$/);
        await expect(balances(a)).toContainText("보유 칩 1,000");
        await expect(a.getByRole("textbox")).toHaveCount(0);
        await expect(button(a, "저장")).toHaveCount(0);
        await expect(balances(a).getByRole("link", { name: "칩 충전" })).toHaveAttribute("href", "/shop/chips");

        await button(a, "전체 초기화").click();
        const confirmation = a.getByRole("dialog", { name: "게임 기록과 게임방 설정을 초기화하시겠습니까?" });
        await a.keyboard.press("Escape");
        await expect(confirmation).toBeHidden();
        await expect(button(a, "전체 초기화")).toBeFocused();
        await button(a, "전체 초기화").click();
        await command(b, "settings/reset/statistics", { password: "browser-fixture" });
        await confirmation.getByLabel("입장 암호 다시 입력").fill("browser-fixture");
        await button(confirmation, "전체 초기화").click();
        await expect(confirmation.getByRole("alert")).toContainText("상태");
        await button(confirmation, "취소").click();
        expect((await room(a)).players.map(({ chips }) => chips)).toEqual([1000, 1000]);
    } finally {
        await mobile.close();
        await desktop.close();
    }
});

test("게임 중 수정 잠금, 암호 재검증, 기록 동기화와 전체 초기화를 검증한다", async ({ browser, baseURL, request }) => {
    expect((await request.post("/__browser/reset")).ok()).toBe(true);
    const one = await browser.newContext({ baseURL });
    const two = await browser.newContext({ baseURL });

    try {
        const a = await one.newPage();
        const b = await two.newPage();
        await Promise.all([a.goto("/join"), b.goto("/join")]);
        await join(a, "PLAYER_ONE");
        await expect(a).toHaveURL(/\/lobby$/);
        await join(b, "PLAYER_TWO");
        await expect(b).toHaveURL(/\/lobby$/);
        await command(a, "room/ready", { ready: true });
        await command(b, "room/ready", { ready: true });
        await command(a, "room/start");
        await settings(a).click();
        await expect(a).toHaveURL(/\/settings$/);
        await expect(balances(a)).toBeVisible();
        await expect(button(a, "기록 초기화")).toBeDisabled();
        await expect(button(a, "전체 초기화")).toBeDisabled();

        await command(a, "game/bet/propose", { amount: 100 });
        let game = (await command(b, "game/bet/accept")).game;
        while (game.round.phase === "PLAYER_TURN") {
            const page = game.round.turn.id === "PLAYER_ONE" ? a : b;
            game = (await command(page, "game/action", { action: "stand" })).game;
        }
        expect(game.round.phase).toBe("ROUND_RESULT");
        await expect(button(a, "기록 초기화")).toBeDisabled();
        await command(a, "game/lobby");
        await expect(button(a, "기록 초기화")).toBeEnabled();

        await b.getByRole("link", { name: "전적", exact: true }).click();
        await expect(b.getByText(/2인 대결 규칙/)).toHaveCount(2);
        const beforeReset = (await room(a)).players;
        const chipsBefore = beforeReset.map(({ chips }) => chips);
        const gold = beforeReset.map((player) => player.gold);
        expect(gold).toContain(1);
        await button(a, "기록 초기화").click();
        const reset = a.getByRole("dialog", { name: "게임 기록을 초기화하시겠습니까?" });
        await expect(reset).toContainText("무료 칩 적립 시간은 보존됩니다.");
        await expect(button(reset, "기록 초기화")).toBeDisabled();
        await reset.getByLabel("입장 암호 다시 입력").fill("wrong");
        await button(reset, "기록 초기화").click();
        await expect(reset.getByRole("alert")).toContainText("올바르지 않습니다");
        await expect(b.getByText(/2인 대결 규칙/)).toHaveCount(2);
        await reset.getByLabel("입장 암호 다시 입력").fill("browser-fixture");
        await button(reset, "기록 초기화").click();
        await expect(a.getByRole("status").filter({ hasText: "게임 기록을 초기화했습니다." })).toBeVisible();
        await expect(b.getByText("완료한 라운드가 없습니다.")).toBeVisible();
        expect((await room(a)).players.map(({ chips }) => chips)).toEqual(chipsBefore);

        await button(a, "전체 초기화").click();
        const full = a.getByRole("dialog", { name: "게임 기록과 게임방 설정을 초기화하시겠습니까?" });
        await expect(full).toContainText("보유 칩, 골드 코인, 구매한 스페셜 능력과 무료 칩 적립 시간은 보존됩니다.");
        await full.getByLabel("입장 암호 다시 입력").fill("browser-fixture");
        await button(full, "전체 초기화").click();
        await expect(a.getByRole("status").filter({ hasText: "게임 기록과 게임방 설정을 초기화했습니다." })).toBeVisible();
        expect((await room(a)).players.map((player) => [player.chips, player.gold])).toEqual(chipsBefore.map((chips, index) => [chips, gold[index]]));
        const chipsRow = b.getByRole("row", { name: /^보유 칩/ });
        for (const [index, chips] of chipsBefore.entries()) await expect(chipsRow.getByRole("cell").nth(index)).toHaveText(chips.toLocaleString("ko-KR"));
    } finally {
        await one.close();
        await two.close();
    }
});
