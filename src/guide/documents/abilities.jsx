import { Link } from "react-router-dom";
import styled from "styled-components";

import { ABILITY_LABELS, ABILITY_RARITIES, ABILITY_REWORK_VERSION, abilityDefinition, abilityGuidePath, LEGACY_CHOICE, NORMAL_ABILITIES,
    GOLDEN_DOMINION_RULES_VERSION, NORMAL_ABILITY, SPECIAL_ABILITIES, SPECIAL_ABILITY, SPECIAL_CHOICE, TURN_RULES_VERSION } from "../../../shared/abilities.js";
import { ABILITY_REROLL_COST } from "../../../shared/economy.js";
import { AbilityIcon } from "@/components/abilities/AbilityCard";
import { ABILITY_COUNT_RANGE, DEFAULTS, HAND_LIMIT } from "@/constants/app";
import { GuideContents, GuideExample, GuideNote, GuideTable, Section } from "@/guide/GuideContent";
import { newAbilityDetails, newAbilityVisuals } from "@/guide/documents/turnAbilities";

const randomDetails = {
    undo: {
        text: "내 핸드에 카드가 세 장 이상이고 공개 카드가 있을 때 사용합니다. 사용을 누르면 공개 카드 중 한 장이 즉시 무작위로 빠집니다. 복제본도 대상입니다. 제거한 카드는 다시 뽑을 수 없고, 추가 카드를 뽑기 전의 특별 배당 자격도 돌아오지 않습니다.",
        examples: [["위험한 양수 카드 줄이기", "목표 25점, 내 최초 K·9에 공개 8과 2가 있어 29점입니다.", "되돌리기를 사용해 공개 8이 뽑힙니다.", "8이 빠져 21점입니다. 공개 2가 뽑혔다면 27점으로 여전히 목표를 초과합니다. 음수 카드가 빠지면 합계가 오를 수 있습니다."]]
    },
    redraw: {
        text: "내 공개 카드와 남은 덱 카드 한 장이 필요합니다. 사용하면 핸드에서 가장 뒤에 들어온 공개 카드 한 장을 버리고, 덱의 다음 카드를 공개로 한 장 받습니다. 버릴 대상은 정해져 있고 새 카드가 무엇인지는 뽑기 전까지 알 수 없습니다. 핸드의 장수는 유지됩니다.",
        examples: [["마지막 공개 카드를 다른 카드로", "목표 25점, 내 최초 카드 K·9와 마지막 공개 8로 27점입니다.", "재추첨을 사용해 8을 버리고 덱에서 −2를 받습니다.", "합계가 17점으로 내려가 유효 점수가 됩니다. 더 큰 카드가 나오면 목표를 계속 넘길 수도 있습니다."]]
    },
    reverse: {
        text: "내 공개 카드 중 에이스와 무효화된 카드를 제외한 후보에서 한 장을 무작위로 고릅니다. 복제본도 대상으로 들어갑니다. 카드의 랭크와 장수는 유지하고 이벤트를 적용한 카드 점수의 부호를 즉시 바꿉니다. 음수가 선택되면 양수로 바뀝니다.",
        examples: [
            ["4점을 반전해 유효 점수로", "목표 27점, 내 최초 10·K와 공개 6·4로 30점입니다.", "반전을 사용해 4가 선택됩니다.", "4가 −4로 바뀌어 22점이 됩니다."],
            ["유효한 점수가 낮아지는 경우", "목표 27점, 내 최초 10·K와 공개 6으로 26점입니다.", "공개 6을 반전합니다.", "6이 −6으로 바뀌어 14점이 됩니다. 유효한 상태에서 양수 카드의 반전은 상대에게 유리할 수 있습니다."]
        ]
    },
    swap: {
        text: "양쪽에 실제 공개 카드가 적어도 한 장씩 필요합니다. 각각 한 장을 무작위로 골라 즉시 맞바꿉니다. 복제본은 대상에서 제외합니다. 카드에 붙은 반전 등의 효과를 함께 옮기고, 에이스는 새 핸드에서 다시 계산합니다. 상대가 스탠드한 뒤에도 가능하며 양쪽 장수는 유지됩니다.",
        examples: [["이미 스탠드한 상대와 양수·음수 교환", "목표 26점, 상대의 최초 K·10과 공개 −2는 18점입니다. 내 최초 10·9와 공개 8은 27점입니다.", "내 8과 상대의 −2가 교환됩니다.", "나는 17점으로 복구하고 상대는 28점으로 버스트가 됩니다. 상대에게 카드 차례가 돌아가지는 않습니다. 카드 조합에 따라 반대로 상대가 유리해질 수도 있습니다."]]
    },
    copy: {
        text: "내 실제 공개 카드 중 한 장을 무작위로 골라 새 공개 카드로 추가합니다. 최초 두 장과 이미 만든 복제본은 대상에서 제외합니다. 반전 등 카드 효과를 그대로 복사하고 에이스는 합계에 맞춰 다시 계산합니다. 덱은 줄지 않으며 제한된 선택에서는 내 자리가 필요합니다. 행운의 숫자는 실제 원본만 셉니다.",
        examples: [["음수 카드 한 장 더 만들기", "목표 24점, 내 최초 10·K와 공개 8·−2로 26점입니다.", "복제를 사용해 공개 −2가 선택됩니다.", "−2 복제본이 더해져 24점입니다. 8이 선택됐다면 34점이 됩니다."]]
    },
    goldenBlessing: {
        text: "카드 선택 없이 활성화합니다. 두 사람을 합쳐 라운드당 한 번만 켤 수 있습니다. 점수 비교 또는 폴드로 승자가 나오면 승자의 골드가 1개에서 2개로 늘어납니다. 점수와 베팅 칩은 그대로이며, 무승부나 취소에는 골드가 없고 사용분은 유지됩니다.",
        examples: [["사용한 사람과 보상받는 사람이 다른 경우", "아직 누구도 황금의 축복을 사용하지 않았습니다.", "내 차례에 켠 뒤 폴드합니다.", "상대는 폴드 승리의 칩 정산과 함께 골드 2개를 받습니다. 나는 골드를 받지 않습니다."]]
    },
    erase: {
        text: "상대 핸드에 세 장 이상과 공개 카드가 있어야 합니다. 복제본을 포함한 상대 공개 카드 중 한 장을 즉시 무작위로 제거합니다. 상대가 이미 스탠드했어도 처리하며, 제거 후 두 장 이상이 남습니다. 목표 초과를 해소하거나 낮은 점수를 올려 상대에게 유리해질 수 있습니다.",
        examples: [
            ["상대의 유효 점수 낮추기", "목표 25점, 스탠드한 상대의 최초 10·9와 공개 5는 24점입니다.", "소거를 사용합니다.", "유일한 공개 카드인 5가 빠져 19점이 됩니다. 내 점수가 22점이라면 이 상태로 스탠드해 이길 수 있습니다."],
            ["제거가 상대에게 유리해지는 경우", "목표 25점, 상대의 최초 10·K와 공개 7·−1은 26점입니다.", "소거를 사용해 공개 카드 한 장이 선택됩니다.", "7이 빠지면 19점으로 복구합니다. −1이 빠졌다면 27점으로 계속 버스트입니다. 상대의 스탠드는 유지됩니다."]
        ]
    },
    forcedDraw: {
        text: "덱에 한 장이 남아 있고 상대가 한 장을 추가할 수 있을 때 사용합니다. 덱의 다음 카드를 바로 상대에게 공개로 줍니다. 직접 고르는 단계는 없으며 상대의 스탠드 상태는 유지됩니다. 내 카드와 베팅은 유지됩니다.",
        examples: [["서 있던 상대가 새 카드를 받는 경우", "목표 25점, 이미 스탠드한 상대의 점수가 24점입니다.", "강제 드로우를 사용해 상대가 5를 받습니다.", "에이스나 다른 점수 효과가 없다면 상대는 29점으로 버스트입니다. −3이 나왔다면 21점이 됩니다. 이미 초과한 상대에게 음수가 나오면 복구시킬 수도 있습니다."]]
    },
    donate: {
        text: "내 핸드에 제거 후 두 장 이상이 남고 상대 핸드에 받을 자리가 있어야 합니다. 내 실제 공개 카드에서 무작위로 한 장을 골라 상대에게 즉시 넘깁니다. 복제본은 제외하며 옮긴 카드의 효과를 유지합니다. 상대가 스탠드했어도 양쪽 점수를 다시 계산합니다.",
        examples: [["내가 넘긴 양수 카드로 상대 버스트", "목표 25점, 내 최초 10·K와 공개 7로 27점입니다. 상대는 최초 10·9에서 스탠드했습니다.", "기부로 내 공개 7을 상대에게 넘깁니다.", "나는 20점으로 복구하고 상대는 26점으로 버스트가 됩니다. 음수가 선택되면 내 점수가 오르고 상대 점수가 내려갈 수 있습니다."]]
    }
};

