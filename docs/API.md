# JSON API

| 메서드 | /api 이하 경로 | 요청 본문 또는 쿼리 |
| --- | --- | --- |
| GET | auth/profiles | 공개 프로필 ID, 이름과 읽을 수 있는 골드 잔액 |
| POST | auth/join | `playerId`, `password` |
| GET | auth/session, room, game/state, statistics | 인증된 화면 상태 |
| POST | room/heartbeat | 빈 객체, 접속 갱신 |
| PATCH | room/settings | `settings` |
| POST | room/ready, room/start | 준비에 `ready` 사용 |
| POST | game/bet/propose | `amount`는 초기 제안 또는 상향 제안의 목표 금액 |
| POST | game/bet/accept, game/bet/cancel | 현재 초기 제안 수락 또는 협의 취소 |
| POST | game/action | `action`은 `hit`, `pass`, `stand`, `bet`, `call`, `raise`, `fold` 중 하나. `bet`, `raise`에는 누적 공통 목표 금액 `amount` 사용 |
| POST | game/ability/use | `gameId`와 `abilityId` 또는 `specialId`. 정밀 제거는 `cardId`, 무효화와 강탈은 `otherCardId`, 정밀 보정은 `adjustment`, 융합은 두 공개 카드의 `cardIds` 사용 |
| POST | game/ability/choose | `gameId`, 선택 후보의 `cardId` 또는 재배치 세 카드의 `cardIds` 순열 |
| POST | game/next, game/lobby | 다음 라운드 동의 또는 정산 후 복귀 |
| POST | game/leave | 현재 프로필의 연결 종료. 미정산 게임은 재접속 유예 적용 |
| POST | game/end | `gameId`와 공통 명령 필드. 두 플레이어의 현재 게임 즉시 종료 |
| POST | room/leave, auth/logout | 인증 세션 종료 |
| POST | player/refill | 이전 충전 경로. 인증 후 410 반환 |
| GET | statistics/history | `offset`부터 최대 20개 기록 |
| GET | achievements | 인증된 업적 목록과 본인 기준 요약. 필요 시 과거 기록의 다음 묶음을 반영 |
| POST | achievements/claim | 업적 `id`, UUID `requestId` |
| POST | achievements/claim-all | UUID `requestId`. 본인의 모든 확정·미수령 보상을 한 번에 지급 |
| GET | settings | 서비스 설정 조회 |
| PATCH | settings/chips | 이전 직접 수정 경로. 인증 후 410 반환 |
| POST | settings/reset/statistics | 입장 암호 `password` |
| POST | settings/reset/all | 입장 암호 `password` |
| GET | shop/catalog | 인증 없이 판매 상품의 공개 정의와 서버 가격 조회 |
| GET | shop/cosmetics | 아기 동물 카탈로그 공개 조회 |
| GET | shop/inventory | 인증된 프로필의 칩, 골드, 스페셜 능력 수량과 적립 상태 |
| POST | shop/purchase | `productId`, `quantity`, `unitPrice`, `requestId` |
| POST | shop/exchange | 골드 양의 정수 수량 `quantity`와 `requestId` |
| POST | shop/rescue | `requestId` |
| POST | shop/animal | 동물 ID `productId`, 확인 가격 `unitPrice`, `requestId` |
| POST | shop/equip | 다섯 문양의 `styles`, `expectedStyleVersion`, `requestId` |

방과 게임 변경 명령에는 `requestId`(UUID), `expectedVersion`, `roundId`를 보냅니다. 대기실과 서비스 설정 변경의 `roundId`는 `null`입니다. 상점 거래는 표의 필드를 사용하며 요청 ID는 UUID입니다. POST와 PATCH는 동일 Origin의 브라우저에서 JSON Content-Type과 `X-Blackjack-Request: 1` 헤더를 보내야 합니다. 응답은 성공 시 `{success:true,data}`, 실패 시 `{success:false,error:{code,message}}`입니다. 응답에는 `Cache-Control: no-store`가 적용됩니다.

## 플레이어별 게임 응답

