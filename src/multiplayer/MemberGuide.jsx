import { useEffect } from "react";
import { Link, useLocation, useParams } from "react-router-dom";
import styled from "styled-components";

import { ABILITY_CATALOG, abilityDefinition, LEGACY_CHOICE, NORMAL_ABILITY, SPECIAL_ABILITY } from "../../shared/abilities.js";
import { MULTIPLAYER_RULES_VERSION } from "../../shared/multiplayer.js";
import { AbilityIcon } from "@/components/abilities/AbilityCard";
import { PlayingCard } from "@/components/game/PlayingCard";
import { Button, Muted, Panel, Row, Stack } from "@/styles/theme";

const topics = {
    service: "회원과 방",
    settings: "게임 설정",
    rules: "턴과 카드",
    betting: "베팅과 정산",
    abilities: "능력",
    economy: "재화와 관전",
    achievements: "개인 업적"
};

const Example = styled.aside`
    display: grid; gap: 6px; --card-width: clamp(36px, 9vw, 46px);
    padding: 12px; border: 1px solid ${({ theme }) => theme.border}; border-radius: 8px; background: ${({ theme }) => theme.bg};
`;

const content = {
    service: <Stack>
        <h2>회원가입부터 게임 시작까지</h2>
        <ol><li>아이디, 비밀번호와 닉네임으로 계정을 만들고 로그인합니다.</li><li>방에서 코드나 초대 링크를 복사할 수 있습니다. 받은 초대 링크를 열거나 방 코드를 입력해 입장합니다.</li>
            <li>대기실에서 모두 준비하면 방장이 게임을 시작합니다. 방장은 대기실에서 설정을 변경하고 방장 권한을 위임할 수 있습니다.</li></ol>
        <p>한 계정은 한 방에서 플레이할 수 있습니다. 메뉴에서 로그아웃하고 같은 계정으로 다시 로그인하면 기존 자리, 카드, 베팅과 선택 상태가 복구됩니다.</p>
        <p>TV 또는 다른 화면에서는 <Link to="/spectate">LIVE BOARD</Link>에 방 코드를 입력해 관전할 수 있습니다.</p>
    </Stack>,
    settings: <Stack>
        <h2>정원과 게임 종료</h2>
        <p>정원은 2~8명이고 최소 두 명이 필요합니다. 게임을 시작한 시점의 플레이어가 참가하며 중간에 들어온 사람은 관전할 수 있습니다.</p>
        <p><strong>라운드 지정</strong> 모드는 확정 정산 횟수에 맞춰 끝납니다. <strong>무한</strong> 모드는 정산 뒤 방장이 종료할 수 있습니다. <strong>파산</strong> 모드는 정산 뒤 다음 최소 베팅금이 부족한 참가자가 생기면 끝납니다.</p>
        <p>정산 뒤 다음 라운드에 참여할 수 있는 사람이 두 명 미만이면 게임이 끝납니다. 방 설정에서 타겟 넘버 범위, 베팅 한도, 덱과 마이너스 카드, 이벤트와 능력을 정할 수 있습니다.</p>
    </Stack>,
    rules: <Stack>
        <h2>턴과 목표 점수</h2>
        <p>매 라운드 서버가 행동 순서를 섞습니다. 방에서 고정 값을 선택하거나 매 라운드 15~35점 중 목표를 정합니다. 목표를 넘지 않는 높은 점수가 이기며 Natural이 우선합니다.</p>
        <p>21점 Natural은 최초 두 장의 에이스와 10점 카드 조합입니다. 다른 목표에서 최초 두 장의 점수가 정확히 목표라면 퍼펙트 핸드입니다. 능력으로 받은 카드와 추가 카드는 최초 두 장의 자격에 포함되지 않습니다.</p>
        <p>히트하면 차례가 이어집니다. 패스는 스탠드·폴드한 참가자를 건너뛰고, 행동 가능한 인원만큼 이어지면 제한됩니다. 스탠드한 손패가 다른 참가자의 효과로 실제 변경되면 그 자리만 다시 행동할 수 있습니다.</p>
        <p>남은 참가자가 모두 스탠드하거나 한 명만 남으면 정산합니다. 확정 정산 전에는 최초 두 카드가 본인에게만 보입니다. 폴드해도 이미 확정한 베팅은 팟에 남습니다.</p>
        <p>카드 행동, 베팅 응답, 필수 선택의 제한은 90초입니다. 카드나 추가 베팅 응답을 놓친 참가자는 폴드되고, 초기 베팅을 확정하기 전의 미응답은 칩 차감 없이 처리합니다.</p>
    </Stack>,
    betting: <Stack>
        <h2>베팅과 팟</h2>
        <p>모든 참가자가 같은 초기 제안을 수락하면 금액이 확정되고 카드가 배분됩니다. 추가 베팅에서는 콜, 레이즈, 폴드를 선택합니다. 레이즈가 들어오면 남은 참가자가 새 금액을 다시 수락합니다.</p>
        <Example><strong>네 명의 추가 베팅</strong><p>상황 · 네 명이 100칩씩 확정했습니다.</p><p>행동 · 150칩에 세 명이 동의하고 한 명이 폴드합니다.</p>
            <p>결과 · 폴드한 사람은 100칩만 냅니다. 팟은 <strong>400칩 → 550칩</strong>입니다.</p></Example>
        <p>승리자는 자기 원금을 돌려받고 패배자와 폴드 참가자의 확정 금액을 나눠 받습니다. 공동 승리, Natural과 행운의 숫자 우대 배당은 각자의 배당 몫에서 계산합니다. 전체 승리 배당에서 5%를 버림 계산해 최소 1칩을 차감하고 여러 승리자에게 비율대로 배분합니다.</p>
        <p>전원 동점이면 무승부입니다. 남은 참가자가 전원 버스트면 각자의 원금과 폴드 팟을 균등 배분하며 수수료나 승리 골드는 없습니다. 한 명만 남으면 확정된 팟으로 폴드 승리를 정산합니다.</p>
        <p>패배 보험은 패배 또는 버스트가 확정될 때 자신의 확정 베팅에서 절반을 버림 계산해 지급합니다. 골드는 수수료와 별개로 승리자마다 지급됩니다.</p>
    </Stack>,
    economy: <Stack>
        <h2>지갑과 관전</h2>
        <p>칩, 골드, 스페셜 능력과 동물은 계정에 보관됩니다. 한국 시간 매 정각 1~3칩이 적립되고, 라운드가 진행 중이지 않을 때 보유량이 기본 최소 베팅 미만이면 구제로 10칩을 맞출 수 있습니다.</p>
        <p>골드는 실제 승리자별로 지급됩니다. 황금의 축복과 황금의 권능은 라운드에 한 번씩 적용되어 골드 ×1·×2·×3·×6을 결정합니다.</p>
        <p>관전은 회원 로그인 없이 방 코드로 입장할 수 있습니다. 현황판에는 공개 카드, 차례, 이벤트, 팟과 확정 결과가 나타납니다. 관전 설정에서 대형 연출, 실시간 진행 내역과 화면 절전 방지를 조정할 수 있습니다.</p>
    </Stack>,
    achievements: <Stack>
        <h2>개인 업적과 보상</h2>
        <p>게임, 거래, 동물 장착에 따라 진행도가 쌓입니다. 완성한 업적의 칩은 업적 페이지에서 한 개씩 또는 모두 받을 수 있습니다. 이전에 받았던 같은 의미의 보상은 수령 완료로 이어집니다.</p>
        <p>퍼펙트 핸드 업적은 자신도 같은 정산에서 달성해야 합니다. 다인용 단계는 자신을 포함해 함께 달성한 최대 인원에 따라 2~8명까지 열립니다. 최초 대상 외의 카드나 일반 목표 점수 달성은 여기서 집계하지 않습니다.</p>
    </Stack>
};