const specialDetails = {
    insurance: {
        text: "내 카드 차례에 카드를 지정하지 않고 사용해 이번 라운드의 보험을 켭니다. 보관함 수량은 즉시 한 개 줄어듭니다. 정상 점수 비교에서 패배하면 최종 확정 베팅의 절반을 돌려받습니다. 내추럴에 밀려 같은 점수로 패배한 경우와 버스트 패배에도 적용됩니다. 초기 베팅과 수락된 추가 베팅을 합산하며 소수점은 버립니다. 현재의 10칩 단위 베팅에서는 정수로 떨어집니다.",
        note: "승리·무승부·폴드·취소에는 보험 지급과 능력 반환이 없습니다. 무승부에는 정산에서 원금이, 미정산 취소에는 실제 차감액이 반환됩니다. 두 사람이 모두 버스트면 무승부입니다.",
        examples: [["보험을 쓴 뒤 베팅을 더한 경우", "초기 베팅 100칩을 확정하고 패배 보험을 사용했습니다.", "이후 양쪽이 총 270칩까지 베팅하고, 나는 정상 정산에서 낮은 점수 또는 버스트로 패배합니다.", "보험으로 135칩을 돌려받아 순손익은 −135칩입니다. 같은 확정액에서 폴드한다면 보험은 0칩이고 순손익은 −270칩입니다."]]
    },
    nullify: {
        text: "상대 테이블에서 아직 무효화되지 않은 공개 카드 한 장을 골라 사용을 확정합니다. 공개 복제본도 고를 수 있습니다. 정산 전에는 대상만 표시합니다. 정상 정산에서 상대 핸드가 약해지면 카드가 원래 랭크와 문양을 가진 채 0점으로 표시됩니다. 핸드의 자리도 그대로입니다. 실제 카드의 원래 랭크는 행운의 숫자에서 여전히 셉니다.",
        note: "대상이 상대 핸드에서 제거되거나 다른 쪽으로 이동했거나 먼저 적용된 효과로 무효화됐다면 정상 정산에서 반환합니다. 음수를 0으로 만들거나 에이스를 재계산해 상대가 강해져도 반환합니다. 합계가 달라져도 양쪽 강도가 그대로라면 반환합니다.",
        examples: [
            ["상대의 유효 점수를 낮추는 경우", "목표 27점, 내 점수 24점, 상대는 10·9와 공개 7로 26점입니다.", "상대의 공개 7을 예약합니다.", "정산에서 7이 0점이 되어 상대가 19점으로 내려갑니다. 나는 24점으로 이기고 능력 한 개를 소비합니다."],
            ["상대가 복구되거나 계속 버스트인 경우", "목표 27점입니다. 상대는 최초 K·10과 공개 5·5로 30점이며, 정산까지 그대로입니다.", "상대의 공개 5 한 장을 예약합니다.", "5를 0점으로 만들면 25점으로 복구하므로 미발동하고 한 개를 돌려받습니다. 가령 상대가 33점에서 공개 5를 놓고 28점이 되는 경우에도 둘 다 버스트 강도라서 미발동합니다."],
            ["예약한 카드가 사라진 경우", "상대 공개 7을 무효화 대상으로 예약한 뒤 상대에게 카드 차례가 돌아갑니다.", "상대가 정밀 제거로 그 7을 버립니다.", "정상 정산에서 대상이 없어 무효화 한 개가 돌아옵니다. 폴드나 취소로 끝났다면 예약분은 소모됩니다."]
        ]
    },
    surgicalRemoval: {
        text: "내 핸드에 세 장 이상이 있을 때 공개 카드 한 장을 직접 고릅니다. 복제본도 선택할 수 있습니다. 게임 화면의 내 예상 점수를 확인한 뒤 사용하면 카드를 즉시 제거하고 보관함에서 한 개를 씁니다. 최소 두 장을 남겨야 하며, 추가 카드를 빼도 최초 두 장의 특별 배당 자격은 돌아오지 않습니다. 제한된 선택에서는 카드 한 장을 받을 자리를 만들 수 있고, 제거한 카드는 행운의 숫자 보상에서 빠집니다.",
        examples: [["공개 카드만 골라 버스트 복구", "목표 21점, 내 최초 A·K에 공개 8과 4가 있어 23점입니다.", "공개 8을 고르고 예상 점수 15점을 확인한 뒤 확정합니다.", "즉시 15점이 되어 계속 플레이할 수 있습니다. 이어 공개 4까지 다른 효과로 없애 21점이 되어도 일반 점수로 비교합니다."]]
    },
    precision: {
        text: "카드 대신 보정값 −3·−2·−1·+1·+2·+3 중 하나를 고릅니다. 예상 점수를 확인한 뒤 확정하면 보관함에서 차감하고 이번 라운드 내내 내 핸드 합계에 적용합니다. 카드 자체의 랭크와 점수는 유지되며, 보정값을 포함해 에이스를 다시 계산합니다. 최초 두 장이 내추럴이었더라도 일반 핸드로 비교합니다.",
        examples: [
            ["1점을 더했는데 합계가 내려가는 경우", "목표 25점, 내 A·K·4는 25점입니다.", "+1을 선택해 확정합니다.", "A를 11점으로 두면 26점이라 A를 1점으로 바꿉니다. 최종은 1 + 10 + 4 + 1 = 16점입니다. 이후 카드 변경에도 +1이 남습니다."],
            ["최초 두 장의 특별 배당 자격", "목표 21점, 처음 받은 A·K는 내추럴 블랙잭입니다.", "−1 보정을 사용합니다.", "20점의 일반 핸드로 비교합니다. 정밀 보정 수량은 사용 시 소비됩니다."]
        ]
    },
    steal: {
        text: "상대의 실제 공개 카드 한 장을 고릅니다. 상대에게 두 장 이상 남고 제한된 선택에서는 내 핸드에 받을 자리가 있어야 합니다. 복제본과 최초 비공개 카드는 고를 수 없습니다. 정산 전에는 대상만 표시되며, 예상 점수는 발동을 가정한 내 점수입니다. 발동하면 카드의 랭크·문양과 반전·무효화 상태까지 내 핸드로 옮기고 두 핸드를 다시 계산합니다. 받은 쪽에는 추가 카드로 반영되어 내추럴 자격에도 영향을 줍니다.",
        note: "정산 시 대상이 지정한 상대에게 없거나 카드 수 조건이 달라졌으면 정상 정산에서 반환합니다. 내 핸드가 약해지거나 상대가 강해져도 반환합니다. 한쪽 강도가 그대로여도 다른 쪽이 사용자에게 유리해지면 발동합니다.",
        examples: [
            ["가져오면 양쪽 강도가 유리하게 바뀌는 경우", "목표 27점, 나는 최초 10·9로 19점, 상대는 최초 10·8과 공개 7로 25점입니다.", "상대의 공개 7을 예약합니다.", "정산에서 7이 내게 이동해 나는 26점, 상대는 18점이 됩니다. 능력은 소모됩니다."],
            ["내가 버스트가 되거나 상대가 복구되는 경우", "목표 27점, 내 점수가 24점이고 상대의 공개 7을 예약할 수 있습니다. 두 핸드에 에이스가 없습니다.", "공개 7을 예약하고 그대로 정상 정산합니다.", "내가 31점으로 버스트가 되므로 반환합니다. 반대로 내 점수가 19점이어도 상대가 30점에서 23점으로 복구한다면 상대가 강해져 반환합니다."],
            ["내 점수가 그대로여도 발동하는 경우", "목표 27점, 내 A·6·5는 22점입니다. 상대 7·8·공개 10은 25점입니다.", "공개 10을 예약합니다.", "10을 받으면 내 A가 1점이 되어 내 점수는 22점 그대로입니다. 상대는 15점으로 약해져 강탈이 발동합니다."],
            ["양쪽 점수가 모두 그대로인 경우", "목표 27점, 내 A·6·5와 상대 A·6·5·공개 10이 모두 22점입니다.", "상대의 공개 10을 예약합니다.", "10을 받으면 내 A가 11점에서 1점으로, 상대 A는 1점에서 11점으로 바뀝니다. 두 핸드의 강도가 그대로여서 능력이 반환됩니다."],
            ["정산에서 대상이 없어지는 경우", "내가 상대의 실제 공개 카드를 예약했고 상대에게 아직 카드 차례가 남았습니다.", "상대가 정밀 제거로 예약된 카드를 없앱니다.", "정상 정산에서 이동할 카드가 없어 강탈 한 개가 돌아옵니다."]
        ]
    },
    [SPECIAL_CHOICE]: {
        text: `내 카드 차례에 ‘후보 카드 보기’를 누르면 보관함에서 능력 한 개가 빠지고 서버가 덱의 다음 실제 카드 세 장을 확정합니다. 각 카드를 받았을 때의 예상 점수를 본인만 볼 수 있습니다. 한 장을 고르고 ‘선택한 카드 받기’를 누르면 내 공개 핸드에 즉시 들어갑니다. 남은 두 장은 폐기하며 상대에게 카드를 주지 않습니다.`,
        condition: `덱에 세 장이 남아 있고 내 핸드에 카드 한 장을 더 넣을 수 있어야 합니다. 제한된 선택에서는 현재 ${HAND_LIMIT - 1}장까지 사용할 수 있고 상대 핸드의 장수와 관계없이 선택할 수 있습니다. 이미 랜덤 능력을 썼어도 사용할 수 있습니다. 능력 봉쇄나 스페셜 능력을 이미 쓴 라운드에는 사용할 수 없습니다.`,
        note: "후보 확인 뒤 취소나 재추첨은 할 수 없습니다. 새로고침하거나 재접속해도 같은 세 장이 표시되며 그중 하나를 받아야 카드 조작과 베팅을 이어갈 수 있습니다. 게임을 종료하면 미정산 베팅은 환급되지만 소모된 선택은 돌아오지 않습니다. 연출을 닫아도 후보는 유지됩니다.",
        examples: [
            ["정확한 목표 점수에 도달", "목표 27점, 10·9·4로 23점입니다. 에이스나 점수 변경 효과가 없습니다.", "4·8·−2의 예상 점수는 각각 27·31·21점입니다. 4를 골라 받습니다.", "4가 공개 카드로 들어가 27점이 됩니다. 8과 −2는 폐기합니다."],
            ["목표 초과 상태에서 복구", "목표 27점, 10·K·Q로 30점입니다. 점수 변경 효과는 없습니다.", "후보 5·−1·−3 중 −3을 고릅니다.", "−3이 공개 카드로 들어가 27점으로 복구됩니다."],
            ["세 후보 모두 목표를 넘기는 경우", "목표 27점, 10·K·6으로 26점입니다. 에이스나 점수 변경 효과는 없습니다.", "5·8·10이 후보로 나오고 각각 31·34·36점이 예상됩니다. 5를 고릅니다.", "31점이라 여전히 목표를 초과합니다. 후보 확인 때 능력을 이미 소비했으므로 세 장 중 한 장을 받아야 다음 행동을 할 수 있습니다."]
        ]
    }
};

