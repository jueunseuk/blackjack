import { ABILITY_CATALOG, GOLDEN_DOMINION_RULES_VERSION, waitsForCards, SPECIAL_ABILITIES } from "../../shared/abilities.js";
import { ANIMALS, DEFAULT_CARD_STYLE, STYLE_SLOTS } from "../../shared/cosmetics.js";
import { BLACKJACK_TARGET, NEGATIVE_RANKS } from "../../shared/settings.js";
import { EVENTS } from "../../shared/strategy.js";
import { confirmedBet, IDS, opponentOf, unmatchedBet } from "../game/betting.js";
import { isRealCard, RANKS, SUITS } from "../game/cards.js";
import { scoreHand } from "../game/roundRules.js";
import { cosmeticsFor } from "../services/cosmetics.js";
import { paidChipSlots } from "../services/economy.js";

import { styleCounts, stylesOf } from "./collectionMetrics.js";
import { newRuns, recordPairMetrics, recordRoundMetrics } from "./roundMetrics.js";

export const GROUP_ID = IDS.join(":");
const byProfile = (build) => Object.fromEntries(IDS.map((id) => [id, build()]));
export const emptyMetrics = () => ({ players: byProfile(() => ({})), group: {}, streaks: {} });
const MAX_METRICS = new Set(["score.highest", "bet.maxConfirmed", "wallet.peakChips", "wallet.peakGold", "cards.longestHand", "cards.longestReal", "style.same", "style.variety", "style.filled", "style.matches", "style.bothFilled", "style.bothVariety", "table.sameStyle", "table.perfectPlayers"]);
const MIN_METRICS = new Set(["score.lowest"]);
const wins = ["WIN", "BLACKJACK", "PERFECT_HAND", "FOLD_WIN"];
const losses = ["LOSE", "BUST", "FOLD_LOSS"];
const results = [...wins, ...losses, "PUSH"];
const foldFor = ({ foldResult, hands }) => foldResult ?? hands?.find(({ result }) => result === "FOLD_WIN" || result === "FOLD_LOSS")?.result;
const ranks = new Set([...RANKS, ...NEGATIVE_RANKS]);
const safeSum = (a, b) => Math.max(-Number.MAX_SAFE_INTEGER, Math.min(Number.MAX_SAFE_INTEGER, a + b));

export const add = (metrics, key, ...values) => {
    const value = values.length ? values[0] : 1;
    if (!Number.isSafeInteger(value)) return;
    const previous = metrics[key];
    if (!Object.hasOwn(metrics, key)) metrics[key] = value;
    else if (MAX_METRICS.has(key)) metrics[key] = Math.max(previous, value);
    else if (MIN_METRICS.has(key)) metrics[key] = Math.min(previous, value);
    else metrics[key] = safeSum(previous, value);
};

export const mergeCounts = (target, source) => {
    for (const [key, value] of Object.entries(source)) add(target, key, value);
};

const emptyRun = () => ({ length: 0, first: 0, last: 0, max: 0 });
const combine = (a, b) => ({
    length: safeSum(a.length, b.length),
    first: a.first === a.length ? safeSum(a.length, b.first) : a.first,
    last: b.last === b.length ? safeSum(b.length, a.last) : b.last,
    max: Math.max(a.max, b.max, safeSum(a.last, b.first))
});
const streak = (bucket, id, outcome) => {
    const runs = bucket.streaks[id] ??= { win: emptyRun(), loss: emptyRun() };
    for (const kind of ["win", "loss"]) {
        const matched = Number(kind === outcome);
        runs[kind] = combine(runs[kind], { length: 1, first: matched, last: matched, max: matched });
    }
};

export const breakStreaks = (bucket) => IDS.forEach((id) => streak(bucket, id));
export const mergeMetrics = (target, source) => {
    mergeCounts(target.group, source.group);
    for (const id of IDS) {
        mergeCounts(target.players[id], source.players[id]);
        if (!source.streaks[id]) continue;
        const runs = target.streaks[id] ??= { win: emptyRun(), loss: emptyRun() };
        for (const kind of ["win", "loss"]) runs[kind] = combine(runs[kind], source.streaks[id][kind]);
    }
    return target;
};

