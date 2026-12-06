# 업적 개발 안내

운영 Registry는 빈 목록으로 시작합니다. 업적을 등록하기 전에도 서버는 확정된 게임 활동과 영구 재화 거래를 수집합니다. 화면의 업적 목록과 보상 API는 Registry의 활성 정의를 읽습니다.

## 업적 등록

1. [Registry](../server/achievements/registry.js)의 `ACHIEVEMENT_DEFINITIONS`에 정의를 추가합니다. 각 항목에 고유한 `id`, 한국어 `name`·`description`, `scope`, `category`, `condition`, `reward`, 양의 정수 `version`을 작성합니다. `order`는 표시 순서이고, `icon`은 카드의 아이콘입니다.
2. 개인 업적은 `scope: "PERSONAL"`과 `condition.source: "SELF"`를 사용합니다. 조건의 `metric`에 아래 지표를 넣고 `operator`를 `GTE`, `LTE`, `EQ` 중 고른 뒤 안전한 정수 `target`을 지정합니다. 관측값이 없는 최대·최소와 정확값 조건에는 달성에 사용할 값이 없습니다.
3. 함께 업적은 `scope: "COOPERATIVE"`를 사용합니다. `GROUP`은 공동 라운드나 게임 같은 고유 활동, `SUM`은 두 사람의 개별 값 합계, `EACH`는 두 사람 모두에게 같은 비교 조건을 적용합니다. `SUM`과 `EACH`는 각자의 기여도도 반환합니다.
4. 보상은 `reward: { type: "CHIPS", amount }`로 작성합니다. 실제 지급량을 양의 안전한 정수로 설정합니다. 같은 주제의 단계는 각기 다른 ID를 사용합니다. 한 번 공개한 ID는 해당 업적을 계속 가리킵니다. 표시와 조건을 보정할 때는 `version`을 올립니다. 확정된 달성과 수령은 이전 버전에서도 이어집니다.
5. `enabled`와 `retroactive`의 기본값은 `true`입니다. 비활성 정의는 목록과 신규 수령에서 제외됩니다. `retroactive: false`는 업적 장부 도입 이후 누적치와 현재 보유 상태를 사용합니다. 수집 도입 이후에 등록하는 소급형 업적에는 기존 실시간 지표와 확인된 과거 실적이 함께 반영됩니다.
6. 분류 이름과 키는 [공통 메타데이터](../shared/achievements.js)에 추가합니다. 화면의 개인·함께 필터와 가이드에 자동 반영됩니다. 아이콘은 업적 카드의 아이콘 목록에 등록합니다. 기본값은 `trophy`입니다. [공통 업적 카드](../src/components/achievements/AchievementCard.jsx)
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
| 특수·스페셜 능력 | `ability.used`, `ability.used.<종류>`, `ability.activated.<종류>`, `special.used`, `special.used.<종류>`, `special.activated.<종류>`, `special.reserved.<종류>`, `special.returned.<종류>`, `special.skipped.<종류>`, `special.insuranceChips` | 통계와 전적에 남은 사용, 확인 가능한 효과 및 반환. 실패한 요청은 성공한 사용 횟수에 포함하지 않습니다. |
| 능력에 따른 변경 | `ability.cardsChanged`, `special.cardsChanged`, `ability.scoreDelta`, `special.scoreDelta`, `ability.scoreChange.up`·`down`, `special.scoreChange.up`·`down` | 도입 이후 정산 공개된 카드 변경과 점수 차이. 일부 과거 공개 효과는 반환·발동 상태와 함께 남습니다. |
| 랜덤 이벤트 | `event.rounds`, `event.rounds.<종류>`, `event.luckyChips`, `event.generated.<종류>` | 정산한 이벤트와 보너스는 전적·통계에서 반영합니다. 생성 단계는 도입 이후입니다. |
| 거래 | `shop.specialPurchases`, `shop.specialQuantity`, `shop.specialQuantity.<상품>`, `shop.animalPurchases`, `shop.animalPurchased.<상품>`, `shop.goldSpent`, `shop.exchanges`, `shop.exchangeChips`, `shop.rescues`, `shop.rescueChips` | 보존된 영수증 전부. 단순 방문과 동일 요청 재전송은 집계하지 않습니다. |
| 꾸미기와 수집 | `shop.styleSaves`, `shop.styleSaved.<문양>.<동물>`, `wallet.animalsOwned`, `wallet.animalOwned.<동물>`, `wallet.animalsEquipped`, `wallet.equipped.<문양>.<동물>`, `wallet.specialTypes`, `wallet.specialOwned.<종류>` | 저장 내역은 확인 가능한 장착 영수증에서 가져옵니다. 소유와 장착에는 현재 보관함을 사용합니다. |
| 재화 | `wallet.chips`, `wallet.gold`, `wallet.peakChips`, `wallet.peakGold`, `wallet.goldEarned`, `wallet.freeChips`, `wallet.freePeriods`, `wallet.achievementClaims`, `wallet.achievementChips` | 현재 잔액과 누적 무료 칩, 남아 있는 정산·거래 잔액을 사용합니다. 골드 최고치는 도입 이후 관측값이고, 이전 무료 지급 횟수는 고정 지급 합계에서 확인되는 범위만 사용합니다. |

