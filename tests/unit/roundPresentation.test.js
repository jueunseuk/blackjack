import { expect, it } from "vitest";

import { advancePresentation, snapshotPresentation } from "@/game/roundPresentation";

const playerId = "one";
const ace = { id: "1", rank: "A", suit: "♠" };
const seven = { id: "2", rank: "7", suit: "♠" };
const queen = { id: "3", rank: "Q", suit: "♠" };
const event = (sequence, type, fields = {}) => ({ sequence, type, ...fields });
const roomWith = (fields, chips = 1000) => ({
    players: [{ id: playerId, chips }],
    game: { round: { id: "round", phase: "BETTING", bets: {}, agreed: {}, hands: { [playerId]: [] }, dealer: [], dealerScore: 0, dealerHidden: false, ...fields } }
});

it("수신한 배분 이벤트를 중복 없이 재생하고 카드가 도착할 때 점수를 바꾼다", () => {
    const initial = snapshotPresentation(roomWith({ events: [event(1, "ROUND_STARTED")] }));
    const events = [
        event(1, "ROUND_STARTED"), event(2, "BET_CONFIRMED", { playerId, amount: 100 }),
        event(3, "BET_DEBIT", { playerId, amount: 100, balance: 900 }), event(4, "CARD_DEALT", { playerId, handIndex: 0, card: ace, score: 11 })
    ];
    const mid = roomWith({ events, phase: "PLAYER_TURN" }, 900);
    const dealt = advancePresentation(initial, mid, 0);
    expect(dealt).toMatchObject({ stage: "dealing", balances: { [playerId]: 900 }, hands: { [playerId]: [{ cards: [ace], score: null }] } });
    expect(advancePresentation(dealt, mid, 1)).toBe(dealt);
    const updated = roomWith({ events: [...events, event(5, "CARD_DEALT", { playerId, handIndex: 0, card: seven, score: 18 }),
        event(6, "TURN_CHANGED", { playerId, handIndex: 0 })] }, 900);
    const second = advancePresentation(dealt, updated, dealt.hold.deadline);
    expect(second.hands[playerId][0]).toMatchObject({ cards: [ace, seven], score: 11 });
    const ready = advancePresentation(second, updated, second.hold.deadline);
    expect(ready).toMatchObject({ stage: "player", hold: null, turn: { id: playerId, index: 0 }, hands: { [playerId]: [{ score: 18 }] } });
    expect(advancePresentation(ready, updated, second.hold.deadline)).toBe(ready);
});

it("비공개 카드, 공개 점수, 딜러 추가 카드, 결과, 보유 칩을 차례대로 표시한다", () => {
    const initial = snapshotPresentation(roomWith({ phase: "PLAYER_TURN", dealer: [ace], dealerHidden: true, dealerScore: 11 }, 900));
    const final = roomWith({
        phase: "ROUND_RESULT", dealer: [ace, seven, queen], dealerScore: 18,
        hands: { [playerId]: [{ score: 20, result: "WIN", paid: 200 }] },
        events: [event(1, "DEALER_CARD_REVEALED", { card: seven, score: 18 }), event(2, "DEALER_CARD_DRAWN", { card: queen, score: 18 }),
            event(3, "DEALER_FINISHED", { score: 18 }), event(4, "ROUND_SETTLED")]
    }, 1100);
    const away = advancePresentation(initial, final, 0);
    expect(away).toMatchObject({ stage: "dealer", dealer: [ace], dealerHidden: true, dealerScore: 11 });
    const front = advancePresentation(away, final, away.hold.deadline);
    expect(front).toMatchObject({ dealer: [ace, seven], dealerHidden: false, dealerScore: 11 });
    const revealed = advancePresentation(front, final, front.hold.deadline);
    expect(revealed).toMatchObject({ dealer: [ace, seven], dealerScore: 18 });
    const drawn = advancePresentation(revealed, final, revealed.hold.deadline);
    expect(drawn.dealer).toEqual([ace, seven, queen]);
    const read = advancePresentation(drawn, final, drawn.hold.deadline);
    const finished = advancePresentation(read, final, read.hold.deadline);
    const result = advancePresentation(finished, final, finished.hold.deadline);
    expect(result).toMatchObject({ stage: "result", dealerScore: 18, balances: { [playerId]: 900 }, hands: { [playerId]: [{ result: "WIN" }] } });
    expect(advancePresentation(result, final, result.hold.deadline)).toMatchObject({ hold: null, balances: { [playerId]: 1100 } });
});

it("이미 정산된 라운드 복원과 새 라운드 전환에는 이전 모션을 재생하지 않는다", () => {
    const settled = roomWith({ phase: "ROUND_RESULT", events: [event(4, "ROUND_SETTLED")], dealer: [ace, seven], dealerScore: 18 }, 1100);
    const restored = snapshotPresentation(settled);
    expect(restored).toMatchObject({ sequence: 4, stage: "result", hold: null, move: null, balances: { [playerId]: 1100 } });
    expect(advancePresentation(restored, settled, 0)).toBe(restored);
    const next = roomWith({ id: "new-round", events: [event(1, "ROUND_STARTED")] }, 1100);
    expect(advancePresentation(restored, next, 0)).toMatchObject({ id: "new-round", stage: "betting", sequence: 1, dealer: [], hold: null, move: null });
});
