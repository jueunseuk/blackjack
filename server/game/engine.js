import { randomInt, randomUUID } from "node:crypto";

import { GOLDEN_DOMINION_RULES_VERSION, PASS_LIMIT, TURN_RULES_VERSION } from "../../shared/abilities.js";
import { CHIP_SINK_RULES_VERSION, settlementFee } from "../../shared/economy.js";
import { ABILITY_COUNT_RANGE, BLACKJACK_TARGET, EVENT_PROBABILITIES, GAME_DEFAULTS as DEFAULTS, NEGATIVE_CARD_RANGE, NEGATIVE_RANKS } from "../../shared/settings.js";
import { goldMultiplier } from "../../shared/strategy.js";
import { bettingLimits, confirmedBet, handStake, IDS, isAmount, matchedCommonBet, opponentOf, placeCommonBet, refundOpenOffer, unmatchedBet } from "./betting.js";
import { clearShield, drawCard, makeDeck, newCard } from "./cards.js";
import { publicCard, publicSafeEffects, recordEvent } from "./events.js";
import { legacyCommonBetClosed, legacyTurn, usesLegacyHands } from "./legacyHands.js";
import { BUST_STRENGTH, chooseRoundRules, handNatural, handStrength, hasCardRoom, luckyBonus, NATURAL_STRENGTH, natural, roundTarget, RULES_VERSION, score, scoreHand, STRATEGY_RULES_VERSION } from "./roundRules.js";
import { resolveSafeEffects, specialRefund } from "./specialEffects.js";

export { DEFAULTS, IDS, isAmount, makeDeck, natural, NEGATIVE_RANKS, RULES_VERSION, score };
export { SUITS, RANKS } from "./cards.js";
export const LEGACY_RULES_VERSION = 1;
export const COMMON_BET_RULES_VERSION = 3;
export const FIXED_TARGET_RULES_VERSION = 4;
export const isSupportedAction = (action) => ["hit", "pass", "stand", "bet", "call", "raise", "fold"].includes(action);
const inRange = (value, { min, max }) => Number.isInteger(value) && value >= min && value <= max;
const validNegativeCounts = (counts) => !!counts && typeof counts === "object" && Object.keys(counts).length === NEGATIVE_RANKS.length &&
    NEGATIVE_RANKS.every((rank) => Object.hasOwn(counts, rank) && inRange(counts[rank], NEGATIVE_CARD_RANGE));
export const validSettings = (settings) => settings && [1, 2, 4, 6, 8].includes(settings.decks) &&
    isAmount(settings.min, 10, 100) && isAmount(settings.max, 100, 1000) && settings.min <= settings.max &&
    !Object.hasOwn(settings, "targetScore") && validNegativeCounts(settings.negativeCardCounts) &&
    Number.isInteger(settings.eventChance) && Object.hasOwn(EVENT_PROBABILITIES, settings.eventChance) &&
    inRange(settings.abilityCount, ABILITY_COUNT_RANGE) &&
    ["3:2", "6:5"].includes(settings.payout) && ["negativeCards", "abilities"].every((key) => typeof settings[key] === "boolean");
export const normalizeSettings = (settings) => {
    const normalized = Object.fromEntries(Object.entries(DEFAULTS).map(([key, value]) => [key, settings[key] ?? value]));
    return { ...normalized, negativeCardCounts: { ...DEFAULTS.negativeCardCounts, ...normalized.negativeCardCounts } };
};

const isWin = (result) => ["WIN", "BLACKJACK", "PERFECT_HAND", "FOLD_WIN"].includes(result);

const outcome = (strength, opponentBest, allBust, naturalResult) => {
    if (allBust) return "PUSH";
    if (strength === BUST_STRENGTH) return "BUST";
    if (strength === opponentBest) return "PUSH";
    if (strength < opponentBest) return "LOSE";
    return strength === NATURAL_STRENGTH ? naturalResult : "WIN";
};

export const payout = (result, bet, rule) => {
    const special = rule === "3:2" ? 25 : 22;
    return bet * ({ WIN: 20, BLACKJACK: special, PERFECT_HAND: special, PUSH: 10 }[result] ?? 0) / 10;
};

