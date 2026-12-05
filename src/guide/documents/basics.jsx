import { Link } from "react-router-dom";

import { Cards, PlayingCard } from "@/components/game/PlayingCard";
import { BLACKJACK_TARGET, NEGATIVE_CARD_RANGE, TARGET_HELP } from "@/constants/app";
import { GuideNote, GuideTable, Section } from "@/guide/GuideContent";
import { Button } from "@/styles/theme";

const Example = ({ ranks }) => <Cards>{ranks.map((rank, index) => <PlayingCard key={index}
    card={rank ? { rank, suit: index % 2 ? "♥" : "♠" } : { isHidden: true }} />)}</Cards>;

export const Introduction = () => <>
    <p>두 플레이어가 각자 한 핸드로 겨룹니다. 매 라운드 뽑힌 목표 점수 이하에서 상대보다 높은 점수를 만드는 것이 목표입니다.</p>
    <Section title="테이블 한눈에 보기">
        <p>두 사람이 같은 초기 베팅에 합의하면 카드가 두 장씩 배분됩니다. 처음 두 장과 점수는 본인만 보고, 이후 받은 카드는 상대도 볼 수 있습니다.</p>
        <Example ranks={[null, null, "-3"]} />
        <p>히트로 한 장을 받고 스탠드로 카드 차례를 끝냅니다. 공개 카드와 남은 덱, 공통 베팅을 보며 내 차례에 전략을 선택하세요.</p>
    </Section>
    <div><Button as={Link} to="/join" $primary>게임 접속</Button></div>
</>;

export const GettingStarted = () => <>
    <p>프로필과 방 암호를 이용해 테이블에 입장합니다. 두 사람이 모두 준비하면 방장이 게임을 시작합니다.</p>
    <Section title="게임 시작 순서"><ol>
        <li>각자 다른 프로필을 선택하고 방 암호를 입력합니다.</li>
        <li>방장이 덱 수, 마이너스 카드, 베팅 범위, 이벤트 확률과 일반 특수 능력 지급 설정을 확인합니다.</li>
        <li>두 사람이 준비를 누릅니다. 첫 라운드의 베팅 제안과 카드 선공은 서버가 뽑습니다.</li>
        <li>시작한 뒤 매 라운드 목표와 이벤트를 확인하고 초기 금액을 제안하거나 수락합니다.</li>
    </ol></Section>
    <GuideNote>홈의 게임 이어하기를 누르면 현재 게임으로 돌아갑니다. 진행 중 연결이 끊기면 10분 동안 같은 프로필로 재접속할 수 있습니다.</GuideNote>
</>;

export const Gameplay = () => <>
    <p>초기 베팅을 수락하면 처음 두 장을 받습니다. 카드 차례와 추가 베팅 응답 차례는 구분됩니다.</p>
    <Section title="카드 조작">
        <p><b>히트(Hit)</b>로 공개 한 장을 받습니다. 목표 점수에 도달하거나 초과해도 카드를 받을 수 있습니다. 덱이 비거나 이벤트 카드 수 한도에 도달하면 스탠드나 폴드를 선택할 수 있습니다.</p>
        <p><b>스탠드(Stand)</b>로 카드 차례를 마칩니다. 목표를 넘겼다면 버스트가 됩니다. 차례를 마친 뒤에도 추가 베팅에는 응답할 수 있고 공개 카드에는 상대 능력이 적용될 수 있습니다.</p>
    </Section>
    <Section title="공개와 다음 라운드"><p>양쪽이 스탠드하거나 한쪽이 폴드하면 비공개 카드와 결과가 드러납니다. 두 사람이 동의하면 다음 라운드로 가며 선공은 서로 바뀝니다.</p></Section>
</>;

export const CardScores = () => <>
    <p>{TARGET_HELP} 목표는 초기 베팅 전에 공개됩니다. 0점과 음수 점수도 유효합니다.</p>
    <GuideTable headers={["카드", "점수"]} rows={[["2~10", "적힌 숫자"], ["J · Q · K", "10점"], ["A", "1점 또는 11점"], ["−1 · −2 · −3", "적힌 음수"]]} />
    <Section title="에이스와 마이너스 카드">
        <Example ranks={["A", "K", "4"]} />
        <p>에이스는 목표 이하의 가장 높은 점수를 만들도록 1점이나 11점으로 계산합니다. A·K·4는 목표가 21점일 때 15점, 25점일 때 25점입니다.</p>
        <p>일반 카드는 덱당 52장입니다. 마이너스 카드는 종류별로 {NEGATIVE_CARD_RANGE.min}~{NEGATIVE_CARD_RANGE.max}장을 구성할 수 있고 기본은 각 4장입니다.</p>
        <GuideNote>반전과 무효화는 해당 카드에, 정밀 보정은 핸드에 적용됩니다. 무효화된 에이스는 0점이고 정밀 보정값을 반영해 남은 에이스의 점수를 정합니다.</GuideNote>
    </Section>
</>;

export const Results = () => <>
    <p>목표 점수 이하의 더 높은 점수가 이깁니다. 한쪽만 버스트면 유효한 점수의 플레이어가 승리하고, 양쪽이 버스트거나 같은 등급에서 동점이면 확정 베팅을 돌려받습니다.</p>
    <Section title="처음 받은 두 장">
        <p>목표가 {BLACKJACK_TARGET}점일 때 A와 10점 카드의 최초 조합은 내추럴 블랙잭입니다. 다른 목표를 최초 두 장으로 정확히 달성하면 퍼펙트 핸드입니다. 둘 다 추가 카드로 만든 같은 점수보다 우선합니다.</p>
        <p>추가 카드를 받은 뒤 되돌리거나 정밀 보정을 적용한 핸드는 일반 점수로 비교합니다. 폴드하면 점수 비교 없이 상대가 이깁니다.</p>
    </Section>
</>;
