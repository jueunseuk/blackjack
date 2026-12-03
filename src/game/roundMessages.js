import { formatChips } from "@/constants/app";

const ending = {
    blackjack: "처음 두 장으로 블랙잭을 달성했어요.",
    bust: "카드 합이 21을 넘어 이 핸드의 차례를 마쳤어요.",
    "twenty-one": "21점에 도달해 이 핸드의 차례를 마쳤어요.",
    double: "더블 다운으로 마지막 카드 한 장을 받았어요.",
    "split-ace": "스플릿한 에이스에 한 장을 받아 이 핸드를 마쳤어요."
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
        case "HAND_FINISHED": return mine ? ending[event.reason] ?? "이 핸드의 행동을 마쳤어요." : `${name}님이 핸드의 행동을 마쳤어요.`;
        default: return "";
    }
};

export const roundLog = (events, me, other) => events.flatMap((event) => {
    const { type, playerId, amount, sequence } = event;
    const mine = playerId === me.id;
    const name = mine ? me.name : other.name;
    const hand = event.handIndex == null ? "" : ` · 핸드 ${event.handIndex + 1}`;
    const messages = {
        ROUND_STARTED: () => "이번 라운드의 베팅을 시작했어요.",
        BET_CONFIRMED: () => `${name}님이 ${formatChips(amount)}칩 베팅을 확정했어요.`,
        BET_CANCELLED: () => `${name}님이 베팅을 취소했어요.`,
        CARD_DRAWN: () => `${name}님이 카드를 한 장 받았어요${hand}.`,
        HAND_STOOD: () => `${name}님이 스탠드를 선택했어요${hand}.`,
        HAND_DOUBLED: () => `${name}님이 ${formatChips(amount)}칩을 더 걸어 더블 다운했어요${hand}.`,
        HAND_SPLIT: () => `${name}님이 ${formatChips(amount)}칩을 더 걸어 두 핸드로 스플릿했어요.`,
        HAND_FINISHED: () => mine && ending[event.reason] ? ending[event.reason] : `${name}님이 핸드의 행동을 마쳤어요${hand}.`,
        CARD_REVEALED: () => !mine && `${name}님의 비공개 카드 한 장을 공개했어요${hand}.`,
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
    if (frame.stage === "dealing") return "두 플레이어에게 카드를 한 장씩 나눠 주고 있어요.";
    if (frame.stage === "reveal") return "두 플레이어의 행동이 끝났어요. 비공개 카드를 공개합니다.";
    if (frame.stage === "result") {
        if (frame.move?.kind === "final-scores") return "두 플레이어의 최종 점수를 확인해 주세요.";
        if (frame.hold) return "각 핸드의 승패와 지급 칩을 확인해 주세요.";
        if (frame.agreed[me.id]) return "다음 라운드에 동의했어요. 상대방의 선택을 기다리고 있어요.";
        if (frame.agreed[other.id]) return "상대방이 다음 라운드를 준비했어요.";
        if (needsChips) return "정산 완료. 대기실에서 최소 베팅에 필요한 칩을 충전해 주세요.";
        return "정산 완료. 결과를 확인하고 다음 라운드를 선택해 주세요.";
    }
    return frame.turn?.id === me.id ? "내 차례입니다. 원하는 행동을 선택해 주세요."
        : `${other.name}님의 차례예요. 상대방이 행동을 선택하고 있어요.`;
};