const STAT_KEYS = {
    games: "play.gamesPlayed", rounds: "play.roundsCompleted", hands: "play.handsCompleted", wins: "result.wins",
    losses: "result.losses", pushes: "result.pushes", blackjacks: "score.blackjacks", perfectHands: "score.naturalTargets",
    busts: "result.busts", foldWins: "result.foldWins", foldLosses: "result.foldLosses", wagered: "bet.wagered",
    profit: "bet.net", goldEarned: "wallet.goldEarned", abilitiesUsed: "ability.used", specialAbilitiesUsed: "special.used",
    eventRounds: "event.rounds", luckyChips: "event.luckyChips"
};

const beginAchievements = (state, now, fresh) => state.achievements = {
    version: 1, cutoverAt: now, revision: 0, live: emptyMetrics(), prior: emptyMetrics(),
    backfill: {
        history: { targetGeneration: state.historyGeneration ?? 0, targetCount: state.historyCount ?? 0, generation: 0, index: 0, done: fresh },
        receipts: { cursor: "0", done: fresh }, active: fresh ? null : emptyMetrics(),
        statistics: byProfile(() => ({}))
    },
    personal: byProfile(() => ({})), cooperative: { id: GROUP_ID, members: [...IDS], progress: {} }
};

export const ensureAchievements = (state, now, fresh = false) => {
    const existing = state.achievements;
    const ledger = existing ?? beginAchievements(state, now, fresh);
    if (!ledger.v2) {
        const done = fresh && !existing;
        ledger.v2 = { version: 2, generation: 0, index: 0, targetGeneration: state.historyGeneration ?? 0,
            targetCount: state.historyCount ?? 0, historyDone: done, receipts: { cursor: "0", done },
            prior: emptyMetrics(), priorRuns: newRuns(), liveRuns: newRuns() };
        // Old live action totals are exact for completed rounds only when no cancellation contributed.
        for (const id of IDS) {
            const old = ledger.live.players[id];
            if (old["play.roundsCancelled"]) continue;
            const prior = ledger.v2.prior.players[id];
            for (const key of ["cards.hits", "bet.calls", "bet.raises", "bet.additionalConfirmed"]) {
                if (old[key]) prior[`cutover.${key}`] = old[key];
            }
            // In v1 a Call entered the shared confirmation counter. A Raise also accepted the previous offer.
            for (const member of IDS) add(prior, "cutover.bet.additionalConfirmed", ledger.live.players[member]["bet.raises"]);
            const hadCopies = IDS.some((member) => ledger.live.players[member]["ability.used.copy"] > 0);
            if (!hadCopies && old["negative.gained"]) prior["cutover.negative.gained"] = old["negative.gained"];
        }
    }
    if (!existing && !fresh) for (const id of IDS) for (const [field, metric] of Object.entries(STAT_KEYS)) {
        const value = state.players[id]?.[field];
        if (Number.isSafeInteger(value)) ledger.backfill.statistics[id][metric] = value;
    }
    return ledger;
};

const countCard = (metrics, card) => {
    if (!ranks.has(card.rank)) return;
    add(metrics, `cards.gained.${card.rank}`);
    if (card.rank.startsWith("-")) add(metrics, "negative.gained");
};

const completedHand = (metrics, hand, target, folded) => {
    add(metrics, "play.handsCompleted");
    if (results.includes(hand.result)) add(metrics, `result.hands.${hand.result}`);
    if (!folded) {
        if (wins.includes(hand.result)) add(metrics, "result.wins");
        if (losses.includes(hand.result)) add(metrics, "result.losses");
    }
    if (hand.result === "PUSH") add(metrics, "result.pushes");
    if (!folded && (hand.bust === true || hand.result === "BUST")) add(metrics, "result.busts");
    if (Number.isSafeInteger(hand.score)) {
        add(metrics, "score.highest", hand.score);
        add(metrics, "score.lowest", hand.score);
        add(metrics, `score.final.${hand.score}`);
        if (!folded && hand.score === target) add(metrics, "score.targetsReached");
    }
    if (!folded && (hand.natural === true || ["BLACKJACK", "PERFECT_HAND"].includes(hand.result))) {
        add(metrics, target === BLACKJACK_TARGET ? "score.blackjacks" : "score.naturalTargets");
    }
    if (!Array.isArray(hand.cards)) return;
    add(metrics, "cards.longestHand", hand.cards.length);
    const ranked = hand.cards.filter(({ fusionValue }) => fusionValue == null);
    const suit = new Set(ranked.map((card) => card.suit));
    const values = ranked.map((card) => card.rank).filter((rank) => ranks.has(rank));
    if (values.length !== ranked.length || values.length < 2) return;
    if (new Set(values).size < values.length) add(metrics, "cards.handsWithPair");
    if (suit.size === 1 && SUITS.includes([...suit][0])) add(metrics, "cards.handsWithOneSuit");
    for (const rank of new Set(values)) add(metrics, `cards.finalHandsWith.${rank}`);
    if (values.length === 2) add(metrics, `cards.twoCardRanks.${values.sort().join(":")}`);
    if (values.some((rank) => rank.startsWith("-"))) add(metrics, "negative.finalHands");
};

