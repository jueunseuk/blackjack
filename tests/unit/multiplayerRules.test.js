import { randomUUID } from "node:crypto";
import { expect, test } from "vitest";

import { GAME_DEFAULTS } from "../../shared/settings.js";
import { CHAIN_SWAP, NORMAL_ABILITIES, SPECIAL_ABILITIES } from "../../shared/abilities.js";
import { abilityView, chooseCard, drawAbilities, eligibleAbilityPool, useAbility } from "../../server/game/abilities.js";
import { actionsForRound, canWager, play } from "../../server/multiplayer/actions.js";
import { observeMemberAchievements, observeTable, oldTableProgress } from "../../server/multiplayer/achievements.js";
import { createMultiplayerGame, createRound } from "../../server/multiplayer/round.js";
import { settlementFor } from "../../server/multiplayer/settlement.js";
import { gameView } from "../../server/multiplayer/games.js";
import { resolveSafeEffects } from "../../server/game/specialEffects.js";

const members = "ABCDEFGH".split("");
test("최대 라운드 골드 보상을 정수 범위에 지급할 수 있는 경우만 베팅한다", () => {
    expect(canWager({ chips: 100, gold: Number.MAX_SAFE_INTEGER - 5 }, 0, 10, 500)).toBe(false);
    expect(canWager({ chips: 100, gold: Number.MAX_SAFE_INTEGER - 6 }, 0, 10, 500)).toBe(true);
});

test("히트한 뒤 최초 두 장만 남긴 승리는 최초 카드만 사용한 업적에서 제외한다", () => {
    const ledgers = { A: {}, B: {} };
    const wallets = { A: { chips: 100, gold: 1 }, B: { chips: 0, gold: 0 } };
    const cards = ["10", "9"].map((rank) => ({ rank, suit: "♠", initial: true }));
    const rows = ["A", "B"].map((playerId) => ({ playerId, rulesVersion: 12, totalBet: 10, initialBet: 10,
        goldEarned: Number(playerId === "A"), hands: [{ cards, extraDrawn: true, score: 19, result: playerId === "A" ? "WIN" : "LOSE" }] }));
    observeTable(ledgers, rows, {}, wallets, { A: {}, B: {} }, 1000);
    expect(ledgers.A.metrics["cards.originalWins"] ?? 0).toBe(0);
});

test("이전과 신규 라운드의 동시 달성 최고 인원을 합산하지 않고 미기록 능력을 사용 안 함으로 추정하지 않는다", () => {
    const key = "table.perfectPlayers";
    const ledger = { baseline: { [key]: 2 }, metrics: { [key]: 3 } };
    const items = observeMemberAchievements(ledger, { gold: 0, chips: 100 }, {}, "A", 1000);
    expect(items.find(({ id }) => id === "PERSONAL_TABLE_PERFECT_3").status).toBe("COMPLETED");
    expect(items.find(({ id }) => id === "PERSONAL_TABLE_PERFECT_4").value).toBe(3);
    const rows = ["A", "B"].map((id) => ({ playerId: id, gameId: "old", roundId: "round", hands: [{ result: "PUSH", score: 19 }] }));
    expect(oldTableProgress(rows, "A")["table.sameUnused"]).toBeUndefined();
});
const start = (size, { target = 21, cards, stake = 100 } = {}) => {
    const ids = members.slice(0, size);
    const room = { id: randomUUID(), members: Object.fromEntries(ids.map((id) => [id, { name: id }])),
        settings: { rules: { ...GAME_DEFAULTS, abilities: false, eventChance: 0 }, fixedTarget: target } };
    const inventories = Object.fromEntries(ids.map((id) => [id, { specialAbilities: {} }]));
    const game = createMultiplayerGame(room, inventories, 1000, (bound) => bound - 1);
    const wallets = Object.fromEntries(ids.map((id) => [id, { chips: 1000, gold: 0 }]));
    const seq = cards ?? Array.from({ length: size * 2 }, () => "8").concat(["2", "3", "-1", "8"]);
    const deck = () => seq.map((rank) => ({ id: randomUUID(), rank, suit: "♠" })).reverse();
    let now = 1000;
    const act = (id, action, fields = {}) => play(game, wallets, id, action, { offerVersion: game.round.offerVersion, ...fields }, ++now, deck);
    act(ids[0], "propose", { amount: stake });
    for (const id of ids.slice(1)) act(id, "accept");
    return { game, round: game.round, wallets, act, ids };
};

