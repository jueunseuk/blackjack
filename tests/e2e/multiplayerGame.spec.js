import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";

const post = async (request, origin, path, body, status = 200) => {
    const response = await request.post(`/api/${path}`, { data: body, headers: { Origin: origin, "X-Blackjack-Request": "1" } });
    const result = await response.json();
    expect(response.status(), result.error?.message).toBe(status);
    return result.data;
};

const add = (context, origin, index) => post(context.request, origin, "auth/register", {
    login: `multi_${index}`, nickname: `참가자 ${index + 1}`, password: "browser-only fixture password", confirmation: "browser-only fixture password"
}, 201);

const startChainGame = async (contexts, origin) => {
    const [host, ...opponents] = contexts;
    const profiles = await Promise.all(contexts.map(async (context, index) => (await add(context, origin, index)).profile));
    const room = await post(host.request, origin, "rooms/create", { name: "연쇄 교환 검증", actionId: randomUUID(), maxPlayers: 8, rounds: 1,
        fixedTarget: 30, rules: { eventChance: 100 } });
    for (const context of opponents) await post(context.request, origin, "rooms/join", { code: room.code });
    for (const context of contexts) await post(context.request, origin, "rooms/ready", { roomId: room.id, actionId: randomUUID(), ready: true });
    const { data: ready } = await (await host.request.get("/api/rooms/current")).json();
    await post(host.request, origin, "rooms/start", { roomId: room.id, actionId: randomUUID(), expectedVersion: ready.version });
    return { profiles, room };
};

test("최대 8인 방에 실제 2명이 시작하면 최초 지급과 전체 재추첨에 연쇄 교환이 없다", async ({ browser, baseURL, request }) => {
    expect((await request.post("/__browser/reset?scenario=chainSwap")).ok()).toBe(true);
    const contexts = await Promise.all(Array.from({ length: 2 }, () => browser.newContext({ baseURL })));
    try {
        await startChainGame(contexts, baseURL);
        const [host, other] = await Promise.all(contexts.map((context) => context.newPage()));
        const donation = (page) => page.getByRole("button", { name: "기부", exact: true });
        const chain = (page) => page.getByRole("button", { name: "연쇄 교환", exact: true });
        for (const page of [host, other]) {
            await page.goto("/lobby");
            await expect(donation(page)).toHaveCount(3);
            await expect(chain(page)).toHaveCount(0);
        }
        const reroll = host.getByRole("button", { name: "랜덤 능력 전체 재추첨 · 50칩" });
        await reroll.click();
        await expect(reroll).toHaveCount(0);
        await expect(donation(host)).toHaveCount(3);
        await expect(chain(host)).toHaveCount(0);
        const { data: game } = await (await host.request.get("/api/games/current")).json();
        expect(game).toMatchObject({ round: { rulesVersion: 13 }, reroll: { remaining: 0 } });
        expect(game.round.order).toHaveLength(2);
    } finally {
        await Promise.all(contexts.map((context) => context.close()));
    }
});

