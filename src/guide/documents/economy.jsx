import { Link } from "react-router-dom";

import { SPECIAL_ABILITIES } from "../../../shared/abilities.js";
import { ANIMALS, animalCollection, CARD_STYLE_SLOTS } from "../../../shared/cosmetics.js";
import { CHIP_RESCUE_MIN, CHIP_RESCUE_TARGET, CHIPS_PER_GOLD, EXCHANGE_TIERS, exchangeQuote, GOLD_EXCHANGE_PRESETS, MAX_FREE_CHIPS, MIN_FREE_CHIPS } from "../../../shared/economy.js";
import { formatChips } from "@/constants/app";
import { GuideContents, GuideExample, GuideNote, GuideTable, Section } from "@/guide/GuideContent";
import { Button } from "@/styles/theme";

export const Chips = () => <>
    <p>칩은 베팅에 쓰는 재화입니다. 프로필은 처음 시작할 때 시작 칩을 받고, 이후 정산·무료 적립·교환·구제·업적 보상으로 잔액이 바뀝니다. <Link to="/guide/payout#settlement-fee">정산 수수료</Link>와 <Link to="/guide/abilities#ability-reroll">랜덤 능력 전체 재추첨</Link>에 사용한 칩은 영구 소멸합니다.</p>
    <GuideContents groups={[
        { title: "정기 적립", entries: [["free-chips", "정각 무료 칩"]] },
        { title: "필요할 때 이용", features: true, entries: [["exchange", "골드 교환"], ["rescue", "파산 구제"]] }
    ]} />
    <Section id="free-chips" title="정각에 쌓이는 무료 칩">
        <p>첫 접속 후 한국 시간(KST) 매 정각에 {MIN_FREE_CHIPS}~{MAX_FREE_CHIPS}칩이 같은 확률로 자동 적립됩니다. 지급량은 프로필과 해당 정각마다 정해져서 두 사람이 같은 양을 받을 수도, 다른 양을 받을 수도 있습니다. 보유량과 접속 여부에 관계없이 쌓이며 미접속 중 지급분은 다음 접속이나 조회 때 합산됩니다.</p>
        <p>홈의 지갑이나 <b>상점 → 칩 충전</b>에서 다음 지급 시각과 최근 지급량을 확인하세요. 기존 고정 지급 기간에 이미 쌓인 칩은 당시 시간당 지급분으로 계산됩니다.</p>
        <GuideExample title="접속을 비운 동안의 적립" situation="프로필을 이미 사용 중이며 13시 40분에 접속을 끝냅니다."
            action="16시 10분에 다시 접속합니다." result="14시와 15시, 16시 지급분이 쌓입니다. 각 정각에 2·1·3칩으로 정해졌다면 합계 6칩이 반영됩니다." />
    </Section>
    <Section id="exchange" title="골드를 칩으로 교환하기">
        <p><b>상점 → 칩 충전</b>에서 추천 수량을 누르거나 양의 정수 수량을 직접 입력합니다. 지급 칩과 남을 골드를 확인한 뒤 교환을 확정하세요. 기본은 1골드당 {CHIPS_PER_GOLD}칩입니다. 한 번에 교환하는 전체 골드 수량에 해당 구간의 보너스를 적용합니다. 완료된 거래는 확정되며 칩을 골드로 되돌리는 교환은 제공되지 않습니다.</p>
        <GuideTable headers={["한 번에 교환하는 골드", "보너스", "1골드당 칩"]} rows={EXCHANGE_TIERS.map(({ min, percent }, index) => [
            EXCHANGE_TIERS[index + 1] ? `${min}~${EXCHANGE_TIERS[index + 1].min - 1}개` : `${min}개 이상`, `+${percent}%`, `${CHIPS_PER_GOLD + percent}칩`
        ])} />
        <GuideExample title="20골드를 한 번에 교환" situation="내 지갑에 골드 20개가 있습니다." changes={[["내 골드", "20골드", "0골드"]]}
            action="사용할 골드 수량에 20을 입력해 교환을 확정합니다." result={`20개 전부에 +15%가 적용됩니다. 골드 20개가 차감되고 ${formatChips(exchangeQuote(20).chips)}칩을 받습니다. 10개씩 두 번 바꾸면 각각 +10%로 총 ${formatChips(2 * exchangeQuote(10).chips)}칩을 받습니다.`} />
    </Section>
    <Section id="rescue" title="파산 구제로 베팅 여력 되찾기">
        <p>대기실이나 라운드 정산 완료 후 <b>파산 구제</b>를 신청할 수 있습니다. 먼저 무료 적립분을 반영한 서버 잔액이 {CHIP_RESCUE_MIN}칩 미만이면 {CHIP_RESCUE_TARGET}칩까지 채웁니다. 기준은 서비스 기본 최소 베팅이며 방장이 정한 최소 베팅과 별개입니다. 골드는 쓰지 않고, 별도 횟수 제한 없이 조건을 다시 충족하면 신청할 수 있습니다.</p>
        <GuideExample title="7칩 남은 뒤 구제받기" situation="정산을 마쳤고 적립까지 반영한 잔액이 7칩입니다. 방의 최소 베팅은 30칩입니다."
            changes={[["내 칩", "7칩", `${CHIP_RESCUE_TARGET}칩`]]}
            action="칩 충전 화면에서 파산 구제를 신청해 확정합니다."
            result={`${CHIP_RESCUE_TARGET - 7}칩을 받아 ${CHIP_RESCUE_TARGET}칩이 됩니다. 같은 방에서 잔액이 15칩이었다면 최소 베팅보다 적어도 구제 기준에는 해당하지 않습니다.`} />
    </Section>
    <p>전체 초기화는 전적과 통계를 정리하고 게임방 설정을 기본으로 돌립니다. 지갑과 적립 기준은 유지됩니다. <Link to="/guide/faq#reset">초기화 비교표</Link>에서 항목별로 확인하세요.</p>
