import { expect, test } from "@playwright/test";

import { SPECIAL_ABILITIES } from "../../shared/abilities.js";
import { MAX_FREE_CHIPS, MIN_FREE_CHIPS } from "../../shared/economy.js";
import { ABILITIES, EVENTS } from "../../shared/strategy.js";

const documents = {
    introduction: "게임 소개", "getting-started": "게임 시작", gameplay: "게임 진행", cards: "카드와 점수", results: "승패 판정",
    betting: "베팅 방법", payout: "배당 및 정산", events: "랜덤 이벤트", abilities: "랜덤 능력", "special-abilities": "스페셜 능력",
    chips: "칩", gold: "골드 코인", shop: "상점 이용 안내", inventory: "내 보관함", achievements: "업적 이용 방법", spectate: "게임 진행 현황판", faq: "자주 묻는 질문"
};
const heading = (page, title) => page.getByRole("heading", { name: title, level: 1, exact: true });
const action = (page, name) => page.getByRole("button", { name, exact: true });

test("문서 가이드는 직접 접근, 카테고리 이동, 브라우저 기록과 모바일 탐색을 지원한다", async ({ page }) => {
    test.setTimeout(55_000);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/guide");
    await expect(page).toHaveURL(/guide\/introduction$/);
    const anchors = new Map();
    const links = [];
    for (const [path, title] of Object.entries(documents)) {
        await page.goto(`/guide/${path}`);
        await expect(heading(page, title)).toBeVisible();
        const selected = page.getByRole("navigation", { name: "가이드 문서" }).getByRole("link", { name: title, exact: true });
        await expect(selected).toHaveAttribute("aria-current", "page");
        anchors.set(`/guide/${path}`, await page.locator("article h2[id]").evaluateAll((nodes) => nodes.map(({ id }) => id)));
        links.push(...await page.locator("article a[href^='/guide/']").evaluateAll((nodes) => nodes.map((node) => node.getAttribute("href"))));
    }
    for (const link of links) {
        const [path, hash] = link.split("#");
        expect(anchors.has(path), link).toBe(true);
        if (hash) expect(anchors.get(path), link).toContain(hash);
    }
    await page.goto("/guide/unknown-document");
    await expect(page).toHaveURL(/guide\/introduction$/);
    const pager = page.getByRole("navigation", { name: "이전·다음 문서" });
    await pager.getByRole("link", { name: /다음 문서.*게임 시작/ }).click();
    await expect(heading(page, "게임 시작")).toBeVisible();
    await page.goBack();
    await expect(heading(page, "게임 소개")).toBeVisible();
    await page.goForward();
    await expect(heading(page, "게임 시작")).toBeVisible();
    await pager.getByRole("link", { name: /이전 문서.*게임 소개/ }).click();
    await expect(page).toHaveURL(/guide\/introduction$/);

    await page.setViewportSize({ width: 360, height: 820 });
    await expect(page.getByRole("navigation", { name: "가이드 문서" })).toBeHidden();
    const select = page.getByLabel("가이드 문서 선택");
    await select.selectOption("special-abilities");
    await expect(heading(page, "스페셜 능력")).toBeVisible();
    await expect(page.locator("section[data-ability-section]")).toHaveCount(11);
    const specialContents = page.getByRole("navigation", { name: "스페셜 능력 목차" });
    for (const title of ["시스템 이해", "능력 종류 · 11종", "관련 정보"]) await expect(specialContents.getByText(title, { exact: true })).toBeVisible();
    const nullifyLink = specialContents.getByRole("link", { name: "무효화", exact: true });
    await nullifyLink.click();
    await expect(page).toHaveURL(/guide\/special-abilities#nullify$/);
    const nullify = page.getByRole("heading", { name: "무효화 (Nullify)", exact: true });
    await expect(nullify).toBeFocused();
    await expect(nullify).toBeInViewport();
    await expect(nullifyLink).toHaveAttribute("aria-current", "location");
    await nullifyLink.click();
    await expect(nullify).toBeFocused();
    await expect(nullify).toBeInViewport();
    const nullifySection = page.getByRole("region", { name: "무효화 (Nullify)" });
    await expect(nullifySection.getByText("상황", { exact: true })).toHaveCount(3);
    await expect(nullifySection.getByText("행동", { exact: true })).toHaveCount(3);
    await expect(nullifySection.getByText("결과", { exact: true })).toHaveCount(3);
    await expect(nullifySection.getByRole("img", { name: /7 ♦ · 무효화/ })).toBeVisible();
    for (const { name, english, price } of Object.values(SPECIAL_ABILITIES)) {
        await expect(page.getByRole("region", { name: `${name} (${english})`, exact: true })).toContainText(`${price} 골드 / 개`);
    }
    await page.reload();
    await expect(select).toHaveValue("special-abilities");
    await expect(nullify).toBeInViewport();
    for (const width of [320, 360, 390, 430, 768, 1024, 1440]) {
        await page.setViewportSize({ width, height: 810 });
        await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    }
    await page.goto("/guide/abilities");
    await expect(page.locator("section[data-ability-section]")).toHaveCount(10);
    const randomContents = page.getByRole("navigation", { name: "랜덤 능력 목차" });
    await expect(randomContents.getByText("능력 종류 · 10종", { exact: true })).toBeVisible();
    await expect(randomContents.getByRole("link", { name: "선택", exact: true })).toHaveCount(0);
    await expect(randomContents.getByRole("link", { name: "연쇄 교환", exact: true })).toHaveCount(0);
    for (const { name, english } of Object.values(ABILITIES)) {
        await expect(page.getByRole("region", { name: `${name} (${english})`, exact: true })).toContainText("결과");
    }
    await page.goto("/guide/abilities#choice");
    const legacyChoice = page.getByRole("region", { name: "이전 랜덤 선택 (Choice)" });
    await expect(legacyChoice).toContainText("남은 카드는 상대에게");
    await legacyChoice.getByRole("link", { name: "새 스페셜 선택 규칙 보기" }).click();
    await expect(page).toHaveURL(/guide\/special-abilities#specialChoice$/);
    await expect(page.getByRole("region", { name: "선택 (Choice)", exact: true })).toContainText("남은 두 장은 폐기");
    await page.goto("/guide/events#luckyNumber");
    await expect(page.getByRole("navigation", { name: "랜덤 이벤트 목차" })).toContainText("이벤트 종류 · 5종");
    for (const { name, english } of Object.values(EVENTS)) {
        await expect(page.getByRole("region", { name: `${name} (${english})`, exact: true })).toContainText("결과");
    }
    await expect(page.getByRole("heading", { name: "행운의 숫자 (Lucky Number)", exact: true })).toBeInViewport();
    await page.goto("/guide/shop");
    await expect(page.getByRole("table").filter({ hasText: "보너스" })).toContainText("12,000");
    for (const { id, name, price } of Object.values(SPECIAL_ABILITIES)) {
        const row = page.getByRole("row", { name: new RegExp(name) });
        await expect(row).toContainText(`${price} 골드`);
        await expect(row.getByRole("link", { name })).toHaveAttribute("href", `/guide/special-abilities#${id}`);
    }
    await page.goto("/guide/chips");
    await expect(page.getByText(`매 정각에 ${MIN_FREE_CHIPS}~${MAX_FREE_CHIPS}칩이 같은 확률`)).toBeVisible();
    await expect(page.getByText(/전체 초기화는 전적/)).toBeVisible();
    await page.goto("/guide/faq");
    const faq = page.getByText("능력을 살 때 게임이 종료되나요?", { exact: true });
    await faq.click();
    await expect(page.getByText(/상점과 가이드에서도 게임이 이어집니다/)).toBeVisible();
});

test("게임 중 능력 도움말에서 가이드로 이동해도 현재 라운드를 이어간다", async ({ browser, baseURL, request }) => {
    expect((await request.post("/__browser/reset?scenario=premium")).ok()).toBe(true);
    const first = await browser.newContext({ baseURL, viewport: { width: 1024, height: 800 }, reducedMotion: "reduce" });
    const second = await browser.newContext({ baseURL, reducedMotion: "reduce" });
    const a = await first.newPage();
    const b = await second.newPage();
    try {
        await Promise.all([a.goto("/join"), b.goto("/join")]);
        for (const [page, id] of [[a, "PLAYER_ONE"], [b, "PLAYER_TWO"]]) {
            await page.getByLabel("플레이어 프로필").selectOption(id);
            await page.getByLabel("방 암호").fill("browser-fixture");
            await action(page, "테이블 입장").click();
            await expect(page).toHaveURL(/lobby$/);
        }
        await expect(a.getByText("접속 중 · 준비 대기", { exact: true })).toHaveCount(2);
        await Promise.all([action(a, "준비").click(), action(b, "준비").click()]);
        await action(a, "게임 시작").click();
        await action(a, "+100").click();
        await action(a, "베팅 제안").click();
        await action(b, "수락 · 100칩").click();
        await action(a, "스페셜 능력").click();
        await action(a, "정밀 보정 도움말").click();
        const dialog = a.getByRole("dialog", { name: "정밀 보정 도움말" });
        const before = (await (await a.request.get("/api/game/state")).json()).data;
        await dialog.getByRole("link", { name: "게임 가이드에서 보기" }).click();
        await expect(a).toHaveURL(/guide\/special-abilities#precision$/);
        await expect(a.getByRole("heading", { name: "정밀 보정 (Precision)", exact: true })).toBeInViewport();
        await a.getByRole("link", { name: "Blackjack" }).click();
        await a.getByRole("link", { name: "게임 이어하기" }).click();
        await expect(action(a, "히트")).toBeEnabled();
        const returned = (await (await a.request.get("/api/game/state")).json()).data;
        expect(returned.game.round.id).toBe(before.game.round.id);
        expect(returned.specialAbilities).toEqual(before.specialAbilities);
    } finally {
        await first.close();
        await second.close();
    }
});