게임 응답의 `round`에는 선행 플레이어인 `starterId`, `rulesVersion`, 카드 조작 `turn`, 최근 진행 이벤트 최대 128개가 포함됩니다. 규칙 버전 6~9의 카드 조작 `turn`은 `{id}`이며, 배분 후 `hands`에는 플레이어별 핸드가 한 개씩 있습니다. 베팅 협의에서는 `offer`의 `responderId`가 응답 차례입니다. `bets`는 플레이어별 누적 공통 차감액, `initialBet`은 수락한 최초 금액, 공개 핸드의 `bet`은 확정 원금입니다. 이전 라운드는 저장된 `turn.index`와 `individualBets`를 제공할 수 있습니다. `game.betting`은 제안 범위 `min`·`max`와 응답자의 `callAmount`를 제공합니다. `deckRemaining`은 남은 카드 수입니다.

제거된 `double`과 `split`을 포함한 미지원 행동은 인증 확인 후 HTTP 400 `UNSUPPORTED_ACTION`으로 반환합니다. 이 요청으로 카드, 칩, 골드, 능력 또는 차례가 변경되는 일은 없습니다.

이벤트는 라운드별 증가하는 `sequence`, `type`, 서버 시각 `at`을 제공합니다. 초기 합의는 `INITIAL_BET_AGREED`, 공통 추가 베팅은 `WAGER_OFFERED`, `WAGER_RAISED`, `WAGER_CALLED`로 표시합니다. 폴드 시 미수락 차액이 있으면 `WAGER_REFUNDED`가 먼저 기록되고, `ROUND_FOLDED`가 카드 공개와 최종 정산에 앞섭니다. 게임을 조회할 때 마지막 `revision`과 두 접속 상태의 비트 문자열 `presence`를 보내면 변경이 없는 응답은 `unchanged`가 됩니다.

상대 최초 카드의 응답에는 무작위 `id`와 `isHidden: true`만 들어갑니다. 상대 점수, 소프트 핸드, 내추럴 여부와 구체적 종료 사유는 진행 중 제공하지 않습니다. `game.actions`는 요청한 플레이어의 행동만 반환합니다. 정산 요청에서 라운드가 `ROUND_RESULT`로 바뀌면 `CARD_REVEALED` 이벤트가 최초 카드별 공개 정보를 전달하고 `ROUND_SETTLED`가 뒤따릅니다. 이전 `CARD_DEALT` 이벤트의 상대 뒷면은 유지됩니다.

라운드 응답은 `targetScore`와 `event`를 초기 베팅 전에 제공합니다. 이벤트 미발생은 `null`입니다. 행운의 숫자는 `{type:"luckyNumber",luckyNumber}`로 전달합니다. 효과가 있는 공개 카드에는 유효 점수 `points`, 반전 `reversed` 및 복제 `copy` 여부를 필요한 경우 표시합니다.

`game.abilities`에는 내 랜덤 능력 `items`, 양쪽 랜덤 능력 `remaining`, 이번 라운드 `used`, `goldenBlessing`, `choice`를 전달합니다. `game.abilities.special`의 `items`는 내 스페셜 능력별 `count`와 사용 가능 여부를, `used`는 양쪽이 공개적으로 사용한 종류를 전달합니다. 방 응답의 `specialAbilities`는 내 영구 보관함 수량입니다. `items`에는 사용 불가 `reason`, 직접 고르는 공개 카드 `cardIds`·`otherCardIds`, 무작위 대상 `targetIds`가 포함될 수 있습니다. 이전 게임에서 선택형 교환·복제는 기존 대상 필드를 사용합니다.

스페셜 선택은 사용 요청에 `specialId: "specialChoice"`를 보냅니다. 대기 중 상대는 `{playerId, ability: "specialChoice"}`를 받습니다. 인증된 선택 소유자만 `options`를 받으며 각 카드에 `previewScore`가 추가됩니다. 공개 `ABILITY_USED`에는 `choiceCount: 3`이 붙고, `CHOICE_SELECTED`는 고른 공개 `card`와 해당 핸드 변경을 전달합니다. 관전 상태의 `choosingAbility`는 현재 스페셜 선택 종류만 표시합니다. 후보와 예상 점수, 폐기 카드는 공개 이벤트에 포함되지 않습니다. 이전 랜덤 선택은 소유자만 두 장을 받고 상대방은 `playerId`를 받습니다. 버전 7에서 확정하면 양쪽에 한 장씩 추가합니다.