</>;

export const Gold = () => <>
    <p>골드는 라운드에서 승리해 얻는 프로필 재화입니다. 상점에서 스페셜 능력과 동물을 사거나 칩으로 교환할 때 씁니다.</p>
    <GuideTable headers={["결과", "골드 코인"]} rows={[
        ["점수 비교 또는 폴드 승리", "승자 1개"], ["황금의 축복", "승자 2개"], ["황금의 권능", "승자 3개"],
        ["황금의 축복과 황금의 권능", "승자 6개"], ["패배 · 무승부 · 미정산 취소", "0개"]
    ]} />
    <Section title="칩 보상과 골드 보상">
        <p>행운의 숫자, 패배 보험, 업적 보상은 칩으로 반영합니다. <Link to="/guide/abilities#goldenBlessing">황금의 축복</Link>과 <Link to="/guide/special-abilities#goldenGrace">황금의 권능</Link>은 라운드 공통 효과입니다. 두 효과를 함께 켜면 누가 사용했든 승자 한 명이 6골드를 받습니다. 골드는 로그아웃·게임 종료·전체 초기화 뒤에도 지갑에 남습니다.</p>
    </Section>
</>;

const products = Object.values(SPECIAL_ABILITIES).filter(({ enabled, purchasable }) => enabled && purchasable);
const animals = Object.values(ANIMALS).filter(({ purchasable }) => purchasable);

