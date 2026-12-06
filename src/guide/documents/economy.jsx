import { Link } from "react-router-dom";

import { SPECIAL_ABILITIES } from "../../../shared/abilities.js";
import { ANIMALS, animalCollection, CARD_STYLE_SLOTS } from "../../../shared/cosmetics.js";
import { CHIP_RESCUE_MIN, CHIP_RESCUE_TARGET, CHIPS_PER_GOLD, EXCHANGE_TIERS, exchangeQuote, GOLD_EXCHANGE_PRESETS, MAX_FREE_CHIPS, MIN_FREE_CHIPS } from "../../../shared/economy.js";
import { formatChips, GOLD_HELP } from "@/constants/app";
import { GuideNote, GuideTable, Section } from "@/guide/GuideContent";
import { Button } from "@/styles/theme";

const accrualHelp = `한국 시간(KST) 매 정각에 ${MIN_FREE_CHIPS}~${MAX_FREE_CHIPS}칩이 같은 확률로 자동 적립됩니다. 보유량과 무관하게 지급되며 미접속 중 정각 지급분은 다음 접속에서 합산합니다. 홈과 상점에서 다음 지급 시각과 최근 지급량을 확인할 수 있습니다.`;
const rescueHelp = `대기실이나 라운드가 완전히 정산된 뒤, 보유량이 ${CHIP_RESCUE_MIN}칩 미만이면 ${CHIP_RESCUE_TARGET}칩까지 채울 수 있습니다. 구제 기준은 방의 최소 베팅 설정과 무관합니다.`;

export const Chips = () => <>
    <p>칩은 테이블의 베팅 재화입니다. 신규 프로필은 첫 이용 때 시작 칩을 받고, 초기·추가 베팅과 라운드 정산에 따라 보유량이 바뀝니다.</p>
    <Section title="부족한 칩과 보유량 관리">
        <p>{accrualHelp}</p>
        <p>상점에서 골드를 칩으로 교환하거나 파산 구제를 신청할 수 있습니다. {rescueHelp}</p>
        <p>즉시 종료나 재접속 만료로 미정산 라운드가 취소되면 실제 차감된 베팅을 반환합니다.</p>
    </Section>
    <Section title="재화 보존과 초기화"><p>설정에서 잔액을 직접 수정할 수 없습니다. 전체 초기화는 전적, 통계와 게임방 설정을 초기화합니다. 보유 칩, 골드, 영구 보관함과 무료 칩 적립 기준 시간은 보존됩니다.</p></Section>
</>;

export const Gold = () => <>
    <p>{GOLD_HELP}</p>
    <GuideTable headers={["결과", "골드 코인"]} rows={[
        ["점수 비교 또는 폴드 승리", "1개"], ["황금의 축복이 적용된 승리", "2개"], ["패배 · 무승부 · 취소", "0개"]
    ]} />
    <Section title="골드 사용"><p>상점에서 스페셜 능력을 구매하거나 골드를 칩으로 교환합니다. 기본 교환 비율은 1 골드당 {CHIPS_PER_GOLD}칩입니다.</p></Section>
</>;

export const Shop = () => <>
    <p>공통 헤더의 상점에서 스페셜 능력과 내 보관함을 볼 수 있습니다. 구매는 입장한 프로필의 골드 잔액으로 결제합니다.</p>
    <Section title="구매 순서"><ol>
        <li>스페셜 능력 카테고리에서 상품을 선택합니다.</li>
        <li>수량을 입력하고 가격과 결제 후 예상 골드를 확인합니다.</li>
        <li>구매를 확정하면 내 보관함과 게임의 스페셜 능력 탭에 수량이 반영됩니다.</li>
    </ol></Section>
    <GuideTable headers={["상품", "개당 가격"]} rows={Object.values(SPECIAL_ABILITIES).filter(({ enabled, purchasable }) => enabled && purchasable)
        .map(({ name, price }) => [name, `${price} 골드`])} />
    <Section title="칩 충전">
        <p>{accrualHelp}</p>
        <p>프리셋 또는 직접 입력으로 원하는 골드 수량을 고르고 예상 잔액을 확인합니다. 보너스는 해당 거래의 전체 수량에 적용됩니다.</p>
        <GuideTable headers={["골드", "보너스", "지급 칩"]} rows={GOLD_EXCHANGE_PRESETS.map((quantity) => {
            const { percent, chips } = exchangeQuote(quantity);
            return [quantity, `${percent}%`, formatChips(chips)];
        })} />
        <p>{EXCHANGE_TIERS.filter(({ percent }) => percent > 0).map(({ min, percent }) => `${min}개 이상 +${percent}%`).join(" · ")}</p>
        <p>{rescueHelp}</p>
    </Section>
    <Section title={animalCollection.name}>
        <p>꾸미기 상점에서 마음에 드는 동물을 {Object.values(ANIMALS)[0].price}골드에 개별 구매합니다. 동물 한 종을 영구 소장하면 {Object.keys(CARD_STYLE_SLOTS).length}가지 문양을 모두 해금합니다.</p>
        <p>상품 미리보기에서 카드와 표정을 확인하고, 내 보관함에서 문양마다 무료로 장착합니다. 카드 디자인은 게임 결과나 배당에 영향을 주지 않습니다.</p>
        <div><Button as={Link} to="/shop/cosmetics">아기 동물 둘러보기</Button></div>
    </Section>
    <GuideNote>거래 도중 연결이 끊기면 상점에서 같은 요청의 영수증을 다시 확인할 수 있습니다.</GuideNote>
    <div><Button as={Link} to="/shop" $primary>상점 열기</Button></div>
