import { Link } from "react-router-dom";
import styled from "styled-components";

import { Cards, PlayingCard } from "@/components/game/PlayingCard";
import { ABILITIES, BLACKJACK_TARGET, EVENTS, EVENT_PROBABILITIES, GOLD_HELP, LUCKY_CAP, LUCKY_PERCENT, NEGATIVE_CARD_RANGE, TARGET_HELP } from "@/constants/app";
import { useRoom } from "@/contexts/RoomContext";
import { Button, Muted, Panel, Stack } from "@/styles/theme";

const Example = ({ ranks }) => <Cards>{ranks.map((rank, index) => <PlayingCard key={index} card={rank ? { rank, suit: index % 2 ? "♥" : "♠" } : { isHidden: true }} />)}</Cards>;

export const GuidePage = () => {
    const { room } = useRoom();
    const targetScore = room?.game?.round.targetScore;
    return <Stack>
        <h1>게임 방법</h1>
        <Muted>두 플레이어가 직접 겨루는 커스텀 블랙잭입니다. 딜러는 카드 배분과 차례 관리, 칩 정산을 담당합니다.</Muted>
        <Panel><Stack><h2>초기 베팅과 카드 공개</h2><p>한 사람이 10칩 단위로 초기 금액을 제안합니다. 상대는 수락하거나 더 높은 금액으로 다시 제안할 수 있습니다. 두 사람이 같은 금액에 동의하면 양쪽 잔액을 차감하고 두 장씩 나눕니다. 첫 라운드의 선행 플레이어는 무작위이며 이후 제안과 카드 차례의 선공이 함께 교대합니다.</p>
            <Example ranks={[null, null, "-3"]} /><p>처음 두 장과 점수는 본인만 볼 수 있습니다. 히트, 더블 다운, 스플릿으로 받은 카드는 두 사람에게 공개합니다. 스플릿한 최초 카드도 비공개를 유지하며 정산할 때 양쪽 카드와 점수를 공개합니다.</p>
        </Stack></Panel>
        <Panel><Stack><h2>목표 점수와 카드 구성</h2>
            <p>{TARGET_HELP} 목표는 양쪽이 베팅하기 전에 공개됩니다. {targetScore && <>현재 라운드 목표는 <b>{targetScore}점</b>입니다.</>}</p>
            <p>2~10은 숫자 그대로, J·Q·K는 10점입니다. 덱의 일반 카드는 52장이고, 마이너스 카드를 사용하면 -1, -2, -3을 종류별로 {NEGATIVE_CARD_RANGE.min}~{NEGATIVE_CARD_RANGE.max}장씩 더합니다. 기본은 각각 4장입니다.</p>
            <Example ranks={["A", "K", "4"]} /><p>카드를 받을 때마다 에이스를 1점 또는 11점으로 다시 계산해 목표 이하의 가장 높은 합계를 고릅니다. 가능한 합계가 모두 목표를 넘으면 가장 낮은 합계를 사용합니다. 예를 들어 A·K·4는 목표가 21점이면 15점, 목표가 25점이면 25점입니다.</p>
        </Stack></Panel>
        <Panel><Stack><h2>카드 조작 차례</h2><p><b>히트 (Hit)</b>로 카드 한 장을 받습니다. 목표에 도달하거나 넘은 뒤에도 카드를 더 받을 수 있습니다. 마이너스 카드가 있으면 목표를 초과한 점수를 낮출 수 있습니다.</p><p><b>스탠드 (Stand)</b>로 핸드를 끝냅니다. 그때 목표 점수를 초과하면 버스트입니다. 덱에 카드가 없으면 스탠드 또는 폴드를 선택하세요.</p><p><b>더블 다운 (Double Down)</b>은 두 장이 있을 때 같은 금액을 더 걸고 한 장만 받은 뒤 핸드를 끝냅니다.</p><p><b>스플릿 (Split)</b>은 랭크가 같은 두 장을 한 번 나누고 같은 금액을 더 겁니다. 마이너스 카드와 에이스도 나눌 수 있으며, 추가 카드 한 장씩을 받은 뒤 각 핸드를 따로 조작합니다.</p></Stack></Panel>
        <Panel><Stack><h2>공통 베팅과 응답 차례</h2><p><b>벳 (Bet)</b>으로 더 높은 공통 베팅을 제안하면 상대가 응답할 때까지 카드 조작을 멈춥니다. <b>콜 (Call)</b>은 차액을 내고 기존 카드 차례를 재개합니다. <b>레이즈 (Raise)</b>는 목표 금액을 높이고 상대에게 응답 차례를 넘깁니다.</p><p>이미 스탠드한 플레이어도 콜, 레이즈, 폴드로 응답할 수 있습니다. 공통 베팅은 두 사람의 잔액과 최대 베팅 한도까지 가능합니다. 더블 다운이나 스플릿을 하면 그 라운드의 공통 추가 베팅을 닫습니다.</p><p><b>폴드 (Fold)</b>는 내 카드 차례나 응답 차례에 라운드를 포기합니다. 승자는 자신의 확정 베팅과 상대방의 확정 베팅을 받고, 미수락 차액은 제안자에게 돌아갑니다.</p></Stack></Panel>
        <Panel><Stack><h2>승패와 특별 배당</h2>
            <p>내 각 핸드를 상대의 가장 강한 핸드와 비교합니다. 목표를 넘기지 않은 높은 점수가 이기며 음수와 0점도 유효합니다. 같은 등급에서 점수가 같거나 양쪽의 모든 핸드가 버스트하면 베팅금을 돌려받습니다.</p>
            <p>목표가 {BLACKJACK_TARGET}점일 때 최초 두 장이 A와 10점 카드이면 내추럴 블랙잭입니다. 다른 목표를 최초 두 장으로 달성하면 퍼펙트 핸드입니다. 이 핸드들은 추가 카드로 달성한 같은 점수보다 우선하며, 히트·더블 다운·스플릿을 한 핸드는 일반 점수로 비교합니다.</p>
            <p>일반 승리는 베팅금 포함 2배를 받습니다. 점수 비교에서 블랙잭 또는 퍼펙트 핸드로 이기면 2.5배(3:2) 또는 2.2배(6:5)를 받습니다. 황금 카드가 적용되면 목표가 25점인 라운드에서 에이스와 7 카드로 퍼펙트 핸드를 만들 수 있습니다. 추가 카드를 되돌려도 특별 배당 자격이 복원되지 않습니다. 폴드와 무승부에는 특별 배당이 적용되지 않습니다.</p>
            <p>게임 즉시 종료나 재접속 만료로 라운드가 취소되면 차감된 칩을 모두 반환합니다.</p>
        </Stack></Panel>
        <RuleSection>
            <summary>라운드 랜덤 이벤트</summary>
            <Stack>
                <p>라운드 시작에 최대 하나를 추첨해 두 사람에게 같은 규칙을 적용합니다. 기본 확률은 30%이며 방장이 시작 전에 변경할 수 있습니다.</p>
                <Muted>{Object.entries(EVENT_PROBABILITIES).map(([chance, name]) => `${name} ${chance}%`).join(" · ")}</Muted>
                <p>마이너스 카드가 덱에 없으면 마이너스의 날을 제외합니다. 특수 능력을 사용하지 않거나 두 사람 모두 소진했다면 능력 봉쇄를 제외합니다.</p>
                <Rules>{Object.values(EVENTS).map(({ name, english, help }) => <div key={name}><dt>{name} ({english})</dt><dd>{help}</dd></div>)}</Rules>
                <p><strong>예시</strong> 100칩 베팅으로 일반 승리하고 행운 카드 3장이 있으면 원금 100칩과 승리 수익 100칩, 행운 보너스 150칩을 합해 350칩을 받습니다. 실제 카드 한 장당 {LUCKY_PERCENT}%로 계산하고 최대 {LUCKY_CAP}%까지 적용합니다.</p>
            </Stack>
        </RuleSection>
        <RuleSection>
            <summary>특수 능력과 카드 선택</summary>
            <Stack>
                <p>게임을 시작할 때 기본 3개를 각자 무작위로 받습니다. 방장이 1~10개로 변경하거나 끌 수 있고, 같은 종류를 여러 개 받을 수 있습니다.</p>
                <p>능력은 자신의 카드 차례에 라운드당 하나를 사용합니다. 스플릿해도 한도는 같으며, 능력 봉쇄 라운드에서는 쓸 수 없습니다. 남은 능력은 다음 라운드까지 보유하고 게임 종료 시 사라집니다.</p>
                <Rules>{Object.values(ABILITIES).map(({ name, english, help }) => <div key={name}><dt>{name} ({english})</dt><dd>{help}</dd></div>)}</Rules>
                <p><strong>예시</strong> 목표가 25점이고 마지막에 받은 황금 7 카드로 28점이 되었다면, 반전을 사용해 해당 카드의 14점을 -14점으로 바꿀 수 있습니다. 교환·복제는 테이블에서 공개 카드에만 대상을 지정합니다.</p>
            </Stack>
        </RuleSection>
        <RuleSection>
            <summary>골드 코인</summary>
            <Stack>
                <p>{GOLD_HELP}</p>
                <p>칩은 베팅에 쓰며 라운드에서 이기면 별도로 골드 코인 1개를 획득합니다. 황금의 축복이 적용되면 사용한 사람과 관계없이 라운드 승자에게 2개를 지급합니다.</p>
                <p>스플릿은 양쪽의 가장 강한 핸드를 비교해 라운드 승자를 정합니다. 폴드하면 상대방이 골드를 획득합니다. 무승부와 취소에는 골드 보상이 없습니다.</p>
            </Stack>
        </RuleSection>
        <div><Button as={Link} to="/join" $primary>게임 접속</Button></div>
    </Stack>;
};

const RuleSection = styled(Panel).attrs({ as: "details" })`
    summary { cursor: pointer; font-weight: 750; }
    &[open] > summary { margin-bottom: 12px; }
`;
const Rules = styled.dl`
    display: grid; gap: 8px; margin: 0;
    div { padding: 6px 10px; border-left: 2px solid ${({ theme }) => theme.border}; }
    dt { font-weight: 700; }
    dd { margin: 2px 0 0; }
`;