export const Shop = () => <>
    <p>공통 헤더의 <b>상점</b>에서 상품과 가격을 볼 수 있습니다. 구매, 교환, 구제는 입장한 프로필의 지갑에서 처리합니다.</p>
    <GuideContents groups={[
        { title: "거래하기", features: true, entries: [["buy-special", "스페셜 능력 구매"], ["chip-shop", "칩 충전"], ["animals", "동물 구매"]] }
    ]} />
    <Section id="buy-special" title="스페셜 능력 구매">
        <ol>
            <li><b>스페셜 능력</b> 카테고리에서 상품을 고릅니다.</li>
            <li>필요한 수량을 입력하고 개당 가격, 총 결제액과 예상 잔액을 확인합니다. 골드 잔액이 충분해야 합니다.</li>
            <li><b>구매 확정</b>을 누르면 골드가 차감되고 <b>내 보관함</b>과 게임의 스페셜 능력 탭에 수량이 반영됩니다.</li>
        </ol>
        <GuideTable headers={["상품", "개당 가격"]} rows={products.map(({ id, name, price }) => [<Link key={id} to={`/guide/special-abilities#${id}`}>{name}</Link>, `${price} 골드`])} />
        <GuideExample title="패배 보험 두 개 구매" situation="내 지갑에 골드 4개가 있습니다."
            action="패배 보험의 수량을 2로 맞추고 구매를 확정합니다."
            result={`${SPECIAL_ABILITIES.insurance.price * 2}골드가 빠지고 보관함에 패배 보험 두 개가 추가됩니다. 라운드마다 그 중 하나를 사용할 수 있습니다.`} />
        <GuideNote>응답을 받지 못했다면 <b>구매 결과 확인</b> 또는 <b>거래 결과 확인</b>을 누르세요. 이미 확정된 거래는 같은 영수증과 최신 지갑을 보여 줍니다.</GuideNote>
    </Section>
    <Section id="chip-shop" title="칩 충전">
        <p>무료 지급을 확인하고 골드 교환이나 파산 구제를 이용할 수 있습니다. <Link to="/guide/chips">칩 안내</Link>에 교환 기준과 신청 조건이 있습니다.</p>
        <GuideTable headers={["골드", "보너스", "지급 칩"]} rows={GOLD_EXCHANGE_PRESETS.map((quantity) => {
            const { percent, chips } = exchangeQuote(quantity);
            return [quantity, `+${percent}%`, formatChips(chips)];
        })} />
    </Section>
    <Section id="animals" title={animalCollection.name}>
        <p>꾸미기 상점에서 카드와 표정을 미리 보고 원하는 동물을 한 종씩 구매합니다. 한 번 소유하면 해당 동물의 다섯 문양이 모두 영구 해금됩니다. 같은 동물을 다시 구매할 필요가 없습니다.</p>
        <GuideTable headers={["동물", "영구 구매 가격"]} rows={animals.map(({ name, price }) => [name, `${price} 골드`])} />
        <div><Button as={Link} to="/shop/cosmetics">아기 동물 둘러보기</Button></div>
    </Section>
</>;

export const Inventory = () => <>
    <p>프로필의 보관함은 구매한 스페셜 능력과 동물, 문양별 장착을 보여 줍니다. 게임 종료·로그아웃·두 종류의 초기화 뒤에도 이어서 사용합니다.</p>
    <Section id="owned-abilities" title="스페셜 능력 수량 확인">
        <p>게임에서 능력 사용을 확정하면 한 개를 소비합니다. 무효화와 강탈이 정상 정산에서 미발동하면 그때 한 개가 돌아옵니다. 폴드·미정산 취소에서 예약한 수량은 소모됩니다.</p>
        <p>스페셜 선택은 후보 세 장을 보는 순간 한 개가 소모됩니다. 게임이 취소되더라도 해당 사용분은 소비된 상태로 남습니다.</p>
    </Section>
    <Section id="styles" title="문양별 동물 카드 장착">
        <p><b>상점 → 내 보관함 → 꾸미기</b>에서 {Object.values(CARD_STYLE_SLOTS).map(({ label }) => label).join("·")}를 각각 선택합니다. 보유한 동물을 고른 뒤 <b>카드 스타일 저장</b>을 누르세요. 같은 동물을 여러 문양에 쓸 수 있습니다. 특정 문양은 <b>기본 스타일</b>로 바꾸고, 전체를 돌리려면 <b>기본 스타일 복원</b>을 누른 뒤 저장하세요.</p>
        <GuideExample title="하트와 스페이드에 다른 동물 장착" situation="아기 토끼와 강아지(카바숑)를 구매했습니다."
            action="하트에 토끼, 스페이드에 카바숑을 선택하고 저장합니다." result="다음에 생성되는 라운드부터 해당 문양에 그림이 적용됩니다. 원한다면 토끼를 다섯 문양에 모두 장착할 수도 있습니다." />
        <p>라운드 시작 때 장착이 결정되므로 진행 중 저장한 디자인은 다음 라운드부터 보입니다. 공개 카드에는 카드가 놓인 현재 핸드 주인의 문양 디자인이 표시되고, 상대와 관전자의 비공개 카드는 공통 뒷면으로 보입니다. 정산 뒤에는 마지막 핸드의 디자인이 공개되며 전적의 <b>당시 카드 디자인</b>이 있는 기록에서는 그때의 장착을 다시 볼 수 있습니다. 카드 디자인이나 표정은 점수·능력·승패에 영향을 주지 않습니다.</p>
    </Section>
    <div><Button as={Link} to="/shop/inventory">내 보관함 열기</Button></div>
