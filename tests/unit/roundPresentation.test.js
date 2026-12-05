import { expect, it } from "vitest";

import { advancePresentation, snapshotPresentation } from "@/game/roundPresentation";

const playerId = "one";
const opponentId = "two";
const ace = { id: "1", rank: "A", suit: "♠" };
const seven = { id: "2", rank: "7", suit: "♠" };
const queen = { id: "3", rank: "Q", suit: "♠" };
const back = (card) => ({ id: card.id, isHidden: true });
const event = (sequence, type, fields = {}) => ({ sequence, type, ...fields });
const roomWith = (fields, chips = 1000) => ({
    id: playerId, players: [{ id: playerId, chips }, { id: opponentId, chips: 900 }],
    game: { round: { id: "round", phase: "BETTING", bets: {}, agreed: {}, hands: {}, ...fields } }
});

it("수신한 배분 이벤트를 중복 없이 재생하고 카드가 도착할 때 점수를 바꾼다", () => {
    const initial = snapshotPresentation(roomWith({ events: [event(1, "ROUND_STARTED")] }));
    const events = [
        event(1, "ROUND_STARTED"), event(2, "INITIAL_BET_AGREED", { playerId, amount: 100 }),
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
    expect(ready).toMatchObject({ stage: "player", hold: null, turn: { id: playerId }, hands: { [playerId]: [{ score: 18 }] } });
    expect(ready.turn).not.toHaveProperty("index");
    expect(advancePresentation(ready, updated, second.hold.deadline)).toBe(ready);
});

it("상대 카드의 공개와 최종 점수, 승패, 지급 칩, 보유 칩을 순서대로 표시한다", () => {
    const opponent = { playerId: opponentId, handIndex: 0 };
    const mine = { cards: [ace], bet: 100, score: 20, done: true };
    const initial = snapshotPresentation(roomWith({ phase: "PLAYER_TURN", hands: {
        [playerId]: [mine], [opponentId]: [{ cards: [back(seven), back(queen)], bet: 100, done: true }]
    } }, 900));
    const final = roomWith({
        phase: "ROUND_RESULT", hands: {
            [playerId]: [{ ...mine, result: "WIN", paid: 200 }],
            [opponentId]: [{ cards: [seven, queen], bet: 100, score: 17, done: true, result: "LOSE", paid: 0 }]
        },
        events: [event(1, "CARD_REVEALED", { ...opponent, card: seven }), event(2, "CARD_REVEALED", { ...opponent, card: queen }),
            event(3, "CARD_REVEALED", { playerId, handIndex: 0, card: ace }), event(4, "ROUND_SETTLED")]
    }, 1100);
    const next = (frame) => advancePresentation(frame, final, frame.hold.deadline);
    const announcement = advancePresentation(initial, final, 0);
    expect(announcement).toMatchObject({ stage: "reveal", move: { kind: "reveal-intro" }, hands: initial.hands });
    const away = next(announcement);
    expect(away).toMatchObject({ move: { kind: "flip-away", cardId: seven.id }, hands: initial.hands });
    const firstFace = next(away);
    expect(firstFace).toMatchObject({ move: { kind: "flip-in" }, hands: { [opponentId]: [{ cards: [seven, back(queen)] }] } });
    const secondFace = next(next(firstFace));
    expect(secondFace).toMatchObject({ move: { kind: "flip-in", cardId: queen.id }, hands: { [opponentId]: [{ cards: [seven, queen] }] } });
    expect(secondFace.hands[opponentId][0]).not.toHaveProperty("score");
    const scores = next(secondFace);
    expect(scores).toMatchObject({ stage: "result", balances: { [playerId]: 900 }, hands: { [opponentId]: [{ score: 17 }] }, showPayout: false });
    expect(scores.hands[playerId][0]).not.toHaveProperty("result");
    const results = next(scores);
    expect(results).toMatchObject({ balances: { [playerId]: 900 }, hands: { [playerId]: [{ result: "WIN" }] }, showPayout: false });
    const payouts = next(results);
    expect(payouts).toMatchObject({ balances: { [playerId]: 900 }, showPayout: true });
    const balances = next(payouts);
    expect(balances).toMatchObject({ balances: { [playerId]: 1100 }, move: { kind: "balances" } });
    expect(next(balances)).toMatchObject({ hold: null, balances: { [playerId]: 1100 } });
});

it("저장된 스플릿을 복원하고 다음 공개 카드를 재생해도 상대방의 최초 카드는 숨긴다", () => {
    const fields = { playerId: opponentId, handIndex: 1 };
    const original = [event(1, "HAND_SPLIT", { playerId: opponentId, handIndex: 0, amount: 100, balance: 800 })];
    const initial = snapshotPresentation(roomWith({ phase: "PLAYER_TURN", events: original, turn: { id: opponentId, index: 1 }, hands: {
        [opponentId]: [{ cards: [back(ace), queen], bet: 200, done: true }, { cards: [back(seven), { id: "4", rank: "-1", suit: "♠" }], bet: 100 }]
    } }));
    const nextCard = { id: "5", rank: "3", suit: "♠" };
    const updated = roomWith({ events: [...original, event(2, "CARD_DRAWN", { ...fields, card: nextCard }), event(3, "HAND_STOOD", fields)] });
    const dealt = advancePresentation(initial, updated, 0);
    expect(dealt.move).toMatchObject({ kind: "CARD_DRAWN", cardId: nextCard.id });
    expect(dealt.hands[opponentId].map(({ cards }) => cards[0])).toEqual([back(ace), back(seven)]);
    const ready = advancePresentation(dealt, updated, dealt.hold.deadline);
    expect(ready.hands[opponentId][0]).toMatchObject({ done: true, bet: 200 });
    expect(ready.hands[opponentId][1]).toMatchObject({ done: true, score: undefined, bet: 100 });
});

it("벳과 레이즈는 잔액만 움직이고 콜 후 기존 활성 핸드를 복원한다", () => {
    const turn = { id: playerId };
    const hands = { [playerId]: [{ cards: [ace, queen], bet: 100, score: 21, natural: true }], [opponentId]: [{ cards: [back(seven)], bet: 100 }] };
    const initial = snapshotPresentation(roomWith({ phase: "PLAYER_TURN", turn, initialBet: 100, bets: { [playerId]: 100, [opponentId]: 100 }, hands }, 900));
    const latest = roomWith({ events: [
        event(1, "WAGER_OFFERED", { playerId, responderId: opponentId, total: 150, balance: 850 }),
        event(2, "WAGER_RAISED", { playerId: opponentId, responderId: playerId, total: 200, balance: 800 }),
        event(3, "WAGER_CALLED", { playerId, total: 200, balance: 800 })
    ] });
    const offer = advancePresentation(initial, latest, 0);
    expect(offer).toMatchObject({ stage: "wager", turn, offer: { responderId: opponentId, amount: 150 }, hands, balances: { [playerId]: 850 } });
    const raised = advancePresentation(offer, latest, offer.hold.deadline);
    expect(raised).toMatchObject({ stage: "wager", turn, offer: { responderId: playerId, amount: 200 }, hands: { [playerId]: [{ bet: 150 }] } });
    const called = advancePresentation(raised, latest, raised.hold.deadline);
    expect(called).toMatchObject({ stage: "player", turn, offer: null, balances: { [playerId]: 800, [opponentId]: 800 },
        hands: { [playerId]: [{ bet: 200, cards: [ace, queen] }], [opponentId]: [{ bet: 200, cards: [back(seven)] }] } });
    expect(called.hands[opponentId][0]).not.toHaveProperty("score");
});

it("이미 정산된 라운드 복원과 새 라운드 전환에는 이전 모션을 재생하지 않는다", () => {
    const settled = roomWith({ phase: "ROUND_RESULT", events: [event(4, "ROUND_SETTLED")] }, 1100);
    const restored = snapshotPresentation(settled);
    expect(restored).toMatchObject({ sequence: 4, stage: "result", hold: null, move: null, balances: { [playerId]: 1100 } });
    expect(advancePresentation(restored, settled, 0)).toBe(restored);
    const next = roomWith({ id: "new-round", events: [event(1, "ROUND_STARTED")] }, 1100);
    expect(advancePresentation(restored, next, 0)).toMatchObject({ id: "new-round", stage: "betting", sequence: 1, hands: {}, hold: null, move: null });
});

it("소거는 공개 후보 강조, 서버가 확정한 카드 퇴장, 핸드 정리 순으로 재생한다", () => {
    const cards = [back(ace), back(queen), seven];
    const initial = snapshotPresentation(roomWith({ phase: "PLAYER_TURN", hands: { [opponentId]: [{ cards, done: true }] } }));
    const updated = roomWith({ phase: "PLAYER_TURN", hands: { [opponentId]: [{ cards: cards.slice(0, 2), done: true }] }, events: [
        event(1, "ABILITY_USED", { playerId, ability: "erase", removedCard: seven, targetIds: [seven.id],
            changes: [{ playerId: opponentId, handIndex: 0, cards: cards.slice(0, 2) }] })
    ] });
    const emphasized = advancePresentation(initial, updated, 0);
    expect(emphasized).toMatchObject({ move: { kind: "erase-candidates", targetIds: [seven.id] }, hands: initial.hands });
    const removing = advancePresentation(emphasized, updated, emphasized.hold.deadline);
    expect(removing).toMatchObject({ move: { kind: "erase-removing", cardId: seven.id }, hands: initial.hands });
    const removed = advancePresentation(removing, updated, removing.hold.deadline);
    expect(removed).toMatchObject({ move: { kind: "ability-erase" }, hands: updated.game.round.hands });
    expect(removed.hands[opponentId][0]).not.toHaveProperty("score");
    expect(snapshotPresentation(updated)).toMatchObject({ hold: null, move: null, hands: updated.game.round.hands });
});

it("무작위 효과는 후보를 먼저 표시하고 서버가 선정한 카드만 강조한 뒤 적용한다", () => {
    const drawn = { id: "9", rank: "-1", suit: "♠" };
    const hands = { [playerId]: [{ cards: [ace, queen, seven, drawn] }] };
    const initial = snapshotPresentation(roomWith({ phase: "PLAYER_TURN", hands }));
    const reversed = { ...drawn, reversed: true, points: 1 };
    const changed = [ace, queen, seven, reversed];
    const updated = roomWith({ phase: "PLAYER_TURN", events: [event(1, "ABILITY_USED", {
        playerId, ability: "reverse", targetIds: [seven.id, drawn.id], selectedIds: [drawn.id],
        changes: [{ playerId, handIndex: 0, cards: changed, score: 19 }]
    })] });
    const candidates = advancePresentation(initial, updated, 0);
    expect(candidates).toMatchObject({ move: { kind: "random-candidates", targetIds: [seven.id, drawn.id] }, hands });
    const selected = advancePresentation(candidates, updated, candidates.hold.deadline);
    expect(selected).toMatchObject({ move: { kind: "random-selected", selectedIds: [drawn.id] }, hands });
    const applied = advancePresentation(selected, updated, selected.hold.deadline);
    expect(applied).toMatchObject({ move: { kind: "ability-reverse", changedIds: [drawn.id] }, hands: { [playerId]: [{ cards: changed, score: 19 }] } });
});
