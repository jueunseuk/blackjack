# 업적 개발 안내

운영 Registry는 개인 142개와 함께 40개를 제공합니다. 활성 정의의 ID·조건·지표·보상·소급 근거는 [운영 업적 목록](ACHIEVEMENTS_CATALOG.md)에 정리했습니다. [원본 요구사항](ACHIEVEMENTS_V2_REQUIREMENTS.md)

## 업적 등록

1. [운영 카탈로그](../server/achievements/catalog.js)에 안정적인 ID로 항목을 추가합니다. [Registry](../server/achievements/registry.js)의 `ACHIEVEMENT_DEFINITIONS`가 이 목록을 읽습니다. 각 항목에 고유한 `id`, 한국어 `name`·`description`, `scope`, `category`, `condition`, `reward`, 양의 정수 `version`을 작성합니다. `order`는 표시 순서이고, `icon`은 카드의 아이콘입니다.
2. 개인 업적은 `scope: "PERSONAL"`과 `condition.source: "SELF"`를 사용합니다. 조건의 `metric`에 아래 지표를 넣고 `operator`를 `GTE`, `LTE`, `EQ` 중 고른 뒤 안전한 정수 `target`을 지정합니다. 관측값이 없는 최대·최소와 정확값 조건에는 달성에 사용할 값이 없습니다.
3. 함께 업적은 `scope: "COOPERATIVE"`를 사용합니다. `GROUP`은 공동 라운드나 게임 같은 고유 활동, `SUM`은 두 사람의 개별 값 합계, `EACH`는 두 사람 모두에게 같은 비교 조건을 적용합니다. `SUM`과 `EACH`는 각자의 기여도도 반환합니다.
4. 보상은 `reward: { type: "CHIPS", amount }`로 작성합니다. 실제 지급량을 양의 안전한 정수로 설정합니다. 같은 주제의 단계는 각기 다른 ID를 사용합니다. 한 번 공개한 ID는 해당 업적을 계속 가리킵니다. 표시와 조건을 보정할 때는 `version`을 올립니다. 확정된 달성과 수령은 이전 버전에서도 이어집니다.
5. `enabled`와 `retroactive`의 기본값은 `true`입니다. 비활성 정의는 목록과 신규 수령에서 제외됩니다. `retroactive: false`는 업적 장부 도입 이후 누적치와 현재 보유 상태를 사용합니다. 수집 도입 이후에 등록하는 소급형 업적에는 기존 실시간 지표와 확인된 과거 실적이 함께 반영됩니다.
6. 분류 이름과 키는 [공통 메타데이터](../shared/achievements.js)에 추가합니다. 화면의 개인·함께 필터에 반영됩니다. 아이콘은 업적 카드의 아이콘 목록에 등록합니다. 기본값은 `trophy`입니다. [공통 업적 카드](../src/components/achievements/AchievementCard.jsx)
7. 정의를 테스트 환경에 전달해 비교, 정산, 보상, 재시도를 검증합니다. [테스트 전용 정의](../tests/fixtures/achievements.js) · [HTTP 통합 테스트](../tests/integration/achievements.test.js) · [브라우저 테스트](../tests/e2e/achievements.spec.js)

단순 비교보다 복잡한 조건은 정의의 `evaluate`에 동기 순수 함수를 등록합니다. 개인 업적에는 `{ players, playerId }`가 전달되며 `players[playerId]`에서 본인 지표를 읽습니다. 함께 업적에는 두 프로필의 `players`와 공동 지표 `group`이 전달됩니다. 함수는 `{ value, achieved, contributions? }`를 반환합니다. `value`는 정수 또는 `null`, `achieved`는 불리언, 기여도는 프로필 ID별 정수입니다. 여러 조건은 이 함수 안에서 함께 평가하고 카드의 목표 `condition.target`을 지정합니다. 의존 영역 `domains`에 `game`, `shop`, `wallet` 중 필요한 값을 지정하면 관련 커밋에서만 다시 평가합니다.

## 지표와 과거 반영 범위

점으로 구분한 문자열이 지표 키입니다. `<종류>`, `<점수>`, `<문양>`은 실제 값으로 바꿉니다. 일부 과거 지표는 저장 스키마나 전적 세대의 보존 상태에 따라 확인 범위가 달라집니다. [지표 수집 코드](../server/achievements/metrics.js)