test.each([2, 3, 4, 5, 6, 7, 8])("%i인 공동 덱, 패스 한도, 카드 턴 및 정산의 칩 정합성", (size) => {
    const { game, round, wallets, act, ids } = start(size);
    expect(round.order).toEqual(ids);
    expect(round.order.map((id) => round.hands[id][0].cards.map((card) => card.initial).join(","))).toEqual(Array(size).fill("true,true"));
    expect(new Set([...Object.values(round.hands).flatMap(([hand]) => hand.cards), ...round.deck].map((card) => card.id)).size).toBe(size * 2 + round.deck.length);
    for (const id of ids) act(id, "pass");
    expect(round.passStreak).toBe(size);
    expect(round.turn.id).toBe(ids[0]);
    expect(actionsForRound(round, ids[0])).not.toContain("pass");
    expect(() => act(ids[0], "pass")).toThrow();
    act(ids[0], "hit");
    expect(round.passStreak).toBe(0);
    expect(round.turn.id).toBe(ids[0]);
    for (const id of ids) act(id, "stand");
    expect(round.settlement).toMatchObject({ winners: [ids[0]], pot: size * 100, fee: (size - 1) * 5 });
    expect(Object.values(wallets).reduce((sum, wallet) => sum + wallet.chips, 0)).toBe(size * 1000 - round.settlement.fee);
    expect(game.completedRounds).toBe(1);
});

test("스탠드는 해당 손패 변화만 해제하고 부담하지 않은 추가분을 Fold에서 차감하지 않는다", () => {
    const { game, round, wallets, act } = start(4);
    act("A", "stand");
    act("B", "stand");
    game.settings.rules.abilities = true;
    game.inventories.C.push({ type: "forcedDraw", id: "ability" });
    expect(useAbility(game, "C", { abilityId: "ability", targetId: "A" }, 2000)).toBeNull();
    expect(round.players.A.stood).toBe(false);
    expect(round.players.B.stood).toBe(true);
    expect(round.turn.id).toBe("C");
    act("C", "bet", { amount: 150 });
    act("A", "call");
    act("B", "fold");
    expect(wallets.A.chips).toBe(900);
    act("D", "call");
    expect(round.turn.id).toBe("C");
    expect(round.players.B).toMatchObject({ folded: true, bet: 100 });
    expect(Object.values(round.players).map(({ bet }) => bet)).toEqual([150, 100, 150, 150]);
    expect(settlementFor(game).pot).toBe(550);
});

test("공동 Natural이 패자 팟을 나누고 전체 수수료를 한 번 계산한다", () => {
    const { round, act } = start(4, { cards: ["A", "A", "A", "8", "K", "Q", "J", "9"] });
    round.goldenBlessing = true;
    round.goldenDominion = true;
    for (const id of round.order) act(id, "stand");
    const result = round.settlement;
    expect(result).toMatchObject({ winners: ["A", "B", "C"], winningProfit: 149, fee: 7, multiplier: 6, pot: 400 });
    expect(result.rows.slice(0, 3).map(({ baseProfit, naturalBonus, fee, gold }) => [baseProfit, naturalBonus, fee, gold]))
        .toEqual([[34, 17, 3, 6], [33, 16, 2, 6], [33, 16, 2, 6]]);
});