const legacyChoice = {
    text: `규칙 7에서 이미 받은 랜덤 선택은 해당 게임까지 두 장을 보여 줍니다. 고른 카드는 내게, 남은 카드는 상대에게 공개로 들어갑니다. 제한된 선택에서 어느 쪽이든 이미 ${HAND_LIMIT}장이면 사용할 수 없습니다.`,
    examples: [["나에게 필요한 카드와 상대에게 갈 카드", "목표 27점, 내 카드가 10·9로 19점입니다. 상대는 이미 스탠드했습니다.", "후보 −2와 8 중 8을 고릅니다.", "내 점수는 27점입니다. 상대는 공개 −2를 받아 점수를 다시 계산하지만 스탠드 상태는 유지합니다. −2를 골랐다면 내 점수는 17점이 되고 상대가 8을 받습니다."]]
};

const visuals = {
    undo: [{ target: 25, cards: { situation: [{ cards: ["K♠", "9♥", "8♣", "2♦"] }], result: [{ cards: ["K♠", "9♥", "2♦"] }] },
        changes: [["내 점수", "29점", "21점"]], outcome: { label: "유효 점수로 복구", tone: "positive" } }],
    redraw: [{ target: 25, cards: { situation: [{ cards: ["K♠", "9♥", "8♣"] }], action: [{ label: "교체해 받은 카드", cards: ["-2♦"] }],
        result: [{ cards: ["K♠", "9♥", "-2♦"] }] }, changes: [["내 점수", "27점", "17점"]], outcome: { label: "유효 점수로 복구", tone: "positive" },
        note: "새 카드가 무엇일지는 교체 전까지 알 수 없습니다." }],
    reverse: [{ target: 27, cards: { action: [{ label: "반전할 공개 카드", cards: ["4♦"] }], result: [{ cards: [{ rank: "4", suit: "♦", reversed: true, points: -4 }] }] },
        changes: [["내 점수", "30점", "22점"]] }, { target: 27, changes: [["내 점수", "26점", "14점"]], outcome: { label: "유효 점수 하락", tone: "negative" } }],
    swap: [{ target: 26, cards: { action: [{ label: "교환하는 공개 카드", cards: ["8♣", "-2♦"] }], result: [{ label: "내 핸드", cards: ["10♠", "9♥", "-2♦"] },
        { label: "상대 핸드", cards: ["K♦", "10♥", "8♣"] }] }, changes: [["내 점수", "27점", "17점"], ["상대 점수", "18점", "28점"]] }],
    copy: [{ target: 24, cards: { result: [{ label: "원본과 복제본", cards: ["-2♦", { rank: "-2", suit: "♦", copy: true }] }] }, changes: [["내 점수", "26점", "24점"]] }],
    goldenBlessing: [{ changes: [["승자 골드 보상", "1골드", "2골드"]] }],
    erase: [{ target: 25, cards: { situation: [{ label: "상대 핸드", cards: ["10♠", "9♥", "5♣"] }], result: [{ label: "제거 후", cards: ["10♠", "9♥"] }] },
        changes: [["상대 점수", "24점", "19점"]] }, { target: 25, changes: [["상대 점수", "26점", "19점"]], outcome: { label: "상대가 유효 점수로 복구", tone: "negative" } }],
    forcedDraw: [{ target: 25, cards: { action: [{ label: "상대에게 지급한 카드", cards: ["5♥"] }] }, changes: [["상대 점수", "24점", "29점"]] }],
    donate: [{ target: 25, cards: { action: [{ label: "상대에게 건넨 카드", cards: ["7♥"] }], result: [{ label: "상대 핸드", cards: ["10♥", "9♦", "7♥"] }] },
        changes: [["내 점수", "27점", "20점"], ["상대 점수", "19점", "26점"]] }],
    insurance: [{ changes: [["패배 순손익", "−270칩", "보험 적용 후 −135칩"]] }],
    nullify: [{ target: 27, cards: { situation: [{ label: "상대 핸드", cards: ["10♠", "9♥", "7♦"] }], result: [{ cards: ["10♠", "9♥", { rank: "7", suit: "♦", nullified: true, points: 0 }] }] },
        changes: [["상대 점수", "26점", "19점"]], outcome: { label: "정산에서 발동", tone: "positive" } },
        { target: 27, outcome: { label: "미발동 · 무효화 1개 반환", tone: "neutral" } },
        { outcome: { label: "대상 없음 · 정상 정산 시 반환", tone: "neutral" } }],
    surgicalRemoval: [{ target: 21, cards: { situation: [{ cards: ["A♠", "K♥", "8♣", "4♦"] }], result: [{ cards: ["A♠", "K♥", "4♦"] }] }, changes: [["내 점수", "23점", "15점"]] }],
    precision: [{ target: 25, changes: [["내 점수", "25점", "16점"]] }, { target: 21, changes: [["내 점수", "21점", "20점"]] }],
    steal: [{ target: 27, cards: { situation: [{ label: "내 핸드", cards: ["10♠", "9♥"] }], result: [{ label: "내 핸드", cards: ["10♠", "9♥", "7♦"] }] },
        changes: [["내 점수", "19점", "26점"], ["상대 점수", "25점", "18점"]] },
        { target: 27, outcome: { label: "미발동 · 강탈 1개 반환", tone: "neutral" } }, { target: 27, changes: [["상대 점수", "25점", "15점"]] }],
    [SPECIAL_CHOICE]: [
        { target: 27, cards: { situation: [{ cards: ["10♠", "9♥", "4♣"] }], action: [{ label: "나만 보는 후보", cards: ["4♥", "8♣", "-2♦"] }],
            result: [{ label: "내 핸드에 추가", cards: ["4♥"] }] }, changes: [["내 점수", "23점", "27점"]], outcome: { label: "목표 달성", tone: "positive" } },
        { target: 27, cards: { action: [{ label: "나만 보는 후보", cards: ["5♥", "-1♣", "-3♦"] }], result: [{ cards: ["-3♦"] }] },
            changes: [["내 점수", "30점", "27점"]], outcome: { label: "목표 초과에서 복구", tone: "positive" } },
        { target: 27, cards: { action: [{ label: "나만 보는 후보", cards: ["5♥", "8♣", "10♦"] }] },
            changes: [["내 점수", "26점", "31점"]], outcome: { label: "목표 초과", tone: "negative" } }
    ]
};