| 지표 | 사용 가능한 키 | 과거 자료 |
| --- | --- | --- |
| 게임과 라운드 | `play.gamesPlayed`, `play.roundsCompleted`, `play.handsCompleted`, `play.normalRounds`, `play.foldRounds` | 활성 세대 통계와 보존된 전적의 게임·라운드 ID 및 핸드. `gamesPlayed`는 첫 정산이 생긴 게임 수입니다. |
| 시작·종료·취소 | `play.gamesStarted`, `play.roundsStarted`, `play.gamesCompleted`, `play.gamesCancelled`, `play.roundsCancelled` | 업적 장부 이후. 이전 게임에는 영구 종료·취소 목록이 없었습니다. |
| 승패와 연속 기록 | `result.wins`, `result.losses`, `result.pushes`, `result.foldWins`, `result.foldLosses`, `result.busts`, `result.hands.<결과>`, `streak.win.current`, `streak.win.max`, `streak.loss.current`, `streak.loss.max` | 통계와 전적의 실제 결과. 연속 기록은 순서가 확인되는 구간을 사용합니다. 세대 경계와 행이 빠진 구간에서 연속을 확정하지 않습니다. |
| 목표와 최종 점수 | `score.highest`, `score.lowest`, `score.final.<점수>`, `score.targetsReached`, `score.blackjacks`, `score.naturalTargets` | 저장된 최종 핸드와 내추럴 통계. 새 목표가 생성된 횟수인 `score.targets.<점수>`는 도입 이후입니다. |
| 최종 카드 조합 | `cards.longestHand`, `cards.handsWithPair`, `cards.handsWithOneSuit`, `cards.finalHandsWith.<랭크>`, `cards.twoCardRanks.<랭크>:<랭크>`, `negative.finalHands` | 최종 카드 구성이 남아 있는 전적. 두 장 랭크는 문자열 오름차순으로 정렬합니다. |
| 카드 행동 | `cards.gained`, `cards.gained.<랭크>`, `cards.hits`, `negative.gained`, `negative.recovered`, `score.exceeded`, `score.recovered` | 도입 이후의 확정 행동. 과거 강탈의 공개 발동 카드처럼 기록으로 증명되는 일부 획득은 소급 가능합니다. |
| 베팅·정산 | `bet.wagered`, `bet.maxConfirmed`, `bet.paid`, `bet.net`, `bet.initialConfirmed`, `bet.initialChips`, `bet.roundsWithAdditional`, `bet.additionalChips` | 전적의 최초·최종 베팅과 지급액, 해당 통계. `initialConfirmed`는 정산까지 마친 라운드를 셉니다. |
| 베팅 협의 | `bet.initialOffers`, `bet.initialWithdrawals`, `bet.initialAccepted`, `bet.initialDebited`, `bet.additionalOffers`, `bet.additionalRequestedChips`, `bet.additionalConfirmed`, `bet.calls`, `bet.raises`, `bet.folds`, `bet.unmatchedRefunds`, `bet.unmatchedRefundChips`, `bet.cancelledConfirmedRefundChips` | 도입 이후. 확정 베팅 수락 이력과 미수락 차액의 이전 전체 목록은 보존되지 않았습니다. |
| 랜덤·스페셜 능력 | `ability.used`, `ability.used.<종류>`, `ability.activated.<종류>`, `special.used`, `special.used.<종류>`, `special.activated.<종류>`, `special.reserved.<종류>`, `special.returned.<종류>`, `special.skipped.<종류>`, `special.insuranceChips` | 통계와 전적에 남은 사용, 확인 가능한 효과 및 반환. 실패한 요청은 성공한 사용 횟수에 포함하지 않습니다. |
| 능력에 따른 변경 | `ability.cardsChanged`, `special.cardsChanged`, `ability.scoreDelta`, `special.scoreDelta`, `ability.scoreChange.up`·`down`, `special.scoreChange.up`·`down` | 도입 이후 정산 공개된 카드 변경과 점수 차이. 일부 과거 공개 효과는 반환·발동 상태와 함께 남습니다. |
| 랜덤 이벤트 | `event.rounds`, `event.rounds.<종류>`, `event.luckyChips`, `event.generated.<종류>` | 정산한 이벤트와 보너스는 전적·통계에서 반영합니다. 생성 단계는 도입 이후입니다. |
| 거래 | `shop.specialPurchases`, `shop.specialQuantity`, `shop.specialQuantity.<상품>`, `shop.animalPurchases`, `shop.animalPurchased.<상품>`, `shop.goldSpent`, `shop.exchanges`, `shop.exchangeChips`, `shop.rescues`, `shop.rescueChips` | 보존된 영수증 전부. 단순 방문과 동일 요청 재전송은 집계하지 않습니다. |
| 꾸미기와 수집 | `shop.styleSaves`, `shop.styleSaved.<문양>.<동물>`, `wallet.animalsOwned`, `wallet.animalOwned.<동물>`, `wallet.animalsEquipped`, `wallet.equipped.<문양>.<동물>`, `wallet.specialTypes`, `wallet.specialOwned.<종류>` | 저장 내역은 확인 가능한 장착 영수증에서 가져옵니다. 소유와 장착에는 현재 보관함을 사용합니다. |
| 재화 | `wallet.chips`, `wallet.gold`, `wallet.peakChips`, `wallet.peakGold`, `wallet.goldEarned`, `wallet.freeChips`, `wallet.freePeriods`, `wallet.achievementClaims`, `wallet.achievementChips` | 현재 잔액과 누적 무료 칩, 남아 있는 정산·거래 잔액을 사용합니다. 골드 최고치는 도입 이후 관측값이고, 이전 무료 지급 횟수는 고정 지급 합계에서 확인되는 범위만 사용합니다. |

