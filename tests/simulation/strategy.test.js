import { expect, it } from "vitest";

import { abilityView, chooseCard, dealAbilities, useAbility } from "../../server/game/abilities.js";
import { act, actionsFor, deal, IDS, makeDeck, newRound } from "../../server/game/engine.js";
import { cardPoints, chooseRoundRules, score, scoreHand } from "../../server/game/roundRules.js";
import { PRECISION_VALUES } from "../../shared/abilities.js";
import { GAME_DEFAULTS, TARGET_SCORE_RANGE } from "../../shared/settings.js";
import { ABILITIES, EVENTS } from "../../shared/strategy.js";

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
const countsForAbilities = () => table(Object.keys(ABILITIES), () => ({ received: 0, eligible: 0, used: 0 }));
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
            const message = useAbility(game, id, { abilityId, cardId: cardIds?.[0], otherCardId: otherCardIds?.[0] }, actions, { random });
            if (message) throw new Error(message);
            stats.abilities[type].used++;
            if (type === "choice") {
                const options = round.choice.options;
                const best = options.find((card) => score([...hand.cards, card], target, round.event).total <= target) ?? options[0];
                const invalid = chooseCard(game, id, best.id, actions);
                if (invalid) throw new Error(invalid);
                metrics.extraDraws++;
            }
            if (type === "redraw" || type === "copy") metrics.extraDraws++;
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
    expect(Object.values(stats.abilities).every(({ received, eligible, used }) => received > 0 && eligible > 0 && used > 0)).toBe(true);
    expect(stats.gold).toBeGreaterThan(0);
    console.table(targets);
    console.table(Object.fromEntries(Object.entries(stats.events).map(([key, event]) => [key, {
        라운드: event.rounds, 핸드점수차: Number((event.change / event.hands).toFixed(2)), 라운드당보너스칩: Number((event.bonus / event.rounds).toFixed(2))
    }])));
    console.table(stats.abilities);
    console.log(JSON.stringify({ ...stats, abilities: undefined, events: undefined,
        평균총칩증감: Number((stats.chipChange / (targetValues.length * roundsPerTarget)).toFixed(2)),
        마이너스복구합계: targets.reduce((sum, { 마이너스복구 }) => sum + 마이너스복구, 0) }));
}, 15_000);

it("새 능력의 4,200회 시뮬레이션에서 점수 변화, 보험 반환, 골드 빈도와 칩 장부를 확인한다", () => {
    const random = rng(25803);
    const settings = { ...GAME_DEFAULTS, decks: 1 };
    const stats = table(["precision", "nullify", "erase", "insurance"], () => ({ applied: 0, sum: 0, paid: 0 }));
    const types = ["precision", "nullify", "insurance"];
    let rounds = 0;
    let both = 0;
    let gold = 0;
    let rewarded = 0;
    let negativeWithPrecision = 0;
    let goldenNullified = 0;
    for (const target of targetValues) {
        for (let sample = 0; sample < 200; sample++) {
            const inventories = dealAbilities(settings, random);
            const owned = Object.fromEntries(IDS.map((id, index) => [id, {
                specialAbilities: { [types[(sample + index) % types.length]]: 1 }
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
            while (round.phase === "PLAYER_TURN") {
                const { id } = round.turn;
                const otherId = IDS.find((other) => other !== id);
                const [hand] = round.hands[id];
                const [other] = round.hands[otherId];
                const total = (item) => scoreHand(item, target, round.event).total;
                while (total(hand) < target - 4 && actionsFor(state, id).includes("hit")) act(state, id, "hit", 0);
                const view = abilityView(game, id, false, owned[id]);
                const choice = view.special.items.find(({ reason }) => !reason);
                if (choice) {
                    const ownBefore = total(hand);
                    const otherBefore = total(other);
                    const adjustment = choice.type === "precision" ? PRECISION_VALUES.map((value) => ({
                        value, total: score(hand.cards, target, round.event, value).total
                    })).filter(({ total: adjusted }) => adjusted <= target && (ownBefore > target || adjusted > ownBefore))
                        .sort((a, b) => b.total - a.total)[0]?.value : undefined;
                    if (choice.type !== "precision" || adjustment !== undefined) {
                        const card = choice.otherCardIds && other.cards.filter(({ id: cardId }) => choice.otherCardIds.includes(cardId))
                            .sort((a, b) => cardPoints(b, round.event) - cardPoints(a, round.event))[0];
                        const failure = useAbility(game, id, { specialId: choice.type, adjustment, otherCardId: card?.id }, 0, { inventory: owned[id] });
                        if (failure) throw new Error(failure);
                        stats[choice.type].applied++;
                        if (choice.type === "precision") {
                            stats.precision.sum += total(hand) - ownBefore;
                            negativeWithPrecision += Number(hand.cards.some(({ rank }) => rank.startsWith("-")));
                        }
                        if (choice.type === "nullify") {
                            stats.nullify.sum += total(other) - otherBefore;
                            goldenNullified += Number(round.event?.type === "goldenCard" && card.rank === "7");
                        }
                    }
                }
                const regular = view.items.find(({ type, reason }) => type === "erase" && !reason)
                    ?? view.items.find(({ type, reason }) => type === "goldenBlessing" && !reason && random(5) === 0);
                if (regular) {
                    const otherBefore = total(other);
                    const failure = useAbility(game, id, { abilityId: regular.id }, 0, { random });
                    if (failure) throw new Error(failure);
                    both += Number(Boolean(round.specialUsed[id]));
                    if (regular.type === "erase") {
                        stats.erase.applied++;
                        stats.erase.sum += total(other) - otherBefore;
                    }
                }
                results = act(state, id, "stand", 0);
            }
            const payouts = results.reduce((sum, record) => sum + record.hands[0].paid, 0);
            const debits = results.reduce((sum, record) => sum + record.totalBet, 0);
            const balances = Object.values(state.players).reduce((sum, player) => sum + player.chips, 0);
            if (balances !== 2000 - debits + payouts) throw new Error("chip ledger mismatch");
            for (const { hands: [hand] } of results) {
                if (hand.insuranceRefund) {
                    stats.insurance.sum += hand.insuranceRefund;
                    stats.insurance.paid++;
                    if (!["LOSE", "BUST"].includes(hand.result) || hand.insuranceRefund !== Math.floor(hand.bet / 2)) throw new Error("insurance payout mismatch");
                }
            }
            gold += round.goldReward?.amount ?? 0;
            rewarded += Number(Boolean(round.goldReward));
            rounds++;
        }
    }
    expect(rounds).toBe(4200);
    expect(Object.values(stats).every(({ applied }) => applied > 100)).toBe(true);
    expect(stats.insurance.paid).toBeGreaterThan(100);
    expect(both).toBeGreaterThan(0);
    expect(negativeWithPrecision).toBeGreaterThan(0);
    expect(goldenNullified).toBeGreaterThan(0);
    const mean = (a, b) => Number((a / b).toFixed(2));
    console.log("SPECIAL_BALANCE", JSON.stringify({ rounds, both, negativeWithPrecision, goldenNullified, gold, rewarded,
        goldPerRound: mean(gold, rounds), insurancePerPayout: mean(stats.insurance.sum, stats.insurance.paid),
        abilities: Object.fromEntries(Object.entries(stats).map(([type, { applied, sum, paid }]) => [type, { applied, paid, average: mean(sum, applied) }])) }));
}, 15_000);