export const AbilityGuideDetails = ({ type, rulesVersion = GOLDEN_DOMINION_RULES_VERSION }) => {
    const ability = abilityDefinition(type, rulesVersion);
    if (rulesVersion < ABILITY_REWORK_VERSION || (type === "goldenGrace" && rulesVersion < GOLDEN_DOMINION_RULES_VERSION)) return <Detail><p>{ability.help}</p><p>{ability.condition}</p></Detail>;
    const { text, condition = ability.condition, note, examples } = type === LEGACY_CHOICE ? legacyChoice : randomDetails[type] ?? specialDetails[type] ?? newAbilityDetails[type];
    const currentAttack = rulesVersion >= TURN_RULES_VERSION && ["swap", "erase", "forcedDraw", "donate"].includes(type);
    return <Detail>
        <h3>핵심 효과</h3><p>{ability.short}</p>
        <h3>사용 방법과 조건</h3><p>{condition}</p><p>{currentAttack ? text.replace("상대의 스탠드 상태는 유지됩니다.", "카드를 받은 상대의 스탠드가 해제됩니다.") : text}</p>
        {currentAttack && <GuideNote>실제로 상대 카드가 바뀌면 상대의 스탠드가 해제됩니다. 현재 차례는 이어지며 이후 패스 또는 스탠드로 상대에게 넘길 수 있습니다. 보호막에 막혀 카드가 그대로라면 스탠드도 유지됩니다.</GuideNote>}
        {type === SPECIAL_CHOICE && <p>예상 점수는 현재 내 핸드에 후보 한 장을 더한 값입니다. 에이스, 마이너스·황금 카드·반전 등과 현재 보정을 다시 계산합니다. 무효화나 강탈의 정산 효과는 포함하지 않으며 최종 승패는 정산에서 결정됩니다. 받은 카드 한 장으로 목표를 맞춰도 내추럴은 되지 않습니다.</p>}
        {type === "goldenBlessing" && rulesVersion >= GOLDEN_DOMINION_RULES_VERSION && <GuideNote>라운드 공통 효과인 <Link to="/guide/special-abilities#goldenGrace">황금의 권능</Link>과 함께 적용하면 승자가 6골드를 받습니다.</GuideNote>}
        {note && <GuideNote>{note}</GuideNote>}
        {examples.map(([title, situation, action, result], index) => <GuideExample key={title} title={title} situation={situation} action={action}
            result={currentAttack ? result.replace("상대에게 카드 차례가 돌아가지는 않습니다.", "상대의 스탠드가 해제되어 다음에 행동할 수 있습니다.")
                .replace("상대의 스탠드는 유지됩니다.", "상대는 이전에 스탠드했더라도 다시 행동할 수 있습니다.")
                .replace("이 상태로 스탠드해 이길 수 있습니다.", "상대가 이후 19점을 유지하면 정산에서 이깁니다.") : result}
            {...(visuals[type] ?? newAbilityVisuals[type])?.[index]} />)}
    </Detail>;
};

