import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";

const button = (page, name) => page.getByRole("button", { name, exact: true });
const room = async (page) => (await (await page.request.get("/api/room")).json()).data;
const post = async (page, path, data) => {
    const response = await page.request.post(`/api/${path}`, {
        data, headers: { Origin: new URL(page.url()).origin, "X-Blackjack-Request": "1" }
    });
    const body = await response.json();
    expect(response.ok(), JSON.stringify(body.error)).toBe(true);
    return body.data;
};
const action = async (page, path, values = {}) => {
    const { version, game } = await room(page);
    return post(page, path, { requestId: randomUUID(), expectedVersion: version, roundId: game?.round.id ?? null, ...values });
};
const capture = (page, label) => process.env.BLACKJACK_CAPTURE_BOARD
    ? page.screenshot({ path: `docs/live-board-${label}.jpg`, type: "jpeg", quality: 84, animations: "allow" }) : undefined;

test("세 독립 화면에서 관전 입장, 카드·능력·정산, 전체 화면과 새 경기 자동 연결을 검증한다", async ({ browser, baseURL, request }) => {
    test.setTimeout(85_000);
    await request.post("/__browser/reset?scenario=liveBoard");
    const one = await browser.newContext({ baseURL, viewport: { width: 390, height: 844 } });
    const two = await browser.newContext({ baseURL, viewport: { width: 1024, height: 850 } });
    const television = await browser.newContext({ baseURL, viewport: { width: 1920, height: 1080 } });
    const [a, b, tv] = await Promise.all([one.newPage(), two.newPage(), television.newPage()]);
    try {
        await Promise.all([a.goto("/"), b.goto("/"), tv.goto("/")]);
        await tv.getByRole("link", { name: "실시간 관전하기" }).click();
        await tv.getByLabel("관전 비밀번호").fill("incorrect");
        await button(tv, "실시간 관전하기").click();
        await expect(tv.getByRole("alert")).toContainText("올바르지 않습니다");
        await tv.getByLabel("관전 비밀번호").fill("browser-fixture");
        await button(tv, "실시간 관전하기").click();
        await expect(tv.getByRole("heading", { name: "중계 대기 중" })).toBeVisible();
        await post(a, "auth/join", { playerId: "PLAYER_ONE", password: "browser-fixture" });
        await post(b, "auth/join", { playerId: "PLAYER_TWO", password: "browser-fixture" });
        await Promise.all([a.goto("/lobby"), b.goto("/lobby")]);
        await action(a, "room/ready", { ready: true });
        await action(b, "room/ready", { ready: true });
        await expect(tv.getByText("두 플레이어 준비 완료")).toBeVisible();
        await action(a, "room/start");
        await expect(tv.getByText("목표 점수 25점", { exact: true })).toBeVisible();
        await expect(a.getByText("목표 점수 25점", { exact: true })).toBeVisible();
        await expect(tv.getByText("황금 카드", { exact: true })).toBeVisible();
        await action(a, "game/bet/propose", { amount: 100 });
        await expect(tv.getByText(/100칩 제안 · Player 2/)).toBeVisible();
        await action(b, "game/bet/accept");
        await expect(tv.getByRole("img", { name: "비공개 카드", exact: true })).toHaveCount(4);
        await action(a, "game/action", { action: "hit" });
        await expect(tv.getByRole("img", { name: /7 ♠/ })).toBeVisible();
        await expect(tv.locator('[data-animal="PUPPY"]').first()).toBeVisible();
        await capture(tv, "playing");
        const { game } = await room(a);
        const precision = action(a, "game/ability/use", { gameId: game.id, specialId: "precision", adjustment: -1 });
        await Promise.all([precision,
            expect(b.getByRole("status", { name: "Player 1 스페셜 능력 사용" })).toContainText("상대 능력"),
            expect(tv.getByRole("status", { name: "Player 1 스페셜 능력 사용" })).toContainText("정밀 보정")]);
        await capture(tv, "ability");
        await Promise.all([a, b, tv].map((page) => button(page.getByRole("dialog", { name: "Player 1 스페셜 능력 사용" }), "닫기").click()));
        await expect(tv.getByRole("region", { name: "실시간 진행 내역" }).getByText("Player 1 · 스페셜 능력 정밀 보정 사용", { exact: true }).last()).toBeVisible();
        const used = (await room(a)).game.abilities.items.find(({ type }) => type === "reverse");
        await Promise.all([action(a, "game/ability/use", { gameId: game.id, abilityId: used.id }),
            expect(b.getByRole("status", { name: "Player 1 랜덤 능력 사용" })).toContainText("반전"),
            expect(a.getByRole("status", { name: "Player 1 랜덤 능력 사용" })).toContainText("내 능력")]);
        await button(tv.getByRole("dialog", { name: "Player 1 랜덤 능력 사용" }), "닫기").click();
        await expect(tv.getByRole("region", { name: "실시간 진행 내역" }).getByText(/Player 1 · 랜덤 능력 반전 사용/).last()).toBeVisible();
        await action(a, "game/action", { action: "bet", amount: 140 });
        await expect(tv.getByText(/140칩 제안 · Player 2/)).toBeVisible();
        await action(b, "game/action", { action: "call" });
        await action(a, "game/action", { action: "stand" });
        await action(b, "game/action", { action: "stand" });
        await expect(tv.getByRole("img", { name: "비공개 카드", exact: true })).toHaveCount(0);
        await expect(tv.getByLabel("현재 게임 스코어")).toContainText("정산 1라운드");
        await expect(tv.getByText("정산 완료 · 다음 라운드 대기")).toBeVisible();
        await expect(tv.getByRole("status").filter({ hasText: /업적 \d+개 달성/ })).toBeVisible();
        await capture(tv, "result");
        for (const [width, height] of [[1280, 720], [1920, 1080], [2560, 1440], [3840, 2160], [1024, 768], [390, 844]]) {
            await tv.setViewportSize({ width, height });
            const bounds = await tv.evaluate(() => ({ width: document.documentElement.scrollWidth, height: document.documentElement.scrollHeight }));
            expect(bounds.width).toBe(width);
            if (width >= 1280) expect(bounds.height).toBeLessThanOrEqual(height);
        }
        await tv.setViewportSize({ width: 1920, height: 1080 });
        await button(tv, "전체 화면").click();
        await expect(button(tv, "전체 화면 해제")).toBeVisible();
        await button(tv, "전체 화면 해제").click();
        await button(tv, "관전 설정").click();
        await tv.getByRole("checkbox", { name: "실시간 진행 내역", exact: true }).uncheck();
        await button(tv, "닫기").click();
        await tv.reload();
        await expect(tv.getByRole("heading", { name: "BLACKJACK LIVE BOARD" })).toBeVisible();
        await expect(tv.getByRole("heading", { name: /LIVE FEED/ })).toHaveCount(0);
        await expect(tv.getByRole("status", { name: /Player 1 (랜덤|스페셜) 능력 사용/ })).toHaveCount(0);
        await tv.route("**/api/spectate/state*", (route) => route.abort());
        await expect(tv.getByText("RECONNECTING", { exact: true })).toBeVisible();
        await expect(tv.getByLabel("현재 게임 스코어")).toContainText("정산 1라운드");
        await tv.unroute("**/api/spectate/state*");
        await expect(tv.getByText("LIVE", { exact: true })).toBeVisible();
        await action(a, "game/next");
        await action(b, "game/next");
        await expect(tv.getByText("ROUND 02", { exact: true })).toBeVisible();
        await action(a, "game/end", { gameId: game.id });
        await expect(tv.getByRole("heading", { name: "경기 종료" })).toBeVisible();
        await action(a, "room/ready", { ready: true });
        await action(b, "room/ready", { ready: true });
        const next = await action(a, "room/start");
        expect(next.game.id).not.toBe(game.id);
        await expect(tv.getByText("ROUND 01", { exact: true })).toBeVisible();
        await expect(tv.getByLabel("현재 게임 스코어")).toContainText("정산 0라운드");
        await action(a, "game/bet/propose", { amount: 100 });
        await action(b, "game/bet/accept");
        for (let index = 0; index < 15; index++) await action(a, "game/action", { action: "hit" });
        const rack = tv.getByLabel("Player 1 카드", { exact: true });
        await expect(rack.getByRole("img")).toHaveCount(17);
        expect(await tv.evaluate(() => document.documentElement.scrollHeight)).toBeLessThanOrEqual(1080);
        await button(tv, "관전 로그아웃").click();
        await expect(tv.getByLabel("관전 비밀번호")).toBeVisible();
        expect((await room(a)).game.id).toBe(next.game.id);
    } finally {
        await Promise.all([one.close(), two.close(), television.close()]);
    }
});
