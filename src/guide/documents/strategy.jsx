import { Link } from "react-router-dom";
import { CircleOff, Coins, Hash, Layers3, Sparkles } from "lucide-react";

import { SETTLEMENT_FEE_MIN, SETTLEMENT_FEE_PERCENT } from "../../../shared/economy.js";
import { GOLDEN_POINTS, LUCKY_RANGE, NEGATIVE_MULTIPLIER } from "../../../shared/strategy.js";
import { BET_STEP, DEFAULTS, EVENTS, EVENT_PROBABILITIES, HAND_LIMIT, LUCKY_CAP, LUCKY_PERCENT } from "@/constants/app";
import { GuideContents, GuideExample, GuideNote, GuideTable, Section } from "@/guide/GuideContent";

export const BettingRules = () => <>
    <p>베팅은 두 사람의 공통 금액을 정하는 협의입니다. 방의 최소·최대 베팅과 두 사람의 지갑 범위에서 {BET_STEP}칩 단위로 정합니다.</p>
    <GuideContents groups={[
        { title: "베팅의 흐름", features: true, entries: [["initial-bet", "초기 베팅"], ["add-wager", "추가 베팅"]] },
        { title: "기권과 정산", entries: [["fold", "기권과 미수락 차액"]] }
    ]} />
    <Section id="initial-bet" title="초기 베팅으로 카드 받기">
        <p>선공이 <b>베팅 제안</b>을 누릅니다. 상대는 <b>수락</b>하거나 <b>금액 올리기</b>로 최소 {BET_STEP}칩 높은 금액을 다시 제안할 수 있습니다. 새 제안이 오면 그 상대에게 응답 차례가 넘어갑니다. 양쪽 모두 <b>취소</b>로 협의를 지울 수 있으며 선공부터 다시 제안합니다.</p>
        <GuideExample title="첫 베팅을 50칩에서 70칩으로" situation="A와 B가 각각 500칩을 보유했고 A가 선공입니다."
            action="A가 50칩을 제안하자 B가 70칩으로 올립니다. A가 70칩을 수락합니다."
            result="수락하기 전에는 둘 다 500칩입니다. 수락과 동시에 각각 70칩이 차감되어 430칩이 남고, 최초 카드 두 장씩을 받습니다. 카드 조작은 A부터 시작합니다." />
    </Section>
    <Section id="add-wager" title="추가 베팅에서 콜과 레이즈">
        <p>내 카드 차례에 <b>Bet · 추가 베팅</b>을 누르고 새 누적 금액을 제안하세요. 이미 걸어 둔 금액과의 차이만 내 지갑에서 즉시 빠집니다. 원래 카드 차례를 기억한 채 상대에게 베팅 응답 차례를 줍니다. 협의 중에는 히트·스탠드·능력이 잠깁니다.</p>
        <p><b>Call · 콜</b>은 표시된 차액을 내서 양쪽 누적 금액을 일치시킵니다. <b>Raise · 레이즈</b>는 상대의 제안액까지 수락하면서 더 높은 누적 금액을 제안합니다. 두 사람이 이미 각각 낸 금액 중 작은 쪽이 공통 확정액입니다. 초과분은 새 제안자의 미수락 차액으로 남습니다.</p>
        <GuideExample title="100칩에서 150칩, 다시 200칩" situation="양쪽이 100칩을 확정했고 A의 카드 차례입니다." changes={[["각자 확정 베팅", "100칩", "200칩"]]}
            action="A가 150칩을 제안합니다. B는 200칩으로 레이즈합니다. A가 콜합니다."
            result="A가 50칩을 내면 확정액은 각 100칩, 미수락은 A의 50칩입니다. B가 100칩을 더 내면 각 150칩이 확정되고 B의 50칩이 미수락으로 남습니다. A가 50칩을 콜하면 각 200칩이 확정되며 A의 카드 차례로 돌아갑니다." />
        <p>한도 안에서 같은 라운드에 더 제안할 수 있습니다. 이미 스탠드한 사람도 상대의 제안에는 응답할 수 있습니다.</p>
        <p>이기면 합의된 추가 베팅까지 반영한 승리 배당에서 <Link to="/guide/payout#settlement-fee">정산 수수료</Link>를 차감합니다.</p>
    </Section>
    <Section id="fold" title="기권하면 어디까지 정산되나요?">
        <p><b>Fold · 기권</b>을 눌러 확인하면 상대가 승리합니다. 위 사례에서 A가 마지막 콜 대신 기권하면 B에게 미수락 50칩을 먼저 돌려주고, 각 150칩의 공통 확정분으로 정산합니다. 아직 아무도 수락하지 않은 증액분은 승자가 가져가는 상대 칩에 포함되지 않습니다.</p>
    </Section>