다른 능력의 `ABILITY_USED`에는 서버에서 선정한 공개 `selectedIds`, 공개 대상 `targetIds`, 제거한 `removedCard`가 필요에 따라 들어갑니다. 능력 이벤트의 상대 핸드는 처음 받은 두 장과 점수, 보정값을 숨깁니다. 무효화 카드는 `nullified: true`와 `points: 0`을 제공하며 정밀 보정은 공개가 허용된 핸드의 `precision`에 표시됩니다.

정산 전 `game.abilities.pending`은 무효화·강탈을 사용한 순서대로 `{playerId,targetId,type,cardId}`를 제공하며 해당 사용 이벤트에는 `pending: true`가 붙습니다. 정산 후 `round.safeEffects`는 상태 `applied`·`returned`·`skipped`와 확인 가능한 대상 카드 정보를 제공합니다. 동일 라운드·요청 ID의 능력 입력이 달라지면 `REQUEST_CONFLICT`를 반환합니다.

기록 조회 응답은 `{historyGeneration, rows, next}`를 반환합니다. 정산 기록에는 기존 베팅, 핸드와 목표 점수 및 덱 구성, 적용된 `event`, 사용한 `ability`와 `specialAbility`, `erasedCard`·`nullifiedCard`·`safeEffects`가 기록될 수 있습니다. 핸드에 `luckyBonus`와 `insuranceRefund`가 추가될 수 있으며 기록의 `goldEarned`와 라운드의 `goldReward`는 골드 획득을 표시합니다. 이전 기록에서 목표와 개수가 누락된 경우 각각 21점과 종류별 4장을 반환합니다.

`room/settings`에서 `eventChance`는 0·10·30·50·100 중 하나이며 기본 30입니다. `abilities`는 기본 `true`, `abilityCount`는 1~10 정수이며 기본 3입니다. `negativeCardCounts`에는 `"-1"`, `"-2"`, `"-3"`의 0~6 정수가 필요합니다. 기본값은 각 4이며 `negativeCards` 기본값은 `true`입니다. `targetScore`는 서버가 라운드마다 정하는 읽기 전용 값입니다. 이전 클라이언트가 전송한 `double`·`split` 설정은 저장에서 제외합니다.

공개가 허용된 핸드의 `natural`은 최초 두 장으로 목표를 달성한 상태입니다. 목표가 21점이면 내추럴 블랙잭에 해당합니다. 정산 결과는 특별 배당으로 이긴 경우 `BLACKJACK` 또는 `PERFECT_HAND`입니다. 초기 수락과 콜의 차감액은 서버가 현재 제안에서 계산합니다. 모든 베팅 명령은 현재 상태 버전과 라운드 ID가 일치해야 하며 같은 요청 ID로 재전송할 수 있습니다.

`game.canContinue`는 두 사람이 게임의 최소 베팅을 감당할 수 있고 상한 안에서 정산할 수 있는지를 표시합니다. 서버는 베팅한 칩과 최대 가능한 배당까지 안전한 정수 범위에 들어오는 금액을 허용합니다.

버전 9부터 `round.passStreak`는 연속 패스 수입니다. 버전 9·10의 `round.goldMultipliers`는 프로필별 승리 골드 배율이고 버전 11의 `round.goldMultiplier`는 두 사람에게 공통인 1·2·3·6 중 한 값입니다. 같은 필드를 플레이어와 관전 스냅샷에 제공합니다. `TURN_PASSED` 뒤에 새 차례의 `TURN_CHANGED`가 이어지며, `HAND_REOPENED`는 실제 상대 카드 변경으로 해제된 스탠드를 알립니다. `round.goldReward.amount`가 승자 한 명의 실제 지급액입니다. 버전 11의 완료 전적은 골드 보상이 있었던 라운드의 `goldRewardMultiplier`를 양쪽에 저장하고 `goldEarned`는 실제 수령자에 기록합니다.

재배치는 `choice.ability: "reorder"`와 소유자에게만 `options`를 반환합니다. 재배치 확정 이벤트 `DECK_REORDERED`에는 순서나 모양을 싣지 않습니다. 보호된 공개 카드에는 `shielded`, 융합 카드에는 랭크·문양 대신 정수 `fusionValue`가 들어갑니다. `HIT_GUARDED`는 본인에게만 폐기 카드와 `attempted` 예상 점수를 제공합니다. 관전과 상대 플레이어 응답에는 공개 처리 사실만 담습니다.