const AbilityEntries = ({ entries }) => entries.map(({ id, name, english, price, rarity, color }) => <Section key={id} id={id} ability
    titleLabel={`${name} (${english})`} title={<AbilityTitle $color={color}>
        <span className="icon"><AbilityIcon type={id} size={23} /></span>
        <span>{name}<small>{english}</small></span>
        {price != null && <span className="meta"><span>{ABILITY_RARITIES[rarity]}</span><span>{price} 골드 / 개</span></span>}
    </AbilityTitle>}>
    <AbilityGuideDetails type={id} />
</Section>);

const eligible = (registry) => Object.values(registry).filter(({ enabled }) => enabled);
const contents = (entries) => entries.map(({ id, name }) => [id, name, <AbilityIcon type={id} size={17} />]);
const random = eligible(NORMAL_ABILITIES);
const special = eligible(SPECIAL_ABILITIES);

const AbilityTiming = () => <GuideNote>두 종류 모두 배분을 마친 뒤 <b>내 카드 조작 차례</b>에 각 한 번씩 사용할 수 있습니다. 같은 라운드에 한 종류씩 함께 쓸 수 있습니다. 초기 베팅·추가 베팅 응답 중, 상대 카드 차례, 스탠드한 뒤, 연결 대기 중, 후보 선택 중 또는 능력 봉쇄 라운드에는 사용할 수 없습니다. 최초 두 장은 직접 고르거나 무작위로 변경할 수 있는 공개 대상에 포함되지 않습니다.</GuideNote>;

