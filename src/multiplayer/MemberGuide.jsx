import { ArrowDown, ArrowRight, BookOpen, CircleOff, Coins, Hash, Layers3, Sparkles } from "lucide-react";
import { useEffect } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import styled from "styled-components";

import { ABILITY_CATALOG, abilityDefinition, CHAIN_SWAP, LEGACY_CHOICE, NORMAL_ABILITY, SPECIAL_ABILITY } from "../../shared/abilities.js";
import { MULTIPLAYER_RULES_VERSION } from "../../shared/multiplayer.js";
import { EVENTS, LUCKY_CAP, LUCKY_PERCENT, rankedGoldenCard } from "../../shared/strategy.js";
import { AbilityIcon } from "@/components/abilities/AbilityCard";
import { PlayingCard } from "@/components/game/PlayingCard";
import { Button, Muted, Panel, Row, Select, Stack } from "@/styles/theme";

const groups = [
    ["시작하기", [["overview", "게임 개요"], ["service", "회원과 방"], ["rules", "턴과 카드"], ["settings", "멀티플레이 규칙"]]],
    ["플레이", [["betting", "베팅과 정산"], ["abilities", "능력 시스템"], ["normal-abilities", "랜덤 능력"], ["special-abilities", "스페셜 능력"], ["events", "랜덤 이벤트"]]],
    ["계정과 관전", [["shop", "상점과 보관함"], ["economy", "골드와 칩"], ["achievements", "개인 업적"], ["spectate", "실시간 관전"], ["faq", "자주 묻는 규칙"]]]
];
const topics = Object.fromEntries(groups.flatMap(([, entries]) => entries));