export const recordResult = (bucket, row, { legacy = false } = {}) => {
    const { playerId: id, hands = [], initialBet, event, balance, targetScore = BLACKJACK_TARGET } = row;
    const foldResult = foldFor(row);
    if (!IDS.includes(id)) return;
    const metrics = bucket.players[id];
    add(metrics, "play.roundsCompleted");
    add(metrics, foldResult ? "play.foldRounds" : "play.normalRounds");
    const won = hands.some((hand) => wins.includes(hand.result));
    const lost = hands.some((hand) => losses.includes(hand.result));
    if (foldResult === "FOLD_WIN" || foldResult === "FOLD_LOSS") {
        add(metrics, foldResult === "FOLD_WIN" ? "result.wins" : "result.losses");
        add(metrics, foldResult === "FOLD_WIN" ? "result.foldWins" : "result.foldLosses");
    }
    streak(bucket, id, won === lost ? null : won ? "win" : "loss");
    if (initialBet > 0) {
        add(metrics, "bet.initialConfirmed");
        add(metrics, "bet.initialChips", initialBet);
    }
    const totalBet = row.totalBet ?? (hands.length && hands.every((hand) => Number.isSafeInteger(hand.bet))
        ? hands.reduce((sum, hand) => safeSum(sum, hand.bet), 0) : undefined);
    add(metrics, "bet.wagered", totalBet);
    add(metrics, "bet.maxConfirmed", totalBet);
    if (hands.length && hands.every((hand) => Number.isSafeInteger(hand.paid))) {
        const paid = hands.reduce((sum, hand) => safeSum(sum, hand.paid), 0);
        add(metrics, "bet.paid", paid);
        if (Number.isSafeInteger(totalBet)) add(metrics, "bet.net", paid - totalBet);
    }
    if (row.additionalBet > 0) {
        add(metrics, "bet.roundsWithAdditional");
        add(metrics, "bet.additionalChips", row.additionalBet);
    }
    if (Object.hasOwn(EVENTS, event?.type)) {
        add(metrics, "event.rounds");
        add(metrics, `event.rounds.${event.type}`);
    }
    add(metrics, "wallet.goldEarned", row.goldEarned);
    add(metrics, "wallet.peakChips", balance);
    for (const hand of hands) {
        completedHand(metrics, hand, targetScore, Boolean(foldResult));
        if (hand.luckyBonus > 0) add(metrics, "event.luckyChips", hand.luckyBonus);
    }
    if (legacy) {
        if (Object.hasOwn(ABILITY_CATALOG, row.ability)) useCount(metrics, "ability", row.ability);
        if (Object.hasOwn(SPECIAL_ABILITIES, row.specialAbility)) {
            useCount(metrics, "special", row.specialAbility);
            if (!row.safeEffects?.length && ["precision", "surgicalRemoval"].includes(row.specialAbility)) activation(metrics, "special", row.specialAbility);
            if (!row.safeEffects?.length && row.nullifiedCard) activation(metrics, "special", "nullify");
        }
    }
    if (row.specialAbility === "insurance" && hands.some((hand) => hand.insuranceRefund > 0)) {
        activation(metrics, "special", "insurance");
        for (const hand of hands) if (hand.insuranceRefund > 0) add(metrics, "special.insuranceChips", hand.insuranceRefund);
    }
    const roundWideGold = row.rulesVersion >= GOLDEN_DOMINION_RULES_VERSION;
    if (row.ability === "goldenBlessing" && [2, 6].includes(roundWideGold ? row.goldRewardMultiplier : row.goldEarned)) activation(metrics, "ability", row.ability);
    if (row.specialAbility === "goldenGrace" && (roundWideGold ? [3, 6].includes(row.goldRewardMultiplier) : row.goldEarned > 0)) {
        activation(metrics, "special", row.specialAbility);
    }
    for (const effect of row.safeEffects ?? []) {
        if (!["nullify", "steal"].includes(effect.type)) continue;
        if (effect.status === "applied") {
            activation(metrics, "special", effect.type);
            add(metrics, "special.cardsChanged");
            if (effect.type === "steal" && effect.card?.rank) {
                add(metrics, "cards.gained");
                countCard(metrics, effect.card);
            }
        } else if (["returned", "skipped"].includes(effect.status)) {
            add(metrics, `special.${effect.status}.${effect.type}`);
        }
    }
};