test("전체 Bust에는 Fold 확정분을 분배하고 골드와 수수료를 적용하지 않는다", () => {
    const { round, act } = start(3, { cards: ["K", "K", "K", "9", "9", "9", "7", "7"] });
    act("A", "hit");
    act("A", "stand");
    act("B", "hit");
    act("B", "stand");
    act("C", "fold");
    expect(round.settlement).toMatchObject({ winners: [], pushes: ["A", "B"], fee: 0, pot: 300 });
    expect(round.settlement.rows.map(({ paid, gold }) => [paid, gold])).toEqual([[150, 0], [150, 0], [0, 0]]);
});

test("모든 참가자 동점은 무승부이고 한 명만 남은 경우 기존 확정 팟으로 폴드 승리한다", () => {
    const drawn = start(3);
    for (const id of drawn.ids) drawn.act(id, "stand");
    expect(drawn.round.settlement.rows.map(({ result, paid }) => [result, paid])).toEqual(Array(3).fill(["PUSH", 100]));
    const folded = start(3);
    folded.act("A", "bet", { amount: 150 });
    folded.act("B", "fold");
    folded.act("C", "fold");
    expect(folded.round.settlement).toMatchObject({ winners: ["A"], pot: 300, fee: 10 });
    expect(folded.round.settlement.rows[0]).toMatchObject({ result: "FOLD_WIN", paid: 290, gold: 1 });
});

test("여러 상대 중 지정한 실제 공개 카드만 공격하고 접힌 손패와 다른 방 카드를 거부한다", () => {
    const { game, round } = start(4);
    const hand = (id) => round.hands[id][0];
    game.settings.rules.abilities = true;
    game.inventories.A = [{ id: "erase-a", type: "erase" }];
    game.inventories.C = [{ id: "erase-c", type: "erase" }];
    const card = { id: randomUUID(), rank: "2", suit: "♠", shielded: true };
    hand("B").cards.push(card);
    round.players.B.stood = true;
    hand("B").done = true;
    round.players.D.folded = true;
    expect(useAbility(game, "A", { abilityId: "erase-a", targetId: "D" }, 2000)).toMatch(/상대/);
    expect(useAbility(game, "A", { abilityId: "erase-a", targetId: "외부" }, 2000)).toMatch(/상대/);
    expect(useAbility(game, "A", { abilityId: "erase-a", targetId: "B", cardId: randomUUID() }, 2000)).toMatch(/무작위/);
    expect(game.inventories.A).toHaveLength(1);
    const unaffected = structuredClone(hand("C"));
    expect(useAbility(game, "A", { abilityId: "erase-a", targetId: "B" }, 2000, { random: () => 0 })).toBeNull();
    expect(hand("B").cards.at(-1)).toEqual(card);
    expect(round.players.B.stood).toBe(true);
    expect(hand("C")).toEqual(unaffected);
    round.turn.id = "C";
    expect(useAbility(game, "C", { abilityId: "erase-c", targetId: "B" }, 2001, { random: () => 0 })).toBeNull();
    expect(round.players.B.stood).toBe(true);
});

test("같은 카드에 예약한 두 강탈을 순서대로 처리하고 상대 손패의 비공개 후보를 숨긴다", () => {
    const { game, round } = start(4, { cards: ["6", "8", "6", "7", "6", "7", "6", "7", "2", "3", "4", "5"] });
    const card = { id: randomUUID(), rank: "3", suit: "♠" };
    round.hands.B[0].cards.push(card);
    const inventory = () => ({ specialAbilities: { steal: 1, specialChoice: 1 } });
    for (const id of ["A", "C"]) {
        round.turn.id = id;
        expect(useAbility(game, id, { specialId: "steal", targetId: "B", otherCardId: card.id }, 2000, { inventory: inventory() })).toBeNull();
    }
    resolveSafeEffects(round, 21, false);
    expect(round.safeResults.map(({ status }) => status)).toEqual(["applied", "returned"]);
    expect(round.hands.A[0].cards).toContainEqual(card);
    expect(round.hands.C[0].cards).not.toContainEqual(card);
    round.turn.id = "D";
    const owned = inventory();
    expect(useAbility(game, "D", { specialId: "specialChoice" }, 3000, { inventory: owned })).toBeNull();
    const candidates = gameView(game, "D", 3000, owned).abilities.choice.options;
    expect(candidates).toHaveLength(3);
    expect(gameView(game, "A", 3000, inventory()).abilities.choice.options).toBeUndefined();
    expect(gameView(game, null, 3000)).not.toHaveProperty("abilities");
});

