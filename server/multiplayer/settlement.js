import { settlementFee } from "../../shared/economy.js";
import { BLACKJACK_TARGET } from "../../shared/settings.js";
import { goldMultiplier } from "../../shared/strategy.js";
import { BUST_STRENGTH, handStrength, luckyBonus, NATURAL_STRENGTH, scoreHand } from "../game/roundRules.js";
import { specialRefund } from "../game/specialEffects.js";

const divide = (amount, order) => Object.fromEntries(order.map((id, index) => [id,
    Math.floor(amount / order.length) + Number(index < amount % order.length)]));

const apportion = (amount, order, shares, total) => {
    if (!amount) return {};
    const portions = order.map((id, index) => {
        const weighted = amount * shares[id];
        return { id, index, whole: Math.floor(weighted / total), remainder: weighted % total };
    });
    const remaining = amount - portions.reduce((sum, portion) => sum + portion.whole, 0);
    portions.sort((a, b) => b.remainder - a.remainder || a.index - b.index);
    return Object.fromEntries(portions.map(({ id, whole }, index) => [id, whole + Number(index < remaining)]));
};

export const settlementFor = (game) => {
    const { round } = game;
    const active = round.order.filter((id) => !round.players[id].folded);
    if (!active.length) throw new Error("NO_ACTIVE_PLAYERS");
    const fold = active.length === 1;
    const hands = Object.fromEntries(round.order.map((id) => [id, round.hands[id][0]]));
    const strengths = Object.fromEntries(active.map((id) => [id, handStrength(hands[id], round.targetScore, round.event)]));
    const best = Math.max(...Object.values(strengths));
    const top = active.filter((id) => strengths[id] === best);
    const push = !fold && (best === BUST_STRENGTH || (top.length === round.order.length));
    const winners = push ? [] : top;
    const paidTo = push ? active : winners;
    const folded = round.order.filter((id) => round.players[id].folded);
    const pot = round.order.reduce((sum, id) => sum + round.players[id].bet, 0);
    const principal = paidTo.reduce((sum, id) => sum + round.players[id].bet, 0);
    const shares = divide(pot - principal, paidTo);
    const gross = {};
    const bonuses = {};
    for (const id of winners) {
        const profit = shares[id];
        const natural = !fold && strengths[id] === NATURAL_STRENGTH
            ? Math.floor(profit * (game.settings.rules.payout === "3:2" ? 5 : 2) / 10) : 0;
        const lucky = fold ? 0 : luckyBonus(hands[id].cards, profit, round.event);
        bonuses[id] = { natural, lucky };
        gross[id] = profit + natural + lucky;
    }
    const winningProfit = Object.values(gross).reduce((sum, value) => sum + value, 0);
    const fee = settlementFee(winningProfit);
    const fees = apportion(fee, winners, gross, winningProfit);
    const multiplier = goldMultiplier(round);
    const rows = round.order.map((id) => {
        const { bet, folded } = round.players[id];
        const winner = winners.includes(id);
        const natural = strengths[id] === NATURAL_STRENGTH;
        const result = folded ? "FOLD_LOSS" : push ? "PUSH" : fold ? "FOLD_WIN" :
            winner ? natural ? round.targetScore === BLACKJACK_TARGET ? "BLACKJACK" : "PERFECT_HAND" : "WIN" :
                strengths[id] === BUST_STRENGTH ? "BUST" : "LOSE";
        const returnBet = paidTo.includes(id) ? bet : 0;
        const insurance = specialRefund(round.specialUsed[id], result, bet);
        const net = returnBet + (shares[id] ?? 0) + (bonuses[id]?.natural ?? 0) + (bonuses[id]?.lucky ?? 0) + insurance - (fees[id] ?? 0);
        const hand = hands[id];
        return { id, result, score: scoreHand(hand, round.targetScore, round.event).total, bet, principal: returnBet, baseProfit: shares[id] ?? 0,
            naturalBonus: bonuses[id]?.natural ?? 0, luckyBonus: bonuses[id]?.lucky ?? 0, fee: fees[id] ?? 0, insurance, paid: net,
            profit: net - bet, gold: winner ? multiplier : 0 };
    });
    return { roundId: round.id, pot, fee, winningProfit, winners, folded, pushes: push ? paidTo : [],
        losers: round.order.filter((id) => !paidTo.includes(id)), multiplier, rows };
};
