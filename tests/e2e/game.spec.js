import { expect, test } from "@playwright/test";

const action = (page, name) => page.getByRole("button", { name, exact: true });
const step = (page) => page.getByRole("list", { name: "라운드 진행 단계" }).locator('[aria-current="step"]');
const seat = (page, name = "내 자리") => page.getByRole("region", { name, exact: true });
const cards = (page, name) => seat(page, name).getByRole("img");

const fits = async (page, width, height = 850) => {
    await page.setViewportSize({ width, height });
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    await expect.poll(() => page.evaluate(() => [...document.querySelectorAll('[aria-label="블랙잭 테이블"] [role="img"]')].every((card) => {
        const bounds = card.getBoundingClientRect();
        const seatBounds = card.closest("section").getBoundingClientRect();
        return bounds.left >= seatBounds.left && bounds.right <= seatBounds.right && bounds.left >= 0 && bounds.right <= window.innerWidth;
    }))).toBe(true);
};

const join = async (page, id, password = "browser-fixture") => {
    await page.getByLabel("플레이어 프로필").selectOption(id);
    await page.getByLabel("방 암호").fill(password);
    await action(page, "테이블 입장").click();
};

const bet = async (page) => {
    await action(page, "+100").click();
    await action(page, "베팅 확정").click();
};

const timeshift = async (page, milliseconds) => {
    const response = await page.request.post("/__browser/advance?ms=" + milliseconds);
    expect(response.ok()).toBe(true);
};

const heartbeat = async (page) => {
    const response = await page.request.post("/api/room/heartbeat", {
        data: {}, headers: { Origin: new URL(page.url()).origin, "X-Blackjack-Request": "1" }
    });
    expect(response.ok()).toBe(true);
    return (await response.json()).data;
};

const setPageHidden = (page, isHidden) => page.evaluate((hidden) => {
    if (hidden) Object.defineProperty(document, "hidden", { configurable: true, value: true });
    else delete document.hidden;
    document.dispatchEvent(new Event("visibilitychange"));
}, isHidden);

const startRecording = (page) => page.evaluate(() => {
    window.roundObserver?.disconnect();
    const frames = [];
    const names = ["내 자리", "상대 자리", "딜러"];
    const sample = () => {
        const regions = names.map((name) => document.querySelector('[aria-label="' + name + '"]'));
        const cards = regions.map((region) => Array.from(region?.querySelectorAll('[role="img"]') ?? [], (card) => card.getAttribute("aria-label")));
        const stage = document.querySelector('[aria-current="step"]')?.textContent?.replace(/\s/g, "") ?? "";
        const dealer = regions[2]?.textContent ?? "";
        const value = { cards, stage, dealer };
        if (JSON.stringify(frames.at(-1)) !== JSON.stringify(value)) frames.push(value);
    };
    const observer = new MutationObserver(sample);
    observer.observe(document.body, { subtree: true, attributes: true, childList: true, characterData: true });
    window.roundObserver = observer;
    window.roundFrames = frames;
    sample();
});

const stopRecording = (page) => page.evaluate(() => {
    window.roundObserver.disconnect();
    return window.roundFrames;
});

const nextRound = async (a, b, number) => {
    await action(a, "다음 라운드").click();
    await expect(a.getByRole("heading", { name: "라운드 " + (number - 1), exact: true })).toBeVisible();
    await action(b, "다음 라운드").click();
    await expect(a.getByRole("heading", { name: "라운드 " + number, exact: true })).toBeVisible();
    await expect(step(b)).toContainText("베팅");
};

const openLog = async (page) => {
    const toggle = page.getByText("진행 기록", { exact: true });
    if (await toggle.locator("..").getAttribute("open") === null) await toggle.click();
    return page.getByRole("list", { name: "현재 라운드 활동" });
};