## 게임 즉시 종료

`POST /api/game/end`는 인증된 게임 참가자가 `gameId`, `roundId`, `expectedVersion`, `requestId`를 보내면 최신 방 스냅샷을 반환합니다. 두 식별자가 현재 게임과 라운드를 가리키면 앞서 관측한 버전도 허용합니다. 그사이에 행동이나 정산이 반영되면 서버는 최신 베팅과 정산 상태에서 종료합니다. 이미 닫힌 동일한 게임과 라운드에 대한 재시도는 결과 스냅샷을 반환합니다. 다른 게임이나 라운드에는 `STALE_GAME`, `STALE_ROUND`가 반환됩니다.

종료 후 `game`은 `null`이며 `notice`에 요청자와 상대방의 안내 문구가 각각 표시됩니다. 인증 쿠키는 이어서 사용할 수 있습니다.

## 서비스 설정

`GET /api/settings`는 `{version, revision, initialChips, canModify, roundId, players}`를 반환합니다. 각 플레이어에는 `id`, `name`, `chips`, 읽기 전용 `gold`가 있습니다. 인증된 두 프로필 모두 사용할 수 있고, 변경 명령은 일반 방 스냅샷을 반환합니다. 전적의 `goldEarned`는 현재 기록 세대에 쌓은 골드 수치입니다.

진행 중인 게임이 있으면 전적 초기화를 막습니다. 확인 시점의 버전과 현재 버전이 다르면 `STALE_STATE`를 반환합니다. 기록 초기화와 전체 초기화는 암호 재검증이 필요하며 같은 요청 ID의 재전송을 중복 실행하지 않습니다. 전체 초기화는 게임방 설정도 기본값으로 복원하고 준비 상태를 해제합니다. 보유 칩·골드·보관함·적립 구간·영수증과 업적 진행도·수령 내역은 보존합니다. 이전 칩 직접 수정과 충전 요청은 410 `CHIP_MANAGEMENT_REMOVED`를 반환합니다.

## 상점

`GET /api/shop/catalog`는 `{products}`를, 인증된 `GET /api/shop/inventory`는 `{id,name,chips,gold,specialAbilities,cosmetics,revision,observedAt,economy}`를 반환합니다. `economy`는 다음 KST 정각의 Timestamp인 `nextAccrualAt`과 `freeChipsReceived`, `accruedChipSlots`, `recentChipAccrual`, `rescueAllowed`, `rescueEligible`를 제공합니다. 최근 지급이 있으면 `recentChipAccrual`에는 `at`, `amount`, `total`, `count`, `processedAt`이 들어갑니다. 인증된 방 응답에도 같은 적립 상태와 서버 시각 `observedAt`이 포함됩니다. 재화가 바뀌면 조회 리비전이 증가합니다.

구매·교환·구제는 `{receipt,wallet}`을 반환합니다. 영수증은 `kind`, `requestId`, `time`과 거래 결과를 포함합니다. 구매는 상품·수량·개당 가격·총 결제액·거래 직후 골드와 보유 수량을, 교환은 수량·기본 칩·보너스 칩·비율·총 지급 칩·거래 직후 골드와 칩 잔액을 기록합니다. 구제는 지급 칩과 잔액을 기록합니다. 거래가 재전송되면 원래 영수증과 최신 지갑을 돌려줍니다.

새 구매는 서버 카탈로그로 검증합니다. `insurance`·`shield`는 1골드, `nullify`·`surgicalRemoval`·`specialChoice`·`reorder`·`goldenGrace`·`fusion`·`failSafe`는 2골드, `precision`·`steal`은 3골드입니다. 기존 구매는 원래 확인 가격으로 같은 요청을 재전송하면 최초 영수증을 받습니다. 신규 주문의 확인 가격이 달라지면 `PRICE_CHANGED`, 미판매 상품에는 `PRODUCT_UNAVAILABLE`, 잘못된 구매에는 `INVALID_PURCHASE`를 반환합니다. 기존 주문의 입력이 변경되면 `PURCHASE_CONFLICT`, 교환 수량이나 거래 종류가 바뀌면 `TRANSACTION_CONFLICT`입니다. 보유 골드가 부족하면 `INSUFFICIENT_GOLD`를 반환합니다.

