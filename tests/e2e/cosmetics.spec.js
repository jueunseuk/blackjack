import { expect, test } from "@playwright/test";

import { ANIMALS, DEFAULT_CARD_STYLES } from "../../shared/cosmetics.js";

const button = (page, name) => page.getByRole("button", { name, exact: true });
const join = async (page, id) => {
    await page.getByLabel("플레이어 프로필").selectOption(id);
    await page.getByLabel("방 암호").fill("browser-fixture");
    await button(page, "테이블 입장").click();
};
const wallet = async (page) => (await (await page.request.get("/api/shop/inventory")).json()).data;
const shopNav = (page) => page.getByRole("navigation", { name: "상점 카테고리" });
const buy = async (page, name) => {
    await button(page, `${name} 구매`).click();
    const dialog = page.getByRole("dialog", { name: `${name} 구매` });
    await expect(dialog).toContainText(`${Object.values(ANIMALS).find((animal) => animal.name === name).price} 골드`);
    await expect(dialog).toContainText("다섯 문양");
    await expect(dialog.getByRole("img")).toHaveCount(5);
    await button(dialog, "구매 확정").click();
    await expect(page.getByRole("status").filter({ hasText: `${name} 구매 완료` })).toBeVisible();
};

test("동물 수집과 문양별 편집·저장·복원을 키보드와 여러 화면 크기에서 확인한다", async ({ page, request }) => {
    await request.post("/__browser/reset?scenario=animals");
    await page.setViewportSize({ width: 360, height: 800 });
    await page.goto("/shop/cosmetics");
    await expect(button(page, "강아지 구매")).toBeDisabled();
    await button(page, "강아지 미리보기").click();
    const details = page.getByRole("dialog", { name: "강아지 카드 미리보기" });
    const samples = details.getByRole("group", { name: "카드 스타일 미리보기" });
    await expect(samples.locator("svg[data-style-slot]")).toHaveCount(5);
    expect(await samples.locator("svg[data-animal=PUPPY]").evaluateAll((cards) => cards.length === 5 && cards.every((card) => {
        const patches = [...card.querySelectorAll('[data-part="patch"]')];
        const eyes = [...card.querySelectorAll('[data-feature="blink"] > g')];
        return patches.length === 2 && eyes.length === 2 && patches.every((patch, index) => {
            const eye = new DOMPoint().matrixTransform(eyes[index].getScreenCTM()).matrixTransform(patch.getScreenCTM().inverse());
            return patch.getAttribute("fill") === "#f3cc78" && patch.isPointInFill(eye) && patch.isPointInFill(new DOMPoint(16, 43))
                && !patch.isPointInFill(new DOMPoint(54, 55));
        }) && patches[0].getCTM().a * patches[1].getCTM().a < 0;
    }))).toBe(true);
    await button(details, "기쁨").focus();
    await page.keyboard.press("Enter");
    await expect(samples.locator("[data-expression=HAPPY]")).toHaveCount(5);
    await expect(details.locator("svg[data-expression=HAPPY]")).toHaveCount(6);
    await page.keyboard.press("Escape");
    await expect(details).toBeHidden();
    await expect(button(page, "강아지 미리보기")).toBeFocused();
    await page.getByRole("link", { name: "입장 후 구매" }).click();
    await join(page, "PLAYER_ONE");
    await expect(page).toHaveURL(/shop\/cosmetics/);
    await buy(page, "강아지");
    await buy(page, "아기 고양이");
    await expect(page.getByRole("progressbar")).toHaveAttribute("value", "2");
    await expect(page.getByText("수집 현황 2 / 6")).toBeVisible();
    for (const width of [360, 390, 430, 768, 1024, 1440]) {
        await page.setViewportSize({ width, height: 800 });
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    }
    await page.setViewportSize({ width: 360, height: 800 });
    await page.getByRole("link", { name: "내 보관함에서 장착" }).click();
    const slots = page.getByRole("group", { name: "장착 문양" });
    const preview = page.getByRole("region", { name: "내 카드 미리보기" });
    await button(page.getByRole("group", { name: "하트 스타일" }), "강아지").click();
    await expect(preview.locator("[data-style-slot=HEART][data-animal=PUPPY]")).toHaveCount(1);
    await slots.getByRole("button", { name: /^클로버/ }).click();
    await button(page.getByRole("group", { name: "클로버 스타일" }), "아기 고양이").click();
    await expect(preview.locator("[data-style-slot=CLUB][data-animal=KITTEN]")).toHaveCount(1);
    expect((await wallet(page)).cosmetics.equippedCardStyles.HEART).toBe("DEFAULT");
    await shopNav(page).getByRole("link", { name: "꾸미기" }).click();
    await shopNav(page).getByRole("link", { name: "내 보관함" }).click();
    await page.getByRole("navigation", { name: "보관함 카테고리" }).getByRole("link", { name: "꾸미기" }).click();
    await expect(preview.locator("svg[data-animal]")).toHaveCount(2);
    await button(page, "카드 스타일 저장").click();
    await expect(page.getByRole("status").filter({ hasText: "카드 스타일을 저장했습니다." })).toBeVisible();
    expect((await wallet(page)).cosmetics.equippedCardStyles).toMatchObject({ HEART: "PUPPY", CLUB: "KITTEN" });
    await button(page, "기본 스타일 복원").click();
    await expect(preview.locator("svg[data-animal]")).toHaveCount(0);
    await button(page, "변경 사항 취소").click();
    await expect(preview.locator("svg[data-animal]")).toHaveCount(2);
    await button(page, "기본 스타일 복원").click();
    await button(page, "카드 스타일 저장").click();
    await expect(page.getByRole("status").filter({ hasText: "카드 스타일을 저장했습니다." })).toBeVisible();
    expect(await wallet(page)).toMatchObject({ gold: 45 - ANIMALS.PUPPY.price - ANIMALS.KITTEN.price, cosmetics: { ownedAnimals: ["PUPPY", "KITTEN"], equippedCardStyles: { HEART: "DEFAULT", CLUB: "DEFAULT" } } });
});