export const newRound = (number, now, previousRound, randomStarter = randomInt, { settings = DEFAULTS, inventories, random, specialAvailable = false } = {}) => {
    const rulesVersion = previousRound?.rulesVersion ?? RULES_VERSION;
    const starterId = previousRound && rulesVersion < TURN_RULES_VERSION ? opponentOf(previousRound.starterId) : IDS[randomStarter(IDS.length)];
    const round = {
        id: randomUUID(), number, rulesVersion, starterId, phase: "BETTING", turn: null, offer: null,
        initialBet: null, bets: {}, hands: {}, agreed: {}, createdAt: now
    };
    if (rulesVersion >= STRATEGY_RULES_VERSION) Object.assign(round, chooseRoundRules(settings, inventories, random, specialAvailable), {
        abilityUsed: {}, specialUsed: {}, discard: [], choice: null, goldenBlessing: false
    });
    if (rulesVersion >= TURN_RULES_VERSION) round.passStreak = 0;
    if (rulesVersion >= GOLDEN_DOMINION_RULES_VERSION) round.goldenDominion = false;
    recordEvent(round, "ROUND_STARTED", now);
    return round;
};

export const publicHands = (round, ownerId, actorId, targetScore = round.targetScore ?? BLACKJACK_TARGET) => {
    const settled = round.phase === "ROUND_RESULT";
    const visible = ownerId === actorId || settled;
    const { event } = round;
    return (round.hands[ownerId] ?? []).map((hand) => {
        const { cards, done } = hand;
        const view = { cards: cards.map((card) => publicCard(card, visible, event)), bet: handStake(round, hand), done };
        if (usesLegacyHands(round) && hand.split !== undefined) view.split = hand.split;
        if (visible) {
            const { total, soft } = scoreHand(hand, targetScore, event);
            Object.assign(view, { score: total, soft, natural: handNatural(hand, targetScore, event), bust: hand.bust ?? false });
            if (hand.precision) view.precision = hand.precision;
        }
        if (settled) {
            Object.assign(view, { result: hand.result, paid: hand.paid });
            if (hand.luckyBonus) view.luckyBonus = hand.luckyBonus;
            if (hand.insuranceRefund) view.insuranceRefund = hand.insuranceRefund;
            if (hand.settlement) view.settlement = hand.settlement;
        }
        return view;
    });
};