교환 비율과 보너스는 서버가 계산합니다. 잘못된 수량은 `INVALID_EXCHANGE`, 안전한 정수 범위를 넘어서는 칩 지급은 `CHIP_OVERFLOW`를 반환합니다. 구제는 실제 칩이 10칩 미만일 때 부족분만 지급해 잔액을 10칩으로 맞춥니다. 미정산 라운드는 `RESCUE_ACTIVE_ROUND`, 잔액 조건을 충족하지 못하면 `RESCUE_UNAVAILABLE`을 반환합니다.

동물 구매와 장착도 `{receipt,wallet}`을 반환합니다. 인증된 방과 지갑의 `cosmetics`에는 `ownedAnimals`, `equippedCardStyles`, `styleVersion`이 들어갑니다. 이미 소장한 동물에 새 주문을 보내면 `ANIMAL_OWNED`, 미소유 동물은 `ANIMAL_NOT_OWNED`, 유효하지 않은 문양 설정은 `INVALID_CARD_STYLES`, 이전 버전의 편집은 `STALE_CARD_STYLES`가 반환됩니다.

`round.cardStyles`에는 라운드 생성 시점의 양쪽 문양별 장착이 들어갑니다. 이전 라운드에서 필드가 없으면 기본 디자인을 사용합니다. 전적의 `cardStyles`는 기록의 소유자 설정입니다. 숨은 카드는 기존 `{id,isHidden:true}`를 유지합니다.

## 업적

`GET /api/achievements`는 `{items,summary,backfillPending}`를 반환합니다. 활성 정의마다 유형, 카테고리, 진행도, 목표와 보상, `IN_PROGRESS`·`COMPLETED`·`CLAIMED` 상태를 제공합니다. 공동 업적에는 고정 그룹 ID, 두 사람의 이름과 제공 가능한 기여도, 상대 수령 여부가 들어갑니다. 방 응답의 `achievementNotices`는 해당 프로필에서 최근 달성한 업적의 ID와 이름 목록입니다.

`POST /api/achievements/claim`은 본인의 완료 업적에 서버 정의의 칩을 지급합니다. 성공하면 갱신된 목록, `receipt`, `wallet`을 반환합니다. 동일 요청 재전송에는 원래 영수증과 현재 지갑을 반환합니다. 아직 달성하지 않은 업적은 `ACHIEVEMENT_IN_PROGRESS`, 필요한 과거 검증 중이면 `ACHIEVEMENT_BACKFILL_PENDING`, 새 요청으로 중복 수령하면 `ACHIEVEMENT_CLAIMED`, 미등록·비활성 업적은 `ACHIEVEMENT_UNAVAILABLE`입니다.

`summary.unclaimedChips`는 현재 프로필의 미수령 칩 합계입니다. 방 응답의 `unclaimedAchievements`는 개인·공동을 합산한 미수령 개수입니다. 일괄 수령은 개별 수령과 같은 목록·지갑과 `kind: "achievementAll"` 영수증을 반환합니다. `awards`는 지급한 업적 ID·버전·칩 배열입니다. 빈 목록도 성공한 0칩 거래입니다. 같은 요청 ID에는 최초 지급 결과가 반환되며 개별 수령 등 다른 거래에 쓰면 충돌합니다.

## 실시간 관전

| 메서드 | 경로 | 입력·동작 |
|---|---|---|
| POST | spectate/auth | JSON `{ password }`. 기존 방 암호와 IP 시도 제한 검증 후 관전 쿠키 발급 |
| GET | spectate/state | 관전 쿠키 및 선택적 `cursor`. 읽기 전용 공개 스냅샷과 순서가 확정된 이벤트 |
| POST | spectate/logout | 브라우저의 관전 쿠키 만료 |

상태 응답은 `observedAt`, `cursor`, `sequence`, `reset`, `events`, `players`, `game`, `ended`를 반환합니다. 첫 접속 또는 오래된 커서에는 `reset: true`, 빈 `events`, 복구용 `recent`를 반환합니다. 각 이벤트의 `id`, `sequence`, `at`, `gameId`·`roundId`, `type`은 공개 스트림 기준입니다. 비공개 카드의 객체에는 라운드별 별칭 ID와 `isHidden`만 포함합니다. [공개 계약의 상세 기준](LIVE_BOARD.md)