`GROUP` 조회는 `play.gamesPlayed`, `play.roundsCompleted`, `play.normalRounds`, `play.foldRounds`, `play.gamesStarted`, `play.gamesCompleted`, `play.gamesCancelled`, `play.roundsStarted`, `play.roundsCancelled`, `bet.initialConfirmed`, `bet.roundsWithAdditional`, `score.targets.<점수>`와 `event.rounds`·종류별 이벤트 지표를 지원합니다. 기타 공통 조건은 `SUM`·`EACH` 또는 개별 평가를 사용합니다.

버전 10의 `bet.paid`와 `bet.net`은 정산 수수료를 차감한 실제 지급액을 사용합니다. 최고 보유 칩은 확정 잔액을 관측하며 승패, 확정 원금과 행운의 숫자 보너스 지표는 기존 의미를 유지합니다. 랜덤 능력 전체 재추첨은 게임 거래 영수증으로 보존합니다. 능력 사용, 카드 획득, 상점 구매 지표의 집계 대상에서 제외하며 기존 백필을 이어갑니다.

버전 11의 공통 골드 배율은 실제 지급받은 프로필의 `wallet.goldEarned`에 반영합니다. 축복과 권능의 사용 횟수는 각 사용자의 기존 ID로 기록하며, 보상에 배율이 적용된 경우 발동을 사용자의 지표에 한 번 반영합니다. 기존 전적에서는 해당 버전의 판정과 기존 백필 경계를 사용합니다.

## 백필과 실시간 경계

