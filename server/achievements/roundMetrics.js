import { EVENTS } from "../../shared/strategy.js";
import { IDS } from "../game/betting.js";
import { SUITS } from "../game/cards.js";
import { add } from "./metrics.js";

const winning = new Set(["WIN", "BLACKJACK", "PERFECT_HAND"]);
const lost = new Set(["LOSE", "BUST"]);
const bump = (metrics, key, yes) => { if (yes) add(metrics, key); };
const max = (metrics, key, value) => { metrics[key] = Math.max(metrics[key] ?? 0, value); };

// Only decisive normal results enter a run. A gap acts as a separator.
export const appendRun = (run, kind) => {
    if (kind === "win") {
        run.recovery = Math.max(run.recovery ?? 0, run.loss ?? 0);
        run.win = (run.win ?? 0) + 1;
        run.max = Math.max(run.max ?? 0, run.win);
        run.loss = 0;
    } else {
        run.win = 0;
        run.loss = kind === "loss" ? (run.loss ?? 0) + 1 : 0;
    }
    if (!run.first) run.first = kind;
    if (!run.closed && run.first === kind) run.prefix = (run.prefix ?? 0) + 1;
    else if (!run.closed) { run.closed = true; run.next = kind; }
};

export const runTotals = (before = {}, after = {}) => ({
    win: Math.max(before.max ?? 0, after.max ?? 0, (before.win ?? 0) + (after.first === "win" ? after.prefix : 0)),
    recovery: Math.max(before.recovery ?? 0, after.recovery ?? 0, after.first === "win" ? before.loss ?? 0 :
        after.first === "loss" && after.next === "win" ? (before.loss ?? 0) + after.prefix : 0)
});

export const cardFacts = (cards) => {
    const real = cards.filter((card) => !card.copy && typeof card.rank === "string");
    const counts = new Map();
    for (const { rank } of real) counts.set(rank, (counts.get(rank) ?? 0) + 1);
    const suits = new Set(real.filter(({ rank }) => !rank.startsWith("-")).map(({ suit }) => suit));
    const allSuits = SUITS.every((suit) => suits.has(suit));
    return { size: real.length, tripleSevens: counts.get("7") >= 3, fourAces: counts.get("A") >= 4,
        royalFamily: ["J", "Q", "K"].every((rank) => counts.has(rank)), allSuits,
        allSuitTypes: allSuits && real.some(({ rank }) => rank.startsWith("-")),
        fourOfAKind: [...counts.values()].some((count) => count >= 4), trio: ["-1", "-2", "-3"].every((rank) => counts.has(rank)) };
};

export const settledFacts = (row, activity = {}) => {
    const hands = row.hands ?? [];
    const target = row.targetScore ?? 21;
    const folded = Boolean(row.foldResult) || hands.some(({ result }) => ["FOLD_WIN", "FOLD_LOSS"].includes(result));
    const scored = hands.filter(({ score }) => Number.isSafeInteger(score));
    const won = hands.filter(({ result }) => winning.has(result));
    const cards = hands.filter(({ cards }) => Array.isArray(cards)).map(({ cards }) => cardFacts(cards));
    const natural = (hand) => hand.natural === true || ["BLACKJACK", "PERFECT_HAND"].includes(hand.result);
    return { id: row.playerId, folded, target, won: won.length > 0, loss: hands.some(({ result }) => lost.has(result)),
        draw: hands.length > 0 && hands.every(({ result }) => result === "PUSH"),
        valid: scored.filter(({ score }) => score <= target).map(({ score }) => score),
        winningScores: won.filter(({ score }) => Number.isSafeInteger(score) && score <= target).map(({ score }) => score),
        exact: scored.some(({ score }) => score === target), below: scored.some(({ score }) => score === target - 1),
        natural: hands.some(natural), naturalWin: won.some(natural), zero: scored.some(({ score }) => score === 0),
        negativeScore: scored.some(({ score }) => score < 0), cards, recovered: Boolean(activity["score.recovered"]),
        ability: row.ability, special: row.specialAbility, knownAbilities: Number.isInteger(row.rulesVersion) || Object.hasOwn(row, "ability"),
        event: row.event?.type };
};