const registry = [...Object.values(NORMAL_ABILITIES), ...Object.values(SPECIAL_ABILITIES)].filter(({ id }) => id !== CHAIN_SWAP);
test.each(registry.map(({ id, category }, index) => [id, category, [2, 3, 4, 8][index % 4]]))
("%s 능력을 %s 분류와 %i인 좌석에서 한 번만 사용한다", (type, category, size) => {
    const { game, round } = start(size);
    game.settings.rules.abilities = true;
    const publicCards = (id) => ["2", "3"].map((rank) => ({ id: `${id}-${rank}`, rank, suit: "♠" }));
    for (const id of round.order) round.hands[id][0].cards.push(...publicCards(id));
    const targetId = round.order.at(-1);
    const inventory = { specialAbilities: { [type]: 1 } };
    const normal = category === "ability";
    game.inventories.A = normal ? [{ id: "item", type }] : [];
    const abilities = abilityView(game, "A", false, inventory);
    const [item] = normal ? abilities.items : abilities.special.items;
    const target = item.targets?.find(({ id }) => id === targetId);
    const body = { ...(normal ? { abilityId: item.id } : { specialId: type }), ...(target && { targetId }),
        ...(target?.otherCardIds && { otherCardId: target.otherCardIds[0] }),
        ...(type === "fusion" ? { cardIds: item.cardIds.slice(0, 2) } : item.cardIds && { cardId: item.cardIds[0] }),
        ...(type === "precision" && { adjustment: 1 }) };
    const options = { inventory, random: () => 0 };
    const otherHands = Object.fromEntries(round.order.filter((id) => id !== "A" && id !== targetId).map((id) => [id, structuredClone(round.hands[id])]));
    expect(item.reason).toBeUndefined();
    expect(useAbility(game, "A", body, 2000, options)).toBeNull();
    expect(round.events.find(({ type: key }) => key === "ABILITY_USED")).toMatchObject({ ability: type, ...(target && { targetPlayerId: targetId }) });
    expect(normal ? game.inventories.A.length : inventory.specialAbilities[type]).toBe(0);
    expect(useAbility(game, "A", body, 2001, options)).toBeTruthy();
    for (const [id, hand] of Object.entries(otherHands)) expect(round.hands[id]).toEqual(hand);
    if (round.choice) {
        const own = abilityView(game, "A", false, inventory).choice;
        expect(own.options).toHaveLength(3);
        expect(abilityView(game, targetId, false).choice.options).toBeUndefined();
        expect(actionsForRound(round, "A")).toEqual([]);
        const ids = own.options.map(({ id }) => id).reverse();
        expect(chooseCard(game, "A", type === "reorder" ? undefined : ids[0], 2002, type === "reorder" ? ids : undefined)).toBeNull();
        expect(round.choice).toBeNull();
    }
});