export const recordGroupRound = (bucket, row) => {
    add(bucket.group, "play.roundsCompleted");
    add(bucket.group, foldFor(row) ? "play.foldRounds" : "play.normalRounds");
    if (row.initialBet > 0) add(bucket.group, "bet.initialConfirmed");
    if (row.additionalBet > 0) add(bucket.group, "bet.roundsWithAdditional");
    if (Object.hasOwn(EVENTS, row.event?.type)) {
        add(bucket.group, "event.rounds");
        add(bucket.group, `event.rounds.${row.event.type}`);
    }
};

const useCount = (metrics, category, type) => {
    add(metrics, `${category}.used`);
    add(metrics, `${category}.used.${type}`);
};
const activation = (metrics, category, type) => {
    add(metrics, `${category}.activated`);
    add(metrics, `${category}.activated.${type}`);
};

const snapshotHand = (hand, round, target) => ({
    score: scoreHand(hand, target, round.event).total,
    precision: hand.precision,
    cards: Object.fromEntries(hand.cards.map((card) => [card.id, JSON.stringify(card)]))
});

export const beforeRoundAction = (round, target, captureCards) => {
    const hands = captureCards ? Object.fromEntries(IDS.map((id) =>
        [id, (round.hands[id] ?? []).map((hand) => snapshotHand(hand, round, target))])) : null;
    return { sequence: round.events?.at(-1)?.sequence ?? 0, hands };
};

const scoreTransition = (metrics, from, to, target, negative) => {
    if (!Number.isSafeInteger(from) || !Number.isSafeInteger(to)) return;
    if (from <= target && to > target) add(metrics, "score.exceeded");
    if (from > target && to <= target) {
        add(metrics, "score.recovered");
        if (negative) add(metrics, "negative.recovered");
    }
};

const changeInScore = (metrics, category, delta) => {
    if (delta) {
        add(metrics, `${category}.scoreDelta`, delta);
        add(metrics, `${category}.scoreChange.${delta > 0 ? "up" : "down"}`, Math.abs(delta));
    }
};

const negativeRecovery = (metrics, before, after, target, eligible) => {
    if (eligible && before > target && after <= target) {
        add(metrics, "v2.negativeRecovery");
        if (after === target) add(metrics, "v2.perfectRecovery");
    }
};

const recordChanges = (publicCounts, hiddenCounts, event, checkpoint, target, category, rule) => {
    const source = hiddenCounts[event.playerId];
    for (const { playerId, handIndex, cards, score } of event.changes ?? []) {
        const before = checkpoint.hands?.[playerId]?.[handIndex];
        if (!before) continue;
        const remaining = new Set(cards.map((card) => card.id));
        let changed = Object.keys(before.cards).filter((key) => !remaining.has(key)).length;
        const gained = cards.filter(({ id }) => !Object.hasOwn(before.cards, id));
        if (changed || gained.length) add(hiddenCounts[playerId], "v2.compositionChanged");
        const negative = gained.filter((card) => isRealCard(card) && card.rank.startsWith("-"));
        if (negative.length) {
            add(hiddenCounts[playerId], "v2.negativeGained", negative.length);
            const without = cards.filter((card) => !negative.includes(card));
            negativeRecovery(hiddenCounts[playerId], before.score, score, target,
                scoreHand({ cards: without, precision: checkpoint.hands[playerId][handIndex].precision }, target, rule).total > target);
        }
        changed += cards.filter((card) => before.cards[card.id] !== JSON.stringify(card)).length;
        if (changed) add(source, `${category}.cardsChanged`, changed);
        changeInScore(source, category, score - before.score);
        scoreTransition(hiddenCounts[playerId], before.score, score, target, gained.some(({ rank }) => rank?.startsWith("-")));
        for (const card of gained) {
            if (card.fusionValue != null) continue;
            add(publicCounts[playerId], "cards.gained");
            countCard(card.initial ? hiddenCounts[playerId] : publicCounts[playerId], card);
        }
    }
};

