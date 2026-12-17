import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";

import { SPECIAL_CHOICE } from "../../shared/abilities.js";

const button = (page, name) => page.getByRole("button", { name, exact: true });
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
const spotlight = (page, type) => page.getByRole("dialog", { name: `Player 1 ${type} 능력 사용`, exact: true });

test("스페셜 선택 구매·독립 연출·예상 점수·새로고침과 관전 공개 범위를 검증한다", async ({ browser, baseURL, request }) => {
    test.setTimeout(70_000);
    expect((await request.post("/__browser/reset?scenario=specialChoice")).ok()).toBe(true);
    const first = await browser.newContext({ baseURL, viewport: { width: 1100, height: 900 } });
    const second = await browser.newContext({ baseURL, viewport: { width: 390, height: 844 } });
    const viewer = await browser.newContext({ baseURL, viewport: { width: 1920, height: 1080 } });
    const [a, b, tv] = await Promise.all([first.newPage(), second.newPage(), viewer.newPage()]);
    try {
        await Promise.all([a.goto("/"), b.goto("/"), tv.goto("/")]);
        await post(a, "auth/join", { playerId: "PLAYER_ONE", password: "browser-fixture" });
        await post(b, "auth/join", { playerId: "PLAYER_TWO", password: "browser-fixture" });
        await post(tv, "spectate/auth", { password: "browser-fixture" });
        await Promise.all([a.goto("/shop/special-abilities"), b.goto("/lobby"), tv.goto("/spectate")]);
        await button(a, "선택 도움말").click();
        const shopHelp = a.getByRole("dialog", { name: "선택 도움말" });
        await expect(shopHelp).toContainText("영웅 · 2 골드 / 개");
        await expect(shopHelp.getByRole("link", { name: "게임 가이드에서 보기" })).toHaveAttribute("href", "/guide/special-abilities#specialChoice");
        await button(shopHelp, "닫기").click();
        await button(a, "선택 구매").click();
        const purchase = a.getByRole("dialog", { name: "선택 구매" });
        await expect(purchase).toContainText("총 결제 2 골드");
        await button(purchase, "구매 확정").click();
        await expect(a.getByText("선택 1개 구매 완료", { exact: true })).toBeVisible();
        await a.goto("/lobby");
        await command(a, "room/ready", { ready: true });
        await command(b, "room/ready", { ready: true });
        const { game } = await command(a, "room/start");
        await Promise.all([expect(a).toHaveURL(/game$/), expect(b).toHaveURL(/game$/)]);
        await command(a, "game/bet/propose", { amount: 100 });
        await command(b, "game/bet/accept");
        await button(a, "히트").click();
        await expect(a.getByRole("region", { name: "내 자리" })).toContainText("23점");
        const hit = button(a, "히트");
        await hit.evaluate((element) => element.scrollIntoView({ block: "end" }));
        const hitBox = await hit.boundingBox();
        const used = (await state(a)).game.abilities.items.find(({ type }) => type === "goldenBlessing");
        const random = [a, b, tv].map((page) => spotlight(page, "랜덤"));
        await command(a, "game/ability/use", { gameId: game.id, abilityId: used.id });
        await Promise.all(random.map((dialog) => expect(dialog).toBeVisible()));
        const seenRandom = Date.now();
        await random[0].getByText("황금의 축복", { exact: true }).click();
        await expect(random[0]).toBeVisible();
        const { x, y, width, height } = await random[0].boundingBox();
        const corners = [[hitBox.x + 4, hitBox.y + 4], [hitBox.x + hitBox.width - 4, hitBox.y + hitBox.height - 4]];
        const behind = corners.find(([left, top]) => left < x || left > x + width || top < y || top > y + height);
        expect(behind).toBeDefined();
        const before = await state(a);
        await a.mouse.click(...behind);
        await expect(random[0]).toBeHidden();
        await expect(random[1]).toBeVisible();
        expect((await state(a)).version).toBe(before.version);
        await expect(random[1]).toBeHidden({ timeout: 6500 });
        expect(Date.now() - seenRandom).toBeGreaterThanOrEqual(3100);
        await expect(random[2]).toBeHidden({ timeout: 6500 });

        await a.setViewportSize({ width: 360, height: 820 });
        await button(a, "스페셜 능력").click();
        await button(a, "선택 ×2").click();
        await button(a, "후보 카드 보기").click();
        const special = [a, b, tv].map((page) => spotlight(page, "스페셜"));
        await Promise.all(special.map((dialog) => expect(dialog).toContainText("후보 세 장 중 한 장을 선택하는 중")));
        const seenSpecial = Date.now();
        await b.keyboard.press("Escape");
        await expect(special[1]).toBeHidden();
        await expect(special[2]).toBeVisible();
        await button(special[0], "자세히 보기").click();
        const guide = a.getByRole("dialog", { name: "선택 도움말", exact: true });
        await expect(guide.getByText("정확한 목표 점수에 도달")).toBeVisible();
        await expect(a).toHaveURL(/game$/);
        await button(guide, "닫기").click();
        const chooser = a.getByRole("group", { name: "후보 세 장 중 가져갈 카드 한 장을 고르세요." });
        const pick = button(a, "선택한 카드 받기");
        await expect(chooser.getByRole("button")).toHaveCount(3);
        const themedCandidate = chooser.getByRole("button", { name: /4 ♥.*예상 27점 · 목표 달성/ });
        await expect(themedCandidate).toBeVisible();
        await expect(themedCandidate.locator('svg[data-animal="PUPPY"] [data-idle="body"]').first()).toHaveCSS("animation-iteration-count", "infinite");
        await expect(chooser.getByRole("button", { name: /8 ♣.*예상 31점 · 목표 초과/ })).toBeVisible();
        await expect(chooser.getByRole("button", { name: /-2 ♦.*예상 21점 · 유효 점수/ })).toBeVisible();
        await expect(b.getByText("Player 1님이 스페셜 선택으로 카드 세 장 중 한 장을 고르고 있습니다.")).toBeVisible();
        await expect(pick).toBeDisabled();
        const pending = (await state(a)).game.abilities.choice;
        await a.reload();
        await expect(chooser.getByRole("button")).toHaveCount(3);
        await expect(special[0]).toHaveCount(0);
        expect((await state(a)).game.abilities.choice).toEqual(pending);
        for (const width of [320, 360, 390, 768]) {
            await a.setViewportSize({ width, height: 820 });
            await expect.poll(() => a.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
        }

        await expect(special[2]).toBeHidden({ timeout: 7000 });
        expect(Date.now() - seenSpecial).toBeGreaterThanOrEqual(3900);
        await expect(tv.getByText("Player 1 님이 카드 세 장 중 한 장을 선택 중", { exact: true })).toBeVisible();
        const watching = (await (await tv.request.get("/api/spectate/state")).json()).data;
        expect(JSON.stringify(watching)).not.toContain("previewScore");
        expect((await state(b)).game.abilities.choice).toEqual({ playerId: "PLAYER_ONE", ability: SPECIAL_CHOICE });
        const chosen = chooser.getByRole("button", { name: /4 ♥.*예상 27점/ });
        await chosen.click();
        await expect(chosen).toHaveAttribute("aria-pressed", "true");
        await pick.click();
        await expect(chooser).toHaveCount(0);
        await expect(tv.getByRole("region", { name: "실시간 진행 내역" }).getByText("Player 1 님이 4♥ 카드를 선택했습니다.", { exact: true }).last()).toBeVisible();
        await expect(tv.getByLabel("Player 1 카드").getByRole("img", { name: "4 ♥", exact: true }).locator('[data-animal="PUPPY"]')).toBeVisible();
        await expect(tv.getByLabel("Player 2 카드").getByRole("img")).toHaveCount(2);
        await expect(button(a, "히트")).toBeEnabled();
        const returned = await state(a);
        expect(returned.game.round.id).toBe(game.round.id);
        expect(returned.specialAbilities[SPECIAL_CHOICE]).toBe(1);
        await button(tv, "관전 설정").click();
        await tv.getByRole("checkbox", { name: "랜덤·스페셜 능력 대형 연출" }).uncheck();
        await button(tv, "닫기").click();
        await command(a, "game/action", { action: "stand" });
        const force = (await state(b)).game.abilities.items.find(({ type }) => type === "forcedDraw");
        await command(b, "game/ability/use", { gameId: game.id, abilityId: force.id });
        await expect(tv.getByRole("region", { name: "실시간 진행 내역" }).getByText(/Player 2 · 랜덤 능력 강제 드로우 사용/).last()).toBeVisible();
        await expect(tv.getByRole("dialog", { name: "Player 2 랜덤 능력 사용" })).toHaveCount(0);
    } finally {
        await Promise.all([first.close(), second.close(), viewer.close()]);
    }
});