1. 기존 방을 처음 처리하는 커밋에서 활성 기록 세대·행 수와 초기화 가능한 통계를 스냅샷으로 남깁니다. 이후 정산과 거래는 별도의 `live` 집계에 포함합니다. 공개 전 카드·점수는 라운드 내부에 집계하고 정산에서 함께 반영합니다. 취소는 공개 행동과 실제 환급을 집계합니다.
2. 인증된 `GET /api/achievements`가 백필 한 단계를 진행합니다. 전적은 저장된 인덱스 순으로 최대 40행씩 읽고, 과거 세대의 보존된 행에도 접근합니다. 두 고정 프로필이 모두 확인되는 라운드는 공동 지표에서 한 번 셉니다. 활성 세대의 통계와 행에 겹치는 수치는 범위를 대조해 한 번 반영합니다. 별도 이전 세대의 확인 가능한 실적은 더합니다.
3. 영수증은 해시 커서로 조회하고 한 번에 최대 40개를 집계합니다. 실시간 버전이 붙은 영수증과 업적 보상은 이전 거래 집계에서 제외합니다. 과거 영수증의 집계 표식, 커서와 지표를 한 CAS에 저장하므로 조회 재시도와 동시 재조회에서 중복 집계하지 않습니다.
4. 화면은 `backfillPending`이 참인 동안 다음 묶음을 요청합니다. 실패나 페이지 종료 후에는 새로고침 또는 재접속으로 이어서 실행합니다. 일반 게임 폴링과 정산은 과거 전적을 스캔하지 않습니다. 오래된 전적과 영수증 원본은 그대로 읽습니다.
5. 소급 달성은 확인 시점을 `confirmedAt`에 저장합니다. 정확한 발생 시각을 알고 있을 때만 `completedAt`을 기록합니다. 새 지표가 기존 집계에 없다면 지표 모듈에 실시간 수집과 원본 증거에서 산출하는 변환을 추가합니다. 이미 처리한 원본을 다시 읽어야 할 때는 새 지표에 대한 별도 버전·커서를 추가하고 기존 지표와 수령 표식을 보존합니다.

## 보상과 보존

보상 요청은 HttpOnly 세션, Origin, 서버의 활성 정의, 확정 달성과 미수령 상태를 확인합니다. 같은 Redis CAS가 칩, `claims[프로필 ID][업적 ID]`와 영구 영수증을 저장합니다. 동일 요청은 이전 영수증과 최신 지갑으로 복구됩니다. 함께 업적에는 현재 두 프로필의 안정적인 그룹 ID를 사용하며 각 프로필의 수령 표식은 독립적입니다.

기록·전체 초기화에도 수집 지표, 백필 커서, 달성·미수령·수령 정보는 유지됩니다. 보상은 직접 수령해야 지급됩니다. 확정된 실시간 달성은 해당 플레이어의 화면에 짧게 표시하고, 과거 기록의 일괄 달성은 목록에 반영합니다.

### 선택과 고정 능력 컬렉션

만능 플레이어와 능력의 정복자는 현재 랜덤 능력 아홉 종류의 고정 ID를 평가합니다. 선택의 순간은 완료 라운드의 `settled.ability.choice`와 `settled.special.specialChoice`를 합산해 10회에 도달하면 달성합니다. 모든 가능성과 능력 보관함은 기존 스페셜 다섯 종류의 고정 ID를 평가합니다.

스페셜 선택의 사용은 후보를 확정하는 이벤트에서 한 번, 실제 발동과 공개 카드 획득은 최종 선택 이벤트에서 한 번 집계합니다. 일반 사용·구매·소유 지표에는 새 종류가 포함됩니다. 조건이 바뀐 업적 세 개의 정의 버전을 올렸으며 기존 업적 ID, 확정 기록, 보상과 수령 표식을 승계합니다. 기존 집계와 커서를 사용합니다. [업적 전체 목록](ACHIEVEMENTS_CATALOG.md)

턴 교대 확장의 여섯 능력은 누적 사용·종류·구매·보유에 반영합니다. 초기 랜덤 아홉 종류와 스페셜 다섯 종류는 같은 고정 집합을 평가합니다. 재배치는 순서 확정을, 보호막은 실제 차단을 발동으로 집계합니다. 안전장치는 다음 히트 처리와 폐기를 분리합니다. 융합의 실제 폐기와 가상 생성은 별도로 집계하며 랭크·문양 지표에는 가상 카드를 넣지 않습니다. 골드와 구제 지표에는 실제 지급량을 사용합니다.

## 2차 지표와 판정

