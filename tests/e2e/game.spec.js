import { expect, test } from "@playwright/test";

const action = (page, name) => page.getByRole("button", { name, exact: true });
const step = (page) => page.getByRole("list", { name: "라운드 진행 단계" }).locator('[aria-current="step"]');
const seat = (page, name = "내 자리") => page.getByRole("region", { name, exact: true });
const cards = (page, name) => seat(page, name).getByRole("img");
const covered = (page) => seat(page, "상대 자리").getByRole("img", { name: "비공개 카드" });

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

const bet = async (proposer, responder) => {
    await action(proposer, "+100").click();
    await action(proposer, "베팅 제안").click();
    await action(responder, "수락 · 100칩").click();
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

const verifyNetworkPrivacy = async (page, opponentId, expectedRanks, active = false) => {
    const { ok, payload } = await page.evaluate(async () => {
        const response = await fetch("/api/game/state", { cache: "no-store" });
        return { ok: response.ok, payload: await response.json() };
    });
    expect(ok).toBe(true);
    const { game } = payload.data;
    expect(game.actions).toEqual(active ? expect.arrayContaining(["hit", "stand"]) : []);
    expect(game.round).not.toHaveProperty("dealer");
    expect(game.round).not.toHaveProperty("deck");
    const opponentHands = game.round.hands[opponentId];
    const opponentCards = opponentHands.flatMap((hand) => hand.cards);
    const hidden = opponentCards.filter((card) => card.isHidden);
    expect(hidden).toHaveLength(2);
    expect(new Set(hidden.map(({ id }) => id)).size).toBe(2);
    for (const card of hidden) {
        expect(Object.keys(card).sort()).toEqual(["id", "isHidden"]);
        expect(card.id).toEqual(expect.any(String));
        expect(card.id).not.toMatch(/^browser-/);
    }
    expect(opponentCards.filter((card) => !card.isHidden).map(({ rank }) => rank)).toEqual(expectedRanks);
    for (const hand of opponentHands) {
        for (const field of ["score", "soft", "natural", "reason", "result", "paid"]) expect(hand).not.toHaveProperty(field);
    }
    const events = game.round.events.filter((event) => event.playerId === opponentId);
    expect(events.filter((event) => event.type === "CARD_DEALT" && event.card.isHidden).map(({ card }) => card)).toEqual(hidden);
    for (const event of events) {
        expect(event).not.toHaveProperty("score");
        expect(event).not.toHaveProperty("reason");
    }
};

const setPageHidden = (page, isHidden) => page.evaluate((hidden) => {
    if (hidden) Object.defineProperty(document, "hidden", { configurable: true, value: true });
    else delete document.hidden;
    document.dispatchEvent(new Event("visibilitychange"));
}, isHidden);

const startRecording = (page) => page.evaluate(() => {
    window.roundObserver?.disconnect();
    const frames = [];
    const names = ["내 자리", "상대 자리"];
    const sample = () => {
        const regions = names.map((name) => document.querySelector('[aria-label="' + name + '"]'));
        const cards = regions.map((region) => Array.from(region?.querySelectorAll('[role="img"]') ?? [], (card) => card.getAttribute("aria-label")));
        const stage = document.querySelector('[aria-current="step"]')?.textContent?.replace(/\s/g, "") ?? "";
        const opponent = regions[1]?.textContent ?? "";
        const mine = regions[0]?.textContent ?? "";
        const value = { cards, stage, opponent, mine };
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

test("공통 로고는 홈으로 이동하고 게임 종료와 재접속은 별도로 동작한다", async ({ browser, baseURL, request }) => {
    test.setTimeout(60_000);
    expect((await request.post("/__browser/reset")).ok()).toBe(true);
    const one = await browser.newContext({ baseURL, viewport: { width: 320, height: 740 }, reducedMotion: "reduce", colorScheme: "light" });
    const two = await browser.newContext({ baseURL, viewport: { width: 1280, height: 850 }, reducedMotion: "reduce", colorScheme: "dark" });
    const a = await one.newPage();
    const b = await two.newPage();
    const home = async (page) => {
        const logo = page.getByRole("banner").getByRole("link", { name: "Blackjack", exact: true });
        await expect(logo).toHaveAttribute("href", "/");
        await logo.click();
        await expect(page).toHaveURL(new URL("/", baseURL).href);
        await expect(page.getByRole("heading", { name: "Blackjack" })).toBeVisible();
    };
    const start = async () => {
        await expect(a).toHaveURL(/\/lobby$/);
        await expect(b).toHaveURL(/\/lobby$/);
        await Promise.all([action(a, "준비").click(), action(b, "준비").click()]);
        await action(a, "게임 시작").click();
        await expect(b).toHaveURL(/\/game$/);
    };
    const leave = async (page) => {
        await action(page, "게임 나가기").click();
        await action(page.getByRole("dialog", { name: "테이블에서 나갈까요?" }), "나가기").click();
        await expect(page).toHaveURL(/\/join$/);
    };
    const endDialog = (page) => page.getByRole("dialog", { name: "게임을 종료하시겠어요?" });

    try {
        for (const path of ["/", "/join", "/guide", "/없는-페이지"]) {
            await a.goto(path);
            await home(a);
        }
        await a.goto("/join");
        await join(a, "PLAYER_ONE");
        await expect(a).toHaveURL(/\/lobby$/);
        await home(a);
        await a.getByRole("link", { name: "게임 접속", exact: true }).click();
        await b.goto("/join");
        await join(b, "PLAYER_TWO");
        await start();
        await bet(a, b);
        await expect(cards(a)).toHaveCount(2);
        const active = (await heartbeat(a)).game;

        for (const path of ["/game", "/settings", "/statistics", "/guide"]) {
            await b.goto(path);
            await home(b);
            await expect(b.getByRole("link", { name: "게임 이어하기" })).toBeVisible();
        }
        await b.reload();
        await expect(b).toHaveURL(new URL("/", baseURL).href);
        await expect(action(a, "히트")).toBeEnabled();
        expect((await heartbeat(b)).game.id).toBe(active.id);
        await b.getByRole("link", { name: "게임 이어하기" }).click();
        await expect(cards(b)).toHaveCount(2);
        await fits(a, 320, 740);
        await fits(b, 1280);

        await action(a, "게임 종료").click();
        const confirmation = endDialog(a);
        await expect(confirmation).toContainText("진행 중인 라운드의 베팅 칩은 반환");
        await a.keyboard.press("Escape");
        await expect(confirmation).toBeHidden();
        await expect(action(a, "게임 종료")).toBeFocused();
        expect((await heartbeat(a)).game.round.id).toBe(active.round.id);

        let release;
        const sending = new Promise((resolve) => { release = resolve; });
        await a.route("**/api/game/end", async (route) => {
            await sending;
            await route.continue();
        }, { times: 1 });
        await action(a, "게임 종료").click();
        await action(confirmation, "게임 종료").click();
        try {
            await expect(action(confirmation, "처리 중…")).toBeDisabled();
        } finally {
            release();
        }
        await expect(a).toHaveURL(/\/lobby$/);
        await expect(b).toHaveURL(/\/lobby$/);
        await expect(a.getByRole("status").filter({ hasText: "게임이 종료되었습니다." })).toBeVisible();
        await expect(b.getByRole("status").filter({ hasText: "상대방이 게임을 종료했습니다." })).toBeVisible();
        await expect(cards(b)).toHaveCount(0);
        await expect(action(b, "히트")).toHaveCount(0);
        await home(a);
        await home(b);
        await Promise.all([a.getByRole("link", { name: "게임 접속", exact: true }).click(), b.getByRole("link", { name: "게임 접속", exact: true }).click()]);
        await start();
        const second = (await heartbeat(a)).game;
        expect(second.id).not.toBe(active.id);

        await leave(b);
        await expect(a.getByText(/재접속을 기다리고/).first()).toBeVisible();
        const paused = (await heartbeat(a)).game;
        expect(paused).toMatchObject({ id: second.id, paused: true, reconnectUntil: expect.any(Number) });
        await join(b, "PLAYER_TWO");
        await expect(b).toHaveURL(/\/game$/);
        expect((await heartbeat(b)).game.id).toBe(second.id);
        await leave(b);
        await expect(a.getByText(/재접속을 기다리고/).first()).toBeVisible();
        await action(a, "게임 종료").click();
        await action(endDialog(a), "게임 종료").click();
        await expect(a).toHaveURL(/\/lobby$/);
        await join(b, "PLAYER_TWO");
        await expect(b).toHaveURL(/\/lobby$/);
        await expect(b.getByText("상대방이 게임을 종료했습니다.")).toBeVisible();
    } finally {
        await one.close();
        await two.close();
    }
});

test("두 화면에서 초기 금액 협의, 21점 초과 복구, 벳·레이즈·콜·폴드가 이어진다", async ({ browser, baseURL, request }) => {
    test.setTimeout(60_000);
    expect((await request.post("/__browser/reset?scenario=wagers")).ok()).toBe(true);
    const one = await browser.newContext({ baseURL, viewport: { width: 320, height: 740 }, reducedMotion: "no-preference" });
    const two = await browser.newContext({ baseURL, viewport: { width: 1280, height: 850 }, reducedMotion: "reduce" });
    const a = await one.newPage();
    const b = await two.newPage();
    const choose = (page, amount) => page.getByLabel("목표 베팅 금액").fill(String(amount));
    const offer = async (page, amount, label) => {
        await choose(page, amount);
        await action(page, label).click();
    };

    try {
        await Promise.all([a.goto("/join"), b.goto("/join")]);
        await join(a, "PLAYER_ONE");
        await expect(a).toHaveURL(/\/lobby$/);
        await join(b, "PLAYER_TWO");
        await expect(b).toHaveURL(/\/lobby$/);
        await expect(a.getByText("접속 중 · 준비 대기", { exact: true })).toHaveCount(2);
        await expect(a.getByLabel("마이너스 카드 사용")).toHaveValue("true");
        await a.getByLabel("마이너스 카드 사용").selectOption("false");
        await action(a, "설정 저장").click();
        await expect(b.getByLabel("마이너스 카드 사용")).toHaveValue("false");
        await a.getByLabel("마이너스 카드 사용").selectOption("true");
        await action(a, "설정 저장").click();
        await expect(b.getByLabel("마이너스 카드 사용")).toHaveValue("true");
        await Promise.all([action(a, "준비").click(), action(b, "준비").click()]);
        await action(a, "게임 시작").click();
        await expect(b).toHaveURL(/\/game$/);
        await offer(a, 100, "베팅 제안");
        await expect(b.getByText("BETTING TURN · 베팅 응답 차례", { exact: true })).toBeVisible();
        await expect(cards(b)).toHaveCount(0);
        expect((await heartbeat(b)).players.map(({ chips }) => chips)).toEqual([1000, 1000]);
        await action(b, "취소").click();
        await offer(a, 100, "베팅 제안");
        await offer(b, 120, "금액 올리기");
        await action(a, "수락 · 120칩").click();
        await expect(a.getByText("YOUR TURN · 내 차례", { exact: true })).toBeVisible();
        await expect(b.getByText("OPPONENT'S TURN · 상대방 차례", { exact: true })).toBeVisible();
        await expect(seat(a)).toContainText("TURN");
        expect((await heartbeat(a)).players.map(({ chips }) => chips)).toEqual([880, 880]);

        await action(a, "히트").click();
        await expect(seat(a)).toContainText("OVER 21");
        await expect(seat(a)).toContainText("마이너스 카드를 획득하면 목표 점수인 21점 이하로 점수를 낮출 수 있습니다.");
        await expect(seat(b, "상대 자리")).not.toContainText("OVER 21");
        for (const total of [22, 19, 21]) {
            await action(a, "히트").click();
            await expect(seat(a)).toContainText(`${total}점`);
        }
        await expect(seat(a)).toContainText("PERFECT 21");
        await expect(action(a, "히트")).toBeEnabled();
        await verifyNetworkPrivacy(b, "PLAYER_ONE", ["5", "-1", "-3", "2"]);

        await action(a, "Bet · 추가 베팅").click();
        await offer(a, 170, "추가 베팅 제안");
        await expect(step(b)).toContainText("추가 베팅");
        await expect(a.getByText("상대방의 베팅 응답 대기 중", { exact: true })).toBeVisible();
        await expect(b.getByText(/콜 차액 50칩 · 최대 레이즈 500칩/)).toBeVisible();
        await expect(action(a, "히트")).toHaveCount(0);
        await action(b, "Raise · 레이즈").click();
        await offer(b, 220, "레이즈 확정");
        await a.reload();
        await expect(a.getByText("BETTING TURN · 베팅 응답 차례", { exact: true })).toBeVisible();
        await expect(cards(a)).toHaveCount(6);
        await action(a, "Call · 콜 50칩").click();
        await expect(a.getByText("YOUR TURN · 내 차례", { exact: true })).toBeVisible();
        await expect(a.getByRole("region", { name: "베팅 현황" })).toContainText("확정 220칩");
        await expect(a.getByRole("region", { name: "베팅 현황" })).toContainText("확정 추가 각 100칩");
        await fits(a, 320, 740);
        await fits(b, 1280);

        await action(a, "스탠드").click();
        await action(b, "Bet · 추가 베팅").click();
        await offer(b, 270, "추가 베팅 제안");
        await expect(a.getByText("BETTING TURN · 베팅 응답 차례", { exact: true })).toBeVisible();
        await action(a, "Fold · 기권").click();
        const fold = a.getByRole("dialog", { name: "이번 라운드를 포기하시겠어요?" });
        await expect(fold).toContainText("확정된 베팅 칩을 잃게 됩니다.");
        await action(fold, "취소").click();
        await expect(fold).toBeHidden();
        await action(a, "Fold · 기권").click();
        await action(fold, "폴드").click();
        await expect(step(a)).toContainText("카드 공개");
        await expect(seat(a)).toContainText("폴드 패배");
        await expect(seat(b)).toContainText("폴드 승리");
        await expect(covered(b)).toHaveCount(0);
        const { game, players } = await heartbeat(b);
        expect(game.round.phase).toBe("ROUND_RESULT");
        expect(players.map(({ chips, foldWins, foldLosses }) => [chips, foldWins, foldLosses])).toEqual([[780, 0, 1], [1209, 1, 0]]);
        await expect(await openLog(b)).toContainText("미수락 베팅 50칩");
        await nextRound(a, b, 2);
        await expect(b.getByText("초기 베팅 제안 차례", { exact: true })).toBeVisible();
    } finally {
        await one.close();
        await two.close();
    }
});

test("설정에서 덱 구성을 미리 보고 목표 25점으로 새로고침 뒤에도 같은 라운드를 계속한다", async ({ browser, baseURL, request }) => {
    test.setTimeout(60_000);
    expect((await request.post("/__browser/reset?scenario=target")).ok()).toBe(true);
    const mobile = await browser.newContext({ baseURL, viewport: { width: 320, height: 740 }, reducedMotion: "no-preference" });
    const desktop = await browser.newContext({ baseURL, viewport: { width: 1280, height: 850 }, reducedMotion: "reduce" });
    const a = await mobile.newPage();
    const b = await desktop.newPage();
    const chance = (page) => page.getByLabel("이벤트 발생 확률");
    const preview = a.getByRole("region", { name: "카드 구성 미리보기" });
    const minus = a.getByLabel("마이너스 카드 사용");

    try {
        await Promise.all([a.goto("/join"), b.goto("/join")]);
        await join(a, "PLAYER_ONE");
        await expect(a).toHaveURL(/\/lobby$/);
        await join(b, "PLAYER_TWO");
        await expect(b).toHaveURL(/\/lobby$/);
        await expect(a.getByText("접속 중 · 준비 대기", { exact: true })).toHaveCount(2);
        await expect(a.getByLabel("목표 점수 (Target Score)")).toHaveCount(0);
        await expect(a.getByText(/15~35점 사이에서 무작위/)).toBeVisible();
        await expect(chance(a)).toHaveValue("30");
        await expect(chance(b)).toBeDisabled();
        await chance(a).selectOption("0");
        await a.getByLabel("초기 지급 개수").selectOption("10");
        await a.getByLabel("랜덤 능력 사용").selectOption("false");
        await expect(a.getByLabel("초기 지급 개수")).toHaveCount(0);
        await a.getByLabel("랜덤 능력 사용").selectOption("true");
        await expect(a.getByLabel("초기 지급 개수")).toHaveValue("10");
        await a.getByLabel("특별 배당").selectOption("6:5");
        await a.getByLabel("카드 덱 수").selectOption("2");

        for (let index = 0; index < 4; index++) await action(a, "-2 카드 감소").click();
        await expect(action(a, "-2 카드 감소")).toBeDisabled();
        for (let index = 0; index < 3; index++) await action(a, "-2 카드 증가").click();
        await action(a, "-3 카드 증가").click();
        await action(a, "-3 카드 증가").click();
        await expect(action(a, "-3 카드 증가")).toBeDisabled();
        for (const text of ["130장", "8장", "6장", "12장", "20%", "24.62%"]) await expect(preview.getByText(text, { exact: true })).toBeVisible();
        await minus.selectOption("false");
        await expect(action(a, "-3 카드 증가")).toHaveCount(0);
        await expect(preview.getByText("104장", { exact: true })).toHaveCount(2);
        await expect(preview.getByText("0%", { exact: true })).toBeVisible();
        await expect(preview.getByText("130장", { exact: true })).toHaveCount(0);
        await minus.selectOption("true");
        await expect(a.getByLabel("-3 카드 수")).toHaveText("6장");
        await expect(preview.getByText("130장", { exact: true })).toBeVisible();
        await fits(a, 320, 740);

        await action(b, "준비").click();
        await expect(a.getByText("접속 중 · 준비 완료", { exact: true })).toBeVisible();
        await action(a, "설정 저장").click();
        await expect(chance(b)).toHaveValue("0");
        await expect(b.getByLabel("초기 지급 개수")).toHaveValue("10");
        await expect(b.getByLabel("-3 카드 수")).toHaveText("6장");
        await expect(action(b, "준비")).toBeEnabled();
        await Promise.all([action(a, "준비").click(), action(b, "준비").click()]);
        await action(a, "게임 시작").click();
        await expect(a.getByText("목표 점수 25점", { exact: true })).toBeVisible();
        await expect(b.getByText("목표 점수 25점", { exact: true })).toBeVisible();
        await bet(a, b);
        await action(a, "현재 게임 설정").click();
        const rules = a.getByRole("dialog", { name: "현재 게임 설정" });
        await expect(rules).toContainText("덱당 65장");
        await expect(rules).toContainText("6:5");
        await action(rules, "닫기").click();
        await action(a, "히트").click();
        await expect(seat(a)).toContainText("OVER 25");
        await expect(seat(a)).toContainText("현재 28점입니다. 마이너스 카드를 획득하면 목표 점수인 25점 이하로 점수를 낮출 수 있습니다.");
        await expect(seat(b, "상대 자리")).not.toContainText("OVER 25");
        await a.reload();
        await expect(seat(a)).toContainText("OVER 25");
        for (const points of [27, 24, 25]) {
            await action(a, "히트").click();
            await expect(seat(a)).toContainText(`${points}점`);
        }
        await expect(seat(a)).toContainText("PERFECT 25");
        await expect(action(a, "히트")).toBeEnabled();
        await action(a, "스탠드").click();
        await action(b, "스탠드").click();
        await expect(seat(a)).toContainText("최종 지급액 195칩");
        await action(a, "대기실로 돌아가기").click();
        await action(a, "기본값 불러오기").click();
        await expect(chance(a)).toHaveValue("30");
        await expect(a.getByLabel("초기 지급 개수")).toHaveValue("3");
        await expect(minus).toHaveValue("true");
        await expect(a.getByLabel("-3 카드 수")).toHaveText("4장");
        await expect(a.getByLabel("특별 배당")).toHaveValue("3:2");
        await action(a, "설정 저장").click();
        await expect(chance(b)).toHaveValue("30");
        await a.getByRole("link", { name: "전적", exact: true }).click();
        await expect(a.getByText(/목표 점수 25점.*-1 카드 4장.*-2 카드 3장.*-3 카드 6장/)).toHaveCount(2);
    } finally {
        await mobile.close();
        await desktop.close();
    }
});

test("목표 22점의 퍼펙트 핸드를 공개 후 정산하고 마이너스 카드 0장에서는 점수 회복 문구를 숨긴다", async ({ browser, baseURL, request }) => {
    expect((await request.post("/__browser/reset?scenario=perfect")).ok()).toBe(true);
    const one = await browser.newContext({ baseURL, reducedMotion: "reduce" });
    const two = await browser.newContext({ baseURL, reducedMotion: "reduce" });
    const a = await one.newPage();
    const b = await two.newPage();

    try {
        await Promise.all([a.goto("/join"), b.goto("/join")]);
        await join(a, "PLAYER_ONE");
        await expect(a).toHaveURL(/\/lobby$/);
        await join(b, "PLAYER_TWO");
        await expect(b).toHaveURL(/\/lobby$/);
        await expect(a.getByText("접속 중 · 준비 대기", { exact: true })).toHaveCount(2);
        for (const rank of ["-1", "-2", "-3"]) {
            for (let index = 0; index < 4; index++) await action(a, `${rank} 카드 감소`).click();
        }
        await expect(a.getByRole("region", { name: "카드 구성 미리보기" }).getByText("312장", { exact: true })).toHaveCount(2);
        await action(a, "설정 저장").click();
        await expect(b.getByLabel("-3 카드 수")).toHaveText("0장");
        await Promise.all([action(a, "준비").click(), action(b, "준비").click()]);
        await action(a, "게임 시작").click();
        await expect(b.getByText("목표 점수 22점", { exact: true })).toBeVisible();
        await bet(a, b);
        await expect(seat(a)).toContainText("PERFECT HAND");
        await expect(seat(b, "상대 자리")).not.toContainText("PERFECT HAND");
        await action(a, "스탠드").click();
        await action(b, "히트").click();
        await expect(seat(b)).toContainText("OVER 22");
        await expect(seat(b)).not.toContainText("마이너스 카드를 획득하면");
        await action(b, "스탠드").click();
        await expect(seat(a)).toContainText("최종 지급액 243칩");
        await expect(seat(b)).toContainText("BUST");
        await expect(seat(b, "상대 자리")).toContainText("PERFECT HAND");
    } finally {
        await one.close();
        await two.close();
    }
});

test("행운의 숫자, 선택 능력 재접속, 황금의 축복과 다음 라운드 규칙을 두 브라우저에서 확인한다", async ({ browser, baseURL, request }) => {
    test.setTimeout(65_000);
    expect((await request.post("/__browser/reset?scenario=strategy")).ok()).toBe(true);
    const mobile = await browser.newContext({ baseURL, viewport: { width: 360, height: 780 }, hasTouch: true });
    const desktop = await browser.newContext({ baseURL, viewport: { width: 1280, height: 850 }, reducedMotion: "reduce" });
    const a = await mobile.newPage();
    const b = await desktop.newPage();
    try {
        await Promise.all([a.goto("/join"), b.goto("/join")]);
        await join(a, "PLAYER_ONE");
        await expect(a).toHaveURL(/\/lobby$/);
        await join(b, "PLAYER_TWO");
        await expect(b).toHaveURL(/\/lobby$/);
        await expect(a.getByText("접속 중 · 준비 대기", { exact: true })).toHaveCount(2);
        await a.getByLabel("이벤트 발생 확률").selectOption("100");
        await action(a, "설정 저장").click();
        await expect(b.getByLabel("이벤트 발생 확률")).toHaveValue("100");
        await Promise.all([action(a, "준비").click(), action(b, "준비").click()]);
        await action(a, "게임 시작").click();
        await expect(action(b, "행운의 숫자 5 도움말")).toBeVisible();
        expect((await request.post("/__browser/legacy-choice")).status()).toBe(204);
        await expect(a.getByText("목표 점수 25점", { exact: true })).toBeVisible();
        await action(a, "행운의 숫자 5 도움말").tap();
        const eventHelp = a.getByRole("dialog", { name: "행운의 숫자 5 도움말" });
        await expect(eventHelp).toContainText("확정 베팅액의 50%");
        await a.keyboard.press("Escape");
        await expect(eventHelp).not.toBeVisible();
        await bet(a, b);

        await expect(action(a, "황금의 축복")).toHaveCount(0);
        await action(a, "선택 도움말").tap();
        const abilityHelp = a.getByRole("dialog", { name: "선택 도움말" });
        await expect(abilityHelp).toContainText("후보를 확인할 때 능력이 소모");
        await action(abilityHelp, "닫기").click();
        await action(a, "선택").click();
        await action(a, "후보 카드 보기").click();
        await action(a.getByRole("dialog", { name: "Player 1 랜덤 능력 사용" }), "닫고 후보 보기").tap();
        const candidates = a.getByRole("group", { name: /두 카드 중/ });
        await expect(candidates.getByRole("img")).toHaveCount(2);
        await expect(b.getByRole("group", { name: /두 카드 중/ })).toHaveCount(0);
        await expect(action(a, "히트")).toBeDisabled();
        const own = (await heartbeat(a)).game.abilities.choice;
        const hidden = (await heartbeat(b)).game.abilities.choice;
        expect(hidden).toEqual({ playerId: "PLAYER_ONE" });
        await a.reload();
        await expect(candidates.getByRole("img")).toHaveCount(2);
        const resumed = (await heartbeat(a)).game.abilities.choice;
        expect(resumed).toEqual(own);
        await candidates.getByRole("button", { name: /1번 5/ }).click();
        await expect(seat(a)).toContainText("22점");
        await expect(seat(b, "상대 자리").getByRole("img", { name: "5 ♠", exact: true })).toHaveCount(1);
        const distributed = (await heartbeat(b)).game.round.hands.PLAYER_TWO[0];
        expect(distributed.cards.at(-1)).toMatchObject({ id: own.options[1].id, rank: "3" });
        expect(seat(b)).toContainText("17점");
        await fits(a, 360, 780);

        await action(a, "스탠드").click();
        await action(b, "황금의 축복").click();
        await action(b, "랜덤 능력 사용").click();
        await expect(a.getByText("황금의 축복 · 골드 2배", { exact: true })).toBeVisible();
        await action(b, "스탠드").click();
        await expect(seat(a)).toContainText("행운의 숫자 +50칩");
        await expect(seat(a)).toContainText("골드 코인 +2개");
        await expect(seat(b, "상대 자리")).toContainText("250칩 지급");
        await a.reload();
        await expect(seat(a)).toContainText("골드 코인 +2개");
        await expect(seat(a)).toContainText("골드 코인 2개");
        await nextRound(a, b, 2);
        await expect(b.getByText("목표 점수 28점", { exact: true })).toBeVisible();
        await expect(action(a, "황금 카드 도움말")).toBeVisible();
        await expect(a.getByText("황금의 축복 · 골드 2배", { exact: true })).toHaveCount(0);
    } finally {
        await mobile.close();
        await desktop.close();
    }
});

test("무작위 교환은 서버가 고른 공개 카드를 강조하고 먼저 스탠드한 핸드를 다시 계산한다", async ({ browser, baseURL, request }) => {
    test.setTimeout(55_000);
    expect((await request.post("/__browser/reset?scenario=swap")).ok()).toBe(true);
    const desktop = await browser.newContext({ baseURL, viewport: { width: 1280, height: 850 } });
    const mobile = await browser.newContext({ baseURL, viewport: { width: 320, height: 740 }, hasTouch: true });
    const a = await desktop.newPage();
    const b = await mobile.newPage();
    try {
        await Promise.all([a.goto("/join"), b.goto("/join")]);
        await join(a, "PLAYER_ONE");
        await expect(a).toHaveURL(/\/lobby$/);
        await join(b, "PLAYER_TWO");
        await expect(b).toHaveURL(/\/lobby$/);
        await expect(a.getByText("접속 중 · 준비 대기", { exact: true })).toHaveCount(2);
        await Promise.all([action(a, "준비").click(), action(b, "준비").click()]);
        await action(a, "게임 시작").click();
        await bet(a, b);
        await action(a, "히트").click();
        await action(a, "스탠드").click();
        await expect(seat(a)).toContainText("BUST");
        await action(b, "히트").click();
        await b.getByRole("button", { name: /교환.*×3/ }).tap();
        await expect(b.locator("article", { has: b.getByRole("button", { name: /교환.*×3/ }) })).toContainText("RANDOM");
        await expect(b.getByRole("button", { name: /카드 선택$/ })).toHaveCount(0);
        await expect(action(b, "랜덤 능력 사용")).toBeEnabled();
        await b.evaluate(() => {
            window.abilityHighlights = [];
            new MutationObserver(() => {
                for (const attr of ["candidate", "target"]) {
                    const nodes = [...document.querySelectorAll(`[data-ability-${attr}]`)];
                    if (nodes.length) window.abilityHighlights.push([attr, nodes.length]);
                }
            }).observe(document.body, { subtree: true, childList: true, attributes: true });
        });
        await action(b, "랜덤 능력 사용").tap();
        await action(b.getByRole("dialog", { name: "Player 2 랜덤 능력 사용" }), "닫기").tap();
        await expect(seat(a)).toContainText("19점");
        await expect(seat(a)).not.toContainText("BUST");
        await expect(seat(b, "상대 자리")).toContainText("점수 비공개");
        await expect(seat(b)).toContainText("20점");
        expect(await b.evaluate(() => window.abilityHighlights)).toEqual(expect.arrayContaining([["candidate", 2], ["target", 2]]));
        await fits(b, 320, 740);
        await expect(a.locator('p[aria-live="polite"]').filter({ hasText: "스탠드가 해제됐어요" })).toBeVisible();
        await action(b, "스탠드").click();
        await action(a, "스탠드").click();
        await expect(seat(b)).toContainText("골드 코인 +1개");
    } finally {
        await desktop.close();
        await mobile.close();
    }
});

test("정밀 보정, 소거로 인한 무효화 반환, 다음 라운드 보험을 정산한다", async ({ browser, baseURL, request }) => {
    test.setTimeout(75_000);
    expect((await request.post("/__browser/reset?scenario=premium")).ok()).toBe(true);
    const desktop = await browser.newContext({ baseURL, viewport: { width: 1440, height: 900 } });
    const mobile = await browser.newContext({ baseURL, viewport: { width: 360, height: 800 }, hasTouch: true, reducedMotion: "reduce" });
    const a = await desktop.newPage();
    const b = await mobile.newPage();
    try {
        await Promise.all([a.goto("/join"), b.goto("/join")]);
        await join(a, "PLAYER_ONE");
        await expect(a).toHaveURL(/lobby$/);
        await join(b, "PLAYER_TWO");
        await expect(a.getByText("접속 중 · 준비 대기", { exact: true })).toHaveCount(2);
        await Promise.all([action(a, "준비").click(), action(b, "준비").click()]);
        await action(a, "게임 시작").click();
        await bet(a, b);
        await expect(action(a, "히트")).toBeEnabled();
        await action(b, "스페셜 능력").tap();
        await expect(action(b, "무효화")).toBeDisabled();
        await action(b, "무효화 도움말").tap();
        const help = b.getByRole("dialog", { name: "무효화 도움말" });
        await expect(help).toContainText("자신의 카드 조작 차례");
        await b.keyboard.press("Escape");
        await expect(help).toBeHidden();
        await action(a, "스페셜 능력").click();
        await action(a, "정밀 보정").click();
        await expect(action(a, "스페셜 능력 사용")).toBeDisabled();
        await action(a, "−3").click();
        await expect(a.getByText("예상 점수 17점")).toBeVisible();
        await action(a, "스페셜 능력 사용").click();
        await action(a.getByRole("dialog", { name: "Player 1 스페셜 능력 사용" }), "닫기").click();
        await expect(seat(a)).toContainText("정밀 보정 −3점");
        await action(a, "히트").click();
        await expect(seat(a)).toContainText("21점");
        await action(a, "스탠드").click();
        await action(b, "무효화").tap();
        await expect(action(b, "비공개 카드 선택 불가")).toHaveCount(2);
        await seat(b, "상대 자리").getByRole("button", { name: "4 ♠ 카드 선택" }).tap();
        await action(b, "스페셜 능력 사용").tap();
        await expect(seat(b, "상대 자리").locator('[data-safe-target="nullify"]')).toContainText("예정");
        await expect(seat(b, "상대 자리").getByRole("img", { name: "4 ♠", exact: true })).toBeVisible();
        await expect(seat(b, "상대 자리")).toContainText("점수 비공개");
        await action(b, "랜덤 능력").tap();
        await action(b, "소거 ×3").tap();
        await expect(seat(b, "상대 자리").locator("[data-erase-target]")).toHaveCount(1);
        await action(b, "랜덤 능력 사용").tap();
        await expect(seat(a).getByRole("img", { name: /4 ♠/ })).toHaveCount(0);
        await expect(b.getByRole("button", { name: "소거 ×2", exact: true })).toBeDisabled();
        for (const width of [360, 390, 430, 768, 1024, 1440]) await fits(b, width);
        await action(b, "스탠드").click();
        await action(a, "스탠드").click();
        await expect(action(a, "다음 라운드")).toBeEnabled();
        await expect(b.getByRole("status", { name: "안전 발동 결과" })).toContainText("무효화 · 미발동 · 능력 반환");
        await b.setViewportSize({ width: 360, height: 800 });
        await nextRound(a, b, 2);
        await bet(b, a);
        await action(b, "스페셜 능력").tap();
        await expect(action(b, "무효화 도움말")).toBeVisible();
        await action(b, "패배 보험").tap();
        await action(b, "스페셜 능력 사용").tap();
        await expect(seat(b)).toContainText("패배 보험 활성화");
        await b.reload();
        await expect(seat(b)).toContainText("패배 보험 활성화");
        await action(b, "스탠드").tap();
        await action(a, "스탠드").click();
        await expect(seat(b)).toContainText("보험 반환 +50칩");
        await expect(seat(b)).toContainText("순손익 −50칩");
    } finally {
        await desktop.close();
        await mobile.close();
    }
});

test("정밀 제거와 강탈은 내 예상 점수를 표시하고 강탈 결과는 정산 뒤 공개한다", async ({ browser, baseURL, request }) => {
    test.setTimeout(55_000);
    expect((await request.post("/__browser/reset?scenario=targeted")).ok()).toBe(true);
    const first = await browser.newContext({ baseURL, viewport: { width: 390, height: 850 }, reducedMotion: "reduce" });
    const second = await browser.newContext({ baseURL, reducedMotion: "reduce" });
    const a = await first.newPage();
    const b = await second.newPage();
    try {
        await Promise.all([a.goto("/join"), b.goto("/join")]);
        await join(a, "PLAYER_ONE");
        await expect(a).toHaveURL(/lobby$/);
        await join(b, "PLAYER_TWO");
        await expect(a.getByText("접속 중 · 준비 대기", { exact: true })).toHaveCount(2);
        await Promise.all([action(a, "준비").click(), action(b, "준비").click()]);
        await action(a, "게임 시작").click();
        await bet(a, b);
        await action(a, "히트").click();
        await action(a, "스페셜 능력").click();
        await action(a, "정밀 제거").click();
        await seat(a).getByRole("button", { name: "4 ♠ 카드 선택" }).click();
        await expect(a.getByText("내 예상 점수 20점", { exact: true })).toBeVisible();
        await action(a, "스페셜 능력 사용").click();
        await expect(seat(a)).toContainText("20점");
        await expect(cards(a)).toHaveCount(2);
        await action(a, "스탠드").click();
        await action(b, "스탠드").click();
        await nextRound(a, b, 2);
        await bet(b, a);
        await action(b, "히트").click();
        await action(b, "스탠드").click();
        await action(a, "스페셜 능력").click();
        await action(a, "강탈").click();
        await seat(a, "상대 자리").getByRole("button", { name: "3 ♠ 카드 선택" }).click();
        await expect(a.getByText("내 예상 점수 14점 · 강탈 발동 시")).toBeVisible();
        await action(a, "스페셜 능력 사용").click();
        await expect(seat(a, "상대 자리").locator('[data-safe-target="steal"]')).toBeVisible();
        await expect(a.getByRole("status", { name: "안전 발동 결과" })).toHaveCount(0);
        await expect(seat(a, "상대 자리")).toContainText("점수 비공개");
        await a.reload();
        await expect(seat(a, "상대 자리").locator('[data-safe-target="steal"]')).toBeVisible();
        await action(a, "스탠드").click();
        await expect(a.getByRole("status", { name: "안전 발동 결과" })).toContainText("강탈 3♠ · 발동");
        await expect(seat(a).getByRole("img", { name: "3 ♠", exact: true })).toBeVisible();
        await expect(seat(a, "상대 자리").getByRole("img", { name: "3 ♠", exact: true })).toHaveCount(0);
    } finally {
        await first.close();
        await second.close();
    }
});

test("두 브라우저에서 이전 다중 핸드를 이어서 플레이하고 그대로 전적에 표시한다", async ({ browser, baseURL, request }) => {
    test.setTimeout(50_000);
    expect((await request.post("/__browser/reset?scenario=legacy")).ok()).toBe(true);
    const mobile = await browser.newContext({ baseURL, viewport: { width: 320, height: 740 }, reducedMotion: "reduce" });
    const desktop = await browser.newContext({ baseURL, viewport: { width: 1280, height: 850 }, reducedMotion: "reduce" });
    const a = await mobile.newPage();
    const b = await desktop.newPage();
    try {
        await Promise.all([a.goto("/join"), b.goto("/join")]);
        await join(a, "PLAYER_ONE");
        await expect(a).toHaveURL(/\/lobby$/);
        await join(b, "PLAYER_TWO");
        await expect(b).toHaveURL(/\/lobby$/);
        await expect(a.getByText("접속 중 · 준비 대기", { exact: true })).toHaveCount(2);
        await Promise.all([action(a, "준비").click(), action(b, "준비").click()]);
        await action(a, "게임 시작").click();
        await bet(a, b);
        await expect(cards(a)).toHaveCount(2);
        await expect.poll(async () => (await request.post("/__browser/legacy-hands")).status()).toBe(204);
        await Promise.all([a.reload(), b.reload()]);

        const old = seat(a).getByRole("group", { name: "핸드 1", exact: true });
        await expect(old).toContainText("행동 완료");
        await expect(old).toContainText(/200\s*칩/);
        const active = seat(a).getByRole("group", { name: "핸드 2", exact: true });
        await expect(active).toHaveAttribute("aria-current", "true");
        await expect(covered(b)).toHaveCount(2);
        await expect(action(a, "더블 다운")).toHaveCount(0);
        await expect(action(a, "스플릿")).toHaveCount(0);
        await expect(action(a, "Bet · 추가 베팅")).toBeDisabled();
        await fits(a, 320, 740);
        await action(a, "히트").click();
        await expect(active).toContainText("21점");
        await verifyNetworkPrivacy(b, "PLAYER_ONE", ["3", "8", "K", "3"]);
        await action(a, "스탠드").click();
        await action(b, "스탠드").click();
        await expect(active).toContainText("200칩 지급");
        await expect(seat(a)).toContainText("골드 코인 +1개");
        await b.getByRole("link", { name: "전적", exact: true }).click();
        await expect(b.getByText(/핸드 1 · 패배 · 19점/)).toContainText("베팅 200 · 지급 0 · 순손익 -200칩");
        await expect(b.getByText(/핸드 2 · 승리 · 21점/)).toContainText("베팅 100 · 지급 200 · 순손익 100칩");
    } finally {
        await mobile.close();
        await desktop.close();
    }
});

test("두 브라우저에서 단일 핸드, 도움말, 복구 및 여러 라운드의 정산을 확인한다", async ({ browser, baseURL, request }) => {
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
        for (const label of ["더블 다운", "스플릿"]) {
            await expect(a.getByLabel(label, { exact: true })).toHaveCount(0);
            await expect(b.getByLabel(label, { exact: true })).toHaveCount(0);
        }
        await a.getByLabel("카드 덱 수").selectOption("1");
        await action(a, "설정 저장").click();
        await expect(b.getByLabel("카드 덱 수")).toHaveValue("1");
        await Promise.all([action(a, "준비").click(), action(b, "준비").click()]);
        await action(a, "게임 시작").click();
        await expect(b).toHaveURL(/\/game$/);
        await expect(step(a)).toContainText("베팅");
        await expect(a.getByText("초기 베팅 제안 차례", { exact: true })).toBeVisible();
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
        await expect(rules).not.toContainText("소프트 17");
        await expect(rules).not.toContainText(/더블 다운|스플릿/);
        await action(rules, "닫기").click();

        await startRecording(a);
        await startRecording(b);
        await bet(a, b);
        await expect(action(a, "히트")).toBeEnabled();
        for (const page of [a, b]) {
            await expect(action(page, "스플릿")).toHaveCount(0);
            await expect(action(page, "더블 다운")).toHaveCount(0);
            const controls = page.getByRole("group", { name: "플레이어 행동" });
            await expect(controls.getByRole("button")).toHaveCount(6);
            await expect(action(page, "패스")).toBeVisible();
            await expect(seat(page).getByRole("group", { name: "핸드", exact: true })).toHaveCount(1);
        }
        await expect(action(b, "히트")).toBeDisabled();
        await expect(step(a)).toContainText("플레이어 행동");
        await expect(a.getByRole("region", { name: "카드 덱" })).toBeVisible();
        await expect(a.getByRole("region", { name: "딜러", exact: true })).toHaveCount(0);
        await expect(covered(a)).toHaveCount(2);
        await expect(cards(a)).toHaveCount(2);
        await expect(seat(a)).toContainText("16점");
        await expect(seat(a, "상대 자리")).toContainText("점수 비공개");
        await expect(seat(a, "상대 자리").getByRole("img", { name: "10 ♠" })).toHaveCount(0);
        await verifyNetworkPrivacy(b, "PLAYER_ONE", []);
        const dealt = await stopRecording(a);
        const cardCounts = dealt.map((frame) => frame.cards.map((stack) => stack.length).join(""));
        const uniqueCounts = cardCounts.filter((count, index) => count !== cardCounts[index - 1]);
        expect(uniqueCounts).toEqual(["00", "10", "11", "21", "22"]);
        expect(dealt.some(({ stage }) => stage === "카드배분")).toBe(true);
        const reduced = await stopRecording(b);
        expect(reduced.some(({ stage }) => stage === "카드배분")).toBe(false);

        await action(b, "히트 도움말").click();
        const otherTurnInfo = b.getByRole("dialog", { name: "히트 도움말" });
        await expect(otherTurnInfo).toContainText(/차례/);
        await action(otherTurnInfo, "닫기").click();
        await expect(cards(b)).toHaveCount(2);

        await expect(seat(a).getByRole("group", { name: "핸드", exact: true })).toHaveAttribute("aria-current", "true");
        await expect(covered(b)).toHaveCount(2);
        await fits(a, 320, 740);
        await a.evaluate(() => window.scrollTo(0, 0));
        await expect(action(a, "히트")).toBeInViewport();
        await fits(a, 390, 740);

        await a.route("**/api/game/action", (route) => route.fulfill({
            status: 503, json: { success: false, error: { code: "TEST_UNAVAILABLE", message: "테스트 서버가 잠시 응답하지 않습니다." } }
        }), { times: 1 });
        await action(a, "히트").click();
        await expect(a.getByRole("alert")).toContainText("테스트 서버가 잠시 응답하지 않습니다.");
        await expect(cards(a)).toHaveCount(2);
        const existingCards = await seat(a).evaluateHandle((region) => Array.from(region.querySelectorAll('[role="img"]')));
        await seat(a).evaluate((region) => {
            window.enteringCards = [];
            region.addEventListener("animationstart", (event) => {
                if (event.target.matches('[role="img"]')) window.enteringCards.push(event.target.getAttribute("aria-label"));
            });
        });
        await action(a, "히트").click();
        await expect(cards(a)).toHaveCount(3);
        expect(await a.evaluate((elements) => elements.every((element) => element.isConnected), existingCards)).toBe(true);
        await existingCards.dispose();
        await expect.poll(() => a.evaluate(() => window.enteringCards)).toEqual(["5 ♠"]);
        await expect(seat(b, "상대 자리").getByRole("img", { name: "5 ♠" })).toBeVisible();
        await verifyNetworkPrivacy(b, "PLAYER_ONE", ["5"]);
        await expect(seat(a)).toContainText("PERFECT 21");
        await expect(action(a, "히트")).toBeEnabled();

        await action(a, "스탠드").click();
        await expect(action(b, "스탠드")).toBeEnabled();
        await expect(covered(b)).toHaveCount(2);
        await expect(seat(b, "상대 자리")).toContainText("스탠드");
        await expect(seat(b, "상대 자리")).not.toContainText("21점");
        await verifyNetworkPrivacy(b, "PLAYER_ONE", ["5"], true);
        await expect(action(a, "히트")).toBeDisabled();

        await startRecording(a);
        await action(b, "스탠드").click();
        await expect(step(a)).toContainText("카드 공개");
        await expect(action(a, "히트")).toBeDisabled();
        await expect(action(a, "다음 라운드")).toHaveCount(0);
        await expect(step(a)).toContainText("결과 확인");
        await expect(action(a, "다음 라운드")).toBeEnabled();
        const resultFrames = await stopRecording(a);
        const revealed = resultFrames.filter(({ stage }) => stage === "카드공개").map(({ cards }) => cards[1].filter((label) => label === "10 ♠").length);
        expect([...new Set(revealed)]).toEqual([0, 1, 2]);
        const scores = resultFrames.findIndex(({ opponent }) => opponent.includes("20점"));
        const outcome = resultFrames.findIndex(({ opponent }) => opponent.includes("패배"));
        const payout = resultFrames.findIndex(({ mine }) => mine.includes("최종 지급액 195칩"));
        const balance = resultFrames.findIndex(({ mine }) => mine.includes("보유 칩 1,095칩"));
        expect(scores).toBeGreaterThanOrEqual(0);
        expect(outcome).toBeGreaterThan(scores);
        expect(payout).toBeGreaterThan(outcome);
        expect(balance).toBeGreaterThan(payout);
        await expect(seat(a)).toContainText("승리");
        await expect(seat(a)).toContainText("골드 코인 +1개");
        await expect(seat(a)).toContainText("1,095");
        await expect(await openLog(a)).toContainText("카드를 한 장 받았어요");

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
        expect(repeated.every(({ stage, cards }) => stage === "결과확인" && cards[1].every((card) => card === "10 ♠"))).toBe(true);

        await nextRound(a, b, 2);
        await bet(b, a);
        await expect(step(a)).toContainText("카드 배분");
        await a.reload();
        await expect(step(a)).toContainText("플레이어 행동");
        await expect(cards(a)).toHaveCount(2);
        await expect(covered(a)).toHaveCount(2);
        await expect(seat(a, "상대 자리")).toContainText("점수 비공개");
        await verifyNetworkPrivacy(b, "PLAYER_ONE", [], true);
        await expect(seat(a)).toContainText("BLACKJACK");
        await expect(seat(b, "상대 자리")).not.toContainText("BLACKJACK");
        await expect(await openLog(a)).toContainText("베팅");
        await expect(a.getByRole("list", { name: "현재 라운드 활동" })).not.toContainText("카드를 한 장 받았어요");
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
        await expect(covered(a)).toHaveCount(2);
        await expect(action(b, "히트")).toBeEnabled();
        await action(b, "히트").click();
        await expect(seat(b)).toContainText("OVER 21");
        await action(b, "스탠드").click();
        await action(a, "스탠드").click();
        await expect(step(a)).toContainText("카드 공개");
        await two.setOffline(true);
        await timeshift(a, 31_000);
        expect((await heartbeat(a)).game.paused).toBe(true);
        await a.evaluate(() => window.dispatchEvent(new Event("online")));
        await expect(a.getByText(/재접속을 기다리고/).first()).toBeVisible();
        await expect(action(a, "다음 라운드")).toBeDisabled();
        await two.setOffline(false);
        await b.reload();
        await expect(step(b)).toContainText("결과 확인");
        await expect(seat(b)).toContainText("버스트");
        await expect(seat(a)).toContainText("블랙잭");
        await expect(action(a, "다음 라운드")).toBeEnabled();

        await b.getByRole("link", { name: "전적", exact: true }).click();
        await expect(b.getByRole("heading", { name: "게임 전적" })).toBeVisible();
        await expect(b.getByText(/패배 · 20점/)).toBeVisible();
        await fits(b, 1280);
        await b.goto("/game");
        await expect(step(b)).toContainText("결과 확인");

        await nextRound(a, b, 3);
        await bet(a, b);
        await expect(step(a)).toContainText("카드 배분");
        await setPageHidden(a, true);
        await expect(action(a, "히트")).toBeEnabled();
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