</>;

export const Payout = () => <>
    <p>최종 지급액에는 돌려받는 원금이 포함될 수 있습니다. 순손익은 최종 지급액에서 내 확정 베팅을 뺀 값입니다. 미수락 차액 반환은 별도로 처리됩니다.</p>
    <GuideContents groups={[{ title: "정산 계산", entries: [["settlement-fee", "정산 수수료"], ["chip-example", "지급액과 순손익 비교"]] }]} />
    <GuideTable headers={["라운드 결과", "수수료 차감 전 지급 기준"]} rows={[
        ["일반 승리", "확정 베팅의 2배. 돌려받는 원금과 원금 1배의 승리 배당을 합합니다."],
        ["블랙잭·퍼펙트 핸드 승리", "3:2는 확정 베팅의 2.5배, 6:5는 2.2배입니다. 돌려받는 원금도 포함합니다."],
        ["일반 패배·버스트 패배", "기본 지급은 0칩입니다. 패배 보험을 사용했다면 최종 확정액의 50%를 별도로 반환합니다."],
        ["무승부", "확정 베팅 원금을 각자 돌려받습니다."],
        ["폴드 승리·패배", "승자는 양쪽 확정 베팅을 받고 패자는 0칩을 받습니다. 미수락 차액은 제안자에게 돌아갑니다. 특별 배당·행운의 숫자·보험은 적용되지 않습니다."],
        ["미정산 라운드 취소", "초기 베팅, 확정 추가 베팅, 미수락 차액 등 해당 라운드에서 실제로 낸 칩을 각자 돌려받습니다."]
    ]} />
    <Section id="settlement-fee" title="정산 수수료">
        <p>새 게임은 승리 배당의 {SETTLEMENT_FEE_PERCENT}%를 정산 수수료로 차감합니다. 소수점 아래를 버리고 최소 {SETTLEMENT_FEE_MIN}칩을 적용합니다. 자주 정산되는 게임에서 칩이 계속 쌓이는 양을 줄이기 위해 차감한 칩은 영구 소멸합니다.</p>
        <p>일반·내추럴·상대 버스트·폴드 승리에 적용합니다. 초기 베팅과 양쪽이 확정한 추가 베팅으로 실제 배당을 구하고, 내추럴과 <Link to="/guide/events#luckyNumber">행운의 숫자</Link> 추가분을 합한 뒤 수수료를 한 번 계산합니다. 돌려받는 원금과 미수락 반환액, 무승부·취소 환급, <Link to="/guide/special-abilities#insurance">패배 보험</Link>에는 수수료가 없습니다. 골드 보상은 그대로 지급합니다.</p>
        <GuideExample title="100칩을 걸고 일반 승리하기" situation="두 플레이어가 각각 100칩을 베팅했습니다."
            action="A가 일반 승리합니다." result="100칩 승리 배당에서 5칩을 차감합니다. 원금까지 195칩을 지급받고, 순수익은 95칩입니다."
            changes={[["승리 배당", "100칩", "수수료 차감 후 95칩"]]} />
        <GuideExample title="10칩 베팅의 최소 수수료" situation="두 플레이어가 각각 10칩을 베팅했습니다."
            action="A가 일반 승리합니다." result="10칩의 5%는 0.5칩이고 최소 수수료는 1칩입니다. 19칩을 지급받고, 순수익은 9칩입니다." />
        <GuideExample title="무승부의 원금 반환" situation="두 플레이어가 각각 100칩을 베팅했습니다."
            action="두 사람이 같은 강도의 핸드로 무승부를 기록합니다." result="각자 원금 100칩을 그대로 돌려받습니다. 수수료와 순손익 모두 0칩입니다." />
    </Section>
    <Section id="chip-example" title="지급액과 순손익 비교">
        <GuideExample title="미수락 50칩이 남은 폴드" situation="베팅 전 둘 다 500칩입니다. 초기 100칩 후 A의 150칩 제안에 B가 200칩으로 레이즈했습니다."
            changes={[["A의 지갑", "500칩", "350칩"], ["B의 지갑", "500칩", "643칩"]]}
            action="A가 콜 대신 폴드합니다." result="각 150칩으로 정산합니다. B는 승리 배당에서 7칩을 차감한 293칩을 지급받고, 자신의 미수락 차액 50칩을 별도로 돌려받습니다." />
        <GuideTable caption="폴드 정산 전후" headers={["항목", "A · 폴드", "B · 승리"]} rows={[
            ["베팅 전", "500칩", "500칩"], ["실제 차감", "150칩", "200칩"], ["공통 확정 베팅", "150칩", "150칩"],
            ["미수락 차액 반환", "0칩", "50칩"], ["정산 수수료", "0칩", "7칩"], ["최종 지급액", "0칩", "293칩"], ["최종 지갑", "350칩", "643칩"], ["순손익", "−150칩", "+143칩"]
        ]} />
        <p>같은 베팅 상태에서 미정산 게임을 종료하면 A는 150칩, B는 200칩을 그대로 환급받습니다. 정상 점수 비교에서는 <Link to="/guide/events#luckyNumber">행운의 숫자</Link> 보너스가 승자의 기본 배당에 더해질 수 있고, <Link to="/guide/special-abilities#insurance">패배 보험</Link>은 패자의 손실을 줄일 수 있습니다.</p>
    </Section>
    <GuideNote>라운드 승자는 폴드로 이겨도 기본 골드 1개를 받습니다. 황금의 축복은 ×2, 황금의 권능은 ×3의 라운드 공통 효과입니다. 두 효과가 활성화되면 누가 사용했든 승자가 6골드를 받습니다. 무승부와 취소에는 골드가 지급되지 않습니다.</GuideNote>