const settle = (state, now, foldedBy = null) => {
    const { game, players } = state;
    const { round, settings } = game;
    const { decks, negativeCards, negativeCardCounts } = settings;
    const { event } = round;
    const targetScore = roundTarget(game);
    const naturalResult = targetScore === BLACKJACK_TARGET ? "BLACKJACK" : "PERFECT_HAND";
    resolveSafeEffects(round, targetScore, Boolean(foldedBy));
    delete round.failSafe;
    const strengths = foldedBy ? [] : IDS.map((id) => round.hands[id].map((hand) => handStrength(hand, targetScore, event)));
    const best = strengths.map((values) => usesLegacyHands(round) ? Math.max(...values) : values[0]);
    const allBust = best.every((strength) => strength === BUST_STRENGTH);
    const forfeited = foldedBy ? confirmedBet(round, foldedBy) : 0;
    round.phase = "ROUND_RESULT";
    round.settledAt = now;
    round.turn = null;
    round.offer = null;
    round.foldedBy = foldedBy;
    delete round.deck;
    for (const id of IDS) {
        round.hands[id].forEach((hand, handIndex) => {
            if (round.rulesVersion >= TURN_RULES_VERSION) hand.cards = hand.cards.map(clearShield);
            for (const card of hand.cards) {
                if (card.initial) recordEvent(round, "CARD_REVEALED", now, { playerId: id, handIndex, card });
            }
        });
    }
    for (const [index, id] of IDS.entries()) {
        const player = players[id];
        player.rounds++;
        player.lastPlayedAt = now;
        if (event) player.eventRounds = (player.eventRounds ?? 0) + 1;
        const foldResult = foldedBy ? foldedBy === id ? "FOLD_LOSS" : "FOLD_WIN" : null;
        for (const [handIndex, hand] of round.hands[id].entries()) {
            const bet = handStake(round, hand);
            hand.done = true;
            if (foldResult) {
                hand.result = foldResult;
                hand.paid = id === foldedBy ? 0 : bet + (handIndex === 0 ? forfeited : 0);
            } else {
                const strength = strengths[index][handIndex];
                hand.result = outcome(strength, best[1 - index], allBust, naturalResult);
                const won = isWin(hand.result);
                const bonus = won ? luckyBonus(hand.cards, bet, event) : 0;
                if (bonus) {
                    hand.luckyBonus = bonus;
                    player.luckyChips = (player.luckyChips ?? 0) + bonus;
                }
                const refund = specialRefund(round.specialUsed?.[id], hand.result, bet);
                if (refund) hand.insuranceRefund = refund;
                hand.paid = payout(hand.result, bet, settings.payout) + bonus + refund;
                player.wins += Number(won);
                player.losses += Number(["LOSE", "BUST"].includes(hand.result));
                player.pushes += Number(hand.result === "PUSH");
                if (strength === NATURAL_STRENGTH) {
                    if (naturalResult === "BLACKJACK") player.blackjacks++;
                    else player.perfectHands = (player.perfectHands ?? 0) + 1;
                }
                player.busts += Number(strength === BUST_STRENGTH);
            }
            if (round.rulesVersion >= CHIP_SINK_RULES_VERSION) {
                const returnsBet = isWin(hand.result) || hand.result === "PUSH";
                const returnedPrincipal = returnsBet ? bet : 0;
                const grossPayout = hand.paid;
                const winningProfit = isWin(hand.result) ? grossPayout - returnedPrincipal - (hand.insuranceRefund ?? 0) : 0;
                const fee = settlementFee(winningProfit);
                hand.settlement = { returnedPrincipal, winningProfit, grossPayout, fee };
                hand.paid = grossPayout - fee;
            }
            player.chips += hand.paid;
            player.hands++;
            player.wagered += bet;
            player.profit += hand.paid - bet;
        }
        if (foldResult === "FOLD_WIN") {
            player.wins++;
            player.foldWins = (player.foldWins ?? 0) + 1;
        } else if (foldResult === "FOLD_LOSS") {
            player.losses++;
            player.foldLosses = (player.foldLosses ?? 0) + 1;
        }
        player.peak = Math.max(player.peak, player.chips - (player.chipAdjustment ?? 0));
    }
    const winner = IDS.find((id) => round.hands[id].some((hand) => isWin(hand.result)));
    if (round.rulesVersion >= STRATEGY_RULES_VERSION && winner) {
        const amount = goldMultiplier(round, winner);
        round.goldReward = { playerId: winner, amount };
        players[winner].goldEarned = (players[winner].goldEarned ?? 0) + amount;
    }
    recordEvent(round, "ROUND_SETTLED", now);
    return IDS.map((id) => {
        const goldEarned = round.goldReward?.playerId === id ? round.goldReward.amount : 0;
        return {
            playerId: id, gameId: game.id, roundId: round.id, rulesVersion: round.rulesVersion, time: now,
            hands: publicHands(round, id, id, targetScore), balance: players[id].chips, targetScore, decks, negativeCards, negativeCardCounts,
            initialBet: round.initialBet, additionalBet: matchedCommonBet(round) - round.initialBet, totalBet: confirmedBet(round, id),
            foldResult: foldedBy ? round.hands[id][0].result : null,
            ...(event && { event }), ...(round.abilityUsed?.[id] && { ability: round.abilityUsed[id] }),
            ...(round.specialUsed?.[id] && { specialAbility: round.specialUsed[id] }),
            ...(round.erased?.[id] && { erasedCard: publicCard(round.erased[id], false, event) }),
            ...(round.nullified?.[id] && { nullifiedCard: publicCard(round.nullified[id], false, event) }),
            ...(round.safeResults?.some(({ playerId }) => playerId === id) && { safeEffects: publicSafeEffects(round).filter(({ playerId }) => playerId === id) }),
            ...(round.goldenBlessing && { goldenBlessing: true }), ...(goldEarned && { goldEarned }),
            ...(round.rulesVersion >= GOLDEN_DOMINION_RULES_VERSION && round.goldReward && { goldRewardMultiplier: round.goldReward.amount })
        };
    });
};

const changeTurn = (round, turn, now) => {
    round.turn = turn;
    recordEvent(round, "TURN_CHANGED", now, { playerId: turn.id, handIndex: turn.index ?? 0 });
    return [];
};

const advance = (state, now) => {
    const { round } = state.game;
    const order = [round.starterId, opponentOf(round.starterId)];
    const next = usesLegacyHands(round) ? legacyTurn(round, order) : { id: order.find((id) => !round.hands[id][0].done) };
    if (next?.id) return changeTurn(round, next, now);
    return settle(state, now);
};

