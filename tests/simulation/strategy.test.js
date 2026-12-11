import { randomUUID } from "node:crypto";
import { expect, it } from "vitest";

import { abilityView, chooseCard, dealAbilities, useAbility } from "../../server/game/abilities.js";
import { act, actionsFor, deal, IDS, makeDeck, newRound } from "../../server/game/engine.js";
import { cardPoints, chooseRoundRules, handStrength, score, scoreHand } from "../../server/game/roundRules.js";
import { accrueChips } from "../../server/services/economy.js";
import { createRoom } from "../../server/services/room.js";
import { createShop } from "../../server/services/shop.js";
import { PRECISION_VALUES, SPECIAL_ABILITIES, SPECIAL_CHOICE } from "../../shared/abilities.js";
import { CHIP_ACCRUAL_INTERVAL, CHIP_RESCUE_MIN, CHIP_RESCUE_TARGET, exchangeQuote } from "../../shared/economy.js";
import { GAME_DEFAULTS, TARGET_SCORE_RANGE } from "../../shared/settings.js";
import { ABILITIES, EVENTS } from "../../shared/strategy.js";
import { memoryRepository } from "../fixtures/memory.js";

const rng = (seed) => (bound) => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return Math.floor(seed / 2 ** 32 * bound);
};
const table = (keys, build) => Object.fromEntries(keys.map((key) => [key, build()]));
const targetValues = Array.from({ length: TARGET_SCORE_RANGE.max - TARGET_SCORE_RANGE.min + 1 }, (_, index) => index + TARGET_SCORE_RANGE.min);
const dist = (counts, trials) => Object.fromEntries(Object.entries(counts).map(([key, count]) => [key, Number((count / trials * 100).toFixed(2))]));

it("시드 기반 10만 회 추첨에서 목표와 이벤트 종류의 균등 분포 및 설정 확률을 확인한다", () => {
    const results = [];
    const trials = 20_000;
    for (const eventChance of [0, 10, 30, 50, 100]) {
        const random = rng(3925 + eventChance);
        const settings = { ...GAME_DEFAULTS, eventChance };
        const inventories = dealAbilities(settings, random);
        const targets = table(targetValues, () => 0);
        const events = table(Object.keys(EVENTS), () => 0);
        let triggered = 0;
        for (let index = 0; index < trials; index++) {
            const { targetScore, event } = chooseRoundRules(settings, inventories, random);
            targets[targetScore]++;
            if (event) {
                triggered++;
                events[event.type]++;
            }
        }
        const actual = triggered / trials * 100;
        expect(Math.abs(actual - eventChance)).toBeLessThan(1.1);
        expect(Object.values(targets).every((count) => Math.abs(count / trials - 1 / targetValues.length) < .006)).toBe(true);
        if (eventChance === 100) expect(Object.values(events).every((count) => Math.abs(count / trials - 1 / 5) < .01)).toBe(true);
        results.push({ 설정: eventChance, 관측: Number(actual.toFixed(2)), ...dist(events, trials) });
    }
    console.table(results);
});

const initialPlayer = () => ({ chips: 1000, peak: 1000, rounds: 0, hands: 0, wins: 0, losses: 0, pushes: 0, blackjacks: 0, busts: 0, wagered: 0, profit: 0 });
const targetRecord = () => ({ hands: 0, cards: 0, extraDraws: 0, exact: 0, bust: 0, recovered: 0 });
const countsForAbilities = () => table(Object.keys(ABILITIES),
    () => ({ received: 0, eligible: 0, first: 0, second: 0, favorable: 0, adverse: 0, mixed: 0, unchanged: 0, maxSwing: 0 }));
const compareEffect = (before, after) => {
    if (after.every((strength, index) => strength === before[index])) return "unchanged";
    if (after[0] >= before[0] && after[1] <= before[1]) return "favorable";
    if (after[0] <= before[0] && after[1] >= before[1]) return "adverse";
    return "mixed";
};
const ifEligible = (choice, action, total, target, random) => choice && action !== "stand" &&
    (choice.type === "undo" || choice.type === "reverse" ? total > target : random(6) === 0);