`GROUP` 조회는 `play.gamesPlayed`, `play.roundsCompleted`, `play.normalRounds`, `play.foldRounds`, `play.gamesStarted`, `play.gamesCompleted`, `play.gamesCancelled`, `play.roundsStarted`, `play.roundsCancelled`, `bet.initialConfirmed`, `bet.roundsWithAdditional`, `score.targets.<점수>`와 `event.rounds`·종류별 이벤트 지표를 지원합니다. 기타 공통 조건은 `SUM`·`EACH` 또는 개별 평가를 사용합니다.

## 백필과 실시간 경계

1. 기존 방을 처음 처리하는 커밋에서 활성 기록 세대·행 수와 초기화 가능한 통계를 스냅샷으로 남깁니다. 이후 정산과 거래는 별도의 `live` 집계에 포함합니다. 공개 전 카드·점수는 라운드 내부에 집계하고 정산에서 함께 반영합니다. 취소는 공개 행동과 실제 환급을 집계합니다.
2. 인증된 `GET /api/achievements`가 백필 한 단계를 진행합니다. 전적은 저장된 인덱스 순으로 최대 40행씩 읽고, 과거 세대의 보존된 행에도 접근합니다. 두 고정 프로필이 모두 확인되는 라운드는 공동 지표에서 한 번 셉니다. 활성 세대의 통계와 행에 겹치는 수치는 범위를 대조해 한 번 반영합니다. 별도 이전 세대의 확인 가능한 실적은 더합니다.
3. 영수증은 해시 커서로 조회하고 한 번에 최대 40개를 집계합니다. 실시간 버전이 붙은 영수증과 업적 보상은 이전 거래 집계에서 제외합니다. 과거 영수증의 집계 표식, 커서와 지표를 한 CAS에 저장하므로 조회 재시도와 동시 재조회에서 중복 집계하지 않습니다.
4. 화면은 `backfillPending`이 참인 동안 다음 묶음을 요청합니다. 실패나 페이지 종료 후에는 새로고침 또는 재접속으로 이어서 실행합니다. 일반 게임 폴링과 정산은 과거 전적을 스캔하지 않습니다. 오래된 전적과 영수증 원본은 그대로 읽습니다.
5. 소급 달성은 확인 시점을 `confirmedAt`에 저장합니다. 정확한 발생 시각을 알고 있을 때만 `completedAt`을 기록합니다. 새 지표가 기존 집계에 없다면 지표 모듈에 실시간 수집과 원본 증거에서 산출하는 변환을 추가합니다. 이미 처리한 원본을 다시 읽어야 할 때는 새 지표에 대한 별도 버전·커서를 추가하고 기존 지표와 수령 표식을 보존합니다.

## 보상과 보존

보상 요청은 HttpOnly 세션, Origin, 서버의 활성 정의, 확정 달성과 미수령 상태를 확인합니다. 같은 Redis CAS가 칩, `claims[프로필 ID][업적 ID]`와 영구 영수증을 저장합니다. 동일 요청은 이전 영수증과 최신 지갑으로 복구됩니다. 함께 업적에는 현재 두 프로필의 안정적인 그룹 ID를 사용하며 각 프로필의 수령 표식은 독립적입니다.

기록·전체 초기화에도 수집 지표, 백필 커서, 달성·미수령·수령 정보는 유지됩니다. 보상은 직접 수령해야 지급됩니다. 확정된 실시간 달성은 해당 플레이어의 화면에 짧게 표시하고, 과거 기록의 일괄 달성은 목록에 반영합니다.
