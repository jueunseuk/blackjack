import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";

const button = (page, name) => page.getByRole("button", { name, exact: true });
const state = async (page) => (await (await page.request.get("/api/game/state")).json()).data;
const session = async (page, path, values) => {
    const response = await page.request.post(`/api/${path}`, { data: values,
        headers: { Origin: new URL(page.url()).origin, "X-Blackjack-Request": "1" } });
    const { data, error } = await response.json();
    expect(response.ok(), JSON.stringify(error)).toBe(true);
    return data;
};
const command = async (page, path, values) => {
    const current = await state(page);
    return session(page, path, { requestId: randomUUID(), expectedVersion: current.version, roundId: current.game?.round.id ?? null, ...values });
};

test("모바일 재추첨 확인과 교체 연출, 수수료 정산·전적·관전·가이드를 연결한다", async ({ browser, baseURL, request }, info) => {
    test.setTimeout(90_000);
    expect((await request.post("/__browser/reset?scenario=chipSink")).ok()).toBe(true);
    const views = await Promise.all([
        browser.newContext({ baseURL, viewport: { width: 390, height: 844 } }),
        browser.newContext({ baseURL, viewport: { width: 1120, height: 880 }, reducedMotion: "reduce" }),
        browser.newContext({ baseURL, viewport: { width: 1920, height: 1080 }, reducedMotion: "reduce" })
    ]);
    try {
        const [a, b, tv] = await Promise.all(views.map((context) => context.newPage()));
        const capture = (page, name) => page.screenshot({ path: info.outputPath(`${name}.jpg`), type: "jpeg", quality: 85, animations: "disabled" });
        await Promise.all([a, b, tv].map((page) => page.goto("/")));
        await Promise.all([session(a, "auth/join", { playerId: "PLAYER_ONE", password: "browser-fixture" }),
            session(b, "auth/join", { playerId: "PLAYER_TWO", password: "browser-fixture" }), session(tv, "spectate/auth", { password: "browser-fixture" })]);
        await Promise.all([a.goto("/lobby"), b.goto("/lobby"), tv.goto("/spectate")]);
        const start = async () => {
            await command(a, "room/ready", { ready: true });
            await command(b, "room/ready", { ready: true });
            await command(a, "room/start");
            await Promise.all([expect(a).toHaveURL(/game$/), expect(b).toHaveURL(/game$/)]);
        };
        await start();
        await a.reload();
        const firstRound = (await state(a)).game.round;
        const reroll = a.getByRole("region", { name: "랜덤 능력 전체 재추첨" });
        const cards = a.getByRole("group", { name: "랜덤 능력 카드", exact: true });
        await expect(button(cards, "되돌리기")).toBeVisible();
        await expect(a.getByText(/승리 배당의 5%를 정산 수수료로 차감합니다/)).toBeVisible();
        await button(reroll, "전체 재추첨").click();
        const confirmation = a.getByRole("dialog", { name: "랜덤 능력을 모두 다시 추첨할까요?" });
        await expect(confirmation).toContainText("100칩");
        await expect(confirmation).toContainText("50칩");
        await expect(confirmation.getByText("50칩", { exact: true })).toHaveCount(2);
        await expect(confirmation).toContainText("1/1");
        await capture(a, "mobile-reroll-confirmation");
        await button(confirmation, "취소").click();
        await expect(button(cards, "되돌리기")).toBeVisible();
        await button(reroll, "전체 재추첨").click();
        await a.evaluate(() => {
            window.rerollReveals = [];
            document.addEventListener("animationstart", ({ target }) => {
                if (target.matches('[aria-label="랜덤 능력 카드"] > article')) window.rerollReveals.push(getComputedStyle(target).animationDelay);
            });
        });
        await button(confirmation, "전체 재추첨 확정").click();
        await expect(confirmation).toHaveCount(0);
        await expect(button(cards, "기부")).toBeVisible();
        await expect(button(cards, "되돌리기")).toHaveCount(0);
        await expect.poll(() => a.evaluate(() => window.rerollReveals)).toEqual(["0s", "0.045s", "0.09s"]);
        await expect(reroll).toContainText("50칩 차감 · 남은 횟수 0/1");
        expect((await state(a)).game.round).toMatchObject({ id: firstRound.id, targetScore: firstRound.targetScore, event: firstRound.event });
        await expect(button(b, "전체 재추첨")).toBeEnabled();
        await capture(a, "mobile-reroll-complete");
        await a.reload();
        await expect(reroll).toContainText("남은 횟수 0/1");
        await expect.poll(() => a.evaluate(() => document.documentElement.scrollWidth)).toBe(390);

        const play = async (first, second) => {
            await command(first, "game/bet/propose", { amount: 10 });
            await command(second, "game/bet/accept");
            await expect(button(first, "스탠드")).toBeEnabled();
        };
        await play(a, b);
        await expect(button(b, "전체 재추첨")).toBeDisabled();
        await expect(b.getByText("첫 라운드 베팅이 확정되기 전에만 재추첨할 수 있습니다.")).toBeVisible();
        await button(a, "스탠드").click();
        await button(b, "스탠드").click();
        const winner = a.getByRole("region", { name: "내 자리" });
        await expect(winner).toContainText("정산 수수료 −1칩");
        await expect(winner).toContainText("최종 지급액 19칩 · 순손익 +9칩");
        await winner.scrollIntoViewIfNeeded();
        await capture(a, "mobile-minimum-fee");
        await expect(tv.getByRole("region", { name: "Player 1", exact: true })).toContainText("승리 배당 10칩 · 정산 수수료 −1칩 · 최종 지급액 19칩");
        await expect(tv.getByLabel("현재 게임 스코어")).toContainText("누적 칩 손익 +9 / −10");
        await capture(tv, "tv-settlement-fee");
        await a.goto("/statistics");
        const history = a.getByText(/반환 원금 10칩 · 승리 배당 10칩 · 정산 수수료 −1칩/);
        await expect(history).toBeVisible();
        await expect(a.getByText(/최종 지급액 19칩 · 순손익 \+9칩/)).toBeVisible();
        await history.scrollIntoViewIfNeeded();
        await capture(a, "mobile-settlement-history");
        await a.goto("/game");
        await command(a, "game/next");
        await command(b, "game/next");
        await expect(b.getByRole("heading", { name: "라운드 2", exact: true })).toBeVisible();
        await play(b, a);
        await expect(button(a, "전체 재추첨")).toHaveCount(0);
        await button(b, "스탠드").click();
        await button(a, "스탠드").click();
        await expect(winner).toContainText("최종 지급액 10칩 · 순손익 0칩");
        await expect(winner).not.toContainText("정산 수수료");
        await command(a, "game/next");
        await command(b, "game/next");
        await expect(a.getByRole("heading", { name: "라운드 3", exact: true })).toBeVisible();
        await play(a, b);
        await command(a, "game/action", { action: "fold" });
        await button(a, "대기실로 돌아가기").click();
        await Promise.all([expect(a).toHaveURL(/lobby$/), expect(b).toHaveURL(/lobby$/)]);
        await start();
        await expect(button(reroll, "전체 재추첨")).toBeDisabled();
        await expect(reroll).toContainText("랜덤 능력을 재추첨하려면 50칩이 필요합니다.");
        await reroll.scrollIntoViewIfNeeded();
        await capture(a, "mobile-insufficient-chips");
        await a.goto("/guide/payout#settlement-fee");
        await expect(a.getByRole("heading", { name: "정산 수수료", exact: true })).toBeVisible();
        await expect(a.getByText(/원금까지 195칩을 지급받고/)).toBeVisible();
        await capture(a, "mobile-fee-guide");
        await a.goto("/guide/abilities#ability-reroll");
        await expect(a.getByRole("heading", { name: "랜덤 능력 전체 재추첨", exact: true })).toBeVisible();
        await expect(a.getByText(/지갑에는 150칩이 남고/)).toBeVisible();
        await capture(a, "mobile-reroll-guide");
    } finally {
        await Promise.all(views.map((view) => view.close()));
    }
});
