import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";

const button = (scope, name) => scope.getByRole("button", { name, exact: true });
const seat = (page) => page.getByRole("region", { name: "내 자리" });
const state = async (page) => (await (await page.request.get("/api/game/state")).json()).data;
const post = async (page, path, data) => {
    const response = await page.request.post(`/api/${path}`, { data, headers: { Origin: new URL(page.url()).origin, "X-Blackjack-Request": "1" } });
    const body = await response.json();
    expect(response.ok(), JSON.stringify(body.error)).toBe(true);
    return body.data;
};
const command = async (page, path, data = {}) => {
    const current = await state(page);
    return post(page, path, { requestId: randomUUID(), expectedVersion: current.version, roundId: current.game?.round.id ?? null, ...data });
};
const open = async ({ browser, baseURL, request }, exercise, playerMotion = "reduce") => {
    expect((await request.post("/__browser/reset?scenario=turnExpansion")).ok()).toBe(true);
    const contexts = await Promise.all([
        browser.newContext({ baseURL, viewport: { width: 390, height: 844 }, reducedMotion: playerMotion }),
        browser.newContext({ baseURL, viewport: { width: 1120, height: 880 }, reducedMotion: "reduce" }),
        browser.newContext({ baseURL, viewport: { width: 1920, height: 1080 } })
    ]);
    try {
        const [a, b, tv] = await Promise.all(contexts.map((context) => context.newPage()));
        await Promise.all([a.goto("/"), b.goto("/"), tv.goto("/")]);
        await post(a, "auth/join", { playerId: "PLAYER_ONE", password: "browser-fixture" });
        await Promise.all([post(b, "auth/join", { playerId: "PLAYER_TWO", password: "browser-fixture" }),
            post(tv, "spectate/auth", { password: "browser-fixture" })]);
        await Promise.all([a.goto("/lobby"), b.goto("/lobby"), tv.goto("/spectate")]);
        await command(a, "room/ready", { ready: true });
        await command(b, "room/ready", { ready: true });
        await command(a, "room/start");
        await Promise.all([expect(a).toHaveURL(/game$/), expect(b).toHaveURL(/game$/)]);
        const bet = async (first = a, second = b) => {
            await command(first, "game/bet/propose", { amount: 10 });
            await command(second, "game/bet/accept");
            await expect(button(first, "히트")).toBeEnabled({ timeout: 9000 });
        };
        const next = async (first, second) => {
            const previous = (await state(a)).game.round.number;
            await command(a, "game/next");
            await command(b, "game/next");
            await Promise.all([a, b].map((page) => expect(page.getByRole("heading", { name: `라운드 ${previous + 1}`, exact: true })).toBeVisible()));
            await bet(first, second);
        };
        await bet();
        await exercise({ a, b, tv, next });
    } finally {
        await Promise.all(contexts.map((context) => context.close()));
    }
};

const visual = async (page, info, label, fullPage = false) => page.screenshot({ path: info.outputPath(`${label}.jpg`), type: "jpeg", quality: 84, fullPage });
const help = (page, name) => page.getByRole("dialog", { name, exact: true });
const closeTV = async (tv, name) => {
    const dialog = help(tv, name);
    if (await dialog.isVisible()) await button(dialog, "닫기").click();
};