</>;

const eventDetails = {
    negativeDay: {
        text: `−1·−2·−3을 각각 −2·−4·−6점으로 계산합니다. 실제 덱에 마이너스 카드가 있어야 후보에 들어갑니다. 반전은 ${NEGATIVE_MULTIPLIER}배를 적용한 뒤 부호를 바꾸므로 반전된 −3은 +6점입니다.`,
        example: ["마이너스 한 장으로 복구", "목표 27점에서 10·10·10으로 30점입니다.", "히트로 −2를 받습니다.", "−4점이 적용되어 26점이 됩니다. 카드를 계속 조작할 수 있습니다."]
    },
    goldenCard: {
        text: `두 사람의 숫자 7을 모두 ${GOLDEN_POINTS}점으로 계산합니다. 최초 카드와 공개 카드, 복제 카드에도 적용합니다. 다른 목표에서 퍼펙트 핸드를 만들 수 있는 조합이 달라집니다.`,
        example: ["최초 A와 7로 퍼펙트 핸드", "목표 25점, 처음 받은 두 장이 A와 7입니다.", "카드 추가 없이 스탠드하고 상대의 결과를 기다립니다.", "A가 11점, 7이 14점으로 퍼펙트 핸드입니다. 단독 승리하면 특별 배당을 받습니다."]
    },
    luckyNumber: {
        text: `이벤트가 정해지면 ${LUCKY_RANGE.min}~${LUCKY_RANGE.max} 중 숫자 하나를 따로 뽑습니다. 정상 정산으로 이긴 핸드에 원래 랭크가 같은 실제 카드가 있으면, 서로 다른 카드 한 장당 최종 확정 베팅의 ${LUCKY_PERCENT}%를 지급합니다. 총 보너스는 원금의 ${LUCKY_CAP}%까지이고 소수점은 버립니다. 같은 숫자가 여러 장이면 각각 셉니다. 복제본, J·Q·K, 버린 카드는 제외합니다. 반전·무효화는 랭크를 보존하므로 핸드에 남아 있는 실제 카드는 셉니다. 강탈한 실제 카드는 정산 후 보유한 쪽에서 셉니다.`,
        example: ["기본 배당과 보너스 합산", "목표 27점, 행운의 숫자 5, 확정 베팅 각 100칩입니다. 내 최종 카드가 실제 5 세 장과 10으로 25점입니다.", "스탠드 후 점수 비교에서 일반 승리합니다.", "기본 배당 100칩과 보너스 150칩에서 수수료 12칩을 차감합니다. 원금까지 338칩을 지급받고, 순수익은 238칩입니다."],
        note: "위 5 중 하나가 복제본이면 보너스는 100칩입니다. 블랙잭이나 퍼펙트 핸드로 이겨도 해당 카드가 있다면 특별 배당에 보너스를 더합니다. 폴드로 이기거나 무승부라면 보너스는 0칩입니다."
    },
    limitedChoice: {
        text: `최초 카드까지 포함해 동시에 보유할 수 있는 카드 수가 핸드당 ${HAND_LIMIT}장으로 제한됩니다. 히트·복제·스페셜 선택은 내 자리를, 강제 드로우와 기부는 상대 자리를 확인합니다. 스페셜 선택의 후보는 세 장이어도 최종 획득은 한 장입니다. 강탈은 예약 때와 정산 때 내 자리를 확인합니다. 교환·재추첨·리롤은 장수를 유지하고 융합은 한 장을 줄입니다. 재배치는 덱 순서만 바꾸며 안전장치는 히트 가능 여부를 먼저 검증합니다.`,
        example: ["다섯 장을 채운 이후", "내 핸드가 다섯 장이고 공개 카드가 있습니다.", "카드 수를 유지하는 재추첨을 쓰거나, 되돌리기로 공개 카드 한 장을 제거합니다.", "재추첨 후에는 다섯 장이 유지됩니다. 되돌리기로 네 장이 되면 덱이 남아 있는 동안 다시 히트할 수 있습니다. 다섯 장에 도달해도 카드 차례는 이어집니다."]
    },
    abilityLock: {
        text: "랜덤 능력과 스페셜 능력 모두 이번 라운드에서 사용할 수 없습니다. 두 사람이 보유한 분류 중 하나라도 사용할 수 있는 재고가 있어야 이 이벤트가 후보에 들어갑니다. 카드 조작과 베팅은 평소대로 진행합니다.",
        example: ["보관함의 능력 아끼기", "내게 랜덤 능력과 패배 보험이 있고 능력 봉쇄가 표시됩니다.", "이번 라운드는 히트와 스탠드로 진행합니다.", "능력이 차감되지 않습니다. 다음 라운드에 봉쇄가 없으면 그 라운드의 사용 조건에 따라 이용할 수 있습니다."]
    }
};

