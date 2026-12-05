import { useState } from "react";
import styled from "styled-components";

import { ABILITY_CATALOG, NORMAL_ABILITIES, SPECIAL_ABILITIES } from "../../../shared/abilities.js";
import { AbilityCard } from "@/components/abilities/AbilityCard";
import { InfoDialog } from "@/components/InfoDialog";
import { EVENTS, EVENT_PROBABILITIES } from "@/constants/app";
import { GuideList, GuideNote, GuideTable, Section } from "@/guide/GuideContent";
import { Muted } from "@/styles/theme";

export const BettingRules = () => <>
    <p>한 사람이 10칩 단위로 초기 금액을 제안합니다. 두 사람 모두 감당할 수 있는 방 설정 범위에서 제안하고, 수락하면 같은 금액을 양쪽에서 차감합니다.</p>
    <Section title="라운드 중 베팅">
        <GuideTable headers={["행동", "쓰는 때"]} rows={[
            ["벳(Bet)", "내 카드 조작 차례에 누적 공통 베팅의 새 목표를 제안합니다."],
            ["콜(Call)", "차액을 내고 공통 베팅을 확정한 뒤 원래 카드 차례를 재개합니다."],
            ["레이즈(Raise)", "기존 제안액에 동의한 뒤 금액을 더 올립니다. 상대에게 응답 차례가 넘어갑니다."],
            ["폴드(Fold)", "내 카드 차례나 베팅 응답 차례에 라운드를 포기합니다."]
        ]} />
        <p>칩과 최대 베팅 한도 안에서 여러 번 베팅할 수 있습니다. 스탠드한 사람도 콜·레이즈·폴드로 응답합니다. 베팅 협의 중 카드 조작과 능력 사용은 잠깁니다.</p>
    </Section>
</>;

export const Payout = () => <>
    <p>초기 베팅과 양쪽이 수락한 추가 베팅을 합해 확정 원금을 계산합니다. 아래 배당은 원금이 포함된 지급액입니다.</p>
    <GuideTable headers={["결과", "지급액"]} rows={[
        ["일반 승리", "확정 베팅의 2배"], ["특별 배당", "3:2 설정은 2.5배, 6:5는 2.2배"], ["무승부", "확정 원금 반환"],
        ["폴드 승리", "양쪽 확정 베팅 지급, 미수락 차액은 제안자에 반환"], ["미정산 취소", "차감된 베팅 칩 모두 반환"]
    ]} />
    <Section title="예시"><p>A가 150칩을 제안하고 B가 200칩으로 레이즈한 뒤 A가 폴드하면, B는 미수락 50칩을 돌려받고 확정 베팅 합계 300칩을 지급받습니다.</p>
        <p>패배 보험은 점수 비교의 패배나 버스트에 확정 원금의 50%를 별도로 돌려줍니다. 원금 300칩이면 +150칩이 들어오며 최종 손실은 −150칩입니다.</p></Section>
</>;

export const Events = () => <>
    <p>서버가 라운드마다 최대 이벤트 하나를 뽑습니다. 기본 확률은 30%이고 같은 이벤트를 양쪽에 적용합니다.</p>
    <Muted>{Object.entries(EVENT_PROBABILITIES).map(([chance, name]) => `${name} ${chance}%`).join(" · ")}</Muted>
    <GuideList>{Object.values(EVENTS).map(({ name, english, help }) => <div key={name}><dt>{name} ({english})</dt><dd>{help}</dd></div>)}</GuideList>
    <GuideNote>마이너스 카드가 덱에 없으면 마이너스의 날이 후보에서 빠집니다. 두 플레이어 모두 두 분류의 능력을 보유하지 않았으면 능력 봉쇄가 후보에서 빠집니다.</GuideNote>
    <p>100칩을 걸고 행운의 숫자 카드 세 장으로 일반 승리를 하면 기본 200칩에 보너스 150칩을 더해 350칩을 받습니다.</p>
