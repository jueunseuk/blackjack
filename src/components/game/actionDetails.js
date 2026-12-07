import { HAND_LIMIT } from "@/constants/app";

export const actionDetails = {
    hit: { caption: "카드 받기", description: "한 장을 받고 에이스를 포함한 점수를 다시 계산합니다. 목표 점수에 도달하거나 초과한 상태에서도 카드를 더 받을 수 있습니다." },
    stand: { caption: "턴 종료", description: "카드 차례를 마칩니다. 목표 점수를 초과하면 버스트로 표시됩니다. 이후 상대 능력으로 카드가 바뀌면 점수와 버스트가 다시 계산됩니다." },
    bet: { caption: "추가 베팅", description: "카드 차례에 양쪽 공통 베팅의 새 목표를 제안하고 내 차액을 겁니다. 상대방이 응답할 때까지 카드 조작이 멈춥니다." },
    call: { caption: "차액 수락", description: "제안과 내 공통 베팅의 차액을 걸어 양쪽 금액을 맞춥니다. 기존 카드 차례와 진행 중이던 핸드가 복원됩니다." },
    raise: { caption: "금액 올리기", description: "직전 제안을 수락하고 더 높은 공통 금액을 제안합니다. 양쪽이 감당할 수 있는 금액을 10칩 단위로 정하고, 응답 차례를 상대에게 넘깁니다." },
    fold: { caption: "라운드 기권", description: "내 카드 또는 베팅 응답 차례에 이번 라운드를 포기합니다. 상대가 내 확정 베팅과 자신의 원금을 받고 미수락 차액은 제안자에게 돌아갑니다." }
};

export const whyActionIsDisabled = ({ action, disabledReason, hand, deckRemaining, event }) => {
    if (disabledReason) return disabledReason;
    if (!hand || hand.done) return "현재 행동할 수 있는 핸드가 없습니다.";
    if (action === "hit" && event?.type === "limitedChoice" && hand.cards.length >= HAND_LIMIT) return `이번 라운드는 핸드당 최대 ${HAND_LIMIT}장까지 보유할 수 있습니다.`;
    if (action === "hit" && deckRemaining === 0) return "덱에 남은 카드가 없습니다. 스탠드하거나 폴드할 수 있습니다.";
    return "현재 사용할 수 없는 행동입니다.";
};