export const Abilities = () => <>
    <p><b>{ABILITY_LABELS[NORMAL_ABILITY]}(Random Abilities)</b>는 게임을 시작할 때 무작위로 지급됩니다. 능력에 따라 정해진 효과가 적용되거나 서버가 공개 카드·덱에서 대상을 정합니다.</p>
    <GuideContents label="랜덤 능력 목차" groups={[
        { title: "시스템 이해", entries: [["random-use", "획득과 사용"], ["ability-reroll", "랜덤 능력 전체 재추첨"]] },
        { title: `능력 종류 · ${random.length}종`, features: true, entries: contents(random) },
        { title: "관련 정보", entries: [["comparison", "두 능력 비교"], [LEGACY_CHOICE, "이전 랜덤 선택 규칙"]] }
    ]} />
    <Section id="random-use" title="받은 능력을 어떻게 쓰나요?">
        <p>방의 랜덤 능력 설정이 켜져 있으면 각자 {ABILITY_COUNT_RANGE.min}~{ABILITY_COUNT_RANGE.max}개를 받습니다. 기본은 {DEFAULTS.abilityCount}개입니다. 지급할 때마다 활성 {random.length}종에서 같은 확률로 뽑으므로 중복될 수 있습니다. 지급을 끄면 스페셜 능력은 계속 사용할 수 있습니다.</p>
        <AbilityTiming />
        <p><b>능력 카드 → 랜덤 능력</b>에서 카드와 사용 조건을 확인하고 능력을 확정하세요. <b>RANDOM</b>이 붙은 카드의 대상은 허용된 공개 후보 중 서버가 같은 확률로 골라 주거나 덱의 다음 카드로 결정됩니다. 사용하면 해당 능력 한 개가 빠지고, 남은 수량은 다음 라운드로 이어지다가 게임 종료 때 사라집니다.</p>
        <p>아래는 새 게임의 규칙입니다. 이전 규칙으로 시작한 게임을 이어 갈 때는 해당 라운드의 능력 카드 도움말을 확인하세요.</p>
        <GuideNote>아래 예시는 문장에 따로 적은 경우를 제외하고 이벤트·보정이 없는 카드 차례를 가정합니다. 무작위 선택이나 드로우는 가능한 결과 한 가지이며, 상대의 전체 핸드와 점수는 설명을 위해 표시했습니다. 실제 플레이 중에는 내 화면에 상대 공개 카드만 보입니다.</GuideNote>
    </Section>
    <Section id="ability-reroll" title="랜덤 능력 전체 재추첨">
        <p>새로 받은 구성을 바꾸고 싶다면 첫 라운드의 베팅 수락 전에 <b>능력 카드 → 랜덤 능력 → 전체 재추첨</b>을 선택하세요. {ABILITY_REROLL_COST}칩을 사용해 게임당 플레이어별로 한 번 이용합니다. 현재 목록 전체를 교체하며, 방에서 정한 동일 수량을 기존 확률로 뽑습니다. 같은 능력이나 같은 구성도 다시 나올 수 있습니다.</p>
        <p>확정한 거래는 취소할 수 없으며 사용한 칩은 영구 소멸합니다. 새로고침하거나 재접속해도 이용 상태가 유지되고, 새 게임을 시작하면 기회가 다시 생깁니다. 스페셜 능력은 그대로 보관됩니다.</p>
        <GuideTable headers={["기능", "교체하는 대상"]} rows={[
            ["랜덤 능력 전체 재추첨 (Ability Reroll)", "게임 시작 때 받은 랜덤 능력 전체"],
            [<Link to="#redraw">재추첨 (Redraw)</Link>, "내 마지막 공개 카드 한 장"],
            [<Link to="#reroll">리롤 (Reroll)</Link>, "내 공개 카드 전체"]
        ]} />
        <GuideExample title="200칩에서 능력 목록 다시 뽑기" situation={`보유 칩은 200개이며 기본 설정으로 랜덤 능력 ${DEFAULTS.abilityCount}개를 받았습니다.`}
            action={`첫 베팅 수락 전에 전체 재추첨을 열고 ${ABILITY_REROLL_COST}칩 사용을 확정합니다.`}
            result={`랜덤 능력 ${DEFAULTS.abilityCount}개를 모두 교체합니다. 지갑에는 ${200 - ABILITY_REROLL_COST}칩이 남고, 이번 게임의 재추첨 횟수는 0회입니다.`}
            changes={[["보유 칩", "200칩", `${200 - ABILITY_REROLL_COST}칩`], ["남은 재추첨 횟수", "1회", "0회"]]} />
    </Section>
    <AbilityEntries entries={random} />
    <Section id="comparison" title="랜덤 능력과 스페셜 능력 비교">
        <GuideTable headers={["구분", "랜덤 능력", "스페셜 능력"]} rows={[
            ["획득·재화", "게임 시작 때 무작위 지급 · 무료", "상점에서 종류와 수량을 골라 골드로 구매"],
            ["보관·사용", "현재 게임에 보관 · 라운드당 1개", "프로필에 영구 보관 · 별도로 라운드당 1개"],
            ["대상과 발동", "무작위 공개 대상, 덱 카드, 즉시 효과 또는 승자 골드 보너스", "공개 대상·보정값·덱 후보 직접 선택, 즉시 활성화 또는 정산 시 조건부 발동"],
            ["게임 종료", "남은 수량 종료", "사용하지 않은 수량과 정상 정산에서 반환된 수량 보존"]
        ]} />
        <GuideTable headers={["비슷한 효과", "플레이할 때의 차이"]} rows={[
            ["되돌리기 · 정밀 제거", <><Link to="#undo">되돌리기</Link>는 내 공개 카드에서 무작위 제거. <Link to="/guide/special-abilities#surgicalRemoval">정밀 제거</Link>는 내가 공개 카드를 골라 미리 보고 제거합니다.</>],
            ["소거 · 무효화", <><Link to="#erase">소거</Link>는 상대 공개 카드 한 장을 무작위로 즉시 없앱니다. <Link to="/guide/special-abilities#nullify">무효화</Link>는 상대 공개 카드 하나를 지정하고 정상 정산에서 상대 핸드가 약해질 때 0점으로 만듭니다.</>],
            ["교환 · 강탈", <><Link to="#swap">교환</Link>은 서로 무작위 한 장씩 맞바꿉니다. <Link to="/guide/special-abilities#steal">강탈</Link>은 상대가 가진 대상 한 장의 이동을 예약합니다.</>],
            ["반전 · 정밀 보정", <><Link to="#reverse">반전</Link>은 무작위 공개 카드 한 장의 부호를 바꿉니다. <Link to="/guide/special-abilities#precision">정밀 보정</Link>은 내 합계에 직접 고른 값을 적용합니다.</>],
            ["황금의 축복 · 패배 보험", <><Link to="#goldenBlessing">황금의 축복</Link>은 승자의 골드를 늘립니다. <Link to="/guide/special-abilities#insurance">패배 보험</Link>은 사용자 본인이 정상 정산에서 질 때 칩 손실을 줄입니다.</>]
        ]} />
    </Section>
    <Section id={LEGACY_CHOICE} title="이전 랜덤 선택 (Choice)">
        <p>새 게임에서는 선택을 스페셜 능력으로 구매합니다. 진행 중인 이전 게임에 이미 지급된 랜덤 선택은 그 게임에서 계속 사용할 수 있습니다. 규칙 6의 두 장 선택은 남은 한 장을 폐기했으며, 아래는 규칙 7의 효과입니다.</p>
        <AbilityGuideDetails type={LEGACY_CHOICE} rulesVersion={ABILITY_REWORK_VERSION} />
        <p><Link to={abilityGuidePath(SPECIAL_CHOICE)}>새 스페셜 선택 규칙 보기</Link></p>
    </Section>
