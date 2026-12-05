import { TARGET_SCORE_RANGE } from "./settings.js";

export const LUCKY_RANGE = { min: 2, max: 10 };
export const LUCKY_PERCENT = 50;
export const LUCKY_CAP = 300;
export const HAND_LIMIT = 5;
export const GOLDEN_POINTS = 14;
export const NEGATIVE_MULTIPLIER = 2;
export const TARGET_HELP = `목표 점수는 매 라운드 시작 시 ${TARGET_SCORE_RANGE.min}~${TARGET_SCORE_RANGE.max}점 사이에서 무작위로 결정됩니다.`;

export const EVENTS = {
    negativeDay: { name: "마이너스의 날", english: "Negative Day", short: `마이너스 점수 ${NEGATIVE_MULTIPLIER}배`, help: "이번 라운드에서는 모든 마이너스 카드의 점수가 2배로 적용됩니다. 목표 점수를 초과하더라도 더 큰 폭으로 점수를 낮출 수 있습니다." },
    goldenCard: { name: "황금 카드", english: "Golden Card", short: `숫자 7은 ${GOLDEN_POINTS}점`, help: `이번 라운드에서는 숫자 7 카드가 ${GOLDEN_POINTS}점으로 계산됩니다. 카드를 추가로 받을 때 주의하세요.` },
    luckyNumber: { name: "행운의 숫자", english: "Lucky Number", short: `승리 시 장당 +${LUCKY_PERCENT}%`, help: `지정된 숫자 카드를 보유한 채 점수 비교에서 승리하면 한 장당 해당 핸드의 확정 베팅액의 ${LUCKY_PERCENT}%를 추가로 받습니다. 최대 ${LUCKY_CAP}%까지 적용되며 복제 카드와 J·Q·K는 제외됩니다.` },
    limitedChoice: { name: "제한된 선택", english: "Limited Choice", short: `핸드당 최대 ${HAND_LIMIT}장`, help: `이번 라운드에서는 핸드당 최대 ${HAND_LIMIT}장의 카드만 보유할 수 있습니다. 스플릿한 핸드마다 별도로 적용되며 차례는 그대로 유지됩니다.` },
    abilityLock: { name: "능력 봉쇄", english: "Ability Lock", short: "특수 능력 잠김", help: "이번 라운드에서는 특수 능력을 사용할 수 없습니다. 보유한 능력은 다음 라운드에서도 유지됩니다." }
};
export const eventTitle = (event) => EVENTS[event.type].name + (event.luckyNumber ? ` ${event.luckyNumber}` : "");

export const ABILITIES = {
    undo: { name: "되돌리기", english: "Undo", help: "마지막으로 획득한 공개 카드 한 장을 제거합니다. 제거 후 최소 두 장이 남아야 하며 버린 카드는 덱으로 돌아가지 않습니다." },
    redraw: { name: "재추첨", english: "Redraw", help: "마지막으로 획득한 공개 카드를 덱의 새 카드 한 장으로 교체합니다. 덱에 카드가 한 장 이상 필요합니다." },
    choice: { name: "선택", english: "Choice", help: "다음 두 장을 본인만 확인하고 하나를 고릅니다. 후보를 확인할 때 능력이 소모되며, 고르지 않은 카드는 버립니다." },
    reverse: { name: "반전", english: "Reverse", help: "마지막 공개 카드의 점수 부호를 반전합니다. 이벤트 점수에도 적용되며 Ace는 반전할 수 없습니다." },
    swap: { name: "교환", english: "Swap", help: "내 활성 핸드와 상대 핸드의 실제 공개 카드 한 장씩을 교환합니다. 이미 스탠드한 상대에게도 사용할 수 있고 카드 효과는 유지됩니다." },
    copy: { name: "복제", english: "Copy", help: "내 활성 핸드의 실제 공개 카드 한 장을 복제해 추가합니다. 복제 카드의 점수와 효과는 적용되며 행운의 숫자 보상에서 제외됩니다." },
    goldenBlessing: { name: "황금의 축복", english: "Golden Blessing", help: "이번 라운드에서 이긴 플레이어가 골드 코인을 2개 획득합니다. 상대방이 승리하면 상대방이 보상을 받으며 효과는 한 번만 적용됩니다." }
};
export const GOLD_HELP = "라운드에서 승리하면 얻는 영구 재화입니다. 보유 칩이나 기록을 초기화해도 유지되며, 현재는 사용할 수 있는 상점이 없습니다.";
