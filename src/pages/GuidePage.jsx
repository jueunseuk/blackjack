import { Link } from "react-router-dom";

import { Cards, PlayingCard } from "@/components/game/PlayingCard";
import { Button, Muted, Panel, Stack } from "@/styles/theme";

const Example = ({ ranks }) => <Cards>{ranks.map((rank, index) => <PlayingCard key={index} card={{ rank, suit: index % 2 ? "♥" : "♠" }} />)}</Cards>;

export const GuidePage = () => <Stack>
    <h1>게임 방법</h1>
    <Muted>21을 넘기지 않으면서 딜러보다 높은 점수를 만드세요. 두 플레이어는 각자 딜러와 승부합니다.</Muted>
    <Panel><Stack><h2>카드 점수와 블랙잭</h2><p>2–10은 숫자 그대로, J·Q·K는 10점입니다. A는 21을 넘기지 않는 범위에서 11점, 그 외에는 1점입니다. A가 11점으로 계산되는 핸드를 소프트 핸드라고 합니다.</p>
        <Example ranks={["A", "K"]} /><p>처음 두 장이 A와 10점 카드라면 내추럴 블랙잭입니다. 세 장 이상이나 스플릿으로 만든 21보다 높은 결과입니다.</p><Example ranks={["A", "6", "4"]} />
    </Stack></Panel>
    <Panel><Stack><h2>내 차례에 할 수 있는 행동</h2><p><b>히트 (Hit)</b>로 카드 한 장을 받습니다. 21을 초과하면 버스트로 패배합니다.</p><p><b>스탠드 (Stand)</b>로 현재 점수를 확정합니다.</p><p><b>더블 다운 (Double Down)</b>은 카드가 두 장일 때 베팅을 두 배로 늘리고 한 장을 더 받은 뒤 종료합니다.</p><p><b>스플릿 (Split)</b>은 같은 랭크 두 장을 나누고 같은 금액을 추가로 베팅합니다. 각 핸드에 카드를 한 장씩 받습니다. A를 나누면 그 한 장만 받고 종료합니다.</p></Stack></Panel>
    <Panel><Stack><h2>딜러와 칩 정산</h2><p>딜러는 16 이하에서 히트하고 17 이상에서 스탠드합니다. 소프트 17은 방 설정에 따릅니다. 두 플레이어가 베팅을 확정하면 칩이 차감됩니다.</p><p>일반 승리는 베팅금의 2배를 수령합니다. 블랙잭은 배당 설정에 따라 2.5배 (3:2) 또는 2.2배 (6:5)를 수령합니다. 무승부는 원금이 반환되며 패배와 버스트의 지급액은 0칩입니다.</p></Stack></Panel>
    <div><Button as={Link} to="/join" $primary>게임 접속</Button></div>
</Stack>;