</>;

export const Specials = () => <>
    <p><b>{ABILITY_LABELS[SPECIAL_ABILITY]}(Special Abilities)</b>는 상점에서 골드로 구매합니다. 카드에는 희귀도가 표시되고 같은 종류를 여러 개 보관할 수 있습니다. 남은 수량은 로그아웃·게임 종료·기록 초기화·전체 초기화 뒤에도 남습니다.</p>
    <GuideContents label="스페셜 능력 목차" groups={[
        { title: "시스템 이해", entries: [["special-use", "구매와 사용"], ["safe-effects", "안전 발동"]] },
        { title: `능력 종류 · ${special.length}종`, features: true, entries: contents(special) },
        { title: "관련 정보", entries: [["special-related", "랜덤 능력과 규칙 비교"]] }
    ]} />
    <Section id="special-use" title="보관함에서 사용하는 방법">
        <p><Link to="/shop/special-abilities">스페셜 능력 상점</Link>에서 종류와 수량을 고른 뒤 결제하세요. 게임의 <b>스페셜 능력</b> 탭에서 능력을 열고 필요하면 테이블의 공개 카드나 보정값을 선택하세요. 사용을 확정하는 시점에 보관함에서 한 개가 빠집니다.</p>
        <AbilityTiming />
        <p>정밀 제거와 정밀 보정은 즉시 적용됩니다. 선택은 후보 카드가 즉시 열리고, 카드를 고른 뒤 내 핸드에 추가합니다. 패배 보험은 정상 정산 결과에 따라 칩을 지급합니다. 무효화와 강탈은 정상 정산 때만 아래 안전 조건을 평가합니다.</p>
    </Section>
    <Section id="safe-effects" title="안전 발동은 무엇을 비교하나요?">
        <p>예약한 순서대로, 앞서 발동한 결과를 포함한 현재 카드로 예약 효과를 가정해 봅니다. 에이스와 이벤트를 다시 계산하고, 내추럴이 가장 강하며 유효 점수는 높을수록 강합니다. 모든 버스트는 같은 최하 강도로 봅니다.</p>
        <ul><li>내 핸드 강도는 유지되거나 강해져야 합니다.</li><li>상대 핸드 강도는 유지되거나 약해져야 합니다.</li><li>둘 중 적어도 한쪽에 나에게 유리한 변화가 있어야 합니다.</li></ul>
        <p>정상 정산에서 대상을 적용할 수 없거나 조건을 충족하지 못하면 보관함으로 한 개가 돌아옵니다. 발동하면 승패와 관계없이 사용이 확정됩니다. 폴드나 미정산 취소에서는 판정을 생략하고 예약분은 소비됩니다. 같은 라운드에 스페셜 능력을 다시 쓸 수는 없습니다.</p>
        <GuideNote>아래 예시는 새 게임의 규칙을 사용하며, 따로 적은 경우를 제외하고 이벤트와 보정이 없다고 가정합니다. 상대의 점수와 최초 두 장은 예시의 계산을 위한 정보이며 실제로는 정산 때 공개됩니다.</GuideNote>
    </Section>
    <AbilityEntries entries={special} />
    <Section id="special-related" title="랜덤 능력과 규칙 비교">
        <p><Link to="/guide/abilities#comparison">두 분류의 획득·사용·보관 비교</Link>와 <Link to={abilityGuidePath(LEGACY_CHOICE)}>이전 랜덤 선택의 두 장 규칙</Link>을 확인할 수 있습니다.</p>
    </Section>
