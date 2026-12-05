import { Link } from "react-router-dom";

import { SPECIAL_ABILITIES } from "../../../shared/abilities.js";
import { GOLD_HELP } from "@/constants/app";
import { GuideNote, GuideTable, Section } from "@/guide/GuideContent";
import { Button } from "@/styles/theme";

export const Chips = () => <>
    <p>칩은 테이블의 베팅 재화입니다. 초기 베팅과 확정된 추가 베팅을 차감하고 라운드 결과에 따라 정산합니다.</p>
    <Section title="부족한 칩과 보유량 관리">
        <p>최소 베팅보다 칩이 적으면 대기실에서 기본 지급량까지 채울 수 있습니다. 게임 세션이 없을 때는 설정에서 두 프로필의 보유 칩을 바꿀 수 있습니다.</p>
        <p>즉시 종료나 재접속 만료로 미정산 라운드가 취소되면 실제 차감된 베팅을 반환합니다.</p>
    </Section>
</>;

export const Gold = () => <>
    <p>{GOLD_HELP}</p>
    <GuideTable headers={["결과", "골드 코인"]} rows={[
        ["점수 비교 또는 폴드 승리", "1개"], ["황금의 축복이 적용된 승리", "2개"], ["패배 · 무승부 · 취소", "0개"]
    ]} />
    <Section title="골드 사용"><p>상점에서 스페셜 능력의 개당 가격과 총 결제액을 확인할 수 있습니다. 현재 구매 비용은 골드로 결제되고 베팅과 칩 정산은 칩으로 진행됩니다.</p></Section>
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
    <GuideNote>꾸미기와 칩 충전은 준비 중입니다. 구매 도중 연결이 끊기면 상점의 구매 결과 확인을 눌러 같은 요청의 영수증을 확인할 수 있습니다.</GuideNote>
    <div><Button as={Link} to="/shop" $primary>상점 열기</Button></div>
</>;

export const Inventory = () => <>
    <p>내 보관함에는 프로필로 구매한 스페셜 능력과 수량이 표시됩니다. 능력은 게임 중 내 카드 조작 차례에 사용합니다.</p>
    <GuideNote>사용하지 않은 수량은 다음 라운드와 게임으로 이어집니다. 로그아웃, 기록 초기화와 전체 초기화 뒤에도 보유 수량과 골드는 유지됩니다.</GuideNote>
    <p>구매한 능력의 사용을 확정하면 보관함에서 한 개가 차감됩니다. 해당 라운드의 종료나 취소는 이미 확정한 사용을 되돌리지 않습니다.</p>
    <div><Button as={Link} to="/shop/inventory">내 보관함 열기</Button></div>
</>;

export const Faq = () => <Section title="플레이 중 자주 묻는 질문">
    <details><summary>상대방 카드가 왜 가려져 있나요?</summary><p>각자 처음 받은 두 장과 전체 점수는 정산 시점에 공개합니다. 화면에 보이는 공개 카드로 상대의 전략을 추측해 보세요.</p></details>
    <details><summary>목표를 넘겨도 히트할 수 있나요?</summary><p>할 수 있습니다. 마이너스 카드나 효과로 점수를 낮출 수 있고 목표를 초과한 채 스탠드하면 버스트입니다.</p></details>
    <details><summary>능력을 살 때 게임이 종료되나요?</summary><p>상점과 가이드에서도 게임이 이어집니다. 헤더의 로고를 눌러 홈으로 이동한 뒤 게임 이어하기를 선택할 수 있습니다.</p></details>
    <details><summary>구매 버튼을 눌렀는데 응답이 없었어요.</summary><p>상점에서 구매 결과 확인을 누르면 같은 요청의 결과를 확인합니다. 결제가 이미 끝났으면 기존 영수증과 최신 잔액을 돌려줍니다.</p></details>
</Section>;
