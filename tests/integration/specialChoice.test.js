import { randomUUID } from "node:crypto";
import { expect, it } from "vitest";

import { SPECIAL_CHOICE } from "../../shared/abilities.js";
import { withApi } from "../fixtures/http.js";
import { memoryRepository } from "../fixtures/memory.js";

const [one, two] = ["PLAYER_ONE", "PLAYER_TWO"];
const choiceDeck = () => ["K", "7", "9", "8", "4", "4", "8", "-2", "J"].map((rank) => ({ rank, suit: "♠" })).reverse();
const dealFor = async ({ start, command }) => {
    const { a, b, started } = await start();
    const offer = await command("game/bet/propose", a.cookie, started.data, { amount: 100 });
    const active = await command("game/bet/accept", b.cookie, offer.data);
    return { a, b, active: active.data };
};

it("후보·소비를 한 CAS로 저장하고 동시 선택과 응답 유실을 견디며 확정 카드만 플레이어와 관전자에 공개한다", () => withApi(async (context) => {
    const { repository, request, command, commandBody, join } = context;
    const { a, b, active } = await dealFor(context);
    const { game } = active;
    const use = (cookie, values) => request("game/ability/use", cookie, "POST", values);
    const pick = (cookie, values) => request("game/ability/choose", cookie, "POST", values);
    const wallet = async (cookie) => (await request("shop/inventory", cookie)).data;
    const spectator = (await request("spectate/auth", null, "POST", { password: "test-room" })).cookie;
    const tv = async (cursor) => (await request(`spectate/state${cursor ? `?cursor=${cursor}` : ""}`, spectator)).data;
    expect(await use(a.cookie, commandBody(active, { gameId: game.id, specialId: SPECIAL_CHOICE }))).toMatchObject({ status: 409 });
    const bought = await request("shop/purchase", a.cookie, "POST", { productId: SPECIAL_CHOICE, quantity: 2, unitPrice: 2, requestId: randomUUID() });
    expect(bought.data.wallet).toMatchObject({ gold: 8, specialAbilities: { [SPECIAL_CHOICE]: 2 } });
    const drawn = (await command("game/action", a.cookie, active, { action: "hit" })).data;
    const before = await repository.readSnapshot();
    const body = commandBody(drawn, { gameId: game.id, specialId: SPECIAL_CHOICE });
    expect((await use(spectator, body)).status).toBe(401);
    expect((await use(a.cookie, { ...body, roundId: randomUUID() })).error.code).toBe("STALE_ROUND");
    expect((await use(b.cookie, body)).error.code).toBe("INVALID_ABILITY");
    const commit = repository.commit;
    repository.commit = async () => { throw new Error("injected failure before saving"); };
    expect((await use(a.cookie, body)).status).toBe(503);
    repository.commit = commit;
    expect(await repository.readSnapshot()).toEqual(before);

    const [opened, duplicate] = await Promise.all([use(a.cookie, body), use(a.cookie, body)]);
    expect(opened.status).toBe(200);
    expect(duplicate.data).toEqual(opened.data);
    const pending = opened.data;
    const { options } = pending.game.abilities.choice;
    expect(options.map(({ rank, previewScore }) => [rank, previewScore])).toEqual([["4", 27], ["8", 31], ["-2", 21]]);
    expect(new Set(options.map(({ id }) => id)).size).toBe(3);
    expect(pending.game.round.deckRemaining).toBe(drawn.game.round.deckRemaining - 3);
    expect(pending.game.abilities.special.used).toEqual({ [one]: SPECIAL_CHOICE });
    expect((await wallet(a.cookie)).specialAbilities[SPECIAL_CHOICE]).toBe(1);
    expect(pending.game.round.events.filter(({ type }) => type === "ABILITY_USED")).toEqual([
        expect.objectContaining({ ability: SPECIAL_CHOICE, choiceCount: 3, changes: [] })
    ]);
    expect(pending.game.round.events.at(-1)).not.toHaveProperty("options");
    for (const action of ["hit", "stand", "fold", "bet"]) {
        expect((await command("game/action", a.cookie, pending, { action, amount: 150 })).error.code).toBe("INVALID_ACTION");
    }
    expect((await use(a.cookie, commandBody(pending, { gameId: game.id, specialId: SPECIAL_CHOICE }))).error.code).toBe("INVALID_ABILITY");

    const pickBody = (cardId) => commandBody(pending, { gameId: game.id, cardId });
    expect((await pick(a.cookie, pickBody({ rank: "A" }))).status).toBe(400);
    expect((await pick(a.cookie, pickBody(randomUUID()))).error.code).toBe("INVALID_ABILITY");
    expect((await pick(b.cookie, pickBody(options[0].id))).error.code).toBe("INVALID_ABILITY");
    expect((await pick(spectator, pickBody(options[0].id))).status).toBe(401);
    expect((await pick(a.cookie, { ...pickBody(options[0].id), roundId: randomUUID() })).error.code).toBe("STALE_ROUND");
    const noCandidates = (snapshot, hidden = options) => {
        const json = JSON.stringify(snapshot);
        expect(json).not.toContain("previewScore");
        for (const { id } of hidden) expect(json).not.toContain(id);
    };
    for (const route of ["room", "game/state", "statistics", "auth/session", "achievements", "statistics/history"]) {
        const response = await request(route, b.cookie);
        noCandidates(response);
        if (response.data.game) {
            expect(response.data.game.abilities.choice).toEqual({ playerId: one, ability: SPECIAL_CHOICE });
            expect(response.data.game.round.hands[one][0]).not.toHaveProperty("score");
        }
    }
    const watching = await tv();
    expect(watching.game.round).toMatchObject({ choosing: one, choosingAbility: SPECIAL_CHOICE });
    expect(watching.recent.at(-1)).toMatchObject({ ability: SPECIAL_CHOICE, choiceCount: 3, type: "ABILITY_USED" });
    noCandidates(watching);
    expect(watching.game.round.hands[one][0]).not.toHaveProperty("score");
    expect((await command("auth/logout", a.cookie, pending)).status).toBe(200);
    const again = await join(one);
    expect(again.data.game.abilities.choice.options).toEqual(options);
    const restored = (await request("game/state", again.cookie)).data;
    expect(restored.game.abilities.choice.options).toEqual(options);
    expect((await wallet(again.cookie)).specialAbilities[SPECIAL_CHOICE]).toBe(1);
    noCandidates(await request("game/state", b.cookie));

    const selection = options.slice(0, 2).map(({ id }) => commandBody(restored, { gameId: game.id, cardId: id }));
    repository.commit = async (...args) => {
        const accepted = await commit(...args);
        if (accepted) throw new Error("injected lost response after saving");
        return false;
    };
    const results = await Promise.all(selection.map((values) => pick(again.cookie, values)));
    repository.commit = commit;
    expect(results.map(({ status }) => status).sort()).toEqual([409, 503]);
    const savedRequest = selection[results.findIndex(({ status }) => status === 503)];
    const saved = (await pick(again.cookie, savedRequest)).data;
    expect((await pick(again.cookie, savedRequest)).data).toEqual(saved);
    const kept = options.find(({ id }) => id === savedRequest.cardId);
    const discarded = options.filter(({ id }) => id !== kept.id);
    expect((await pick(again.cookie, { ...savedRequest, cardId: discarded[0].id })).error.code).toBe("REQUEST_CONFLICT");
    expect((await command("game/ability/choose", again.cookie, saved, { gameId: game.id, cardId: discarded[0].id })).error.code).toBe("INVALID_ABILITY");
    expect(saved.game.round.hands[one][0].cards).toHaveLength(4);
    expect(saved.game.round.hands[one][0].cards.at(-1)).toMatchObject({ id: kept.id, rank: kept.rank });
    expect(saved.game.round.hands[two][0].cards).toHaveLength(2);
    expect(saved.game.round.turn.id).toBe(one);
    expect(saved.game.actions).toContain("hit");
    const raw = JSON.parse(await repository.read()).game.round;
    expect(raw.discard.map(({ id }) => id)).toEqual(discarded.map(({ id }) => id));
    expect(raw.deck.map(({ rank }) => rank)).toEqual(["J"]);
    expect(raw.events.filter(({ type }) => type === "CHOICE_SELECTED")).toHaveLength(1);

    const publicGame = await request("game/state", b.cookie);
    noCandidates(publicGame, discarded);
    expect(publicGame.data.game.round.events.at(-1)).toMatchObject({ ability: SPECIAL_CHOICE, type: "CHOICE_SELECTED", card: { rank: kept.rank, id: kept.id } });
    expect(publicGame.data.game.round.events.at(-1).changes[0]).not.toHaveProperty("score");
    const consumed = await tv(watching.cursor);
    noCandidates(consumed, discarded);
    expect(consumed.events.find(({ type }) => type === "CHOICE_SELECTED")).toMatchObject({ ability: SPECIAL_CHOICE, card: { rank: kept.rank, suit: kept.suit } });
    expect(consumed.game.round.hands[one][0].cards).toHaveLength(4);
    expect(consumed.game.round.hands[two][0].cards).toHaveLength(2);
    const stood = await command("game/action", again.cookie, saved, { action: "stand" });
    expect((await command("game/action", b.cookie, stood.data, { action: "stand" })).status).toBe(200);
    const history = await request("statistics/history", b.cookie);
    noCandidates(history, discarded);
    expect(history.data.rows.find(({ playerId }) => playerId === one)).toMatchObject({ specialAbility: SPECIAL_CHOICE });
    const metrics = JSON.parse(await repository.read()).achievements.live.players[one];
    expect(metrics).toMatchObject({ "special.used.specialChoice": 1, "special.activated.specialChoice": 1, "settled.special.specialChoice": 1,
        "cards.gained": 4, "cards.hits": 1, "shop.goldSpent": 4, "shop.specialQuantity.specialChoice": 2 });
    expect(metrics).not.toHaveProperty(["ability.used.choice"]);
    expect(metrics).not.toHaveProperty(["settled.ability.choice"]);
    expect((await wallet(again.cookie)).specialAbilities[SPECIAL_CHOICE]).toBe(1);
}, { deckFactory: choiceDeck, repository: memoryRepository({ [one]: 12 }) }));