const abilityExamples = {
    erase: ["다온과 마루가 모두 공개 카드를 갖고 있습니다.", "소거의 상대로 다온을 고릅니다.", "서버가 다온의 제거 가능 카드 한 장을 선택합니다. 마루의 카드는 그대로입니다."],
    swap: ["나와 마루가 각각 실제 공개 카드를 갖고 있습니다.", "교환 상대로 마루를 고릅니다.", "서버가 두 손패에서 한 장씩 골라 교환합니다. 카드에 적용된 효과도 함께 이동합니다."],
    forcedDraw: ["다온과 마루가 스탠드했습니다.", "강제 드로우 상대로 다온을 고릅니다.", "다온만 덱의 실제 카드 한 장을 받고 스탠드가 해제됩니다.", ["8", "9"], ["8", "9", "3"], "17점 → 20점"],
    shield: ["같은 라운드에서 다온과 마루가 내 공개 3을 노립니다.", "내 공개 3에 보호막을 적용합니다.", "보호막이 유지되는 동안 어느 상대가 지정해도 3이 보호됩니다."],
    nullify: ["두 참가자가 같은 공개 카드를 골랐습니다.", "두 사람 모두 정산에 무효화를 예약합니다.", "먼저 예약한 효과부터 판정합니다. 앞 효과로 이미 0점이 되어 뒤 효과가 발동하지 않으면 소비한 수량을 돌려받습니다."],
    steal: ["다온과 내가 마루의 공개 3에 강탈을 예약했습니다.", "정산에서 다온의 효과가 먼저 발동해 3이 이동합니다.", "내 예약은 원래 대상의 손패에서 3을 찾지 못해 발동하지 않고 반환됩니다."],
    goldenGrace: ["다온이 황금의 축복 ×2를 활성화했습니다.", "내가 황금의 권능 ×3을 활성화합니다.", "라운드가 ×6이 되어 두 사람 모두 패배하더라도 실제 승리자마다 6골드를 받습니다."],
    reorder: ["덱의 다음 세 장을 나만 볼 수 있습니다.", "첫 장이 5가 되도록 순서를 저장한 뒤 차례를 마칩니다.", "그 뒤 덱이 변하지 않았다면 다음으로 히트한 다른 참가자가 5를 가져갑니다."]
};

