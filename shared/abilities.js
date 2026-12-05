export const NORMAL_ABILITY = "ability";
export const SPECIAL_ABILITY = "special";

const definition = (id, category, name, english, short, help, condition, color, selection, rarity, price) => ({
    id, category, name, english, short, help, condition, color, selection, rarity, price, enabled: true, purchasable: price !== null
});

export const NORMAL_ABILITIES = {
    undo: definition("undo", NORMAL_ABILITY, "되돌리기", "Undo", "마지막 공개 카드 제거",
        "마지막으로 획득한 공개 카드 한 장을 제거합니다. 제거 후 최소 두 장이 남아야 하며 버린 카드는 덱으로 돌아가지 않습니다.",
        "내 핸드에 세 장 이상과 마지막 공개 카드가 필요합니다.", "#72b5ff", "none", "common", null),
    redraw: definition("redraw", NORMAL_ABILITY, "재추첨", "Redraw", "마지막 공개 카드 다시 뽑기",
        "마지막으로 획득한 공개 카드를 덱의 새 카드 한 장으로 교체합니다. 덱에 카드가 한 장 이상 필요합니다.",
        "내 공개 카드와 덱의 새 카드가 필요합니다.", "#63dbca", "none", "common", null),
    choice: definition("choice", NORMAL_ABILITY, "선택", "Choice", "덱의 두 장 중 한 장 선택",
        "다음 두 장을 본인만 확인하고 하나를 고릅니다. 후보를 확인할 때 능력이 소모되며, 고르지 않은 카드는 버립니다.",
        "덱에 두 장이 있으며 내 핸드에 카드를 추가할 수 있어야 합니다.", "#c0a4ff", "candidates", "common", null),
    reverse: definition("reverse", NORMAL_ABILITY, "반전", "Reverse", "마지막 공개 카드의 부호 반전",
        "마지막 공개 카드의 점수 부호를 반전합니다. 이벤트 점수에도 적용되며 Ace는 반전할 수 없습니다.",
        "내 마지막 공개 카드가 에이스 이외의 카드여야 합니다.", "#ff8f9c", "none", "common", null),
    swap: definition("swap", NORMAL_ABILITY, "교환", "Swap", "양쪽 공개 카드 한 장씩 교환",
        "내 활성 핸드와 상대 핸드의 실제 공개 카드 한 장씩을 교환합니다. 이미 스탠드한 상대에게도 사용할 수 있고 카드 효과는 유지됩니다.",
        "양쪽 핸드에 복제 카드가 아닌 공개 카드가 있어야 합니다.", "#ffb478", "both", "common", null),
    copy: definition("copy", NORMAL_ABILITY, "복제", "Copy", "내 공개 카드 한 장 복제",
        "내 활성 핸드의 실제 공개 카드 한 장을 복제해 추가합니다. 복제 카드의 점수와 효과는 적용되며 행운의 숫자 보상에서 제외됩니다.",
        "내 핸드에 실제 공개 카드가 있고 카드를 추가할 수 있어야 합니다.", "#9ca7ff", "own", "common", null),
    goldenBlessing: definition("goldenBlessing", NORMAL_ABILITY, "황금의 축복", "Golden Blessing", "라운드 승자의 골드 보상 2배",
        "이번 라운드에서 이긴 플레이어가 골드 코인을 2개 획득합니다. 상대방이 승리하면 상대방이 보상을 받으며 효과는 한 번만 적용됩니다.",
        "양쪽 모두 아직 이번 라운드에 황금의 축복을 사용하지 않았어야 합니다.", "#f3cb75", "none", "common", null),
    erase: definition("erase", NORMAL_ABILITY, "소거", "Erase", "상대 공개 카드 한 장 무작위 제거",
        "상대방의 공개 카드 중 무작위 한 장을 제거합니다. 제거된 카드는 덱으로 돌아가지 않습니다. 최초 두 장의 비공개 카드는 제거할 수 없습니다.",
        "공개 복제 카드도 대상입니다. 상대 핸드에는 제거 후 두 장 이상 남아야 합니다.", "#ff8fba", "random", "common", null)
};
export const SPECIAL_ABILITIES = {
    precision: definition("precision", SPECIAL_ABILITY, "정밀 보정", "Precision", "내 핸드의 점수에 ±1~3점 적용",
        "자신의 핸드에 -3~+3점의 보정값을 적용합니다. 보정 효과는 이번 라운드가 끝날 때까지 유지되며 특별 배당은 적용되지 않습니다.",
        "0을 제외한 정수 보정값을 선택합니다. 보정값을 포함해 에이스를 계산합니다.", "#77acff", "number", "rare", 5),
    nullify: definition("nullify", SPECIAL_ABILITY, "무효화", "Nullify", "상대 공개 카드 한 장을 0점으로 고정",
        "상대방의 공개 카드 한 장을 선택해 점수를 0으로 변경합니다. 카드의 종류와 문양은 유지되며 효과는 이번 라운드가 끝날 때까지 지속됩니다.",
        "이미 무효화된 카드와 최초 비공개 카드는 제외합니다. 공개 복제 카드도 선택할 수 있습니다.", "#ca9fff", "opponent", "epic", 8),
    insurance: definition("insurance", SPECIAL_ABILITY, "패배 보험", "Insurance", "점수 비교 패배 시 확정 베팅의 절반 반환",
        "이번 라운드에서 일반적인 점수 비교로 패배하면 최종 확정 베팅 금액의 50%를 돌려받습니다. Fold에는 적용되지 않습니다.",
        "확정한 초기·추가 베팅을 합산하며, 반환액의 소수점은 버립니다.", "#69e6b4", "none", "rare", 4)
};
export const ABILITY_CATALOG = { ...NORMAL_ABILITIES, ...SPECIAL_ABILITIES };
export const PRECISION_VALUES = [-3, -2, -1, 1, 2, 3];