test("모바일 패스 제한과 보호막·리롤·융합을 플레이어와 TV에서 확인한다", async ({ browser, baseURL, request }, info) => {
    test.setTimeout(95_000);
    await open({ browser, baseURL, request }, async ({ a, b, tv }) => {
        await button(a, "히트").click();
        await button(a, "스페셜 능력").click();
        await button(a, "보호막").click();
        await button(seat(a), "8 ♠ 카드 선택").click();
        await button(a, "스페셜 능력 사용").click();
        const shielded = seat(a).getByRole("img", { name: "8 ♠ · 보호막" });
        await expect(shielded).toBeVisible();
        await expect(shielded.locator('svg[data-animal="PUPPY"] [data-idle="body"]').first()).toHaveCSS("animation-iteration-count", "infinite");
        await button(a, "패스").click();
        await button(b, "패스").click();
        await expect(button(a, "패스")).toBeDisabled();
        await expect(a.getByText(/연속 패스 2회에 도달/)).toBeVisible();
        await expect.poll(() => a.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
        await visual(a, info, "mobile-pass-shield");
        await expect(tv.getByText(/Player 2 님이 턴을 넘겼습니다/).last()).toBeVisible();

        await button(a, "랜덤 능력").click();
        await button(a, "리롤").click();
        await button(a, "랜덤 능력 사용").click();
        const rerolled = seat(a).getByRole("img", { name: "4 ♠", exact: true });
        await expect(rerolled).toBeVisible();
        await expect(rerolled.locator('svg[data-animal="PUPPY"] [data-idle="body"]').first()).toHaveCSS("animation-iteration-count", "infinite");
        await expect(seat(a).getByRole("img", { name: /보호막/ })).toHaveCount(0);
        await button(a, "패스").click();
        await b.emulateMedia({ reducedMotion: "no-preference" });
        await button(b, "히트").click();
        await button(b, "히트").click();
        await expect(seat(b).getByRole("img", { name: "-2 ♠", exact: true }).locator('svg[data-animal="CHICK"]')).toBeVisible();
        await expect(seat(b).getByRole("img", { name: "6 ♠", exact: true }).locator('svg[data-animal="CHICK"]')).toBeVisible();
        await button(b, "스페셜 능력").click();
        await button(b, "융합").click();
        await button(seat(b), "-2 ♠ 카드 선택").click();
        await button(seat(b), "6 ♠ 카드 선택").click();
        const preview = b.getByText("현재 19점 → 예상 17점 · 목표 27점");
        await expect(preview).toBeVisible();
        await preview.scrollIntoViewIfNeeded();
        await visual(b, info, "fusion-preview");
        await button(b, "융합 확정").click();
        const fused = seat(b).getByRole("img", { name: "융합 2점" });
        await expect(fused).toBeVisible();
        await expect(fused.locator('svg[data-animal]')).toHaveCount(0);
        await closeTV(tv, "Player 1 랜덤 능력 사용");
        await closeTV(tv, "Player 1 스페셜 능력 사용");
        await expect(tv.getByLabel("Player 2 카드").getByRole("img", { name: "융합 2점" })).toBeAttached();
    }, "no-preference");
});

test("재배치 후보 복구와 6골드·안전장치 공개 범위를 실제 화면에서 확인한다", async ({ browser, baseURL, request }, info) => {
    test.setTimeout(115_000);
    await open({ browser, baseURL, request }, async ({ a, b, tv, next }) => {
        await button(a, "스페셜 능력").click();
        await button(a, "재배치").click();
        await button(a, "후보 카드 보기").click();
        const spotlight = help(a, "Player 1 스페셜 능력 사용");
        await expect(spotlight).toContainText("덱의 다음 세 장 순서를 정하는 중");
        await expect.poll(() => spotlight.evaluate((node) => Number(getComputedStyle(node).opacity))).toBe(1);
        await visual(a, info, "reorder-spotlight");
        await button(spotlight, "닫고 후보 보기").click();
        const order = a.getByRole("group", { name: "덱에서 나올 순서" });
        await expect(order.getByRole("img")).toHaveCount(3);
        await expect(b.getByRole("group", { name: "덱에서 나올 순서" })).toHaveCount(0);
        const ids = (await state(a)).game.abilities.choice.options.map(({ id }) => id);
        await a.reload();
        await expect(order.getByRole("img")).toHaveCount(3);
        expect((await state(a)).game.abilities.choice.options.map(({ id }) => id)).toEqual(ids);
        await button(order, "4 ♠ 앞으로").click();
        await expect(order.getByRole("img").first()).toHaveAccessibleName("4 ♠");
        await visual(a, info, "reorder-mobile");
        await button(a, "순서 확정").click();
        await button(a, "패스").click();
        await button(b, "히트").click();
        await expect(seat(b).getByRole("img", { name: "4 ♠", exact: true })).toBeVisible();
        await command(b, "game/action", { action: "stand" });
        await command(a, "game/action", { action: "stand" });
        await next(b, a);
        await button(b, "패스").click();
        await expect(button(a, "히트")).toBeEnabled();
        const status = await state(a);
        const blessing = status.game.abilities.items.find(({ type }) => type === "goldenBlessing");
        await command(a, "game/ability/use", { gameId: status.game.id, abilityId: blessing.id });
        await button(help(a, "Player 1 랜덤 능력 사용"), "닫기").click();
        await command(a, "game/ability/use", { gameId: status.game.id, specialId: "goldenGrace" });
        await button(help(a, "Player 1 스페셜 능력 사용"), "닫기").click();
        await expect(tv.getByText("승리 골드 ×6", { exact: true })).toBeAttached();
        await command(a, "game/action", { action: "stand" });
        await command(b, "game/action", { action: "stand" });
        await expect(tv.getByText("+9칩 · +6골드", { exact: true })).toBeAttached();
        await visual(tv, info, "tv-gold");
        await next(a, b);
        await button(a, "히트").click();
        await button(a, "스페셜 능력").click();
        await button(a, "안전장치").click();
        await button(a, "스페셜 능력 사용").click();
        await button(help(a, "Player 1 스페셜 능력 사용"), "닫기").click();
        await button(a, "히트").click();
        await expect(a.locator('p[aria-live="polite"]').filter({ hasText: "안전장치로 4♠ 카드를 버렸어요" })).toBeVisible();
        await expect(b.getByText(/안전장치로 4♠/)).toHaveCount(0);
        await expect(seat(a).getByRole("img", { name: "4 ♠", exact: true })).toHaveCount(0);
        await visual(a, info, "guarded-hit");
        await b.goto("/shop/special-abilities");
        for (const name of ["보호막", "재배치", "황금의 권능", "융합", "안전장치"]) await expect(button(b, `${name} 구매`)).toBeVisible();
        await visual(b, info, "special-shop", true);
    }, "no-preference");
});