test("동물 구매 응답이 유실되면 저장한 영수증을 조회해 한 번만 결제한다", async ({ page, request }) => {
    await request.post("/__browser/reset?scenario=animals");
    await page.goto("/shop/cosmetics");
    await page.getByRole("link", { name: "입장 후 구매" }).click();
    await join(page, "PLAYER_ONE");
    await button(page, "아기 수달 구매").click();
    await page.route("**/api/shop/animal", async (route) => {
        expect((await route.fetch()).ok()).toBe(true);
        await route.abort("failed");
    }, { times: 1 });
    await button(page, "구매 확정").click();
    await expect(page.getByRole("alert")).toContainText("거래 결과를 확인하지 못했습니다");
    await page.reload();
    await button(page, "구매 결과 확인").click();
    await button(page, "결과 확인").click();
    await expect(page.getByText("아기 수달 구매 완료", { exact: true })).toBeVisible();
    expect(await wallet(page)).toMatchObject({ gold: 45 - ANIMALS.OTTER.price, cosmetics: { ownedAnimals: ["OTTER"] } });
});

test("전체 30개 디자인이 작은 카드에서 잘리지 않고 밝고 어두운 문양을 읽을 수 있다", async ({ page }) => {
    for (const width of [360, 390, 430, 768, 1024, 1440]) {
        await page.setViewportSize({ width, height: 900 });
        await page.goto(`/tests/fixtures/animal-design.html${width < 480 ? "?compact" : ""}`);
        await expect(page.locator("svg[data-animal][data-style-slot]")).toHaveCount(30);
        expect(await page.evaluate(() => {
            const artworks = [...document.querySelectorAll("svg[data-animal]")];
            return document.documentElement.scrollWidth === innerWidth && artworks.every((svg) => {
                const art = svg.getBoundingClientRect();
                const card = svg.closest('[role="img"]').getBoundingClientRect();
                return art.width > 24 && art.left >= card.left && art.right <= card.right && art.top >= card.top && art.bottom <= card.bottom;
            });
        })).toBe(true);
    }
    for (const width of [34, 123, 246]) {
        expect(await page.locator("svg[data-animal]").evaluateAll((artworks, cardWidth) => artworks.every((svg) => {
            const card = svg.closest('[role="img"]');
            card.style.setProperty("--card-width", `${cardWidth}px`);
            if (cardWidth > 100) card.style.setProperty("--card-rank", `${cardWidth * .26}px`);
            const art = svg.getBoundingClientRect();
            const negative = svg.dataset.styleSlot === "NEGATIVE";
            const tallEars = ["RABBIT", "KITTEN"].includes(svg.dataset.animal);
            return (!(negative || tallEars) || art.top >= card.firstElementChild.getBoundingClientRect().bottom)
                && (!negative || art.bottom <= card.lastElementChild.getBoundingClientRect().top);
        }), width)).toBe(true);
    }
});

test("여섯 동물의 상세 그림과 카드가 표정에 함께 반응하고 동작 줄이기를 따른다", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.goto("/shop/cosmetics");
    for (const { name } of Object.values(ANIMALS)) {
        await button(page, `${name} 미리보기`).click();
        const detail = page.getByRole("dialog");
        const portraitBody = detail.locator('svg[data-animal] [data-idle="body"]').first();
        await expect(portraitBody).toHaveCSS("animation-iteration-count", "infinite");
        await portraitBody.evaluate((layer) => { window.previewIdle = layer.getAnimations()[0]; });
        for (const [expression, label] of [["HAPPY", "기쁨"], ["SAD", "시무룩"], ["SURPRISED", "놀람"], ["CONFUSED", "멍함"], ["DEFAULT", "기본"]]) {
            await button(detail, label).click();
            await expect(detail.locator(`svg[data-expression="${expression}"]`)).toHaveCount(6);
        }
        const paw = detail.locator('[data-part="paw"]').first();
        await expect(paw).toHaveCSS("animation-duration", "0.42s");
        expect(await portraitBody.evaluate((layer) => layer.getAnimations()[0] === window.previewIdle)).toBe(true);
        await page.emulateMedia({ reducedMotion: "reduce" });
        await expect(portraitBody).toHaveCSS("animation-name", "none");
        await expect(paw).toHaveCSS("animation-name", "none");
        await expect(detail.locator('[data-feature="blink"]').first()).toHaveCSS("animation-name", "none");
        await button(detail, "닫기").click();
        await page.emulateMedia({ reducedMotion: "no-preference" });
    }
});