test("연쇄 교환의 지급과 순서 선택, 황금 카드, 관전과 가이드를 로컬 브라우저에서 확인한다", async ({ browser, baseURL, request }) => {
    expect((await request.post("/__browser/reset?scenario=chainSwap")).ok()).toBe(true);
    const contexts = await Promise.all(Array.from({ length: 4 }, (_, index) =>
        browser.newContext({ baseURL, viewport: { width: index === 0 ? 390 : 1200, height: 900 } })));
    try {
        const [a, b, c, spectator] = contexts;
        const { profiles: [first, second, third], room } = await startChainGame([a, b, c], baseURL);
        const get = async (context) => (await (await context.request.get("/api/games/current")).json()).data;
        const act = async (context, action, fields = {}) => {
            const state = await get(context);
            return post(context.request, baseURL, "games/action", { action, roomId: room.id, gameId: state.id,
                roundId: state.round.id, expectedVersion: state.version, offerVersion: state.round.offerVersion, actionId: randomUUID(), ...fields });
        };
        const player = await a.newPage();
        const watch = await spectator.newPage();
        await player.goto("/lobby");
        await watch.goto("/spectate");
        await watch.getByLabel("방 코드").fill(room.code);
        await watch.getByRole("button", { name: "관전 입장" }).click();
        const golden = "황금 카드 · 3 → 6점";
        await expect(player.getByText(golden)).toBeVisible();
        await expect(watch.getByText(golden)).toBeVisible();
        const ability = player.getByRole("button", { name: "연쇄 교환", exact: true });
        await expect(ability).toHaveCount(3);
        await expect(ability.first()).toBeDisabled();
        await expect(player.getByText(/자신의 카드 조작 차례에 사용할 수 있습니다/).first()).toBeVisible();
        await act(a, "propose", { amount: 100 });
        await act(b, "accept");
        await act(c, "accept");
        for (const context of [a, b, c]) {
            await act(context, "hit");
            await act(context, "pass");
        }
        await player.reload();
        await watch.reload();
        await expect(player.getByText(golden)).toBeVisible();
        await expect(watch.getByText(golden)).toBeVisible();
        await ability.first().click();
        const targetOne = player.getByLabel("첫 번째 상대");
        const targetTwo = player.getByLabel("두 번째 상대");
        await expect(targetTwo).toBeDisabled();
        await targetOne.selectOption(second.id);
        await expect(targetTwo.getByRole("option", { name: second.name })).toHaveCount(0);
        await targetTwo.selectOption(third.id);
        const direction = `${first.name} → ${second.name} → ${third.name} → ${first.name}`;
        for (const width of [390, 1200]) {
            await player.setViewportSize({ width, height: 900 });
            await expect(player.getByText(`교환 방향 · ${direction}`)).toBeVisible();
            await expect.poll(() => player.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
        }
        await player.getByRole("button", { name: "능력 사용", exact: true }).click();
        await expect(player.getByRole("heading", { name: "연쇄 교환 결과" })).toBeVisible();
        await expect(player.getByRole("region", { name: "내 카드" }).getByRole("img", { name: "K ♠" })).toBeVisible();
        const cue = watch.getByRole("dialog", { name: /능력 사용/ });
        await expect(cue.getByText(direction, { exact: true })).toBeVisible();
        await expect(watch.getByRole("img", { name: "비공개 카드" })).toHaveCount(6);
        for (const context of [a, b, c]) await act(context, "stand");
        await player.goto("/statistics");
        await expect(player.getByText(direction, { exact: true })).toBeVisible();
        await expect(player.getByText(/황금 카드 · 3 → 6점 · 랜덤 능력 · 연쇄 교환 사용/)).toBeVisible();
        await watch.goto("/guide/normal-abilities");
        await watch.getByRole("link", { name: "연쇄 교환", exact: true }).click();
        await expect(watch.getByRole("heading", { name: "연쇄 교환", exact: true })).toBeVisible();
        await expect(watch.getByRole("img", { name: "K ♠" })).toBeVisible();
        await watch.goto("/guide/events");
        await expect(watch.getByText(/3 → 6점 · K → 20점/)).toBeVisible();
    } finally {
        await Promise.all(contexts.map((context) => context.close()));
    }
});

test("네 자리 대기실에서 방 코드로 시작하고 세션을 복구해 공동 승리를 정산한다", async ({ browser, baseURL, request }, info) => {
    expect((await request.post("/__browser/reset?scenario=members")).ok()).toBe(true);
    const contexts = await Promise.all(Array.from({ length: 4 }, (_, index) =>
        browser.newContext({ baseURL, viewport: { width: index ? 1050 : 390, height: 900 } })));
    try {
        const accounts = await Promise.all(contexts.map((context, index) => add(context, baseURL, index)));
        const a = await contexts[0].newPage();
        await a.goto("/lobby");
        await a.getByLabel("방 이름").fill("브라우저 공동 정산");
        await a.getByLabel("타겟 넘버").selectOption("21");
        await a.getByLabel("지정 라운드 수").fill("1");
        await a.getByLabel("이벤트 발생 확률").selectOption("0");
        await a.getByRole("button", { name: "방 만들기", exact: true }).click();
        await expect(a.getByRole("heading", { name: "브라우저 공동 정산" })).toBeVisible();
        let room = (await (await a.request.get("/api/rooms/current")).json()).data;
        for (const context of contexts.slice(1)) await post(context.request, baseURL, "rooms/join", { code: room.code });
        await Promise.all(contexts.map((context) => post(context.request, baseURL, "rooms/ready", { roomId: room.id, actionId: randomUUID(), ready: true })));
        await expect(a.getByRole("button", { name: "게임 시작" })).toBeEnabled();
        await a.screenshot({ path: info.outputPath("four-seat-lobby.jpg"), type: "jpeg" });
        await a.getByRole("button", { name: "게임 시작" }).click();
        await expect(a.getByRole("heading", { name: "라운드 1" })).toBeVisible();
        room = (await (await a.request.get("/api/rooms/current")).json()).data;
        const get = async (context) => (await (await context.request.get(`/api/games/current?roomId=${room.id}`)).json()).data;
        const make = (context, state, action, data = {}) => post(context.request, baseURL, "games/action", { action,
            roomId: room.id, gameId: state.id, roundId: state.round.id, expectedVersion: state.version, offerVersion: state.round.offerVersion,
            actionId: randomUUID(), ...data });
        await a.getByLabel("베팅 목표 금액").fill("100");
        await a.getByRole("button", { name: "베팅 제안" }).click();
        await expect(a.getByText(/제안 · 100칩 · 1\/4명 수락/)).toBeVisible();
        const offered = await get(contexts[0]);
        await Promise.all(contexts.slice(1).map((context) => make(context, offered, "accept")));
        await expect(a.getByRole("img", { name: "비공개 카드" })).toHaveCount(6);
        await a.reload();
        await expect(a.getByRole("region", { name: "내 카드" }).getByRole("img")).toHaveCount(2);
        const current = await get(contexts[0]);
        const turn = contexts[accounts.findIndex(({ profile }) => profile.id === current.round.turn.id)];
        const first = await get(turn);
        await make(turn, first, "ability", { abilityId: first.abilities.items[0].id, targetId: first.round.order[1] });
        const after = await get(contexts[0]);
        expect(after.round.players.filter((player) => player.cards.length === 3)).toHaveLength(1);
        for (const id of after.round.order) {
            const context = contexts[accounts.findIndex(({ profile }) => profile.id === id)];
            await make(context, await get(context), "stand");
        }
        const summary = a.getByText(/공동 승리 · 팟 400칩/);
        await expect(summary).toBeVisible();
        const cue = a.getByRole("dialog", { name: /능력 사용/ });
        if (await cue.isVisible()) await cue.getByRole("button", { name: "닫기", exact: true }).click();
        await summary.evaluate((element) => element.scrollIntoView({ block: "center", behavior: "instant" }));
        await a.screenshot({ path: info.outputPath("mobile-multiplayer-result.jpg"), type: "jpeg" });
        await a.getByRole("button", { name: "게임방", exact: true }).click();
        await a.getByRole("link", { name: "전적", exact: true }).click();
        await expect(a.getByRole("heading", { name: "게임 전적" })).toBeVisible();
        await expect(a.getByText("라운드 지정 · 지정 라운드 완료 · 4명 · 1라운드")).toBeVisible();
        await expect(a.getByText(/다인용 규칙/)).toBeVisible();
        await a.getByRole("button", { name: "전적", exact: true }).click();
        await a.getByRole("link", { name: "업적", exact: true }).click();
        await expect(a.getByRole("heading", { name: "업적" })).toBeVisible();
        await expect(a.getByRole("button", { name: "모두 받기" })).toBeEnabled();
        await a.getByRole("link", { name: "계정 설정" }).click();
        await a.getByRole("button", { name: "내 게임 전적 초기화" }).click();
        await a.getByRole("dialog", { name: "내 게임 전적 초기화" }).getByLabel("현재 비밀번호").fill("browser-only fixture password");
        await a.getByRole("button", { name: "내 전적 초기화" }).click();
        await expect(a.getByText("내 누적 통계와 전적 보기를 초기화했습니다.")).toBeVisible();
        await a.getByRole("button", { name: "메뉴", exact: true }).click();
        await a.getByRole("link", { name: "전적", exact: true }).click();
        await expect(a.getByText("완료한 다인용 게임이 없습니다.")).toBeVisible();
        await expect(a.getByText("완료한 라운드가 없습니다.")).toBeVisible();
        expect((await (await contexts[1].request.get("/api/statistics/games")).json()).data.games).toHaveLength(1);
    } finally {
        await Promise.all(contexts.map((context) => context.close()));
    }
});

test("8인 최대 정원과 1920×1080 관전에서 방 전용 세션과 최초 비공개 카드를 확인한다", async ({ browser, baseURL, request }, info) => {
    expect((await request.post("/__browser/reset?scenario=members")).ok()).toBe(true);
    const contexts = await Promise.all(Array.from({ length: 10 }, () => browser.newContext({ baseURL, viewport: { width: 1920, height: 1080 } })));
    const viewers = contexts.slice(0, 9);
    await contexts[9].addInitScript(() => {
        Object.defineProperty(navigator, "wakeLock", { configurable: true, value: { request: async () => {
            const lock = new EventTarget();
            lock.released = false;
            lock.release = async () => { lock.released = true; lock.dispatchEvent(new Event("release")); };
            return lock;
        } } });
    });
    const tv = await contexts[9].newPage();
    try {
        const first = await Promise.all(viewers.slice(0, 5).map((context, index) => add(context, baseURL, index)));
        expect((await request.post("/__browser/advance?ms=61000")).ok()).toBe(true);
        const members = [...first, ...await Promise.all(viewers.slice(5).map((context, index) => add(context, baseURL, index + 5)))];
        const host = viewers[0].request;
        const room = await post(host, baseURL, "rooms/create", { name: "여덟 자리 테이블", actionId: randomUUID(), maxPlayers: 8, rounds: 1,
            fixedTarget: 21, rules: { eventChance: 0 } });
        for (const context of viewers.slice(1, 8)) await post(context.request, baseURL, "rooms/join", { code: room.code });
        await post(viewers[8].request, baseURL, "rooms/join", { code: room.code }, 409);
        await tv.goto("/spectate");
        await tv.getByLabel("방 코드").fill(room.code);
        await tv.getByRole("button", { name: "관전 입장" }).click();
        await expect(tv.getByRole("heading", { name: "대기실" })).toBeVisible();
        await expect(tv.getByText(/참가자 8/)).toBeVisible();
        await tv.getByRole("button", { name: "관전 설정" }).click();
        const options = tv.getByRole("dialog", { name: "관전 설정" });
        await expect(options.getByText("화면 절전 방지 활성화됨")).toBeVisible();
        await options.getByRole("checkbox", { name: "실시간 진행 내역" }).uncheck();
        await options.getByRole("checkbox", { name: "화면 절전 방지" }).uncheck();
        await options.getByRole("button", { name: "닫기" }).click();
        await tv.reload();
        await tv.getByRole("button", { name: "관전 설정" }).click();
        await expect(options.getByRole("checkbox", { name: "화면 절전 방지" })).not.toBeChecked();
        await expect(options.getByRole("checkbox", { name: "실시간 진행 내역" })).not.toBeChecked();
        await options.getByRole("checkbox", { name: "실시간 진행 내역" }).check();
        await options.getByRole("button", { name: "닫기" }).click();
        for (const context of viewers.slice(0, 8)) await post(context.request, baseURL, "rooms/ready", { roomId: room.id, actionId: randomUUID(), ready: true });
        const ready = (await (await host.get("/api/rooms/current")).json()).data;
        const started = await post(host, baseURL, "rooms/start", { roomId: room.id, actionId: randomUUID(), expectedVersion: ready.version });
        const get = async (context) => (await (await context.request.get("/api/games/current")).json()).data;
        const game = await get(viewers[0]);
        const act = (context, state, action, extra = {}) => post(context.request, baseURL, "games/action", { action, roomId: room.id, gameId: started.gameId,
            roundId: game.round.id, actionId: randomUUID(), expectedVersion: state.version, offerVersion: state.round.offerVersion, ...extra });
        const offered = await act(viewers[0], game, "propose", { amount: 100 });
        await Promise.all(viewers.slice(1, 8).map((context) => act(context, offered, "accept")));
        const table = tv.getByRole("region", { name: "참가자 카드 테이블" });
        await expect(table.getByRole("img", { name: "비공개 카드" })).toHaveCount(16);
        const current = await get(viewers[0]);
        const player = viewers[members.findIndex(({ profile }) => profile.id === current.round.turn.id)];
        await act(player, await get(player), "hit");
        await expect(table.getByRole("img", { name: "2 ♠" })).toBeVisible();
        const acting = await get(player);
        const abilityUse = await act(player, acting, "ability", { abilityId: acting.abilities.items[0].id, targetId: acting.round.order[1] });
        const dialog = tv.getByRole("dialog", { name: /능력 사용/ });
        await expect(dialog.getByText(members.find(({ profile }) => profile.id === acting.round.order[1]).profile.name)).toBeVisible();
        await dialog.getByRole("button", { name: "자세히 보기" }).click();
        await expect(tv.getByRole("link", { name: "게임 가이드에서 보기" })).toBeVisible();
        await tv.keyboard.press("Escape");
        const observerResponse = await tv.request.get("/api/spectate/state");
        const observed = (await observerResponse.json()).data;
        expect(observed.game.round.players.every(({ score, natural }) => score === undefined && natural === undefined)).toBe(true);
        expect(observed.game).not.toHaveProperty("wallet");
        expect(observed.game).not.toHaveProperty("abilities");
        expect(observed.events.find(({ type }) => type === "ABILITY_USED")).toMatchObject({ targetPlayerId: /^seat-\d+$/ });
        expect(JSON.stringify(observed)).not.toContain(abilityUse.round.order[1]);
        expect((await tv.request.get(`/api/spectate/state?roomId=${randomUUID()}`)).status()).toBe(403);
        expect((await tv.request.get("/api/shop/inventory")).status()).toBe(401);
        const visible = await tv.evaluate(() => ({ height: document.documentElement.scrollHeight,
            sections: [...document.querySelector("main").children].map((element) => Math.round(element.getBoundingClientRect().height)) }));
        expect(visible, JSON.stringify(visible)).toMatchObject({ height: 1080 });
        await tv.screenshot({ path: info.outputPath("eight-seat-live-board.jpg"), type: "jpeg" });
        for (const viewport of [{ width: 768, height: 1024 }, { width: 3840, height: 2160 }]) {
            await tv.setViewportSize(viewport);
            expect(await tv.evaluate(() => document.documentElement.scrollWidth)).toBe(viewport.width);
            await expect(table.getByRole("region", { name: / 카드$/ })).toHaveCount(8);
        }
        await tv.screenshot({ path: info.outputPath("eight-seat-4k-board.jpg"), type: "jpeg" });
        const gamePage = await viewers[0].newPage();
        await gamePage.goto("/lobby");
        await expect(gamePage.getByRole("region", { name: "내 카드" })).toBeVisible();
        await expect(gamePage.getByRole("region", { name: / 카드$/ })).toHaveCount(8);
    } finally {
        await Promise.all(contexts.map((context) => context.close()));
    }
});

for (const size of [2, 3, 6]) {
    test(`${size}인 게임에서 실시간 카드 테이블과 참가자별 비공개 카드를 표시한다`, async ({ browser, baseURL, request }, info) => {
        expect((await request.post("/__browser/reset?scenario=members")).ok()).toBe(true);
        const contexts = await Promise.all(Array.from({ length: size }, () => browser.newContext({ baseURL, viewport: { width: 1170, height: 1000 } })));
        try {
            const accounts = await Promise.all(contexts.slice(0, 5).map((context, index) => add(context, baseURL, index)));
            if (size > 5) {
                expect((await request.post("/__browser/advance?ms=61000")).ok()).toBe(true);
                accounts.push(await add(contexts[5], baseURL, 5));
            }
            const [host] = contexts;
            const room = await post(host.request, baseURL, "rooms/create", { name: `${size}인 테스트`, actionId: randomUUID(), maxPlayers: size, fixedTarget: 21,
                rules: { eventChance: 0, max: size === 2 ? 1000 : 500 }, mode: "bankruptcy" });
            for (const context of contexts.slice(1)) await post(context.request, baseURL, "rooms/join", { code: room.code });
            await Promise.all(contexts.map((context) => post(context.request, baseURL, "rooms/ready", { roomId: room.id, actionId: randomUUID(), ready: true })));
            const ready = (await (await host.request.get("/api/rooms/current")).json()).data;
            const started = await post(host.request, baseURL, "rooms/start", { roomId: room.id, actionId: randomUUID(), expectedVersion: ready.version });
            const page = await host.newPage();
            await page.goto("/lobby");
            const get = async (context) => (await (await context.request.get("/api/games/current")).json()).data;
            const move = (context, state, action, extra = {}) => post(context.request, baseURL, "games/action", { action, roomId: room.id, gameId: started.gameId,
                roundId: state.round.id, actionId: randomUUID(), expectedVersion: state.version, offerVersion: state.round.offerVersion, ...extra });
            const offered = await move(host, await get(host), "propose", { amount: size === 2 ? 500 : 10 });
            await Promise.all(contexts.slice(1).map((context) => move(context, offered, "accept")));
            await expect(page.getByRole("region", { name: / 카드$/ })).toHaveCount(size);
            await expect(page.getByRole("img", { name: "비공개 카드" })).toHaveCount(2 * (size - 1));
            await page.screenshot({ path: info.outputPath(`game-${size}-players.jpg`), type: "jpeg" });
            if (size === 2) {
                let state = await get(host);
                const first = contexts[accounts.findIndex(({ profile }) => profile.id === state.round.turn.id)];
                const second = contexts.find((context) => context !== first);
                state = await move(first, state, "bet", { amount: 1000 });
                state = await move(second, state, "call");
                state = await move(first, state, "hit");
                state = await move(first, state, "stand");
                await move(second, state, "stand");
                await expect(page.getByText(/파산 모드 종료/)).toBeVisible();
                await page.screenshot({ path: info.outputPath("bankruptcy-result.jpg"), type: "jpeg" });
            }
        } finally {
            await Promise.all(contexts.map((context) => context.close()));
        }
    });
}