const exerciseRound = (target, sample, metrics, stats, random) => {
    const settings = { ...GAME_DEFAULTS, decks: 1, negativeCards: sample % 10 !== 0 };
    const inventories = dealAbilities(settings, random);
    for (const { type } of Object.values(inventories).flat()) stats.abilities[type].received++;
    const round = newRound(1, 0, undefined, random, { settings, inventories, random: (max) => max === 21 ? target - 15 : random(max) });
    const game = { id: "simulation", settings, inventories, round };
    const state = { game, players: table(IDS, initialPlayer) };
    round.initialBet = 100;
    round.bets = table(IDS, () => 100);
    deal(state, 0, makeDeck(settings, random));
    const seen = new Set();
    let blessing;
    let actions = 0;
    while (round.phase === "PLAYER_TURN" && actions++ < 160) {
        const { id } = round.turn;
        const [hand] = round.hands[id];
        const total = score(hand.cards, target, round.event).total;
        const available = actionsFor(state, id);
        const ability = abilityView(game, id, false).items.filter(({ reason }) => !reason);
        for (const { type } of ability) {
            const key = `${id}:${type}`;
            if (!seen.has(key)) stats.abilities[type].eligible++;
            seen.add(key);
        }
        if (!round.deck.length) stats.emptyDecisions++;
        const canHit = available.includes("hit") && (total < target - 4 || (total > target && hand.cards.length <= 5 && random(3) === 0));
        const action = canHit ? "hit" : "stand";
        const candidate = ability.length ? ability[random(ability.length)] : null;
        if (ifEligible(candidate, action, total, target, random) || (candidate?.type === "goldenBlessing" && random(4) === 0)) {
            const { id: abilityId, type, cardIds, otherCardIds } = candidate;
            const otherId = IDS.find((playerId) => playerId !== id);
            const hands = [hand, round.hands[otherId][0]];
            const strength = () => hands.map((item) => handStrength(item, target, round.event));
            const points = () => hands.map((item) => scoreHand(item, target, round.event).total);
            const before = strength();
            const beforePoints = points();
            const message = useAbility(game, id, { abilityId, cardId: cardIds?.[0], otherCardId: otherCardIds?.[0] }, actions, { random });
            if (message) throw new Error(message);
            const recorded = stats.abilities[type];
            recorded[id === round.starterId ? "first" : "second"]++;
            if (type === "choice") {
                const options = round.choice.options;
                const best = options.find((card) => score([...hand.cards, card], target, round.event).total <= target) ?? options[0];
                const invalid = chooseCard(game, id, best.id, actions);
                if (invalid) throw new Error(invalid);
                metrics.extraDraws++;
            }
            if (type === "redraw" || type === "copy") metrics.extraDraws++;
            if (type === "goldenBlessing") blessing = id;
            else recorded[compareEffect(before, strength())]++;
            recorded.maxSwing = Math.max(recorded.maxSwing, ...points().map((value, index) => Math.abs(value - beforePoints[index])));
            continue;
        }
        act(state, id, action, actions);
        if (action === "hit") {
            const last = hand.cards.at(-1);
            if (total > target && last.rank.startsWith("-") && score(hand.cards, target, round.event).total <= target) metrics.recovered++;
            metrics.extraDraws++;
        }
    }
    if (round.phase !== "ROUND_RESULT") throw new Error("simulation did not settle");
    const event = stats.events[round.event?.type ?? "none"];
    event.rounds++;
    for (const hand of Object.values(round.hands).flat()) {
        const { total } = score(hand.cards, target, round.event);
        metrics.hands++;
        metrics.cards += hand.cards.length;
        metrics.exact += Number(total === target);
        metrics.bust += Number(total > target);
        stats.min = Math.min(stats.min, total);
        stats.max = Math.max(stats.max, total);
        event.change += total - score(hand.cards, target).total;
        event.hands++;
        event.bonus += hand.luckyBonus ?? 0;
        if (round.event?.type === "limitedChoice" && hand.cards.length > 5) throw new Error("hand limit exceeded");
    }
    if (!IDS.every((id) => round.hands[id].length === 1)) throw new Error("single hand per player expected");
    stats.chipChange += Object.values(state.players).reduce((sum, { chips }) => sum + chips, 0) - 2000;
    if (round.goldReward) stats.gold += round.goldReward.amount;
    if (blessing) stats.abilities.goldenBlessing[!round.goldReward ? "unchanged" : round.goldReward.playerId === blessing ? "favorable" : "adverse"]++;
};