test("두 브라우저에서 카드 진행, 도움말, 복구 및 여러 라운드의 정산을 확인한다", async ({ browser, baseURL, request }) => {
    test.setTimeout(80_000);
    expect((await request.post("/__browser/reset")).ok()).toBe(true);
    const one = await browser.newContext({ baseURL, viewport: { width: 320, height: 740 }, reducedMotion: "no-preference" });
    const two = await browser.newContext({ baseURL, viewport: { width: 1280, height: 850 }, reducedMotion: "reduce" });
    const a = await one.newPage();
    const b = await two.newPage();

    try {
        await Promise.all([a.goto("/join"), b.goto("/join")]);
        await join(a, "PLAYER_ONE", "wrong");
        await expect(a.getByRole("alert")).toContainText("올바르지 않습니다");
        await join(a, "PLAYER_ONE");
        await expect(a).toHaveURL(/\/lobby$/);
        await join(b, "PLAYER_TWO");
        await expect(b).toHaveURL(/\/lobby$/);
        await expect(a.getByText("접속 중 · 준비 대기", { exact: true })).toHaveCount(2);
        await fits(a, 320, 740);
        await a.getByLabel("카드 덱 수").selectOption("1");
        await action(a, "설정 저장").click();
        await expect(b.getByLabel("카드 덱 수")).toHaveValue("1");
        await Promise.all([action(a, "준비").click(), action(b, "준비").click()]);
        await action(a, "게임 시작").click();
        await expect(b).toHaveURL(/\/game$/);
        await expect(step(a)).toContainText("베팅");
        await expect(a.getByText(/베팅할 칩을 선택/)).toBeVisible();
        await fits(a, 360, 740);
        await fits(b, 768);

        await action(a, "게임 도움말").click();
        const guide = a.getByRole("dialog", { name: "게임 도움말" });
        await expect(guide).toBeVisible();
        await expect(guide.getByText(/Soft Hand/)).toBeVisible();
        await a.keyboard.press("Escape");
        await expect(guide).toBeHidden();
        await expect(action(a, "게임 도움말")).toBeFocused();
        await action(a, "현재 게임 설정").click();
        const rules = a.getByRole("dialog", { name: "현재 게임 설정" });
        await expect(rules).toContainText("3:2");
        await expect(rules).toContainText("Stand");
        await action(rules, "닫기").click();

        await startRecording(a);
        await startRecording(b);
        await bet(a);
        await bet(b);
        await expect(action(a, "스플릿")).toBeEnabled();
        await expect(action(b, "히트")).toBeDisabled();
        await expect(step(a)).toContainText("플레이어 행동");
        await expect(cards(a, "딜러")).toHaveCount(2);
        await expect(seat(a, "딜러").getByRole("img", { name: "비공개 카드" })).toBeVisible();
        await expect(seat(a, "딜러").getByRole("img", { name: "6 ♠" })).toHaveCount(0);
        const dealt = await stopRecording(a);
        const cardCounts = dealt.map((frame) => frame.cards.map((stack) => stack.length).join(""));
        const uniqueCounts = cardCounts.filter((count, index) => count !== cardCounts[index - 1]);
        expect(uniqueCounts).toEqual(["000", "100", "110", "111", "211", "221", "222"]);
        expect(dealt.some(({ stage }) => stage === "카드배분")).toBe(true);
        const reduced = await stopRecording(b);
        expect(reduced.some(({ stage }) => stage === "카드배분")).toBe(false);

        await action(b, "히트 도움말").click();
        const otherTurnInfo = b.getByRole("dialog", { name: "히트 도움말" });
        await expect(otherTurnInfo).toContainText(/차례/);
        await action(otherTurnInfo, "닫기").click();
        await expect(cards(b)).toHaveCount(2);

        await action(a, "스플릿").click();
        await expect(seat(a).getByText("핸드 2", { exact: true })).toBeVisible();
        await expect(action(a, "히트")).toBeEnabled();
        await expect(seat(a).getByRole("group", { name: "핸드 1" })).toHaveAttribute("aria-current", "true");
        await expect(cards(a)).toHaveCount(4);
        await fits(a, 320, 740);
        await a.evaluate(() => window.scrollTo(0, 0));
        await expect(action(a, "히트")).toBeInViewport();
        await fits(a, 390, 740);

        await a.route("**/api/game/action", (route) => route.fulfill({
            status: 503, json: { success: false, error: { code: "TEST_UNAVAILABLE", message: "테스트 서버가 잠시 응답하지 않습니다." } }
        }), { times: 1 });
        await action(a, "히트").click();
        await expect(a.getByRole("alert")).toContainText("테스트 서버가 잠시 응답하지 않습니다.");
        await expect(cards(a)).toHaveCount(4);
        const existingCards = await seat(a).evaluateHandle((region) => Array.from(region.querySelectorAll('[role="img"]')));
        await seat(a).evaluate((region) => {
            window.enteringCards = [];
            region.addEventListener("animationstart", (event) => {
                if (event.target.matches('[role="img"]')) window.enteringCards.push(event.target.getAttribute("aria-label"));
            });
        });
        await action(a, "히트").click();
        await expect(cards(a)).toHaveCount(5);
        expect(await a.evaluate((elements) => elements.every((element) => element.isConnected), existingCards)).toBe(true);
        await existingCards.dispose();
        await expect.poll(() => a.evaluate(() => window.enteringCards)).toEqual(["5 ♠"]);
        await expect(action(a, "히트")).toBeEnabled();
        await expect(action(a, "더블 다운")).toBeDisabled();
        await action(a, "더블 다운 도움말").click();
        const doubleInfo = a.getByRole("dialog", { name: "더블 다운 도움말" });
        await expect(doubleInfo).toContainText("이 핸드에 카드가 두 장일 때만 사용할 수 있습니다.");
        await doubleInfo.getByRole("button", { name: "닫기", exact: true }).click();

        await action(a, "스탠드").click();
        await expect(action(a, "더블 다운")).toBeEnabled();
        await expect(seat(a).getByRole("group", { name: "핸드 2" })).toHaveAttribute("aria-current", "true");
        await action(a, "더블 다운").click();
        await expect(cards(a)).toHaveCount(6);
        await expect(action(b, "스탠드")).toBeEnabled();
        await expect(seat(a)).toContainText(/베팅.*200\s*칩|200\s*칩.*베팅/);
        await expect(action(a, "히트")).toBeDisabled();

        await startRecording(a);
        await action(b, "스탠드").click();
        await expect(step(a)).toContainText("딜러 행동");
        await expect(action(a, "다음 라운드")).toHaveCount(0);
        await expect(step(a)).toContainText("결과 확인");
        const dealerFrames = await stopRecording(a);
        for (const [count, total] of [[2, 11], [3, 16], [4, 18]]) {
            expect(dealerFrames.some(({ cards, dealer }) => cards[2].length === count && dealer.includes(total + "점"))).toBe(true);
        }
        await expect(action(a, "다음 라운드")).toBeEnabled();
        await expect(seat(a)).toContainText("패배");
        await expect(seat(a)).toContainText("승리");
        await expect(seat(a)).toContainText("1,100");
        await expect(await openLog(a)).toContainText("더블 다운");

        const latest = await a.request.get("/api/game/state");
        const snapshot = await latest.json();
        let duplicates = 0;
        await a.route("**/api/game/state?*", (route) => {
            duplicates++;
            return route.fulfill({ json: snapshot });
        }, { times: 2 });
        await startRecording(a);
        await expect.poll(() => duplicates, { timeout: 8_000 }).toBe(2);
        const repeated = await stopRecording(a);
        expect(repeated.every(({ stage, cards }) => stage === "결과확인" && cards[2].length === 4)).toBe(true);

        await nextRound(a, b, 2);
        await bet(b);
        await bet(a);
        await expect(step(a)).toContainText("카드 배분");
        await a.reload();
        await expect(step(a)).toContainText("플레이어 행동");
        await expect(cards(a)).toHaveCount(2);
        await expect(await openLog(a)).toContainText("베팅");
        await expect(a.getByRole("list", { name: "현재 라운드 활동" })).not.toContainText("더블 다운");
        await expect(action(a, "히트")).toBeDisabled();
        await expect(action(b, "히트")).toBeEnabled();

        await one.setOffline(true);
        await timeshift(b, 31_000);
        const paused = await heartbeat(b);
        expect(paused.game.paused).toBe(true);
        await expect(b.getByText(/재접속을 기다리고/).first()).toBeVisible();
        await expect(action(b, "히트")).toBeDisabled();
        await one.setOffline(false);
        await a.reload();
        await expect(cards(a)).toHaveCount(2);
        await expect(action(b, "히트")).toBeEnabled();
        await action(b, "히트").click();
        await expect(step(b)).toContainText("결과 확인");
        await expect(step(a)).toContainText("딜러 행동");
        await two.setOffline(true);
        await timeshift(a, 31_000);
        expect((await heartbeat(a)).game.paused).toBe(true);
        await a.evaluate(() => window.dispatchEvent(new Event("online")));
        await expect(a.getByText(/재접속을 기다리고/).first()).toBeVisible();
        await expect(action(a, "다음 라운드")).toBeDisabled();
        await two.setOffline(false);
        await b.reload();
        await expect(seat(b)).toContainText("버스트");
        await expect(seat(a)).toContainText("블랙잭");
        await expect(action(a, "다음 라운드")).toBeEnabled();

        await b.getByRole("link", { name: "전적", exact: true }).click();
        await expect(b.getByRole("heading", { name: "게임 전적" })).toBeVisible();
        await expect(b.getByText(/핸드 2 · 승리/)).toBeVisible();
        await fits(b, 1280);
        await b.goto("/game");
        await expect(step(b)).toContainText("결과 확인");

        await nextRound(a, b, 3);
        await bet(b);
        await bet(a);
        await expect(step(a)).toContainText("카드 배분");
        await setPageHidden(a, true);
        await expect(action(a, "스플릿")).toBeEnabled();
        await setPageHidden(a, false);
        const balances = (await heartbeat(a)).players.map((player) => player.chips);
        await two.setOffline(true);
        await timeshift(a, 631_000);
        const cancelled = await heartbeat(a);
        expect(cancelled.game).toBeNull();
        expect(cancelled.players.map((player) => player.chips)).toEqual(balances.map((chips) => chips + 100));
        await expect(a).toHaveURL(/\/lobby$/);
        await expect(a.getByText(/재접속 시간이 만료되어/)).toBeVisible();
    } finally {
        await one.close();
        await two.close();
    }
});
