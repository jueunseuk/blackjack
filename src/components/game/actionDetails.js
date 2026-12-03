export const actionDetails = {
    hit: { caption: "카드 추가", description: "현재 베팅을 유지하고 카드 한 장을 더 받습니다. 합계가 21을 넘으면 버스트가 됩니다." },
    stand: { caption: "점수 유지", description: "카드를 더 받지 않고 현재 점수로 승부합니다. 이 핸드의 차례가 끝납니다." },
    double: { caption: "두 배 베팅", description: "같은 금액을 추가로 베팅하고 마지막 카드 한 장만 받습니다. 카드를 받은 뒤 이 핸드의 차례가 끝납니다." },
    split: { caption: "카드 분리", description: "랭크가 같은 처음 두 카드를 나누고 같은 금액을 추가로 베팅합니다. 각 핸드에 공개 카드 한 장씩을 받고 상대방의 가장 강한 핸드와 각각 승부합니다. 에이스를 나누면 한 장씩 받은 뒤 각 핸드의 차례가 끝납니다." }
};

export const whyActionIsDisabled = ({ action, disabledReason, hand, chips, settings }) => {
    if (disabledReason) return disabledReason;
    if (!hand || hand.done) return "현재 행동할 수 있는 핸드가 없습니다.";
    if (action === "double" || action === "split") {
        if (!settings[action]) return "현재 게임 설정에서 사용할 수 없습니다.";
        if (action === "split" && hand.split) return "이미 분리한 핸드는 다시 나눌 수 없습니다.";
        if (hand.cards.length !== 2) return "이 핸드에 카드가 두 장일 때만 사용할 수 있습니다.";
        if (action === "split" && hand.cards[0].rank !== hand.cards[1].rank) return "처음 받은 두 카드의 랭크가 같아야 합니다.";
        if (chips < hand.bet) return "추가로 베팅할 칩이 부족합니다.";
    }
    return "현재 사용할 수 없는 행동입니다.";
};