const BET_EVENTS = {
    INITIAL_BET_OFFERED: "bet.initialOffers", INITIAL_BET_CANCELLED: "bet.initialWithdrawals",
    WAGER_OFFERED: "bet.additionalOffers", WAGER_RAISED: "bet.raises", WAGER_CALLED: "bet.calls",
    WAGER_REFUNDED: "bet.unmatchedRefunds", ROUND_FOLDED: "bet.folds"
};

export const collectRoundEvents = (round, checkpoint, target) => {
    const events = (round.events ?? []).filter(({ sequence, playerId }) => sequence > checkpoint.sequence && IDS.includes(playerId));
    if (!events.length) return;
    const { publicCounts, hiddenCounts } = round.achievementFacts ??= { publicCounts: byProfile(() => ({})), hiddenCounts: byProfile(() => ({})) };
    for (const event of events) {
        const { type, playerId: id, card, handIndex, ability, amount, score, pending } = event;
        const visible = publicCounts[id];
        const hidden = hiddenCounts[id];
        if (Object.hasOwn(BET_EVENTS, type)) add(visible, BET_EVENTS[type]);
        if (type === "WAGER_OFFERED" || type === "WAGER_RAISED") add(visible, "bet.additionalRequestedChips", amount);
        if (type === "WAGER_REFUNDED") add(visible, "bet.unmatchedRefundChips", amount);
        if (type === "WAGER_CALLED") for (const key of IDS) add(publicCounts[key], "bet.additionalConfirmed");
        if (type === "BET_DEBIT") {
            add(visible, "bet.initialAccepted");
            add(visible, "bet.initialDebited", amount);
        }
        if (type === "HIT_GUARDED" || type === "FAIL_SAFE_RESOLVED") {
            activation(visible, "special", "failSafe");
            if (type === "HIT_GUARDED") {
                add(visible, "cards.hits");
                add(visible, "special.discarded.failSafe");
            }
        }
        if (type === "DECK_REORDERED") activation(visible, "special", "reorder");
        if (type === "CARD_DEALT" || type === "CARD_DRAWN") {
            add(visible, "cards.gained");
            if (!card.copy && card.rank.startsWith("-")) add(hidden, "v2.negativeGained");
            countCard(card.initial ? hidden : visible, card);
            if (type === "CARD_DRAWN") {
                add(visible, "cards.hits");
                negativeRecovery(hidden, checkpoint.hands?.[id]?.[handIndex]?.score, score, target, !card.copy && card.rank.startsWith("-"));
                scoreTransition(hidden, checkpoint.hands?.[id]?.[handIndex]?.score, score, target, card.rank.startsWith("-"));
            }
        }
        if (type === "ABILITY_USED" || type === "CHOICE_SELECTED") {
            const category = Object.hasOwn(SPECIAL_ABILITIES, ability) ? "special" : "ability";
            if (type === "CHOICE_SELECTED") activation(visible, category, ability);
            else {
                useCount(visible, category, ability);
                if (pending) add(visible, `special.reserved.${ability}`);
                if (event.blockedCard) activation(publicCounts[opponentOf(id)], "special", "shield");
                if (!pending && !event.blockedCard && !waitsForCards(ability) && !["insurance", "goldenBlessing", "goldenGrace", "shield"].includes(ability)) {
                    activation(visible, category, ability);
                }
                if (event.removedCount) add(visible, `${category}.discarded.${ability}`, event.removedCount);
                if (ability === "fusion") add(visible, "special.created.fusion");
            }
            recordChanges(publicCounts, hiddenCounts, event, checkpoint, target, category, round.event);
        }
    }
};

