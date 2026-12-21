import { FIRST_MULTIPLAYER_RULES_VERSION } from "./multiplayer.js";

export const NORMAL_ABILITY = "ability";
export const SPECIAL_ABILITY = "special";
export const ABILITY_LABELS = { [NORMAL_ABILITY]: "랜덤 능력", [SPECIAL_ABILITY]: "스페셜 능력" };
export const ABILITY_RARITIES = { common: "일반", rare: "희귀", epic: "영웅", legendary: "전설" };
export const ABILITY_REWORK_VERSION = 7;
export const SPECIAL_CHOICE_RULES_VERSION = 8;
export const TURN_RULES_VERSION = 9;
export const GOLDEN_DOMINION_RULES_VERSION = 11;
export const CHAIN_SWAP_RULES_VERSION = 13;
export const CHAIN_SWAP = "chainSwap";
export const PASS_LIMIT = 2;
export const LEGACY_CHOICE = "choice";
export const SPECIAL_CHOICE = "specialChoice";
export const SPECIAL_CHOICE_CANDIDATES = 3;
export const isChoiceAbility = (type) => type === LEGACY_CHOICE || type === SPECIAL_CHOICE;

const definition = (id, category, name, english, short, help, condition, color, selection, rarity, price, extra = {}) => ({
    id, category, name, english, short, help, condition, color, selection, rarity, price, enabled: true, purchasable: price !== null, ...extra
});

export const NORMAL_ABILITIES = {
    undo: definition("undo", NORMAL_ABILITY, "되돌리기", "Undo", "내 공개 카드 중 무작위 한 장 제거",
        "내 공개 카드 중 무작위 한 장을 제거합니다. 음수 카드가 사라지면 내 점수가 오를 수 있고, 제거한 카드는 덱으로 돌아가지 않습니다.",
        "제거 후 두 장 이상을 남깁니다. 공개 복제 카드도 대상입니다.", "#72b5ff", "random", "common", null),
    redraw: definition("redraw", NORMAL_ABILITY, "재추첨", "Redraw", "마지막 공개 카드 다시 뽑기",
        "마지막으로 획득한 공개 카드를 덱의 새 카드 한 장으로 교체합니다. 덱에 카드가 한 장 이상 필요합니다.",
        "내 공개 카드와 덱의 새 카드가 필요합니다.", "#63dbca", "none", "common", null, { random: true }),
    reverse: definition("reverse", NORMAL_ABILITY, "반전", "Reverse", "무작위 내 공개 카드의 부호 반전",
        "내 공개 카드 중 무작위 한 장의 유효 점수 부호를 반전합니다. 이벤트 점수를 반영합니다.",
        "공개 카드 중 에이스와 0점으로 무효화된 카드는 제외합니다.", "#ff8f9c", "random", "common", null),
    swap: definition("swap", NORMAL_ABILITY, "교환", "Swap", "양쪽 공개 카드 한 장씩 교환",
        "양쪽 핸드에서 실제 공개 카드를 무작위로 한 장씩 골라 교환합니다. 이미 스탠드한 상대에게도 사용할 수 있고 카드 효과는 유지됩니다.",
        "양쪽 핸드에 복제 카드가 아닌 공개 카드가 있어야 합니다.", "#ffb478", "random", "common", null),
    copy: definition("copy", NORMAL_ABILITY, "복제", "Copy", "내 공개 카드 한 장 무작위 복제",
        "내 핸드에서 실제 공개 카드를 무작위로 한 장 골라 복제합니다. 복제 카드의 점수와 효과는 적용되며 행운의 숫자 보상에서는 제외합니다.",
        "내 핸드에 실제 공개 카드가 있고 카드를 추가할 수 있어야 합니다.", "#9ca7ff", "random", "common", null),
    goldenBlessing: definition("goldenBlessing", NORMAL_ABILITY, "황금의 축복", "Golden Blessing", "라운드 승자의 골드 보상 2배",
        "이번 라운드에 공통으로 승리 골드 보상 2배를 적용합니다. 누가 사용했든 승자가 보상을 받습니다. 황금의 권능과 함께 활성화되면 6배입니다.",
        "양쪽 모두 아직 이번 라운드에 황금의 축복을 사용하지 않았어야 합니다.", "#f3cb75", "none", "common", null),
    erase: definition("erase", NORMAL_ABILITY, "소거", "Erase", "상대 공개 카드 한 장 무작위 제거",
        "상대방의 공개 카드 중 무작위 한 장을 제거합니다. 제거된 카드는 덱으로 돌아가지 않습니다. 최초 두 장의 비공개 카드는 제거할 수 없습니다.",
        "공개 복제 카드도 대상입니다. 상대 핸드에는 제거 후 두 장 이상 남아야 합니다.", "#ff8fba", "random", "common", null),
    forcedDraw: definition("forcedDraw", NORMAL_ABILITY, "강제 드로우", "Forced Draw", "덱의 다음 공개 카드를 상대에게 지급",
        "덱의 카드 한 장을 상대에게 공개로 지급합니다. 카드에 따라 상대에게 이득이 될 수 있고 이미 스탠드한 상대에게도 적용됩니다.",
        "덱에 카드가 있고 상대 핸드에 한 장을 추가할 수 있어야 합니다.", "#7dd5e9", "none", "common", null, { random: true }),
    reroll: definition("reroll", NORMAL_ABILITY, "리롤", "Reroll", "내 공개 카드 전체 교체",
        "내 공개 카드 전부를 같은 수의 새 덱 카드로 교체합니다. 처음 받은 비공개 카드와 핸드 보정은 유지합니다.",
        "공개 카드가 한 장 이상 있고 덱에 같은 수의 카드가 남아 있어야 합니다.", "#6bd4cf", "none", "common", null, { random: true, minRules: TURN_RULES_VERSION }),
    donate: definition("donate", NORMAL_ABILITY, "기부", "Donate", "내 공개 카드 한 장을 무작위로 전달",
        "내 실제 공개 카드 중 무작위 한 장을 상대에게 넘깁니다. 양쪽 점수와 스탠드한 상대의 버스트를 다시 계산합니다.",
        "내 핸드에 두 장 이상 남고 상대 핸드에 한 장을 추가할 수 있어야 합니다.", "#edb78b", "random", "common", null),
    [CHAIN_SWAP]: definition(CHAIN_SWAP, NORMAL_ABILITY, "연쇄 교환", "Chain Swap", "세 참가자의 공개 카드 순환 교환",
        "상대 두 명을 순서대로 고릅니다. 서버가 세 사람의 실제 공개 카드를 한 장씩 골라 나 → 첫 번째 상대 → 두 번째 상대 → 나의 순서로 옮깁니다. 상대의 보호막이 선택되면 모든 교환이 차단됩니다.",
        "기권하지 않은 참가자가 세 명 이상이고, 세 사람 모두 실제 공개 카드가 한 장 이상 필요합니다.", "#78dec4", "random", "common", null,
        { minRules: CHAIN_SWAP_RULES_VERSION, minPlayers: 3, opponentCount: 2 })
};

