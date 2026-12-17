import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";

const artwork = "svg[data-animal][data-style-slot]";
const body = '[data-idle="body"]';
const eye = '[data-feature="blink"]';
const button = (page, name) => page.getByRole("button", { name, exact: true });
const capture = (page, info, name) => page.screenshot({ path: info.outputPath(`${name}.jpg`), type: "jpeg", quality: 88 });
const post = async (page, path, data) => {
    const response = await page.request.post(`/api/${path}`, { data, headers: { Origin: new URL(page.url()).origin, "X-Blackjack-Request": "1" } });
    const body = await response.json();
    expect(response.ok(), JSON.stringify(body.error)).toBe(true);
    return body.data;
};
const command = async (page, path, data) => {
    const { data: current } = await (await page.request.get("/api/game/state")).json();
    return post(page, path, { requestId: randomUUID(), expectedVersion: current.version, roundId: current.game?.round.id ?? null, ...data });
};

test("30개 문양 조합에서 눈을 감고 몸을 움직이며 랭크와 문양 위치를 유지한다", async ({ page }, info) => {
    test.setTimeout(45_000);
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.setViewportSize({ width: 390, height: 900 });
    await page.goto("/tests/fixtures/animal-design.html?compact");
    const cards = page.locator(artwork);
    await expect(cards).toHaveCount(30);
    const observed = await cards.evaluateAll(async (svgs) => {
        const entries = svgs.map((svg) => ({
            name: `${svg.dataset.animal}:${svg.dataset.styleSlot}`,
            eyes: [...svg.querySelectorAll('[data-feature="blink"]')],
            body: svg.querySelector('[data-idle="body"]'),
            part: svg.querySelector('[data-idle]:not([data-idle="body"])'),
            blinked: false, moved: false, followed: false, synchronous: true
        }));
        const timings = entries.map(({ body, eyes }) => [body.getAnimations()[0].effect.getTiming(), eyes[0].getAnimations()[0].effect.getTiming()]);
        const transform = (element) => new DOMMatrix(getComputedStyle(element).transform);
        const first = entries.map(({ body, part }) => [transform(body).toString(), part && transform(part).toString()]);
        const until = performance.now() + 5700;
        do {
            await new Promise(requestAnimationFrame);
            for (const [index, entry] of entries.entries()) {
                const [left, right] = entry.eyes.map((mark) => transform(mark).d);
                entry.synchronous &&= Math.abs(left - right) < .001;
                entry.blinked ||= left <= .28;
                entry.moved ||= transform(entry.body).toString() !== first[index][0];
                entry.followed ||= entry.part ? transform(entry.part).toString() !== first[index][1]
                    : Math.abs(transform(entry.body).b) > .023; // The otter uses a slightly larger torso tilt.
            }
        } while (performance.now() < until);
        return {
            failures: entries.filter(({ blinked, moved, followed, synchronous }) => !blinked || !moved || !followed || !synchronous)
                .map(({ name, blinked, moved, followed, synchronous }) => ({ name, blinked, moved, followed, synchronous })),
            blinkPhases: new Set(timings.map(([, blink]) => blink.delay)).size,
            bodyPhases: new Set(timings.map(([sway]) => sway.delay)).size,
            bodyCycles: timings.every(([sway]) => sway.duration >= 3000 && sway.duration <= 5000),
            blinkTimes: timings.every(([, blink]) => blink.duration >= 3000 && blink.duration <= 6000 &&
                blink.duration * .034 >= 120 && blink.duration * .034 <= 200)
        };
    });
    expect(observed).toMatchObject({ failures: [], bodyCycles: true, blinkTimes: true });
    expect(observed.blinkPhases).toBeGreaterThan(24);
    expect(observed.bodyPhases).toBeGreaterThan(24);

    const positionAt = (fraction) => cards.evaluateAll(async (svgs, phase) => {
        const within = (outer, inner) => inner.left >= outer.left - 1 && inner.top >= outer.top - 1 &&
            inner.right <= outer.right + 1 && inner.bottom <= outer.bottom + 1;
        const animations = svgs.flatMap((svg) => svg.getAnimations({ subtree: true }));
        for (const animation of animations) {
            const { duration, delay } = animation.effect.getTiming();
            animation.pause();
            const fraction = animation.effect.target.dataset.feature === "blink" ? phase.blink : phase.body;
            animation.currentTime = (1 + fraction) * duration + delay;
        }
        await Promise.all(animations.map((animation) => animation.ready));
        return svgs.map((svg) => {
            const card = svg.closest('[role="img"]');
            const art = svg.getBoundingClientRect();
            const figure = svg.querySelector('[data-idle="body"]').getBoundingClientRect();
            const paws = svg.querySelector('[data-idle="body"]:last-child').getBoundingClientRect();
            const rect = card.getBoundingClientRect();
            const rank = card.firstElementChild.getBoundingClientRect();
            const negative = svg.dataset.styleSlot === "NEGATIVE";
            const tall = ["RABBIT", "KITTEN"].includes(svg.dataset.animal);
            const secondRank = negative && card.lastElementChild.getBoundingClientRect();
            const suit = svg.querySelector('[data-part="suit"]').getBoundingClientRect();
            return {
                name: `${svg.dataset.animal}:${svg.dataset.styleSlot}`,
                fits: getComputedStyle(svg).overflow === "visible" && within(rect, art) && within(rect, figure) && within(rect, paws) &&
                    (!(tall || negative) || figure.top >= rank.bottom - 1) && (!negative || paws.bottom <= secondRank.top + 1),
                eyes: [...svg.querySelectorAll('[data-feature="blink"]')].map((eye) => new DOMMatrix(getComputedStyle(eye).transform).d),
                labels: [rank.x, rank.y, suit.x, suit.y, suit.width, suit.height, ...(negative ? [secondRank.x, secondRank.y] : [])]
            };
        });
    }, fraction);
    for (const cardWidth of [34, 42, 123, 246]) {
        await page.setViewportSize({ width: cardWidth <= 42 ? 390 : 1440, height: 900 });
        await cards.evaluateAll((svgs, width) => svgs.forEach((svg) => {
            const card = svg.closest('[role="img"]');
            card.style.setProperty("--card-width", `${width}px`);
            if (width > 100) card.style.setProperty("--card-rank", `${width * .26}px`);
        }), cardWidth);
        const start = await positionAt({ body: 0, blink: 0 });
        for (const phase of [.125, .25, .375, .5, .625, .75, .875]) {
            const results = await positionAt({ body: phase, blink: .492 });
            expect(results.filter(({ fits }) => !fits).map(({ name }) => `${cardWidth}px ${name}`)).toEqual([]);
            expect(results.map(({ labels }) => labels)).toEqual(start.map(({ labels }) => labels));
        }
    }
    await page.setViewportSize({ width: 1100, height: 850 });
    await page.goto("/tests/fixtures/animal-design.html");
    await expect(cards).toHaveCount(30);
    for (const [name, body, blink] of [["open", .25, .478], ["closed", .5, .492], ["reopened", .75, .512]]) {
        const frames = await positionAt({ body, blink });
        expect(frames.every(({ eyes }) => eyes.every((height) => name === "closed" ? height < .3 : height > .95))).toBe(true);
        await capture(page, info, `animal-eyes-${name}`);
    }
});