const SampleCards = ({ ranks }) => <Row>{ranks.map((rank, index) => <PlayingCard key={index} card={{ rank, suit: index % 2 === 0 ? "♠" : "♥" }} />)}</Row>;

const AbilityExample = ({ example: [situation, action, result, before, after, score] }) => <Example>
    <p><strong>상황</strong> · {situation}</p>
    <p><strong>행동</strong> · {action}</p>
    <p><strong>결과</strong> · {result}</p>
    {before && <Row><SampleCards ranks={before} /><span aria-hidden="true">→</span><SampleCards ranks={after} /><strong>{score}</strong></Row>}
</Example>;

const AbilitiesGuide = ({ archived }) => <Stack>
    <h2>능력 사용과 대상 선택</h2>
    <p>자신의 턴에서 랜덤 능력과 스페셜 능력을 각각 한 번 사용할 수 있습니다. 능력 봉쇄 라운드와 추가 베팅 협의 중에는 사용이 제한됩니다.</p>
    <p>교환·소거·강제 드로우·기부는 상대 한 명만 지정하고 카드는 서버가 고릅니다. 무효화와 강탈은 상대의 공개 카드도 지정합니다. 정산 예약은 사용 순서대로 처리되며 보호막과 소유권을 다시 확인합니다.</p>
    <p>선택과 재배치 후보는 본인만 볼 수 있습니다. 첫 베팅 확정 전에는 게임마다 한 번 50칩으로 랜덤 능력 전체를 재추첨할 수 있습니다.</p>
    <Row as="nav" aria-label="능력 분류"><a href="#random-list">랜덤 능력</a><a href="#special-list">스페셜 능력</a></Row>
    {[NORMAL_ABILITY, SPECIAL_ABILITY].map((category) => <Stack key={category}>
        <h3 id={category === NORMAL_ABILITY ? "random-list" : "special-list"}>{category === NORMAL_ABILITY ? "랜덤 능력" : "스페셜 능력"}</h3>
        {Object.values(ABILITY_CATALOG).filter((item) => item.category === category && item.enabled && item.id !== LEGACY_CHOICE).map(({ id }) => {
            const item = abilityDefinition(id, MULTIPLAYER_RULES_VERSION);
            return <AbilitySection key={id} id={id}>
                <Row as="h4"><AbilityIcon type={id} size={22} />{item.name}</Row>
                <p>{item.help}</p>
                {item.condition && <Muted>{item.condition}</Muted>}
                {abilityExamples[id] && <AbilityExample example={abilityExamples[id]} />}
            </AbilitySection>;
        })}
    </Stack>)}
    {archived && <AbilitySection id={LEGACY_CHOICE}>
        <Row as="h4"><AbilityIcon type={LEGACY_CHOICE} />선택 · 이전 랜덤 능력</Row>
        <p>이전 규칙에서는 덱의 두 후보 중 한 장을 고릅니다. 규칙 7에서는 다른 한 장을 상대에게 공개로 주고, 더 오래된 규칙에서는 버립니다.</p>
    </AbilitySection>}
</Stack>;

export const MemberGuide = () => {
    const { "*": slug } = useParams();
    const { hash } = useLocation();
    const aliases = { "special-abilities": "abilities", "normal-abilities": "abilities", spectate: "economy", shop: "economy", cards: "rules" };
    const selected = Object.hasOwn(topics, slug) ? slug : aliases[slug] ?? "service";
    useEffect(() => {
        if (hash && selected === "abilities") document.getElementById(hash.slice(1))?.scrollIntoView();
    }, [hash, selected]);
    return <Stack>
        <h1>게임 가이드</h1>
        <Row as="nav" aria-label="가이드 주제">{Object.entries(topics).map(([id, name]) => <Button as={Link} to={`/guide/${id}`} key={id}
            aria-current={selected === id ? "page" : undefined}>{name}</Button>)}</Row>
        <GuideBody>{selected === "abilities" ? <AbilitiesGuide archived={hash === `#${LEGACY_CHOICE}`} /> : content[selected]}</GuideBody>
    </Stack>;
};
const GuideBody = styled(Panel)`ol { margin: 0; padding-inline-start: 24px; }`;
const AbilitySection = styled.article`
    display: grid; gap: 8px; border-bottom: 1px solid ${({ theme }) => theme.border}; padding: 16px 0; scroll-margin-top: 18px;
    h4 { color: ${({ theme }) => theme.primary}; }
`;