it("한 덱의 독립 게임 4,200회에서 정산, 극단 점수, 보상과 능력 가용성을 확인한다", () => {
    const random = rng(20261205);
    const roundsPerTarget = 200;
    const stats = { abilities: countsForAbilities(), events: table([...Object.keys(EVENTS), "none"], () => ({ rounds: 0, hands: 0, change: 0, bonus: 0 })),
        min: Infinity, max: -Infinity, emptyDecisions: 0, chipChange: 0, gold: 0 };
    const targets = targetValues.map((target) => {
        const metrics = targetRecord();
        for (let sample = 0; sample < roundsPerTarget; sample++) exerciseRound(target, sample, metrics, stats, random);
        expect(metrics.hands).toBeGreaterThanOrEqual(roundsPerTarget * 2);
        return {
            목표: target, 평균핸드길이: Number((metrics.cards / metrics.hands).toFixed(2)), 추가획득수: Number((metrics.extraDraws / metrics.hands).toFixed(2)),
            목표달성률: Number((metrics.exact / metrics.hands * 100).toFixed(2)), 버스트율: Number((metrics.bust / metrics.hands * 100).toFixed(2)),
            마이너스복구: metrics.recovered
        };
    });
    expect(stats.events.luckyNumber.bonus).toBeGreaterThan(0);
    expect(Object.values(stats.abilities).every(({ received, eligible, first, second }) => received > 0 && eligible > 0 && first + second > 0)).toBe(true);
    expect(stats.gold).toBeGreaterThan(0);
    console.table(targets);
    console.table(Object.fromEntries(Object.entries(stats.events).map(([key, event]) => [key, {
        라운드: event.rounds, 핸드점수차: Number((event.change / event.hands).toFixed(2)), 라운드당보너스칩: Number((event.bonus / event.rounds).toFixed(2))
    }])));
    console.table(stats.abilities);
    console.log("NORMAL_BALANCE", JSON.stringify(stats.abilities));
    console.log(JSON.stringify({ ...stats, abilities: undefined, events: undefined,
        평균총칩증감: Number((stats.chipChange / (targetValues.length * roundsPerTarget)).toFixed(2)),
        마이너스복구합계: targets.reduce((sum, { 마이너스복구 }) => sum + 마이너스복구, 0) }));
}, 15_000);

const specialInput = (choice, hand, other, target, event) => {
    const stronger = (candidates) => candidates.map((candidate) => ({ ...candidate, value: handStrength(candidate.hand, target, event) }))
        .filter(({ value }) => value > handStrength(hand, target, event)).sort((a, b) => b.value - a.value)[0];
    const { type, cardIds, otherCardIds } = choice;
    if (type === "precision") {
        const pick = stronger(PRECISION_VALUES.map((adjustment) => ({ adjustment, hand: { ...hand, precision: adjustment } })));
        return pick && { adjustment: pick.adjustment };
    }
    if (type === "surgicalRemoval") {
        const pick = stronger(cardIds.map((cardId) => ({ cardId, hand: { ...hand, extraDrawn: true, cards: hand.cards.filter(({ id }) => id !== cardId) } })));
        return pick && { cardId: pick.cardId };
    }
    if (otherCardIds) {
        const targets = other.cards.filter(({ id }) => otherCardIds.includes(id));
        const pick = targets.sort((a, b) => cardPoints(b, event) - cardPoints(a, event))[0];
        return { otherCardId: pick.id };
    }
    return {};
};