</>;

export const AchievementsGuide = () => <>
    <p>업적은 플레이, 카드 조합, 베팅, 랜덤 능력과 스페셜 능력, 상점 이용 등 달성한 기록을 모으는 기능입니다. 확정된 보상은 프로필로 직접 받아 베팅용 칩으로 쓸 수 있습니다.</p>
    <GuideContents groups={[
        { title: "시스템 이해", entries: [["personal-cooperative", "개인과 함께 업적"]] },
        { title: "보상과 기록", features: true, entries: [["claim", "보상 받기"], ["past", "지난 기록의 반영"]] }
    ]} />
    <Section id="personal-cooperative" title="개인과 함께 업적의 진행도">
        <p><b>개인 업적</b>은 내 플레이와 지갑 기록으로 달성합니다. 완료한 행동이 조금씩 쌓이는 조건과 특정 라운드에서 상황을 달성하면 한 번에 끝나는 조건이 있습니다. 비공개 카드나 점수가 필요한 업적은 라운드 정산 후 확인합니다.</p>
        <p><b>함께 업적</b>은 카드에 표시된 조건에 따라 두 사람의 기여를 비교합니다. 아래는 진행 방식만 설명하는 가상의 사례입니다.</p>
        <GuideTable headers={["진행 방식", "진행도가 바뀌는 상황"]} rows={[
            ["두 사람의 합산", "A가 세 번, B가 두 번 조건에 맞는 행동을 하면 공동 진행에는 다섯 번이 기여합니다."],
            ["두 사람 각각 충족", "A가 먼저 필요한 만큼 완료해도 B가 자신의 조건을 마칠 때 함께 달성합니다."],
            ["같은 라운드에서 충족", "같은 라운드에서 두 사람이 조건을 만족해야 공동 활동 한 번으로 셉니다. 서로 다른 라운드의 행동은 이 조건을 충족하지 못합니다."]
        ]} />
    </Section>
    <Section id="claim" title="업적 확인과 칩 보상 수령">
        <p>헤더의 트로피에서 개인·함께 탭을 열고 이름이나 조건으로 검색할 수 있습니다. 카테고리와 상태로 좁힌 뒤 조건, 누적 진행도와 함께 업적의 기여를 확인하세요.</p>
        <p>배지는 내 미수령 보상 수입니다. 업적 카드의 <b>보상 받기</b>는 해당 업적을, 상단의 <b>모두 받기</b>는 내 확정된 미수령 보상을 한 번에 지급합니다. 함께 업적도 두 프로필이 각각 한 번씩 직접 받습니다.</p>
        <GuideExample title="함께 달성한 보상을 각자 받기" situation="두 플레이어의 함께 업적이 확정됐고 둘 다 아직 보상을 받지 않았습니다."
            action="A가 모두 받기를 누릅니다." result="A의 미수령 보상만 A의 칩으로 들어갑니다. B의 보상은 미수령으로 남고, A는 이미 받은 같은 보상을 다시 수령할 수 없습니다." />
    </Section>
    <Section id="past" title="이전 플레이 기록">
        <p>업적 화면을 열면 저장된 전적과 거래를 확인 가능한 범위에서 순차 반영합니다. 반영 중에는 화면에 진행 상태가 표시될 수 있고, 페이지를 다시 열면 남은 기록을 이어서 처리합니다. 세부 행동이나 순서를 복원할 자료가 없는 구간은 당시의 진행을 확정할 수 없습니다.</p>
        <p>게임 종료나 전적·전체 초기화 이후에도 업적 진행도, 달성, 미수령 보상과 수령 내역을 보존합니다.</p>
        <p>일부 능력 수집 조건은 지정된 능력만 셉니다. 초기 랜덤 아홉 종류와 초기 스페셜 다섯 종류의 고정 조건은 새 능력이 나와도 그대로 적용합니다. 선택 사용을 합산하는 조건에는 완료 라운드의 이전 랜덤 선택과 새 스페셜 선택이 모두 반영됩니다.</p>
    </Section>
    <div><Button as={Link} to="/achievements">업적 열기</Button></div>
</>;
