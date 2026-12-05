import { PRECISION_VALUES } from "../../shared/abilities.js";

export const specialEffects = {
    precision: {
        validate: ({ adjustment }) => PRECISION_VALUES.includes(adjustment) ? null : "0을 제외한 -3~+3 사이의 정수 보정값을 골라 주세요.",
        apply: ({ own }, { adjustment }) => {
            own.hand.precision = adjustment;
            return { affected: [own] };
        }
    },
    nullify: {
        availability: ({ opponents }) => {
            const otherCardIds = opponents.flatMap(({ hand }) => hand.cards.filter((card) => !card.initial && !card.nullified).map(({ id }) => id));
            return otherCardIds.length ? { otherCardIds } : { reason: "무효화할 수 있는 상대 공개 카드가 없습니다." };
        },
        apply: ({ round, own, opponents }, { otherCardId }) => {
            const target = opponents.find(({ hand }) => hand.cards.some(({ id }) => id === otherCardId));
            const index = target.hand.cards.findIndex(({ id }) => id === otherCardId);
            const card = { ...target.hand.cards[index], nullified: true };
            target.hand.cards[index] = card;
            (round.nullified ??= {})[own.id] = card;
            return { affected: [target], sourceId: otherCardId };
        }
    },
    insurance: {
        apply: () => ({}),
        refund: (result, bet) => ["LOSE", "BUST"].includes(result) ? Math.floor(bet / 2) : 0
    }
};

export const specialRefund = (type, result, bet) => specialEffects[type]?.refund?.(result, bet) ?? 0;