| 계열 | 수집 기준 |
|---|---|
| 플레이·베팅·이벤트·지갑 | `play.roundsCompleted`, `bet.initialConfirmed`, `bet.wagered`, `bet.roundsWithAdditional`, `score.targetsReached`, `event.rounds`, 골드 획득·무료 지급 구간·잔액 최고치와 거래 횟수 등 기존 지표를 재사용합니다. |
| 정상 승패·연속 | `normal.wins/losses`는 폴드를 제외합니다. `normal.winStreak/recovery`는 정상 승패 순서를 비교합니다. 무승부와 폴드는 현재 연속을 유지합니다. 연패 뒤 승리 시점에 회복 기록을 확정합니다. |
| 개인 점수·카드 | `score.exact.<목표>`, 1점 차와 목표 직전 승리, Natural 승리, 0·음수 종료를 별도로 셉니다. 실제 카드 최대 수와 조합은 원래 랭크·문양을 사용하고 Copy를 제외합니다. 최초 두 장 승리는 추가 획득과 카드 구성 변경 이력까지 확인합니다. |
| 획득·복구 | 완료된 Hit, 원래 마이너스의 실제 획득, 목표 초과 뒤 복구를 구분합니다. 마이너스 카드의 추가로 유효 점수가 된 뒤 정상 승리한 라운드는 한 번만 셉니다. 정확한 복구는 추가 직후와 최종 승리 점수가 모두 목표여야 합니다. |
| 확정 행동·효과 | `settled.*`는 완료 라운드의 횟수입니다. 레이즈는 이전 제안을 수락하고 새 제안을 냅니다. 보험 지급과 행운 추가 배당은 지급 라운드 수, Nullify·Steal은 실제 발동 수를 씁니다. |
| 공동 기록 | 두 정산에서 유효 점수·목표·Natural·각자의 복구·능력 조합·실제 카드 수를 대조합니다. 공동 라운드는 1회, 공동 베팅 원금은 양측 합계, 각자 100회 조건은 두 사람 중 작은 진행도로 평가합니다. |
| 상품·동물 | `shop.products`는 동물·능력 구매 거래 수, `shop.productGold`는 상품 금액입니다. 현재 장착을 문양별로 비교하며 DEFAULT를 제외합니다. 같은 시점의 동물 교집합·초기 5종 스페셜 보유와 초기 ID 목록을 사용합니다. |

[정산 판정](../server/achievements/roundMetrics.js) · [복합 평가](../server/achievements/evaluators.js) · [고정 컬렉션과 장착 계산](../server/achievements/collectionMetrics.js)

### v2 소급 진행

기존 백필과 실시간 장부를 보존합니다. `achievements.v2`는 처음 접근한 CAS에서 현재 기록 세대·행 수를 고정합니다. v1 이전, v1 실시간 수집 기간, v2 이후의 경계를 구분합니다. 각 전적 커서는 한 단계에 최대 40행, 각 영수증 커서는 최대 40개를 처리합니다. 새 정산은 실시간에만 추가합니다. 이전 영수증은 `achievement:credited:v2:…` 표식과 함께 확정하고 새 영수증의 `metricVersion: 2`는 건너뜁니다. 일반 게임 폴링에서는 전적·영수증을 스캔하지 않습니다.

취소가 없었던 v1 실시간 행동의 확정 수와 전적에서 확인한 하한은 겹치는 범위의 큰 값을 사용합니다. 검증 가능한 이전 음수 카드와 이전 추가 베팅 라운드를 별도로 합칩니다. 둘 중 한쪽의 전적이 빠지거나 순서에 공백이 생기면 해당 구간을 연결해 연승을 만들지 않습니다. 달성 근거가 충분한 양의 누적 조건은 나머지 백필이 진행 중에도 수령할 수 있습니다. 소급 확인 시각은 `confirmedAt`이며 실제 시각을 모르면 `completedAt`은 null입니다.

### 일괄 수령과 조회

서버가 인증 프로필의 확정·미수령 개인 및 공동 업적을 선택하고, 선택한 각각의 칩 수량과 합계를 한 CAS로 기록합니다. 개별 수령과 같은 `claims[프로필][업적]`을 쓰며 영수증의 `awards`에는 지급한 ID·버전·칩이 담깁니다. 빈 요청도 0칩 영수증이 남아 같은 요청이 나중에 달성한 보상을 가져가지 않습니다. 지급 후 새로 충족한 최고 잔액 조건은 다음 요청에서 받습니다.

헤더는 방 응답의 확정 개수만 표시합니다. 페이지가 받은 활성 목록에서 검색·필터·정렬과 탭별 카테고리 집계를 처리합니다. 과거 백필 확정에는 실시간 토스트가 발생하지 않습니다.