it("여섯 스페셜 능력의 4,200회 시뮬레이션에서 발동과 반환, 보험, 보상과 칩 장부를 확인한다", () => {
    const random = rng(25803);
    const settings = { ...GAME_DEFAULTS, decks: 1 };
    const types = Object.keys(SPECIAL_ABILITIES).filter((type) => !SPECIAL_ABILITIES[type].minRules);
    const stats = table([...types, "erase"], () => ({ used: 0, applied: 0, returned: 0, sum: 0, paid: 0, first: 0, second: 0, madeTarget: 0, betterPayout: 0 }));
    let rounds = 0;
    let both = 0;
    let gold = 0;
    let rewarded = 0;
    let negativeWithPrecision = 0;
    let goldenNullified = 0;
    let dualReservations = 0;
    let maxMarginSwing = 0;
    for (const target of targetValues) {
        for (let sample = 0; sample < 200; sample++) {
            const inventories = dealAbilities(settings, random);
            const owned = Object.fromEntries(IDS.map((id, index) => [id, {
                specialAbilities: { [types[(index === 0 ? sample : Math.floor(sample / types.length)) % types.length]]: 1 }
            }]));
            const round = newRound(1, 0, undefined, random, {
                settings, inventories, specialAvailable: true, random: (bound) => bound === 21 ? target - 15 : random(bound)
            });
            const game = { id: "special-simulation", settings, inventories, round };
            const state = { game, players: table(IDS, initialPlayer) };
            round.initialBet = 100;
            round.bets = table(IDS, () => 100);
            deal(state, 0, makeDeck(settings, random));
            if (sample % 5 === 0) {
                const starter = round.starterId;
                act(state, starter, "bet", 0, 170);
                act(state, IDS.find((id) => id !== starter), "call", 0);
            }
            let results;
            let withoutSafety;
            while (round.phase === "PLAYER_TURN") {
                const { id } = round.turn;
                const otherId = IDS.find((other) => other !== id);
                const [hand] = round.hands[id];
                const [other] = round.hands[otherId];
                const total = (item) => scoreHand(item, target, round.event).total;
                while (total(hand) < target - 4 && actionsFor(state, id).includes("hit")) act(state, id, "hit", 0);
                if (id === round.starterId && (owned[id].specialAbilities.nullify || owned[id].specialAbilities.steal)) {
                    const setup = abilityView(game, id, false).items.find(({ type, reason }) => !reason && type === "forcedDraw");
                    if (setup) {
                        const failure = useAbility(game, id, { abilityId: setup.id }, 0, { random });
                        if (failure) throw new Error(failure);
                    }
                }
                const view = abilityView(game, id, false, owned[id]);
                const choice = view.special.items.find(({ reason }) => !reason);
                const input = choice && specialInput(choice, hand, other, target, round.event);
                if (input) {
                    const ownBefore = total(hand);
                    const failure = useAbility(game, id, { specialId: choice.type, ...input }, 0, { inventory: owned[id] });
                    if (failure) throw new Error(failure);
                    if (choice.type === SPECIAL_CHOICE) {
                        const invalid = chooseCard(game, id, round.choice.options[0].id, 0);
                        if (invalid) throw new Error(invalid);
                    }
                    const collected = stats[choice.type];
                    collected.used++;
                    collected[id === round.starterId ? "first" : "second"]++;
                    if (["precision", "surgicalRemoval", SPECIAL_CHOICE].includes(choice.type)) {
                        collected.applied++;
                        collected.sum += total(hand) - ownBefore;
                        collected.madeTarget += Number(total(hand) === target);
                        if (choice.type === "precision") negativeWithPrecision += Number(hand.cards.some(({ rank }) => rank.startsWith("-")));
                    }
                }
                const regular = view.items.find(({ type, reason }) => type === "erase" && !reason)
                    ?? view.items.find(({ type, reason }) => type === "goldenBlessing" && !reason && random(5) === 0);
                if (regular) {
                    const otherBefore = total(other);
                    const failure = useAbility(game, id, { abilityId: regular.id }, 0, { random });
                    if (failure) throw new Error(failure);
                    if (regular.type === "erase") {
                        stats.erase.used++;
                        stats.erase.applied++;
                        stats.erase[id === round.starterId ? "first" : "second"]++;
                        stats.erase.sum += total(other) - otherBefore;
                    }
                }
                if (other.done && round.safeEffects?.length) {
                    dualReservations += Number(round.safeEffects.length === 2);
                    const comparison = structuredClone(state);
                    delete comparison.game.round.safeEffects;
                    withoutSafety = act(comparison, id, "stand", 0);
                }
                results = act(state, id, "stand", 0);
            }
            both += IDS.filter((id) => round.specialUsed[id] && round.abilityUsed[id]).length;
            for (const { type, status, playerId, targetId, card } of round.safeResults ?? []) {
                const collected = stats[type];
                if (status === "returned") {
                    collected.returned++;
                    continue;
                }
                collected.applied++;
                const resultFor = (records, id) => records.find((record) => record.playerId === id).hands[0];
                const actual = resultFor(results, playerId);
                const baseline = resultFor(withoutSafety, playerId);
                const otherDelta = resultFor(withoutSafety, targetId).score - resultFor(results, targetId).score;
                collected.sum += cardPoints({ ...card, nullified: false }, round.event);
                collected.betterPayout += Number(actual.paid > baseline.paid);
                maxMarginSwing = Math.max(maxMarginSwing, Math.abs(actual.score - baseline.score + otherDelta));
                if (type === "nullify" && round.event?.type === "goldenCard" && card.rank === "7") goldenNullified++;
            }
            const payouts = results.reduce((sum, record) => sum + record.hands[0].paid, 0);
            const debits = results.reduce((sum, record) => sum + record.totalBet, 0);
            const balances = Object.values(state.players).reduce((sum, player) => sum + player.chips, 0);
            if (balances !== 2000 - debits + payouts) throw new Error("chip ledger mismatch");
            for (const { hands: [hand] } of results) {
                if (hand.insuranceRefund) {
                    stats.insurance.sum += hand.insuranceRefund;
                    stats.insurance.paid++;
                    stats.insurance.applied++;
                    if (!["LOSE", "BUST"].includes(hand.result) || hand.insuranceRefund !== Math.floor(hand.bet / 2)) throw new Error("insurance payout mismatch");
                }
            }
            gold += round.goldReward?.amount ?? 0;
            rewarded += Number(Boolean(round.goldReward));
            rounds++;
        }
    }
    expect(rounds).toBe(4200);
    expect(Object.values(stats).every(({ used }) => used > 100)).toBe(true);
    for (const type of ["nullify", "steal"]) {
        expect(stats[type].applied).toBeGreaterThan(0);
        expect(stats[type].returned).toBeGreaterThan(0);
        expect(stats[type].applied + stats[type].returned).toBe(stats[type].used);
    }
    expect(stats.insurance.paid).toBeGreaterThan(100);
    expect(both).toBeGreaterThan(0);
    expect(dualReservations).toBeGreaterThan(0);
    expect(negativeWithPrecision).toBeGreaterThan(0);
    expect(goldenNullified).toBeGreaterThan(0);
    const mean = (a, b) => Number((a / b).toFixed(2));
    console.log("SPECIAL_BALANCE", JSON.stringify({ rounds, both, negativeWithPrecision, goldenNullified, gold, rewarded, dualReservations, maxMarginSwing,
        goldPerRound: mean(gold, rounds), insurancePerPayout: mean(stats.insurance.sum, stats.insurance.paid),
        abilities: Object.fromEntries(Object.entries(stats).map(([type, { sum, ...record }]) => [type, {
            ...record, averagePerUse: mean(sum, record.used), averagePerActivation: mean(sum, record.applied),
            goldCost: (SPECIAL_ABILITIES[type]?.price ?? 0) * (record.used - record.returned)
        }])) }));
}, 15_000);