test.each([2, 3, 4, 5, 6, 7, 8])("최대 8인 방에서 실제 %i인 기준으로 지급 목록을 만들고 중복 추첨을 유지한다", (size) => {
    const seats = members.slice(0, size);
    const basePool = eligibleAbilityPool({ rulesVersion: 12, playerCount: 8 });
    const pool = eligibleAbilityPool({ rulesVersion: 13, playerCount: size });
    expect(pool).toEqual(size === 2 ? basePool : [...basePool, CHAIN_SWAP]);
    expect(drawAbilities(pool.length, (bound) => {
        expect(bound).toBe(pool.length);
        return bound - 1;
    }, { rulesVersion: 13, playerCount: size }).map(({ type }) => type)).toEqual(Array(pool.length).fill(pool.at(-1)));
    const inventories = Object.fromEntries(seats.map((id) => [id, {}]));
    const room = { id: "room", members: Object.fromEntries(seats.map((id) => [id, { name: id }])),
        settings: { maxPlayers: 8, rules: { ...GAME_DEFAULTS, eventChance: 0 } } };
    const game = createMultiplayerGame(room, inventories, 1000, (bound) => bound - 1);
    expect(Object.values(game.inventories).flatMap((items) => items.map(({ type }) => type)))
        .toEqual(Array(size * GAME_DEFAULTS.abilityCount).fill(pool.at(-1)));
});

test("저장된 규칙 12 게임은 다음 라운드에도 황금 카드 7을 유지한다", () => {
    const { game, ids } = start(2);
    delete game.rulesVersion;
    game.round.rulesVersion = 12;
    game.settings.rules.eventChance = 100;
    const random = (bound) => bound === 4 ? 1 : 0;
    expect(createRound(game, ids, { A: {}, B: {} }, 2000, random)).toMatchObject({ rulesVersion: 12, event: { type: "goldenCard" } });
    expect(createRound(game, ids, { A: {}, B: {} }, 2000, random).event).not.toHaveProperty("goldenRank");
});

const setupChain = () => {
    const { game, round } = start(4);
    game.settings.rules.abilities = true;
    game.inventories.A = [{ id: "chain", type: CHAIN_SWAP }];
    const cards = Object.fromEntries(["8", "3", "K", "2"].map((rank, index) => [members[index], { id: `public-${rank}`, rank, suit: "♠" }]));
    for (const [id, card] of Object.entries(cards)) round.hands[id][0].cards.push(card);
    const action = (targetPlayerIds, extra = {}) => useAbility(game, "A", { abilityId: "chain", targetPlayerIds, ...extra }, 2000, { random: () => 0 });
    return { game, round, cards, action };
};

test("선택 순서대로 세 손패를 순환 교환하고 점수와 스탠드를 기존 규칙으로 갱신한다", () => {
    const { game, round, cards, action } = setupChain();
    for (const id of ["B", "C", "D"]) {
        round.players[id].stood = true;
        round.hands[id][0].done = true;
    }
    const initial = round.order.map((id) => round.hands[id][0].cards.slice(0, 2));
    expect(action(["B", "C"])).toBeNull();
    expect(round.order.map((id) => round.hands[id][0].cards.slice(0, 2))).toEqual(initial);
    expect(round.order.map((id) => round.hands[id][0].cards.at(-1))).toEqual([cards.C, cards.A, cards.B, cards.D]);
    expect(round.order.map((id) => round.players[id].stood)).toEqual([false, false, false, true]);
    expect(round.chainSwaps[0].moves.map(({ fromId, toId }) => [fromId, toId])).toEqual([["A", "B"], ["B", "C"], ["C", "A"]]);
    expect(round.events.find(({ ability }) => ability === CHAIN_SWAP).changes.map(({ score, bust }) => [score, bust]))
        .toEqual([[26, false], [24, false], [19, false]]);
    expect(game.inventories.A).toEqual([]);
});

test("세 핸드에서 무작위 인덱스를 각각 적용하며 CAS 재시도에는 같은 카드를 사용한다", () => {
    const { game, round } = setupChain();
    for (const id of ["A", "B", "C"]) round.hands[id][0].cards.push({ id: `${id}:second`, rank: "5", suit: "♥" });
    const body = { abilityId: "chain", targetPlayerIds: ["C", "B"] };
    let selected;
    let draws = 0;
    const prepare = (build) => selected ??= build();
    const random = (bound) => { expect(bound).toBe(2); return [1, 0, 1][draws++]; };
    const copy = structuredClone(game);
    expect(useAbility(copy, "A", body, 2000, { prepare, random })).toBeNull();
    expect(useAbility(game, "A", body, 2000, { prepare, random })).toBeNull();
    expect(draws).toBe(3);
    expect(round.chainSwaps[0].moves.map(({ fromId, toId, card }) => [fromId, toId, card.id]))
        .toEqual([["A", "C", "A:second"], ["C", "B", "public-K"], ["B", "A", "B:second"]]);
    expect(round.chainSwaps).toEqual(copy.round.chainSwaps);
});