test("공개 카드는 양쪽에 보이고 교환 후 소유자 디자인으로 바뀌며 다음 라운드에만 새 장착을 반영한다", async ({ browser, baseURL, request }) => {
    test.setTimeout(60_000);
    await request.post("/__browser/reset?scenario=animalGame");
    const first = await browser.newContext({ baseURL, viewport: { width: 390, height: 840 }, reducedMotion: "reduce", hasTouch: true });
    const second = await browser.newContext({ baseURL, viewport: { width: 1024, height: 840 } });
    const a = await first.newPage();
    const b = await second.newPage();
    const own = (page) => page.getByRole("region", { name: "내 자리", exact: true });
    const opponent = (page) => page.getByRole("region", { name: "상대 자리", exact: true });
    const game = async (page) => (await (await page.request.get("/api/game/state")).json()).data.game;
    try {
        await Promise.all([a.goto("/join"), b.goto("/join")]);
        await join(a, "PLAYER_ONE");
        await expect(a).toHaveURL(/lobby$/);
        await join(b, "PLAYER_TWO");
        await expect(a.getByText("접속 중 · 준비 대기", { exact: true })).toHaveCount(2);
        await Promise.all([button(a, "준비").click(), button(b, "준비").click()]);
        await button(a, "게임 시작").click();
        await button(a, "+100").click();
        await button(a, "베팅 제안").click();
        await button(b, "수락 · 100칩").click();
        await expect(own(a).locator("svg[data-animal=PUPPY]")).toHaveCount(2);
        await expect(opponent(b).getByRole("img", { name: "비공개 카드" })).toHaveCount(2);
        await expect(opponent(b).locator("svg[data-animal]")).toHaveCount(0);
        await button(a, "히트").click();
        await expect(opponent(b).locator("svg[data-animal=PUPPY]")).toHaveCount(1);
        const two = (await game(a)).round.hands.PLAYER_ONE[0].cards.at(-1).id;
        const response = await a.request.post("/api/shop/equip", {
            headers: { Origin: new URL(a.url()).origin, "X-Blackjack-Request": "1" },
            data: { styles: { ...DEFAULT_CARD_STYLES, SPADE: "KITTEN" }, expectedStyleVersion: 0, requestId: crypto.randomUUID() }
        });
        expect(response.ok()).toBe(true);
        await a.reload();
        await expect(own(a).locator("svg[data-animal=PUPPY]")).toHaveCount(3);
        await button(a, "스탠드").click();
        await button(b, "히트").click();
        await expect(own(b).locator("svg[data-expression=HAPPY]")).toHaveCount(3);
        await expect(opponent(a).locator("svg[data-animal=CHICK][data-expression=DEFAULT]")).toHaveCount(1);
        await button(b, "교환 ×3").click();
        await button(b, "랜덤 능력 사용").click();
        await button(b.getByRole("dialog", { name: "Player 2 랜덤 능력 사용" }), "닫기").click();
        await expect(opponent(a).locator(`[data-table-card="${two}"] svg[data-animal=CHICK]`)).toBeVisible();
        await expect(own(a).locator("svg[data-animal=PUPPY]")).toHaveCount(3);
        await button(b, "스탠드").click();
        await button(a, "스탠드").click();
        await expect(own(a).locator("svg[data-expression=HAPPY]")).toHaveCount(3);
        await expect(opponent(a).locator("svg[data-expression=SAD]")).toHaveCount(3);
        await a.getByRole("link", { name: "전적", exact: true }).click();
        const record = a.locator("article").filter({ hasText: "Player 1" });
        await record.getByText("당시 카드 디자인").click();
        await expect(record.locator("svg[data-animal=PUPPY]")).toHaveCount(3);
        await a.goBack();
        await button(a, "다음 라운드").click();
        await button(b, "다음 라운드").click();
        await expect(a.getByRole("heading", { name: "라운드 2" })).toBeVisible();
        expect((await game(a)).round.cardStyles.PLAYER_ONE.SPADE).toBe("KITTEN");
        await button(b, "+100").click();
        await button(b, "베팅 제안").click();
        await button(a, "수락 · 100칩").click();
        await expect(own(a).locator("svg[data-animal=KITTEN]")).toHaveCount(2);
    } finally {
        await first.close();
        await second.close();
    }
});