const simulateFold = async (bet, alwaysA) => {
    const repository = memoryRepository();
    const clock = () => 1000;
    const names = {};
    let starter = 0;
    const room = createRoom({ repository, clock, names, initialChips: alwaysA ? CHIP_RESCUE_TARGET : 100,
        randomStarter: () => starter++ % 2, randomRound: () => 6 });
    const shop = createShop({ repository, clock, names });
    const [a, b] = IDS.map((id) => ({ id, sid: randomUUID() }));
    const command = (actor, cmd, view, fields) => room.command(actor, cmd, {
        requestId: randomUUID(), expectedVersion: view.version, roundId: view.game?.round.id ?? null, ...fields
    });
    await room.join(a);
    let view = await room.join(b);
    view = await command(a, "settings", view, { settings: { ...GAME_DEFAULTS, eventChance: 0, abilities: false } });
    view = await command(a, "ready", view, { ready: true });
    view = await command(b, "ready", view, { ready: true });
    view = await command(a, "start", view);
    let rescues = 0;
    for (let index = 0; index < 20; index++) {
        const [starter, second] = view.game.round.starterId === a.id ? [a, b] : [b, a];
        view = await command(starter, "propose", view, { amount: bet });
        view = await command(second, "accept", view);
        if (alwaysA && starter.id !== a.id) view = await command(starter, "action", view, { action: "stand" });
        view = await command(alwaysA ? a : starter, "action", view, { action: "fold" });
        if (alwaysA) {
            await shop.rescue(a, { requestId: randomUUID() });
            rescues++;
        }
        if (index < 19) {
            view = await command(a, "next", view);
            view = await command(b, "next", view);
        }
    }
    const { players } = await room.read(a);
    return { chips: players.map(({ chips }) => chips), gold: players.map(({ gold }) => gold), rescues };
};