export const SPECIAL_ABILITIES = {
    insurance: definition("insurance", SPECIAL_ABILITY, "패배 보험", "Insurance", "점수 비교 패배 시 확정 베팅의 절반 반환",
        "이번 라운드에서 일반적인 점수 비교로 패배하면 최종 확정 베팅 금액의 50%를 돌려받습니다. Fold에는 적용되지 않습니다.",
        "확정한 초기·추가 베팅을 합산하며, 반환액의 소수점은 버립니다.", "#69e6b4", "none", "rare", 1),
    nullify: definition("nullify", SPECIAL_ABILITY, "무효화", "Nullify", "정산 시 상대에게 불리할 때만 0점",
        "상대 공개 카드 한 장을 지정합니다. 정상 정산에서 상대 핸드가 약해질 때만 0점으로 만들며, 발동하지 않으면 능력 한 개를 돌려받습니다.",
        "최초 비공개 카드와 이미 무효화된 카드를 제외합니다. 공개 복제 카드도 지정할 수 있습니다.", "#ca9fff", "opponent", "epic", 2, { safe: true }),
    surgicalRemoval: definition("surgicalRemoval", SPECIAL_ABILITY, "정밀 제거", "Surgical Removal", "직접 고른 내 공개 카드 한 장 제거",
        "내 공개 카드 중 원하는 한 장을 제거합니다. 제거 후 예상 점수를 보고 확정할 수 있습니다.",
        "공개 복제 카드도 고를 수 있습니다. 제거 후 두 장 이상이 남고, 특별 배당 자격은 복원되지 않습니다.", "#8ee5d7", "own", "epic", 2),
    precision: definition("precision", SPECIAL_ABILITY, "정밀 보정", "Precision", "내 핸드의 점수에 ±1~3점 적용",
        "자신의 핸드에 -3~+3점의 보정값을 적용합니다. 보정 효과는 이번 라운드가 끝날 때까지 유지되며 특별 배당은 적용되지 않습니다.",
        "0을 제외한 정수 보정값을 선택합니다. 보정값을 포함해 에이스를 계산합니다.", "#77acff", "number", "legendary", 3),
    steal: definition("steal", SPECIAL_ABILITY, "강탈", "Steal", "안전 발동 시 상대 공개 카드 한 장 획득",
        "상대의 실제 공개 카드 한 장을 지정합니다. 정상 정산에서 안전 조건을 충족하면 가져오고, 발동하지 않으면 능력 한 개를 돌려받습니다.",
        "복제 카드는 제외합니다. 양쪽 카드 수 제한을 지키고, 내 핸드가 약해지거나 상대가 강해지는 경우에는 발동하지 않습니다.", "#f6ad8d", "opponent", "legendary", 3, { safe: true }),
    [SPECIAL_CHOICE]: definition(SPECIAL_CHOICE, SPECIAL_ABILITY, "선택", "Choice", `덱의 ${SPECIAL_CHOICE_CANDIDATES}장 중 한 장 획득`,
        "나만 보는 세 장의 예상 점수를 비교해 한 장을 공개로 가져옵니다. 남은 두 장은 폐기하고 후보를 확인할 때 능력이 소모됩니다.",
        "덱에 실제 카드 세 장이 필요하며 내 핸드에 한 장을 추가할 수 있어야 합니다.", "#c0a4ff", "candidates", "epic", 2),
    shield: definition("shield", SPECIAL_ABILITY, "보호막", "Shield", "내 공개 카드 한 장 보호",
        "라운드가 끝날 때까지 고른 공개 카드에 대한 상대의 제거·교환·무효화·강탈을 막습니다.",
        "내 공개 카드 한 장을 고릅니다. 카드가 내 핸드를 떠나면 보호가 끝납니다.", "#a2d2ff", "own", "rare", 1, { minRules: TURN_RULES_VERSION }),
    reorder: definition("reorder", SPECIAL_ABILITY, "재배치", "Reorder", "덱의 다음 세 장 순서 변경",
        "본인만 덱의 다음 세 장을 확인해 등장 순서를 정합니다. 세 장 모두 공용 덱에 남습니다.",
        "덱에 세 장이 필요합니다. 후보 확인 때 소모하며 원래 순서로도 확정할 수 있습니다.", "#bab5ff", "candidates", "epic", 2, { minRules: TURN_RULES_VERSION }),
    goldenGrace: definition("goldenGrace", SPECIAL_ABILITY, "황금의 권능", "Golden Dominion", "라운드 승자의 골드 보상 3배",
        "이번 라운드에 공통으로 승리 골드 보상 3배를 적용합니다. 상대방이 이기면 상대방이 받습니다. 황금의 축복과 함께 활성화되면 6배입니다.",
        "라운드당 한 번 활성화할 수 있습니다. 일반·내추럴·폴드 승리에 적용합니다.", "#ffcd65", "none", "epic", 2, { minRules: TURN_RULES_VERSION }),
    fusion: definition("fusion", SPECIAL_ABILITY, "융합", "Fusion", "공개 카드 두 장의 점수 평균",
        "내 공개 카드 두 장을 없애고 실제 기여도의 평균을 정수로 절삭한 융합 카드 한 장을 만듭니다.",
        "서로 다른 내 공개 카드 두 장을 고릅니다. 에이스의 현재 기여도와 이벤트를 적용합니다.", "#d3a1fa", "pair", "epic", 2, { minRules: TURN_RULES_VERSION }),
    failSafe: definition("failSafe", SPECIAL_ABILITY, "안전장치", "Fail Safe", "다음 히트의 목표 초과 카드 폐기",
        "다음 일반 히트 한 번에 적용합니다. 새 카드를 포함한 점수가 목표를 넘으면 그 카드를 버립니다.",
        "턴을 넘겨도 예약은 유지합니다. 새 카드가 남든 폐기되든 한 번의 히트에서 종료합니다.", "#8fe1b7", "none", "epic", 2, { minRules: TURN_RULES_VERSION })
};
export const waitsForCards = (type) => isChoiceAbility(type) || type === "reorder";
export const ABILITY_CATALOG = {
    ...NORMAL_ABILITIES, ...SPECIAL_ABILITIES,
    [LEGACY_CHOICE]: definition(LEGACY_CHOICE, NORMAL_ABILITY, "선택", "Choice", "덱의 두 장 중 한 장 선택",
        "다음 두 장을 본인만 확인합니다. 고른 카드는 내게, 나머지는 상대에게 공개로 배분합니다. 후보를 확인할 때 능력이 소모됩니다.",
        "덱에 두 장이 있으며 양쪽 핸드에 한 장씩 추가할 수 있어야 합니다.", "#c0a4ff", "candidates", "common", null)
};
export const abilityGuidePath = (type) => `/guide/${ABILITY_CATALOG[type].category === SPECIAL_ABILITY ? "special-abilities" : "abilities"}#${type}`;
export const PRECISION_VALUES = [-3, -2, -1, 1, 2, 3];

