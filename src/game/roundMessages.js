import { formatChips } from "@/constants/app";

const dealerEnd = {
    stood: (score) => `딜러가 ${score}점으로 스탠드했어요.`,
    bust: (score) => `딜러가 ${score}점으로 버스트했어요.`,
    blackjack: () => "딜러가 블랙잭을 달성했어요.",
    "no-action": (score) => `비교할 핸드가 없어 딜러가 ${score}점으로 카드를 마쳤어요.`
};

export const actionFeedback = (event, me, other) => {
    if (!event) return "";
    const mine = event.playerId === me.id;
    const name = other.name;
    switch (event.type) {
        case "CARD_DRAWN": return mine ? "카드를 한 장 더 받았어요." : `${name}님이 카드를 한 장 더 받았어요.`;
        case "HAND_STOOD": return mine ? "현재 점수로 승부해요." : `${name}님이 스탠드를 선택했어요.`;
        case "HAND_DOUBLED": return mine ? "베팅을 두 배로 늘리고 마지막 카드 한 장을 받아요." : `${name}님이 더블 다운을 선택했어요.`;
        case "HAND_SPLIT": return mine ? "카드를 두 핸드로 나눠 진행해요." : `${name}님이 스플릿을 선택했어요.`;
        case "HAND_BUSTED": return mine ? "카드 합이 21을 넘어 이 핸드에서 패배했어요." : `${name}님의 핸드가 버스트했어요.`;
        case "HAND_BLACKJACK": return mine ? "처음 두 장으로 블랙잭을 달성했어요." : `${name}님이 블랙잭을 달성했어요.`;
        case "HAND_FINISHED": {
            if (event.reason === "double") return mine ? "더블 다운을 마쳤어요. 이 핸드에서 받을 카드는 끝났어요." : `${name}님이 더블 다운을 마쳤어요.`;
            if (event.reason === "twenty-one") return mine ? "21점에 도달해 이 핸드의 차례를 마쳤어요." : `${name}님이 21점에 도달했어요.`;
            return mine ? "스플릿한 에이스에 한 장을 받아 이 핸드를 마쳤어요." : `${name}님이 스플릿한 에이스 핸드를 마쳤어요.`;
        }
        default: return "";
    }
};

export const roundLog = (events, me, other) => events.flatMap((event) => {
    const { type, playerId, score, reason, amount, sequence } = event;
    const name = playerId === me.id ? me.name : other.name;
    const hand = event.handIndex == null ? "" : ` · 핸드 ${event.handIndex + 1}`;
    const messages = {
        ROUND_STARTED: () => "이번 라운드의 베팅을 시작했어요.",
        BET_CONFIRMED: () => `${name}님이 ${formatChips(amount)}칩 베팅을 확정했어요.`,
        BET_CANCELLED: () => `${name}님이 베팅을 취소했어요.`,
        CARD_DEALT: () => event.hidden ? "초기 카드 배분이 끝났어요." : "",
        CARD_DRAWN: () => `${name}님이 카드를 한 장 받았어요${hand}.`,
        HAND_STOOD: () => `${name}님이 ${score}점으로 스탠드했어요${hand}.`,
        HAND_DOUBLED: () => `${name}님이 ${formatChips(amount)}칩을 더 걸어 더블 다운했어요${hand}.`,
        HAND_SPLIT: () => `${name}님이 ${formatChips(amount)}칩을 더 걸어 두 핸드로 스플릿했어요.`,
        HAND_BUSTED: () => `${name}님이 ${score}점으로 버스트했어요${hand}.`,
        HAND_BLACKJACK: () => `${name}님이 블랙잭을 달성했어요.`,
        DEALER_CARD_REVEALED: () => `딜러가 숨겨진 카드를 공개했어요. ${score}점이에요.`,
        DEALER_CARD_DRAWN: () => `딜러가 카드를 한 장 받아 ${score}점이 됐어요.`,
        DEALER_FINISHED: () => dealerEnd[reason]?.(score),
        ROUND_SETTLED: () => "라운드 정산이 끝났어요.",
        NEXT_AGREED: () => `${name}님이 다음 라운드에 동의했어요.`
    };
    const text = messages[type]?.();
    return text ? [{ id: sequence, text }] : [];
});

export const guidanceFor = (frame, game, me, other, status, needsChips) => {
    if (game.paused) return "상대 플레이어의 재접속을 기다리고 있어요.";
    if (status !== "online") return "연결을 확인하고 있어요.";
    if (frame.stage === "betting") {
        if (frame.bets[me.id] !== undefined) return "베팅을 확정했어요. 상대방의 베팅을 기다리고 있어요.";
        if (frame.bets[other.id] !== undefined) return "상대방이 베팅을 확정했어요. 베팅할 칩을 선택해 주세요.";
        return "이번 라운드에 베팅할 칩을 선택해 주세요.";
    }
    if (frame.stage === "dealing") return "플레이어와 딜러에게 카드를 한 장씩 나눠 주고 있어요.";
    if (frame.stage === "dealer") return frame.dealerHidden ? "딜러가 숨겨진 카드를 공개하고 있어요." : "딜러가 정해진 규칙에 따라 카드를 받거나 현재 점수로 멈춰요.";
    if (frame.stage === "result") {
        if (frame.hold) return "딜러의 최종 점수와 각 핸드의 결과를 확인해 주세요.";
        if (frame.agreed[me.id]) return "다음 라운드에 동의했어요. 상대방의 선택을 기다리고 있어요.";
        if (frame.agreed[other.id]) return "상대방이 다음 라운드를 준비했어요.";
        if (needsChips) return "정산 완료. 대기실에서 최소 베팅에 필요한 칩을 충전해 주세요.";
        return "정산 완료. 결과를 확인하고 다음 라운드를 선택해 주세요.";
    }
    return frame.turn?.id === me.id ? "내 차례입니다. 원하는 행동을 선택해 주세요."
        : `${other.name}님의 차례예요. 상대방이 행동을 선택하고 있어요.`;
};