test("잘못된 대상, 비공개·복제·융합 카드, 이탈과 기권을 거부하면서 보유 능력을 유지한다", () => {
    const { game, round, cards, action } = setupChain();
    expect(action(["B", "B"])).toMatch(/서로 다른/);
    expect(action(["A", "C"])).toMatch(/서로 다른/);
    expect(action(["B", "missing"])).toMatch(/서로 다른/);
    expect(action(["B", "C"], { cardId: round.hands.B[0].cards[0].id })).toMatch(/무작위/);
    round.hands.B[0].cards[2] = { ...cards.B, copy: true };
    round.hands.B[0].cards.push({ id: "fusion", fusionValue: 3 });
    expect(action(["B", "C"])).toMatch(/공개 카드/);
    round.players.C.folded = true;
    round.players.D.folded = true;
    expect(abilityView(game, "A").items[0].reason).toMatch(/상대 두 명/);
    expect(action(["B", "C"])).toMatch(/활동 중/);
    expect(game.inventories.A).toHaveLength(1);
    round.hands.B[0].cards = [...round.hands.B[0].cards.slice(0, 2), cards.B];
    round.players.C.folded = false;
    expect(abilityView(game, "A").items[0].reason).toBeUndefined();
    expect(action(["B", "C"])).toBeNull();
});

test.each(["B", "C"])("상대 %s의 보호막은 전체 교환을 막고 기존 보호막·능력 소비 정책을 따른다", (id) => {
    const { game, round, cards, action } = setupChain();
    cards[id].shielded = true;
    const before = structuredClone(round.hands);
    const passStreak = round.passStreak = 1;
    expect(action(["B", "C"])).toBeNull();
    expect(round.hands).toEqual(before);
    expect(round.chainSwaps[0]).toMatchObject({ moves: [], blockedPlayerId: id });
    expect(round.passStreak).toBe(passStreak);
    expect(game.inventories.A).toEqual([]);
});

test("퍼펙트 핸드 개인 업적은 실제 동시 달성자에게만 해당 인원과 그 이하 단계를 연다", () => {
    const progressFor = (target, naturals) => {
        const ledgers = Object.fromEntries(members.map((player) => [player, {}]));
        const wallets = Object.fromEntries(members.map((player) => [player, { chips: 100, gold: 0 }]));
        const inventories = Object.fromEntries(members.map((player) => [player, { specialAbilities: {} }]));
        const rows = members.map((playerId, index) => ({ playerId, targetScore: target, rulesVersion: 12, totalBet: 10, initialBet: 10,
            hands: [{ score: target, result: index >= naturals ? "FOLD_LOSS" : "PUSH", natural: true }] }));
        observeTable(ledgers, rows, undefined, wallets, inventories, 1000);
        return Object.fromEntries(members.map((id) => [id, Object.keys(ledgers[id].progress).filter((key) => key.startsWith("PERSONAL_TABLE_PERFECT_"))]));
    };
    for (let size = 2; size <= 8; size++) {
        const result = progressFor(25, size);
        const expected = Array.from({ length: size - 1 }, (_, index) => `PERSONAL_TABLE_PERFECT_${index + 2}`);
        for (const id of members.slice(0, size)) expect(result[id]).toEqual(expected);
        for (const id of members.slice(size)) expect(result[id]).toEqual([]);
    }
    expect(Object.values(progressFor(21, 8)).every((ids) => !ids.length)).toBe(true);
});