</>;

const AbilityTitle = styled.span`
    display: flex; align-items: center; flex-wrap: wrap; gap: 8px 12px; min-width: 0;
    .icon { display: grid; place-items: center; width: 43px; height: 43px; flex: 0 0 auto; border: 1px solid currentColor;
        border-radius: 9px; color: ${({ $color }) => $color}; background: ${({ theme }) => theme.bg}; }
    small { display: block; margin-top: 3px; color: ${({ theme }) => theme.muted}; font-size: .72rem; font-weight: 650; letter-spacing: .06em; }
    .meta { display: flex; justify-content: flex-start; gap: 9px; width: 100%; padding-left: 55px; color: ${({ theme }) => theme.muted};
        font-size: .8rem; font-weight: 650; letter-spacing: 0; }
    .meta span:first-child { color: ${({ $color }) => $color}; }
    @media (min-width: 600px) { .meta { padding-left: 0; width: auto; margin-left: auto; } }
`;
const Detail = styled.div`
    display: grid; gap: 10px; min-width: 0;
    h3 { font-size: .91rem; color: ${({ theme }) => theme.text}; }
    h3:not(:first-child) { margin-top: 10px; }
    > aside:first-of-type, > p + aside { margin-top: 6px; }
    p { line-height: 1.7; }
    @media (min-width: 768px) {
        gap: 12px;
        h3:not(:first-child) { margin-top: 12px; }
        > aside:first-of-type, > p + aside { margin-top: 8px; }
    }
`;