const content = {
    overview: () => <Stack>
        <p>2~8명이 한 테이블에서 가상 칩을 베팅하는 블랙잭입니다. 목표 점수를 넘지 않는 가장 강한 손패가 이기고, 같은 강도라면 공동 승리 또는 무승부가 됩니다.</p>
        <OverviewLinks>
            <Link to="/guide/service"><strong>방에 입장하기</strong><span>회원가입, 초대 코드와 준비</span><ArrowRight size={16} aria-hidden="true" /></Link>
            <Link to="/guide/rules"><strong>첫 라운드 진행하기</strong><span>카드 차례와 목표 점수</span><ArrowRight size={16} aria-hidden="true" /></Link>
            <Link to="/guide/events"><strong>랜덤 이벤트 확인하기</strong><span>점수·배당·행동 조건의 변화</span><ArrowRight size={16} aria-hidden="true" /></Link>
        </OverviewLinks>
    </Stack>,
    service: () => <Stack>
        <h2>회원가입부터 게임 시작까지</h2>
        <ol><li>아이디, 비밀번호와 닉네임으로 계정을 만들고 로그인합니다.</li><li>방에서 코드나 초대 링크를 복사할 수 있습니다. 받은 초대 링크를 열거나 방 코드를 입력해 입장합니다.</li>
            <li>대기실에서 모두 준비하면 방장이 게임을 시작합니다. 방장은 대기실에서 설정을 변경하고 방장 권한을 위임할 수 있습니다.</li></ol>
        <p>한 계정은 한 방에서 플레이할 수 있습니다. 메뉴에서 로그아웃하고 같은 계정으로 다시 로그인하면 기존 자리, 카드, 베팅과 선택 상태가 복구됩니다.</p>
        <p>TV 또는 다른 화면에서는 <Link to="/spectate">LIVE BOARD</Link>에 방 코드를 입력해 관전할 수 있습니다.</p>
    </Stack>,
    settings: () => <Stack>
        <h2>정원과 게임 종료</h2>
        <p>정원은 2~8명이고 최소 두 명이 필요합니다. 게임을 시작한 시점의 플레이어가 참가하며 중간에 들어온 사람은 관전할 수 있습니다.</p>
        <p><strong>라운드 지정</strong> 모드는 확정 정산 횟수에 맞춰 끝납니다. <strong>무한</strong> 모드는 정산 뒤 방장이 종료할 수 있습니다. <strong>파산</strong> 모드는 정산 뒤 다음 최소 베팅금이 부족한 참가자가 생기면 끝납니다.</p>
        <p>정산 뒤 다음 라운드에 참여할 수 있는 사람이 두 명 미만이면 게임이 끝납니다. 방 설정에서 타겟 넘버 범위, 베팅 한도, 덱과 마이너스 카드, 이벤트와 능력을 정할 수 있습니다.</p>
    </Stack>,
    rules: () => <Stack>
        <h2>턴과 목표 점수</h2>
        <p>매 라운드 서버가 행동 순서를 섞습니다. 방에서 고정 값을 선택하거나 매 라운드 15~35점 중 목표를 정합니다. 목표를 넘지 않는 높은 점수가 이기며 Natural이 우선합니다.</p>
        <p>21점 Natural은 최초 두 장의 에이스와 10점 카드 조합입니다. 다른 목표에서 최초 두 장의 점수가 정확히 목표라면 퍼펙트 핸드입니다. 능력으로 받은 카드와 추가 카드는 최초 두 장의 자격에 포함되지 않습니다.</p>
        <p>히트하면 차례가 이어집니다. 패스는 스탠드·폴드한 참가자를 건너뛰고, 행동 가능한 인원만큼 이어지면 제한됩니다. 스탠드한 손패가 다른 참가자의 효과로 실제 변경되면 그 자리만 다시 행동할 수 있습니다.</p>
        <p>남은 참가자가 모두 스탠드하거나 한 명만 남으면 정산합니다. 확정 정산 전에는 최초 두 카드가 본인에게만 보입니다. 폴드해도 이미 확정한 베팅은 팟에 남습니다.</p>
        <p>카드 행동, 베팅 응답, 필수 선택의 제한은 90초입니다. 카드나 추가 베팅 응답을 놓친 참가자는 폴드되고, 초기 베팅을 확정하기 전의 미응답은 칩 차감 없이 처리합니다.</p>
    </Stack>,
    betting: () => <Stack>
        <h2>베팅과 팟</h2>
        <p>모든 참가자가 같은 초기 제안을 수락하면 금액이 확정되고 카드가 배분됩니다. 추가 베팅에서는 콜, 레이즈, 폴드를 선택합니다. 레이즈가 들어오면 남은 참가자가 새 금액을 다시 수락합니다.</p>
        <Example title="네 명의 추가 베팅" steps={["네 명이 100칩씩 확정합니다.", "150칩에 세 명이 동의하고 한 명이 폴드합니다.",
            "폴드한 참가자의 확정 베팅은 100칩입니다. 나머지 세 명은 각각 50칩을 추가합니다."]}>
            <strong>400칩 → 550칩</strong>
        </Example>
        <p>승리자는 자기 원금을 돌려받고 패배자와 폴드 참가자의 확정 금액을 나눠 받습니다. 공동 승리, Natural과 행운의 숫자 우대 배당은 각자의 배당 몫에서 계산합니다. 전체 승리 배당에서 5%를 버림 계산해 최소 1칩을 차감하고 여러 승리자에게 비율대로 배분합니다.</p>
        <p>전원 동점이면 무승부입니다. 남은 참가자가 전원 버스트면 각자의 원금과 폴드 팟을 균등 배분하며 수수료나 승리 골드는 없습니다. 한 명만 남으면 확정된 팟으로 폴드 승리를 정산합니다.</p>
        <p>패배 보험은 패배 또는 버스트가 확정될 때 자신의 확정 베팅에서 절반을 버림 계산해 지급합니다. 골드는 수수료와 별개로 승리자마다 지급됩니다.</p>
    </Stack>,
    shop: () => <Stack>
        <h2 id="buy-special">스페셜 능력 구매</h2>
        <p>상점에서 골드로 스페셜 능력을 구매할 수 있습니다. 보관함에서 가진 수량을 확인하고 게임 중 사용할 능력을 고르세요.</p>
        <h2 id="animals">동물 카드 테마</h2>
        <p>소장한 동물은 다섯 가지 카드 문양 슬롯에 장착할 수 있습니다. 변경한 스타일은 새 라운드에 적용됩니다.</p>
        <Button as={Link} to="/shop">상점 열기 <ArrowRight size={16} aria-hidden="true" /></Button>
    </Stack>,
    economy: () => <Stack>
        <h2>칩 적립과 구제</h2>
        <p>칩, 골드, 스페셜 능력과 동물은 계정에 보관됩니다. 한국 시간 매 정각 1~3칩이 적립되고, 라운드가 진행 중이지 않을 때 보유량이 기본 최소 베팅 미만이면 구제로 10칩을 맞출 수 있습니다.</p>
        <h2>골드 보상과 교환</h2>
        <p>골드는 실제 승리자별로 지급됩니다. 황금의 축복과 황금의 권능은 라운드에 한 번씩 적용되어 골드 ×1·×2·×3·×6을 결정합니다.</p>
        <p>상점에서 골드를 칩으로 교환하거나 스페셜 능력과 동물을 구매할 수 있습니다.</p>
    </Stack>,
    spectate: () => <Stack>
        <h2>방 코드로 관전하기</h2>
        <p>관전은 회원 로그인 없이 방 코드로 입장할 수 있습니다. 현황판에는 공개 카드, 차례, 이벤트, 팟과 확정 결과가 나타납니다. 관전 설정에서 대형 연출, 실시간 진행 내역과 화면 절전 방지를 조정할 수 있습니다.</p>
        <Button as={Link} to="/spectate">LIVE BOARD 열기 <ArrowRight size={16} aria-hidden="true" /></Button>
    </Stack>,
    achievements: () => <Stack>
        <h2>개인 업적과 보상</h2>
        <p>게임, 거래, 동물 장착에 따라 진행도가 쌓입니다. 완성한 업적의 칩은 업적 페이지에서 한 개씩 또는 모두 받을 수 있습니다. 이전에 받았던 같은 의미의 보상은 수령 완료로 이어집니다.</p>
        <p>퍼펙트 핸드 업적은 자신도 같은 정산에서 달성해야 합니다. 다인용 단계는 자신을 포함해 함께 달성한 최대 인원에 따라 2~8명까지 열립니다. 최초 대상 외의 카드나 일반 목표 점수 달성은 여기서 집계하지 않습니다.</p>
    </Stack>,
    faq: () => <Stack>
        <Question question="목표 점수를 넘으면 내 차례가 끝나나요?">히트한 뒤에도 차례는 이어집니다. 마이너스 카드 등으로 점수를 낮출 수 있으며, 최종 점수는 정산 때 비교합니다.</Question>
        <Question question="폴드하면 새 베팅 금액까지 내나요?">폴드하기 전 실제로 확정한 베팅만 팟에 남습니다. 아직 합의하지 않은 차액은 차감하지 않습니다.</Question>
        <Question question="선택 후보를 보고 접속이 끊기면 어떻게 되나요?">같은 계정으로 기한 안에 돌아오면 후보를 다시 볼 수 있습니다. 기한이 지나면 폴드 처리되며 이미 소비한 능력은 돌아오지 않습니다.</Question>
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

const Example = ({ title = "플레이 예시", steps, children }) => <Scenario>
    <strong>{title}</strong>
    <Steps>{steps.map((step, index) => <div key={step}><strong>{["상황", "행동", "결과"][index]}</strong><p>{step}</p></div>)}</Steps>
    {children && <Outcome>{children}</Outcome>}
</Scenario>;

const AbilityExample = ({ example: [situation, action, result, before, after, score] }) => <Example steps={[situation, action, result]}>
    {before && <ScoreChange><SampleCards ranks={before} /><ArrowRight size={18} aria-hidden="true" /><SampleCards ranks={after} /><strong>{score}</strong></ScoreChange>}
</Example>;

const ChainSwapExample = () => <Example steps={["나, 다온, 마루 모두 실제 공개 카드가 있습니다.",
    "첫 번째 상대는 다온, 두 번째 상대는 마루를 선택합니다.", "서버가 세 장을 뽑아 같은 방향으로 옮깁니다. 보호막이 뽑히면 세 장 모두 제자리에 남습니다."]}>
    <Stack>
        {[["나", "다온", "8"], ["다온", "마루", "3"], ["마루", "나", "K"]].map(([from, to, rank]) => <Row key={from}>
            <strong>{from}</strong><SampleCards ranks={[rank]} /><ArrowRight size={18} aria-hidden="true" /><strong>{to}</strong>
        </Row>)}
    </Stack>
</Example>;

const abilities = Object.values(ABILITY_CATALOG).filter(({ enabled, id }) => enabled && id !== LEGACY_CHOICE);
const AbilityOverview = () => <Stack>
    <p>자신의 턴에서 랜덤 능력과 스페셜 능력을 각각 한 번 사용할 수 있습니다. 능력 봉쇄 라운드와 추가 베팅 협의 중에는 사용이 제한됩니다.</p>
    <p>교환·소거·강제 드로우·기부는 상대 한 명만 지정하고 카드는 서버가 고릅니다. 무효화와 강탈은 상대의 공개 카드도 지정합니다. 정산 예약은 사용 순서대로 처리되며 보호막과 소유권을 다시 확인합니다.</p>
    <p>연쇄 교환은 실제 참가자가 세 명 이상인 게임의 지급 후보에 들어갑니다. 사용하려면 현재 라운드에서 교환할 수 있는 상대 두 명을 순서대로 골라야 합니다.</p>
    <p>선택과 재배치 후보는 본인만 볼 수 있습니다. 첫 베팅 확정 전에는 게임마다 한 번 50칩으로 랜덤 능력 전체를 재추첨할 수 있습니다.</p>
    <OverviewLinks>
        <Link id="random-list" to="/guide/normal-abilities"><strong>랜덤 능력</strong><span>게임 시작 시 지급되는 능력</span><ArrowRight size={16} aria-hidden="true" /></Link>
        <Link id="special-list" to="/guide/special-abilities"><strong>스페셜 능력</strong><span>보관함에서 가져오는 능력</span><ArrowRight size={16} aria-hidden="true" /></Link>
    </OverviewLinks>
</Stack>;

const AbilitiesGuide = ({ category, anchor, path }) => {
    const items = abilities.filter((item) => item.category === category);
    const archived = category === NORMAL_ABILITY && anchor === LEGACY_CHOICE;
    const id = items.some((item) => item.id === anchor) ? anchor : items[0].id;
    const item = abilityDefinition(id, MULTIPLAYER_RULES_VERSION);
    return <Stack>
        <AbilityIndex aria-label="능력별 바로가기">
            {items.map(({ id: key }) => <AbilityLink key={key} to={`/guide/${path}#${key}`} aria-current={!archived && key === id ? "location" : undefined}>
                <AbilityIcon type={key} size={19} />{abilityDefinition(key, MULTIPLAYER_RULES_VERSION).name}</AbilityLink>)}
        </AbilityIndex>
        {archived ? <AbilityDetail id={LEGACY_CHOICE} tabIndex={-1}>
            <Row as="h3"><AbilityIcon type={LEGACY_CHOICE} />선택 · 이전 랜덤 능력</Row>
            <p>이전 규칙에서는 덱의 두 후보 중 한 장을 고릅니다. 규칙 7에서는 다른 한 장을 상대에게 공개로 주고, 더 오래된 규칙에서는 버립니다.</p>
        </AbilityDetail> : <AbilityDetail id={id} tabIndex={-1}>
            <Row as="h3"><AbilityIcon type={id} size={26} />{item.name}</Row>
            <p>{item.help}</p>
            {item.condition && <Muted><strong>사용 조건</strong> · {item.condition}</Muted>}
            {abilityExamples[id] && <AbilityExample example={abilityExamples[id]} />}
            {id === CHAIN_SWAP && <ChainSwapExample />}
        </AbilityDetail>}
    </Stack>;
};

const eventIcons = { negativeDay: Layers3, goldenCard: Sparkles, luckyNumber: Hash, limitedChoice: Coins, abilityLock: CircleOff };
const EventsGuide = () => <Stack>
    <p>이벤트를 활성화한 방에서는 매 라운드 설정된 확률에 따라 이벤트가 발생합니다. 공개된 이벤트 이름을 확인한 뒤 베팅과 카드 행동을 결정하세요.</p>
    <EventGrid>{Object.entries(EVENTS).map(([id, definition]) => {
        const Icon = eventIcons[id];
        const event = id === "goldenCard" ? { ...definition, ...rankedGoldenCard } : definition;
        return <EventCard key={id} id={id} tabIndex={-1}>
            <Row as="h3"><Icon size={20} aria-hidden="true" />{event.name}</Row>
            <EventTag>{id === "luckyNumber" ? "승리 배당 보너스" : event.short}</EventTag>
            <p>{id === "luckyNumber" ? `지정 숫자의 실제 카드마다 팟에서 배분받은 기본 승리 배당에 ${LUCKY_PERCENT}%를 더합니다. 최대 ${LUCKY_CAP}%이며 복제 카드는 제외합니다.` : event.help}</p>
            {id === "goldenCard" && <><EventTag>예시 · 3 → 6점 · K → 20점 · −3 → −6점</EventTag>
                <Muted>J, Q, K는 개별 후보입니다. 이전 규칙의 황금 카드는 7을 14점으로 계산합니다.</Muted></>}
        </EventCard>;
    })}</EventGrid>
</Stack>;

const Question = ({ question, children }) => <QuestionCard><summary>{question}<ArrowDown size={16} aria-hidden="true" /></summary><p>{children}</p></QuestionCard>;

const aliases = {
    introduction: "overview", "getting-started": "service", gameplay: "rules", cards: "rules", results: "betting",
    payout: "betting", gold: "economy", chips: "economy", inventory: "shop"
};

export const MemberGuide = () => {
    const { "*": slug } = useParams();
    const { hash } = useLocation();
    const navigate = useNavigate();
    const anchor = hash.slice(1);
    const ability = abilities.find(({ id }) => id === anchor);
    const pivot = slug === "abilities" && (ability || anchor === LEGACY_CHOICE)
        ? (ability?.category === SPECIAL_ABILITY ? "special-abilities" : "normal-abilities") : slug;
    const selected = Object.hasOwn(topics, pivot) ? pivot : (Object.hasOwn(aliases, pivot) ? aliases[pivot] : "overview");
    const category = selected === "normal-abilities" ? NORMAL_ABILITY : selected === "special-abilities" ? SPECIAL_ABILITY : null;
    const handleTopic = (event) => navigate(`/guide/${event.target.value}`);

    useEffect(() => {
        const target = anchor && document.getElementById(anchor);
        if (target) {
            target.focus({ preventScroll: true });
            target.scrollIntoView({ block: "nearest" });
        } else window.scrollTo(0, 0);
    }, [anchor, selected]);

    return <GuideLayout>
        <MobileNav><label htmlFor="guide-topic">가이드 주제</label>
            <Select id="guide-topic" value={selected} onChange={handleTopic}>{groups.map(([name, entries]) => <optgroup key={name} label={name}>
                {entries.map(([id, title]) => <option value={id} key={id}>{title}</option>)}
            </optgroup>)}</Select>
        </MobileNav>
        <Sidebar aria-label="가이드 주제">
            <SidebarTitle><BookOpen size={17} aria-hidden="true" /> 게임 가이드</SidebarTitle>
            {groups.map(([name, entries]) => <section key={name}><h2>{name}</h2>
                {entries.map(([id, title]) => <Link key={id} to={`/guide/${id}`} aria-current={id === selected ? "page" : undefined}>{title}</Link>)}
            </section>)}
        </Sidebar>
        <GuideBody aria-labelledby="guide-topic-title">
            <GuideTitle><Muted>게임 가이드</Muted><h1 id="guide-topic-title">{topics[selected]}</h1></GuideTitle>
            {category ? <AbilitiesGuide category={category} anchor={anchor} path={selected} /> :
                selected === "abilities" ? <AbilityOverview /> : selected === "events" ? <EventsGuide /> : content[selected]()}
        </GuideBody>
    </GuideLayout>;
};

const GuideLayout = styled.div`
    display: grid; gap: 16px; align-items: start;
    @media (min-width: 780px) { grid-template-columns: 214px minmax(0, 1fr); gap: 24px; }
`;
const MobileNav = styled.div`
    display: grid; gap: 5px; label { color: ${({ theme }) => theme.muted}; font-size: .85rem; font-weight: 700; }
    @media (min-width: 780px) { display: none; }
`;
const Sidebar = styled.nav`
    display: none; @media (min-width: 780px) { display: grid; }
    gap: 13px; padding: 16px; background: ${({ theme }) => theme.surface}; border: 1px solid ${({ theme }) => theme.border}; border-radius: 14px;
    section { display: grid; gap: 2px; }
    h2 { color: ${({ theme }) => theme.muted}; padding: 0 8px; font-size: .77rem; }
    a { padding: 7px 9px; border-radius: 7px; font-size: .89rem; border-left: 2px solid transparent; }
    a:hover { background: ${({ theme }) => theme.raised}; }
    a[aria-current="page"] { background: #3fbf9420; color: #a0e6cf; border-left-color: ${({ theme }) => theme.primary}; font-weight: 700; }
`;
const SidebarTitle = styled.strong`display: flex; align-items: center; gap: 8px; svg { color: ${({ theme }) => theme.primary}; }`;
const GuideBody = styled(Panel)`
    display: grid; gap: clamp(20px, 3vw, 32px); padding: clamp(19px, 4vw, 40px); line-height: 1.72; border-radius: 16px;
    h2 { margin-top: 4px; } ol { margin: 0; padding-inline-start: 22px; }
    li + li { margin-top: 8px; } p a { color: #9de6cb; text-decoration: underline; text-underline-offset: 3px; }
`;
const GuideTitle = styled.header`
    display: grid; gap: 4px; padding-bottom: 16px; border-bottom: 1px solid ${({ theme }) => theme.border}; p { font-size: .83rem; }
`;
const OverviewLinks = styled.div`
    display: grid; gap: 8px;
    a { display: grid; grid-template-columns: 1fr auto; gap: 2px 12px; align-items: center; border: 1px solid ${({ theme }) => theme.border}; border-radius: 9px; padding: 12px 14px; }
    span { grid-row: 2; color: ${({ theme }) => theme.muted}; font-size: .85rem; }
    svg { grid-column: 2; grid-row: 1 / 3; color: ${({ theme }) => theme.primary}; }
    a:hover { border-color: ${({ theme }) => theme.primary}; }
`;
const AbilityIndex = styled.nav`
    display: grid; gap: 7px; grid-template-columns: repeat(2, minmax(0, 1fr));
    @media (min-width: 580px) { grid-template-columns: repeat(3, minmax(0, 1fr)); }
`;
const AbilityLink = styled(Link)`
    display: flex; align-items: center; gap: 7px; min-height: 44px; padding: 7px 8px; border: 1px solid ${({ theme }) => theme.border};
    border-radius: 8px; font-size: .84rem; line-height: 1.3; svg { flex: none; }
    &:hover { background: ${({ theme }) => theme.raised}; }
    &[aria-current] { background: #3fbf9420; border-color: #3fbf94; color: #b3ebd8; font-weight: 700; }
`;
const AbilityDetail = styled.article`
    display: grid; gap: 12px; padding: clamp(14px, 3vw, 22px); background: ${({ theme }) => theme.bg};
    border: 1px solid ${({ theme }) => theme.border}; border-radius: 12px; scroll-margin: 14px;
    h3 { font-size: 1.23rem; }
`;
const Scenario = styled.aside`
    --card-width: clamp(32px, 10vw, 46px); display: grid; gap: 12px; padding: 14px; border: 1px solid #3fbf9460; border-radius: 10px;
    background: #1d302b; > strong { color: #9de6cb; }
`;
const Steps = styled.div`
    display: grid; gap: 9px; > div { display: grid; grid-template-columns: 3ch minmax(0, 1fr); gap: 10px; }
    strong { font-size: .83rem; color: #9de6cb; } p { font-size: .9rem; }
`;
const Outcome = styled.div`padding-top: 10px; border-top: 1px solid #9de6cb44; > strong { color: #b8efdc; }`;
const ScoreChange = styled(Row)`gap: 8px; > div { gap: 4px; } > strong { font-size: .85rem; color: #b8efdc; }`;
const EventGrid = styled.div`display: grid; gap: 12px; @media (min-width: 670px) { grid-template-columns: repeat(2, minmax(0, 1fr)); }`;
const EventCard = styled(AbilityDetail)`align-content: start; h3 { font-size: 1rem; } h3 svg { color: ${({ theme }) => theme.warning}; }`;
const EventTag = styled.span`justify-self: start; color: #f3d8a5; background: #e9b85c21; padding: 3px 9px; border-radius: 5px; font-size: .8rem; font-weight: 700;`;
const QuestionCard = styled.details`
    padding: 12px 14px; border: 1px solid ${({ theme }) => theme.border}; border-radius: 9px; background: ${({ theme }) => theme.bg};
    summary { display: flex; justify-content: space-between; align-items: center; gap: 10px; cursor: pointer; font-weight: 700; list-style: none; }
    summary::-webkit-details-marker { display: none; } p { padding-top: 10px; color: ${({ theme }) => theme.muted}; }
    &[open] svg { transform: rotate(180deg); }
`;