export const recordRoundMetrics = (bucket, runs, row, activity = {}, originalOnly = false) => {
    const facts = settledFacts(row, activity);
    const m = bucket.players[row.playerId];
    const { ability, special, event, target, won, folded } = facts;
    for (const [prefix, type] of [["ability", ability], ["special", special]]) {
        if (type) { add(m, `settled.${prefix}`); add(m, `settled.${prefix}.${type}`); }
    }
    for (const key of ["cards.hits", "bet.calls", "bet.raises", "bet.additionalConfirmed", "negative.gained"]) {
        let count = activity[key] ?? 0;
        if (key === "bet.additionalConfirmed" && row.additionalBet > 0) count = Math.max(count, 1);
        if (key === "negative.gained") {
            const held = (row.hands ?? []).flatMap((hand) => hand.cards ?? []).filter((card) => !card.copy && card.rank?.startsWith("-")).length;
            count = Math.max(count, held);
        }
        if (count > 0) add(m, `settled.${key}`, count);
    }
    for (const type of ["nullify", "steal"]) {
        const applied = row.safeEffects?.some((effect) => effect.type === type && effect.status === "applied");
        bump(m, `settled.activated.${type}`, applied || (type === "nullify" && !row.safeEffects?.length && special === type && row.nullifiedCard));
    }
    if (folded) return facts;
    add(m, "normal.wins", row.hands?.filter(({ result }) => winning.has(result)).length);
    add(m, "normal.losses", row.hands?.filter(({ result }) => lost.has(result)).length);
    if (won !== facts.loss) appendRun(runs[row.playerId], won ? "win" : "loss");
    if (facts.exact && target >= 15 && target <= 35) add(m, `score.exact.${target}`);
    bump(m, "score.oneBelowWins", facts.winningScores.includes(target - 1));
    bump(m, "score.naturalWins", facts.naturalWin);
    bump(m, "score.zero", facts.zero);
    bump(m, "score.negative", facts.negativeScore);
    bump(m, "cards.originalWins", won && originalOnly);
    for (const c of facts.cards) max(m, "cards.longestReal", c.size);
    for (const key of ["tripleSevens", "fourAces", "royalFamily", "allSuits", "allSuitTypes", "fourOfAKind", "trio"]) {
        bump(m, `cards.${key}`, facts.cards.some((c) => c[key]));
    }
    bump(m, "negative.recoveryWins", won && activity["v2.negativeRecovery"]);
    bump(m, "negative.perfectWins", facts.winningScores.includes(target) && activity["v2.perfectRecovery"]);
    bump(m, "ability.unusedWins", facts.knownAbilities && won && !ability && !special);
    bump(m, "ability.combinedWins", won && ability && special);
    if (won && Object.hasOwn(EVENTS, event)) add(m, `event.wins.${event}`);
    bump(m, "event.luckyPayouts", row.hands?.some((hand) => hand.luckyBonus > 0));
    bump(m, "special.insurancePayouts", row.hands?.some((hand) => hand.insuranceRefund > 0));
    return facts;
};

export const recordPairMetrics = (bucket, a, b) => {
    if (!a || !b || a.id === b.id || a.target !== b.target) return;
    const m = bucket.group;
    bump(m, "ability.bothUsed", a.ability && b.ability);
    bump(m, "special.bothUsed", a.special && b.special);
    bump(m, "ability.bothCombined", a.ability && b.ability && a.special && b.special);
    if (a.folded || b.folded) return;
    bump(m, "ability.bothUnused", a.knownAbilities && b.knownAbilities && !a.ability && !b.ability && !a.special && !b.special);
    bump(m, "score.sameValid", a.valid.some((score) => b.valid.includes(score)));
    bump(m, "score.bothExact", a.exact && b.exact);
    bump(m, "score.bothNatural", a.natural && b.natural);
    bump(m, "score.bothOneBelow", a.below && b.below);
    bump(m, "score.bothRecovered", a.recovered && b.recovered && a.valid.length && b.valid.length);
    bump(m, "result.drawRounds", a.draw && b.draw);
    bump(m, "cards.bothSeven", [a, b].every(({ cards }) => cards.some(({ size }) => size >= 7)));
    for (const [own, other] of [[a, b], [b, a]]) {
        bump(bucket.players[own.id], "score.onePointWins", other.valid.length && own.winningScores.includes(Math.max(...other.valid) + 1));
    }
};

export const newRuns = () => Object.fromEntries(IDS.map((id) => [id, {}]));