export const deal = (state, now, deck) => {
    const { round, settings } = state.game;
    const { event } = round;
    const targetScore = roundTarget(state.game);
    round.deck = deck ? deck.map(newCard) : makeDeck(settings);
    const cards = Object.fromEntries(IDS.map((id) => [id, []]));
    for (const id of IDS) {
        const amount = round.bets[id];
        state.players[id].chips -= amount;
        recordEvent(round, "BET_DEBIT", now, { playerId: id, amount, balance: state.players[id].chips });
    }
    for (let index = 0; index < 2; index++) {
        for (const id of IDS) {
            const card = drawCard(round, true);
            cards[id].push(card);
            recordEvent(round, "CARD_DEALT", now, {
                playerId: id, handIndex: 0, card, score: score(cards[id], targetScore, event).total, natural: natural(cards[id], targetScore, event)
            });
        }
    }
    for (const id of IDS) round.hands[id] = [{ cards: cards[id], done: false, ...(usesLegacyHands(round) && { bet: round.bets[id] }) }];
    round.phase = "PLAYER_TURN";
    return advance(state, now);
};

export const refundBets = (state) => {
    const { round } = state.game;
    if (!["PLAYER_TURN", "WAGER_TURN"].includes(round.phase)) return;
    for (const id of IDS) {
        state.players[id].chips += confirmedBet(round, id) + (round.phase === "WAGER_TURN" ? unmatchedBet(round, id) : 0);
    }
};

export const actionsFor = (state, id) => {
    const { round } = state.game;
    if (round.choice) return [];
    const limits = bettingLimits(state, id);
    const canIncrease = limits.min <= limits.max;
    if (round.phase === "BETTING") {
        if (!round.offer) return id === round.starterId && canIncrease ? ["propose"] : [];
        if (round.offer.responderId !== id) return ["cancel"];
        return ["cancel", ...(round.offer.amount <= limits.max ? ["accept"] : []), ...(canIncrease ? ["propose"] : [])];
    }
    if (round.phase === "WAGER_TURN") {
        if (round.offer.responderId !== id) return [];
        const actions = ["fold"];
        if (state.players[id].chips >= limits.callAmount) actions.push("call");
        if (!legacyCommonBetClosed(round) && canIncrease) actions.push("raise");
        return actions;
    }
    if (round.phase !== "PLAYER_TURN" || round.turn?.id !== id) return [];
    const hand = round.hands[id][round.turn.index ?? 0];
    const canDraw = round.deck.length >= 1 && hasCardRoom(round, hand);
    const actions = ["stand", "fold"];
    if (round.rulesVersion >= TURN_RULES_VERSION && !hand.done && !round.hands[opponentOf(id)][0].done && (round.passStreak ?? 0) < PASS_LIMIT) actions.push("pass");
    if (canDraw) actions.push("hit");
    if (!legacyCommonBetClosed(round) && canIncrease) actions.push("bet");
    return actions;
};

export const act = (state, id, action, now, target) => {
    if (!isSupportedAction(action)) throw new RangeError("UNSUPPORTED_ACTION");
    const { round } = state.game;
    const targetScore = roundTarget(state.game);
    if (action === "fold") {
        refundOpenOffer(state, now);
        recordEvent(round, "ROUND_FOLDED", now, { playerId: id });
        return settle(state, now, id);
    }
    if (["bet", "call", "raise"].includes(action)) {
        placeCommonBet(state, id, action, target, now);
        return [];
    }
    const index = round.turn.index ?? 0;
    const hand = round.hands[id][index];
    if (action === "pass") {
        if (!actionsFor(state, id).includes("pass")) throw new RangeError("INVALID_ACTION");
        round.passStreak = (round.passStreak ?? 0) + 1;
        recordEvent(round, "TURN_PASSED", now, { playerId: id, passStreak: round.passStreak });
        return changeTurn(round, { id: opponentOf(id) }, now);
    }
    if (action === "stand") {
        const total = scoreHand(hand, targetScore, round.event).total;
        hand.done = true;
        hand.bust = total > targetScore;
        recordEvent(round, "HAND_STOOD", now, {
            playerId: id, handIndex: index, score: total, reason: hand.bust ? "bust" : "stand"
        });
        return advance(state, now);
    }
    const card = drawCard(round);
    if (round.rulesVersion >= TURN_RULES_VERSION) round.passStreak = 0;
    if (round.failSafe?.[id]) {
        delete round.failSafe[id];
        const attempted = score([...hand.cards, card], targetScore, round.event, hand.precision).total;
        if (attempted > targetScore) {
            round.discard.push(card);
            recordEvent(round, "HIT_GUARDED", now, { playerId: id, handIndex: index, card, attempted });
            return [];
        }
        recordEvent(round, "FAIL_SAFE_RESOLVED", now, { playerId: id });
    }
    hand.cards.push(card);
    hand.extraDrawn = true;
    recordEvent(round, "CARD_DRAWN", now, { playerId: id, handIndex: index, card, score: scoreHand(hand, targetScore, round.event).total, natural: false });
    return [];
};