it("시간 적립·대량 교환과 20라운드 반복 폴드의 장부를 검증한다", async () => {
    const player = { chips: 1000, peak: 1000 };
    const state = { players: { [IDS[0]]: player } };
    const settle = (hours) => accrueChips(state, hours * CHIP_ACCRUAL_INTERVAL + 1000, IDS[0], (_id, slot) => [1, 5, 2, 4, 3, 3][(slot - 1) % 6]);
    settle(0);
    settle(24);
    expect(player.freeChipsReceived).toBe(72);
    const daily = player.freeChipsReceived;
    settle(30 * 24);
    expect(player.freeChipsReceived).toBe(2160);
    const bonusAt100 = exchangeQuote(100).chips - 100 * exchangeQuote(1).chips;
    expect(bonusAt100).toBe(2000);
    const alternating = await simulateFold(CHIP_RESCUE_MIN, false);
    const relieved = await simulateFold(CHIP_RESCUE_TARGET, true);
    expect(alternating).toEqual({ chips: [100, 100], gold: [10, 10], rescues: 0 });
    expect(relieved).toEqual({ chips: [10, 210], gold: [0, 20], rescues: 20 });
    console.log("ECONOMY_BALANCE", JSON.stringify({
        daily, after30Days: player.freeChipsReceived, bonusAt100, alternating, relieved,
        alternatingExchange: alternating.gold.map((quantity) => exchangeQuote(quantity).chips),
        reliefWinnerExchange: exchangeQuote(relieved.gold[1]).chips
    }));
}, 15_000);