</>;

const AbilityExamples = ({ entries }) => {
    const [info, setInfo] = useState(null);
    return <>
        <ExampleGrid>{entries.map(({ id, help, condition, price }) => <section key={id}>
            <AbilityCard type={id} onInfo={({ ability }) => setInfo(ability)} />
            <p>{help}</p><Muted as="small">{condition}</Muted>
            {price != null && <strong>{price} 골드 / 개</strong>}
        </section>)}</ExampleGrid>
        {info && <InfoDialog title={`${ABILITY_CATALOG[info].name} 도움말`} onDismiss={() => setInfo(null)}>
            <p>{ABILITY_CATALOG[info].help}</p><p>{ABILITY_CATALOG[info].condition}</p>
        </InfoDialog>}
    </>;
};

export const Abilities = () => <>
    <p>게임 시작 시 열 종류에서 각각 같은 확률로 뽑아 기본 세 개를 받습니다. 방장이 1~10개로 조절하거나 지급을 끌 수 있고 같은 종류가 중복될 수 있습니다.</p>
    <GuideNote>내 카드 조작 차례에 라운드당 한 개를 사용합니다. 선택한 카드를 쓰면 한 개를 소모하고, 남은 카드는 다음 라운드에 이어집니다. 게임이 끝나면 남은 특수 능력도 사라집니다.</GuideNote>
    <Section title="특수 능력 카드"><AbilityExamples entries={Object.values(NORMAL_ABILITIES).filter(({ enabled }) => enabled)} /></Section>
    <p>RANDOM 능력의 대상은 서버가 허용 후보 중 균등하게 고릅니다. 공개 카드가 무작위로 바뀌거나 덱에서 어떤 카드가 나오느냐에 따라 상대에게 유리할 수 있습니다. 선택은 두 후보를 본 사람에게 한 장, 상대에게 다른 한 장을 지급합니다.</p>
    <p>최초 두 장은 비공개 상태에서 효과의 대상이 될 수 없습니다. 강제 드로우와 기부, 선택으로 상대에게 카드가 들어가면 점수를 다시 계산하고 기존 스탠드는 유지합니다.</p>
</>;

export const Specials = () => <>
    <p>상점에서 원하는 종류를 골드로 구매합니다. 같은 능력을 여러 개 보관할 수 있고, 게임 종료·로그아웃·전체 초기화 후에도 사용하기 전까지 보관됩니다.</p>
    <GuideNote>내 카드 조작 차례에 스페셜 능력과 일반 특수 능력을 각각 한 번 쓸 수 있습니다. 능력 봉쇄는 둘 다 막습니다. 정밀 보정은 보정값을, 정밀 제거·무효화·강탈은 대상 카드를 고를 수 있습니다.</GuideNote>
    <Section title="스페셜 능력 카드"><AbilityExamples entries={Object.values(SPECIAL_ABILITIES).filter(({ enabled }) => enabled)} /></Section>
    <Section title="안전 발동과 반환">
        <p>무효화와 강탈은 공개 카드에 대상을 지정한 뒤 정상 정산 직전에 평가합니다. 내 핸드가 약해지거나 상대가 강해지면 발동하지 않습니다. 양쪽에서 예약했다면 먼저 사용한 효과부터 판정합니다.</p>
        <p>정상 정산에서 발동 조건을 충족하지 못하면 능력 한 개가 보관함에 돌아옵니다. 폴드·게임 취소·재접속 기한 만료 시 예약한 능력은 소모됩니다. 실제 발동한 능력은 승패에 관계없이 사용이 확정됩니다.</p>
        <p>무효화·강탈 이후에도 실제 카드의 랭크를 사용해 행운의 숫자를 판정합니다.</p>
    </Section>
</>;

const ExampleGrid = styled.div`
    display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 208px), 1fr)); gap: 15px;
    > section { display: grid; gap: 7px; align-content: start; min-width: 0; }
    p { font-size: .9rem; }
`;
