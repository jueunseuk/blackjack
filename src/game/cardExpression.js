const resultExpressions = { WIN: "HAPPY", FOLD_WIN: "HAPPY", BLACKJACK: "HAPPY", PERFECT_HAND: "HAPPY", LOSE: "SAD", BUST: "SAD", FOLD_LOSS: "SAD" };

export const cardExpression = (card, hand, { mine, stage, targetScore }) => {
    if (card.isHidden) return "DEFAULT";
    if (stage === "result" && Object.hasOwn(resultExpressions, hand.result)) return resultExpressions[hand.result];
    if (card.nullified) return "CONFUSED";
    if (card.reversed) return "SURPRISED";
    return mine && stage === "player" && hand.score === targetScore ? "HAPPY" : "DEFAULT";
};