const mergeRoundActivity = (bucket, round, revealed) => {
    const facts = round.achievementFacts;
    if (!facts) return;
    for (const id of IDS) {
        mergeCounts(bucket.players[id], facts.publicCounts[id]);
        if (revealed) mergeCounts(bucket.players[id], facts.hiddenCounts[id]);
    }
    delete round.achievementFacts;
};

export const recordSettlement = (state, rows) => {
    const { live } = state.achievements;
    const { round } = state.game;
    const activity = Object.fromEntries(IDS.map((id) => {
        const counts = { ...round.achievementFacts?.publicCounts[id] };
        for (const [key, value] of Object.entries(round.achievementFacts?.hiddenCounts[id] ?? {})) add(counts, key, value);
        return [id, counts];
    }));
    const target = rows[0].targetScore ?? BLACKJACK_TARGET;
    for (const effect of round.safeResults ?? []) for (const { playerId, before, after } of effect.scores ?? []) {
        const counts = activity[playerId];
        const received = effect.type === "steal" && playerId === effect.playerId;
        const negative = received && !effect.card.copy && effect.card.rank.startsWith("-");
        if (negative) add(counts, "v2.negativeGained");
        if (effect.type === "steal") add(counts, "v2.compositionChanged");
        scoreTransition(counts, before, after, target, negative);
        negativeRecovery(counts, before, after, target, negative);
    }
    const summaries = rows.map((row) => {
        const counts = activity[row.playerId];
        for (const member of IDS) add(counts, "bet.additionalConfirmed", round.achievementFacts?.publicCounts[member]["bet.raises"]);
        counts["negative.gained"] = counts["v2.negativeGained"] ?? 0;
        const hands = round.hands[row.playerId];
        const originalOnly = round.trackOriginalCards && hands.length === 1 && hands[0].cards.length === 2 &&
            hands[0].cards.every((card) => card.initial) && !hands[0].extraDrawn && !counts["v2.compositionChanged"];
        return recordRoundMetrics(live, state.achievements.v2.liveRuns, row, counts, originalOnly);
    });
    recordPairMetrics(live, ...summaries);
    mergeRoundActivity(live, round, true);
    recordGroupRound(live, rows[0]);
    if (round.number === 1) add(live.group, "play.gamesPlayed");
    for (const effect of round.safeResults ?? []) for (const { playerId, before, after } of effect.scores ?? []) {
        changeInScore(live.players[effect.playerId], "special", after - before);
        scoreTransition(live.players[playerId], before, after, rows[0].targetScore, effect.type === "steal" && effect.card.rank.startsWith("-"));
    }
    for (const row of rows) {
        recordResult(live, row);
        for (const effect of row.safeEffects ?? []) if (effect.blocked) activation(live.players[effect.targetId], "special", "shield");
        if (round.number === 1) add(live.players[row.playerId], "play.gamesPlayed");
    }
    state.achievements.revision++;
};

export const recordRoundStart = (state, gameStarted, target) => {
    const ledger = state.achievements;
    state.game.round.trackOriginalCards = true;
    const event = state.game.round.event?.type;
    for (const metrics of [ledger.live.group, ...Object.values(ledger.live.players)]) {
        if (gameStarted) add(metrics, "play.gamesStarted");
        add(metrics, "play.roundsStarted");
        add(metrics, `score.targets.${target}`);
        if (Object.hasOwn(EVENTS, event)) add(metrics, `event.generated.${event}`);
    }
    ledger.revision++;
};