it.each(["종료", "재접속 만료"])("후보 확인 후 %s에서 베팅은 환급하고 소비한 스페셜 선택은 복구하지 않는다", (mode) => withApi(async (context) => {
    const { request, command, advance, repository } = context;
    const { a, b, active } = await dealFor(context);
    const gameId = active.game.id;
    const pending = (await command("game/ability/use", a.cookie, active, { specialId: SPECIAL_CHOICE, gameId })).data;
    expect(pending.game.abilities.choice.options).toHaveLength(3);
    if (mode === "종료") expect((await command("game/end", a.cookie, pending, { gameId })).status).toBe(200);
    else {
        await command("auth/logout", b.cookie, pending);
        advance(600_000);
        await request("room/heartbeat", a.cookie, "POST", {});
        await context.join(one);
    }
    const ended = (await request("game/state", a.cookie)).data;
    expect(ended.game).toBeNull();
    expect(ended.players.map(({ chips, gold }) => [chips, gold])).toEqual([[1200, 0], [1200, 0]]);
    const raw = JSON.parse(await repository.read());
    expect(raw.lastGame).not.toHaveProperty("choice");
    expect(raw.achievements.live.players[one]).toMatchObject({ "special.used.specialChoice": 1 });
    expect(raw.achievements.live.players[one]).not.toHaveProperty(["settled.special.specialChoice"]);
    expect((await repository.readSnapshot()).inventories[one].specialAbilities).toEqual({ [SPECIAL_CHOICE]: 0 });
    expect((await request("statistics/history", a.cookie)).data.rows).toEqual([]);
}, { deckFactory: choiceDeck, repository: memoryRepository({}, { [one]: { specialAbilities: { [SPECIAL_CHOICE]: 1 } } }) }));