</>;

export const Inventory = () => <>
    <p>내 보관함에는 프로필로 구매한 스페셜 능력과 수량이 표시됩니다. 능력은 게임 중 내 카드 조작 차례에 사용합니다.</p>
    <GuideNote>사용하지 않은 수량은 다음 라운드와 게임으로 이어집니다. 로그아웃, 기록 초기화와 전체 초기화 뒤에도 보유 수량과 골드는 유지됩니다.</GuideNote>
    <p>사용을 확정하면 보관함에서 한 개가 차감됩니다. 정상 정산에서 무효화나 강탈이 발동하지 않으면 해당 능력 한 개가 돌아옵니다.</p>
    <Section title="문양별 카드 장착">
        <p>꾸미기 탭에서 {Object.values(CARD_STYLE_SLOTS).map(({ label }) => label).join("·")}에 각각 스타일을 지정할 수 있습니다. 같은 동물을 여러 문양에 장착하거나 기본 스타일로 되돌릴 수 있습니다.</p>
        <p>저장한 디자인은 다음 라운드부터 적용되며 상대방에게는 공개 카드에 표시됩니다. 전체 초기화 뒤에도 소장한 동물과 장착 설정을 보존합니다.</p>
    </Section>
    <div><Button as={Link} to="/shop/inventory">내 보관함 열기</Button></div>
</>;

export const AchievementsGuide = () => <>
    <p>게임 플레이, 점수 달성, 베팅, 능력 사용과 상점 이용으로 업적을 달성하고 칩을 받을 수 있습니다.</p>
    <Section title="개인 업적과 함께 업적">
        <p>개인 업적은 자신의 기록으로 달성합니다. 함께 업적은 두 사람이 같은 라운드에서 조건을 충족하거나 각자의 활동을 모아 달성합니다.</p>
    </Section>
    <Section title="업적 확인과 보상">
        <p>헤더의 트로피를 누르면 두 탭에서 모든 조건과 진행도를 볼 수 있습니다. 이름이나 조건을 검색하고 카테고리와 상태로 목록을 좁혀 보세요.</p>
        <p>숫자 배지는 내 미수령 보상 개수입니다. 업적 카드의 보상 받기 또는 페이지 상단의 모두 받기를 누르면 일반 칩을 받습니다. 각 업적은 한 번 수령할 수 있고 함께 업적도 각자 받습니다.</p>
    </Section>
    <Section title="이전 플레이 기록">
        <p>저장된 전적과 거래로 확인되는 활동은 추가 플레이 없이 반영됩니다. 세부 행동의 순서가 필요한 업적은 해당 기록을 수집한 시점부터 진행됩니다.</p>
    </Section>
    <GuideNote>게임 종료와 통계·전적·전체 초기화 이후에도 진행도와 달성 기록, 미수령 보상과 수령 기록을 보존합니다.</GuideNote>
    <div><Button as={Link} to="/achievements">업적 열기</Button></div>
</>;

export const Faq = () => <Section title="플레이 중 자주 묻는 질문">
    <details><summary>상대방 카드가 왜 가려져 있나요?</summary><p>각자 처음 받은 두 장과 전체 점수는 정산 시점에 공개합니다. 화면에 보이는 공개 카드로 상대의 전략을 추측해 보세요.</p></details>
    <details><summary>목표를 넘겨도 히트할 수 있나요?</summary><p>할 수 있습니다. 마이너스 카드나 효과로 점수를 낮출 수 있고 목표를 초과한 채 스탠드하면 버스트입니다.</p></details>
    <details><summary>능력을 살 때 게임이 종료되나요?</summary><p>상점과 가이드에서도 게임이 이어집니다. 헤더의 로고를 눌러 홈으로 이동한 뒤 게임 이어하기를 선택할 수 있습니다.</p></details>
    <details><summary>구매 버튼을 눌렀는데 응답이 없었어요.</summary><p>상점에서 구매 결과 확인을 누르면 같은 요청의 결과를 확인합니다. 결제가 이미 끝났으면 기존 영수증과 최신 잔액을 돌려줍니다.</p></details>
</Section>;