export const recordGameEnd = (state, now) => {
    const { round } = state.game;
    const ledger = ensureAchievements(state, now);
    const finished = round.phase === "ROUND_RESULT";
    const outcome = finished ? "play.gamesCompleted" : "play.gamesCancelled";
    add(ledger.live.group, outcome);
    for (const id of IDS) {
        const metrics = ledger.live.players[id];
        add(metrics, outcome);
        if (finished) continue;
        add(metrics, "play.roundsCancelled");
        if (["PLAYER_TURN", "WAGER_TURN"].includes(round.phase)) {
            add(metrics, "bet.cancelledConfirmedRefundChips", confirmedBet(round, id));
            const unmatched = round.phase === "WAGER_TURN" ? unmatchedBet(round, id) : 0;
            if (unmatched > 0) {
                add(metrics, "bet.unmatchedRefunds");
                add(metrics, "bet.unmatchedRefundChips", unmatched);
            }
        }
    }
    if (!finished) {
        add(ledger.live.group, "play.roundsCancelled");
        for (const { playerId, type } of round.safeEffects ?? []) add(ledger.live.players[playerId], `special.skipped.${type}`);
        mergeRoundActivity(ledger.live, round, false);
    }
    ledger.revision++;
};

export const recordShopV2 = (metrics, receipt) => {
    const { kind = "purchase", styles, total, gold } = receipt;
    if (kind === "animal" || kind === "purchase") add(metrics, "shop.productGold", total);
    if (kind === "equip" && styles) mergeCounts(metrics, styleCounts(stylesOf(styles)));
    if (Number.isSafeInteger(gold)) {
        const spent = kind === "exchange" ? receipt.quantity : ["animal", "purchase"].includes(kind) ? total : 0;
        add(metrics, "wallet.peakGold", gold);
        add(metrics, "wallet.peakGold", gold + spent);
    }
};

export const recordShopReceipt = (metrics, receipt) => {
    const { kind = "purchase", productId, quantity, total, chips, balance, styles } = receipt;
    if (kind === "purchase" && Object.hasOwn(SPECIAL_ABILITIES, productId)) {
        add(metrics, "shop.specialPurchases");
        add(metrics, "shop.specialQuantity", quantity);
        add(metrics, `shop.specialQuantity.${productId}`, quantity);
        add(metrics, "shop.goldSpent", total);
    } else if (kind === "animal" && Object.hasOwn(ANIMALS, productId)) {
        add(metrics, "shop.animalPurchases");
        add(metrics, `shop.animalPurchased.${productId}`);
        add(metrics, "shop.goldSpent", total);
    } else if (kind === "equip" && styles) {
        add(metrics, "shop.styleSaves");
        for (const slot of STYLE_SLOTS) {
            if (Object.hasOwn(ANIMALS, styles[slot])) add(metrics, `shop.styleSaved.${slot}.${styles[slot]}`);
        }
    } else if (kind === "exchange") {
        add(metrics, "shop.exchanges");
        add(metrics, "shop.goldSpent", quantity);
        add(metrics, "shop.exchangeChips", chips);
    } else if (kind === "rescue") {
        add(metrics, "shop.rescues");
        add(metrics, "shop.rescueChips", chips);
    }
    if (["exchange", "rescue"].includes(kind)) add(metrics, "wallet.peakChips", balance);
};

export const recordWallet = (state, gold) => {
    for (const id of IDS) {
        const metrics = state.achievements.live.players[id];
        add(metrics, "wallet.peakChips", state.players[id].chips);
        add(metrics, "wallet.peakGold", gold[id]);
    }
};

export const addCurrentMetrics = (metrics, player, gold, inventory) => {
    const { ownedAnimals, equippedCardStyles } = cosmeticsFor(inventory);
    const tracked = {
        "wallet.chips": player.chips, "wallet.gold": gold, "wallet.freeChips": player.freeChipsReceived ?? 0,
        "wallet.freePeriods": paidChipSlots(player),
        "wallet.animalsOwned": ownedAnimals.length, "wallet.animalsEquipped": Object.values(equippedCardStyles).filter((style) => style !== DEFAULT_CARD_STYLE).length
    };
    const special = Object.entries(inventory?.specialAbilities ?? {}).filter(([, quantity]) => quantity > 0);
    tracked["wallet.specialTypes"] = special.length;
    for (const [type, quantity] of special) if (Object.hasOwn(SPECIAL_ABILITIES, type)) tracked[`wallet.specialOwned.${type}`] = quantity;
    for (const id of ownedAnimals) tracked[`wallet.animalOwned.${id}`] = 1;
    for (const [slot, style] of Object.entries(equippedCardStyles)) tracked[`wallet.equipped.${slot}.${style}`] = 1;
    return { ...metrics, ...tracked };
};