const legacyDetails = {
    undo: { selection: "none", short: "마지막 공개 카드 제거", help: "마지막 공개 카드를 제거합니다. 핸드에 두 장 이상이 남아야 합니다." },
    choice: { help: "덱의 다음 두 장을 본인만 확인하고 한 장을 고릅니다. 고르지 않은 카드는 버립니다.", condition: "덱에 두 장이 있고 내 핸드에 한 장을 추가할 수 있어야 합니다." },
    reverse: { selection: "none", short: "마지막 공개 카드의 부호 반전", help: "마지막 공개 카드의 유효 점수 부호를 반전합니다.", condition: "마지막 공개 카드가 에이스 이외의 카드여야 합니다." },
    swap: { selection: "both", help: "양쪽 핸드의 실제 공개 카드를 직접 하나씩 골라 교환합니다. 카드 효과는 유지됩니다." },
    copy: { selection: "own", short: "직접 고른 내 공개 카드 복제", help: "내 핸드의 실제 공개 카드 한 장을 선택해 복제합니다." },
    nullify: { safe: false, short: "상대 공개 카드 한 장을 0점으로 고정", help: "선택한 상대 공개 카드의 점수를 즉시 0으로 바꿉니다." }
};
const multiplayerDetails = {
    swap: { short: "지정한 상대와 공개 카드 한 장씩 교환", help: "활동 중인 상대 한 명을 지정합니다. 서버가 두 핸드의 실제 공개 카드를 한 장씩 골라 교환하며 카드 효과를 유지합니다." },
    erase: { short: "지정한 상대의 공개 카드 한 장 제거", help: "활동 중인 상대 한 명을 지정합니다. 서버가 제거 가능한 공개 카드 한 장을 고릅니다. 제거된 카드는 덱에 돌아가지 않습니다." },
    forcedDraw: { short: "지정한 상대에게 덱의 카드 한 장 지급", help: "활동 중인 상대 한 명을 지정해 덱의 다음 카드 한 장을 공개로 지급합니다. 상대가 스탠드했다면 다시 행동할 수 있습니다." },
    donate: { short: "지정한 상대에게 내 공개 카드 한 장 전달", help: "활동 중인 상대 한 명을 지정합니다. 서버가 내 실제 공개 카드 한 장을 골라 그 사람에게 넘깁니다." },
    goldenBlessing: { condition: "이번 라운드의 아무 참가자도 아직 황금의 축복을 활성화하지 않았어야 합니다." },
    goldenGrace: { help: "이번 라운드의 모든 승리자에게 골드 3배를 적용합니다. 누가 활성화했든 승리자가 받고, 황금의 축복과 함께 활성화되면 6배입니다." },
    nullify: { help: "상대 한 명의 공개 카드 한 장을 지정합니다. 정산에서 예약 순서에 따라 양쪽 손패 강도를 검증하고, 발동하지 않으면 능력 한 개를 돌려받습니다." },
    steal: { help: "상대 한 명의 실제 공개 카드 한 장을 지정합니다. 정산에서 카드가 원래 대상에게 있고 안전 조건을 충족하면 가져오며, 미발동 시 능력 한 개를 돌려받습니다." }
};
export const abilityDefinition = (type, rulesVersion = GOLDEN_DOMINION_RULES_VERSION) => {
    const ability = ABILITY_CATALOG[type];
    if (rulesVersion >= FIRST_MULTIPLAYER_RULES_VERSION && Object.hasOwn(multiplayerDetails, type)) return { ...ability, ...multiplayerDetails[type] };
    if (rulesVersion < GOLDEN_DOMINION_RULES_VERSION && type === "goldenGrace") return { ...ability,
        short: "내 승리 골드 보상 3배", help: "이 게임에서는 이 능력을 사용한 플레이어가 이길 때 승리 골드가 3배입니다. 황금의 축복과 함께 적용되면 6배입니다.",
        condition: "사용자의 일반·내추럴·폴드 승리에 적용합니다." };
    if (rulesVersion < GOLDEN_DOMINION_RULES_VERSION && type === "goldenBlessing") return { ...ability,
        help: "이번 라운드의 승자는 사용한 사람과 관계없이 승리 골드 2배를 받습니다." +
            (rulesVersion >= TURN_RULES_VERSION ? " 승자가 황금의 권능을 사용한 경우 두 효과가 함께 적용됩니다." : "") };
    return rulesVersion < ABILITY_REWORK_VERSION && Object.hasOwn(legacyDetails, type) ? { ...ability, ...legacyDetails[type] } : ability;
};