test("모바일 게임과 관전에서 카드 이동, 폴링과 표정 변경 중 동물 움직임을 이어 간다", async ({ browser, baseURL, request }, info) => {
    test.setTimeout(60_000);
    expect((await request.post("/__browser/reset?scenario=animalGame")).ok()).toBe(true);
    const contexts = await Promise.all([
        browser.newContext({ baseURL, viewport: { width: 390, height: 844 } }),
        browser.newContext({ baseURL, viewport: { width: 1100, height: 900 } }),
        browser.newContext({ baseURL, viewport: { width: 1920, height: 1080 } })
    ]);
    try {
        const [a, b, tv] = await Promise.all(contexts.map((context) => context.newPage()));
        await Promise.all([a, b, tv].map((page) => page.goto("/")));
        await post(a, "auth/join", { playerId: "PLAYER_ONE", password: "browser-fixture" });
        await post(b, "auth/join", { playerId: "PLAYER_TWO", password: "browser-fixture" });
        await post(tv, "spectate/auth", { password: "browser-fixture" });
        await Promise.all([a.goto("/lobby"), b.goto("/lobby"), tv.goto("/spectate")]);
        await command(a, "room/ready", { ready: true });
        await command(b, "room/ready", { ready: true });
        await command(a, "room/start");
        await Promise.all([expect(a).toHaveURL(/game$/), expect(b).toHaveURL(/game$/)]);
        await command(a, "game/bet/propose", { amount: 100 });
        await command(b, "game/bet/accept");
        const mine = a.getByRole("region", { name: "내 자리" });
        const opponent = b.getByRole("region", { name: "상대 자리" });
        const board = tv.getByRole("region", { name: "두 플레이어 카드 테이블" });
        await expect(opponent.getByRole("img", { name: "비공개 카드" })).toHaveCount(2);
        await expect(board.getByRole("img", { name: "비공개 카드" })).toHaveCount(4);
        await expect(board.locator(artwork)).toHaveCount(0);
        await expect(button(a, "히트")).toBeEnabled();
        await a.evaluate(() => {
            window.tableMotion = [];
            document.addEventListener("animationstart", ({ target, animationName }) => {
                if (!target.matches('[role="img"]')) return;
                const animation = target.getAnimations().find((entry) => entry.animationName === animationName);
                const flip = animation?.effect.getKeyframes().some(({ transform }) => transform?.includes("rotateY("));
                window.tableMotion.push({ name: target.getAttribute("aria-label"), decorated: !!target.querySelector("svg[data-animal]"), flip });
            });
        });
        await button(a, "히트").click();
        const ownDraw = mine.getByRole("img", { name: "2 ♠", exact: true }).locator(artwork);
        const publicDraw = opponent.getByRole("img", { name: "2 ♠", exact: true }).locator(artwork);
        const tvDraw = board.getByRole("img", { name: "2 ♠", exact: true }).locator(artwork);
        await Promise.all([ownDraw, publicDraw, tvDraw].map((card) => expect(card).toHaveAttribute("data-animal", "PUPPY")));
        await expect.poll(() => a.evaluate(() => window.tableMotion)).toContainEqual({ name: "2 ♠", decorated: true, flip: false });
        const track = (card) => card.evaluate((svg) => {
            window.trackedArt = svg;
            window.trackedAnimation = svg.querySelector('[data-idle="body"]').getAnimations()[0];
            return window.trackedAnimation.currentTime;
        });
        const stillRunning = (card, before) => card.evaluate((svg, first) => {
            const anim = svg.querySelector('[data-idle="body"]').getAnimations()[0];
            return svg === window.trackedArt && anim === window.trackedAnimation && anim.currentTime > first;
        }, before);
        const initial = await Promise.all([ownDraw, publicDraw, tvDraw].map(track));
        await Promise.all([
            a.waitForResponse((response) => response.url().includes("/api/game/state?")),
            b.waitForResponse((response) => response.url().includes("/api/game/state?")),
            tv.waitForResponse((response) => response.url().includes("/api/spectate/state?"))
        ]);
        expect(await Promise.all([ownDraw, publicDraw, tvDraw].map((card, i) => stillRunning(card, initial[i])))).toEqual([true, true, true]);

        await tv.evaluate(() => {
            Object.defineProperty(document, "hidden", { configurable: true, value: true });
            document.dispatchEvent(new Event("visibilitychange"));
        });
        await expect(tvDraw.locator(body).first()).toHaveCSS("animation-play-state", "paused");
        const paused = await tv.evaluate(async () => {
            const animation = window.trackedAnimation;
            await animation.ready;
            return animation.currentTime;
        });
        await tv.evaluate(async () => { await new Promise(requestAnimationFrame); await new Promise(requestAnimationFrame); });
        expect(await tv.evaluate(() => window.trackedAnimation.currentTime)).toBe(paused);
        await tv.evaluate(() => {
            delete document.hidden;
            document.dispatchEvent(new Event("visibilitychange"));
        });
        await expect(tvDraw.locator(body).first()).toHaveCSS("animation-play-state", "running");
        await expect.poll(() => stillRunning(tvDraw, paused)).toBe(true);

        await capture(tv, info, "animal-motion-live-board");
        await mine.evaluate((seat) => seat.scrollIntoView({ block: "center", behavior: "instant" }));
        await capture(a, info, "animal-motion-mobile");
        await button(a, "스탠드").click();
        await button(b, "스탠드").click();
        await expect(board.getByRole("img", { name: "비공개 카드" })).toHaveCount(0);
        await expect.poll(() => a.evaluate(() => window.tableMotion.filter(({ flip }) => flip))).toEqual(expect.arrayContaining([
            { name: "비공개 카드", decorated: false, flip: true },
            { name: "8 ♠", decorated: true, flip: true }
        ]));
        await expect(publicDraw).toHaveAttribute("data-expression", "HAPPY");
        expect(await stillRunning(publicDraw, initial[1])).toBe(true);
        expect(await stillRunning(tvDraw, initial[2])).toBe(true);
        await a.emulateMedia({ reducedMotion: "reduce" });
        await expect(ownDraw.locator(body).first()).toHaveCSS("animation-name", "none");
        await expect(ownDraw.locator(eye).first()).toHaveCSS("animation-name", "none");
    } finally {
        await Promise.all(contexts.map((context) => context.close()));
    }
});