const eventIcons = { negativeDay: Sparkles, goldenCard: Coins, luckyNumber: Hash, limitedChoice: Layers3, abilityLock: CircleOff };
export const Events = () => <>
    <p>랜덤 이벤트는 한 라운드 동안 두 사람에게 같은 규칙을 적용합니다. 베팅 전에 현재 이벤트를 확인할 수 있습니다.</p>
    <GuideContents label="랜덤 이벤트 목차" groups={[
        { title: "시스템 이해", entries: [["event-rules", "발생 조건과 적용 범위"]] },
        { title: `이벤트 종류 · ${Object.keys(EVENTS).length}종`, features: true, entries: Object.entries(EVENTS).map(([id, { name }]) => {
            const Icon = eventIcons[id];
            return [id, name, <Icon size={16} aria-hidden="true" />];
        }) }
    ]} />
    <Section id="event-rules" title="발생 조건과 적용 범위">
        <p>목표가 정해질 때 방의 설정으로 이벤트 발생 여부를 뽑습니다. 발생하면 가능한 후보 중 하나를 같은 확률로 고릅니다.</p>
        <p>선택 가능한 확률은 {Object.keys(EVENT_PROBABILITIES).join("·")}%이며 기본은 {DEFAULTS.eventChance}%입니다.</p>
    </Section>
    {Object.entries(EVENTS).map(([id, { name, english }]) => {
        const { text, example: [title, situation, action, result], note } = eventDetails[id];
        return <Section key={id} id={id} title={`${name} (${english})`}>
            <p>{text}</p>
            <GuideExample title={title} situation={situation} action={action} result={result} />
            {note && <GuideNote>{note}</GuideNote>}
        </Section>;
    })}
</>;
