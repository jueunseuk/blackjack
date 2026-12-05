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
| POST | game/action | `action`은 `hit`, `stand`, `bet`, `call`, `raise`, `fold` 중 하나. `bet`, `raise`에는 누적 공통 목표 금액 `amount` 사용 |
| POST | game/ability/use | `gameId`와 `abilityId` 또는 `specialId`. 복제는 `cardId`, 교환은 `cardId`와 `otherCardId`, 무효화는 `otherCardId`, 정밀 보정은 `adjustment` 사용 |
| POST | game/ability/choose | `gameId`, 후보 중 하나의 `cardId` |
| POST | game/next, game/lobby | 다음 라운드 동의 또는 정산 후 복귀 |
| POST | game/leave | 현재 프로필의 연결 종료. 미정산 게임은 재접속 유예 적용 |
| POST | game/end | `gameId`와 공통 명령 필드. 두 플레이어의 현재 게임 즉시 종료 |
| POST | room/leave, auth/logout | 인증 세션 종료 |
| POST | player/refill | 무료 칩 충전 |
| GET | statistics/history | `offset`부터 최대 20개 기록 |
| GET | settings | 서비스 설정 조회 |
| PATCH | settings/chips | `chips` 객체에 `PLAYER_ONE`과 `PLAYER_TWO`의 잔액 |
| POST | settings/reset/statistics | 입장 암호 `password` |
| POST | settings/reset/all | 입장 암호 `password` |
| GET | shop/catalog | 인증 없이 판매 상품의 공개 정의와 서버 가격 조회 |
| GET | shop/inventory | 인증된 프로필의 골드와 스페셜 능력 수량 |
| POST | shop/purchase | `productId`, `quantity`, `unitPrice`, `requestId` |

방과 게임 변경 명령에는 `requestId`(UUID), `expectedVersion`, `roundId`를 보냅니다. 대기실과 서비스 설정 변경의 `roundId`는 `null`입니다. 상점 구매는 표에 명시된 네 필드를 사용합니다. POST와 PATCH는 동일 Origin의 브라우저에서 JSON Content-Type과 `X-Blackjack-Request: 1` 헤더를 보내야 합니다. 응답은 성공 시 `{success:true,data}`, 실패 시 `{success:false,error:{code,message}}`입니다. 응답에는 `Cache-Control: no-store`가 적용됩니다.

## 플레이어별 게임 응답

게임 응답의 `round`에는 선행 플레이어인 `starterId`, `rulesVersion`, 카드 조작 `turn`, 최근 진행 이벤트 최대 128개가 포함됩니다. 규칙 버전 6의 카드 조작 `turn`은 `{id}`이며, 배분 후 `hands`에는 플레이어별 핸드가 한 개씩 있습니다. 베팅 협의에서는 `offer`의 `responderId`가 응답 차례입니다. `bets`는 플레이어별 누적 공통 차감액, `initialBet`은 수락한 최초 금액, 공개 핸드의 `bet`은 확정 원금입니다. 이전 라운드는 저장된 `turn.index`와 `individualBets`를 제공할 수 있습니다. `game.betting`은 제안 범위 `min`·`max`와 응답자의 `callAmount`를 제공합니다. `deckRemaining`은 남은 카드 수입니다.

제거된 `double`과 `split`을 포함한 미지원 행동은 인증 확인 후 HTTP 400 `UNSUPPORTED_ACTION`으로 반환합니다. 이 요청으로 카드, 칩, 골드, 능력 또는 차례가 변경되는 일은 없습니다.

이벤트는 라운드별 증가하는 `sequence`, `type`, 서버 시각 `at`을 제공합니다. 초기 합의는 `INITIAL_BET_AGREED`, 공통 추가 베팅은 `WAGER_OFFERED`, `WAGER_RAISED`, `WAGER_CALLED`로 표시합니다. 폴드 시 미수락 차액이 있으면 `WAGER_REFUNDED`가 먼저 기록되고, `ROUND_FOLDED`가 카드 공개와 최종 정산에 앞섭니다. 게임을 조회할 때 마지막 `revision`과 두 접속 상태의 비트 문자열 `presence`를 보내면 변경이 없는 응답은 `unchanged`가 됩니다.

상대 최초 카드의 응답에는 무작위 `id`와 `isHidden: true`만 들어갑니다. 상대 점수, 소프트 핸드, 내추럴 여부와 구체적 종료 사유는 진행 중 제공하지 않습니다. `game.actions`는 요청한 플레이어의 행동만 반환합니다. 정산 요청에서 라운드가 `ROUND_RESULT`로 바뀌면 `CARD_REVEALED` 이벤트가 최초 카드별 공개 정보를 전달하고 `ROUND_SETTLED`가 뒤따릅니다. 이전 `CARD_DEALT` 이벤트의 상대 뒷면은 유지됩니다.

라운드 응답은 `targetScore`와 `event`를 초기 베팅 전에 제공합니다. 이벤트 미발생은 `null`입니다. 행운의 숫자는 `{type:"luckyNumber",luckyNumber}`로 전달합니다. 효과가 있는 공개 카드에는 유효 점수 `points`, 반전 `reversed` 및 복제 `copy` 여부를 필요한 경우 표시합니다.

`game.abilities`에는 내 특수 능력 `items`, 양쪽 특수 능력 `remaining`, 이번 라운드 `used`, `goldenBlessing`, `choice`를 전달합니다. `game.abilities.special`의 `items`는 내 스페셜 능력별 `count`와 사용 가능 여부를, `used`는 양쪽이 공개적으로 사용한 종류를 전달합니다. 방 응답의 `specialAbilities`는 내 영구 보관함 수량입니다. `items`에는 사용 불가 `reason`이나 선택 가능한 `cardIds`, `otherCardIds`, 소거의 공개 후보 `targetIds`가 포함될 수 있습니다.

Choice 대기 중 상대는 `playerId`만 받고 소유자는 `options`도 받습니다. `ABILITY_USED`의 소거는 공개 카드 `removedCard`와 `targetIds`를 전달합니다. 능력 이벤트의 상대 핸드는 처음 받은 두 장과 점수, 보정값을 숨깁니다. 무효화 카드는 `nullified: true`와 `points: 0`을 제공하며, 정밀 보정은 공개가 허용된 핸드의 `precision`에 표시됩니다.

기록 조회 응답은 `{historyGeneration, rows, next}`를 반환합니다. 정산 기록에는 기존 베팅, 핸드와 목표 점수 및 덱 구성, 적용된 `event`, 사용한 `ability`와 `specialAbility`, `erasedCard`와 `nullifiedCard`가 기록될 수 있습니다. 핸드에 `luckyBonus`와 `insuranceRefund`가 추가될 수 있으며 기록의 `goldEarned`와 라운드의 `goldReward`는 골드 획득을 표시합니다. 이전 기록에서 목표와 개수가 누락된 경우 각각 21점과 종류별 4장을 반환합니다.

`room/settings`에서 `eventChance`는 0·10·30·50·100 중 하나이며 기본 30입니다. `abilities`는 기본 `true`, `abilityCount`는 1~10 정수이며 기본 3입니다. `negativeCardCounts`에는 `"-1"`, `"-2"`, `"-3"`의 0~6 정수가 필요합니다. 기본값은 각 4이며 `negativeCards` 기본값은 `true`입니다. `targetScore`는 서버가 라운드마다 정하는 읽기 전용 값입니다. 이전 클라이언트가 전송한 `double`·`split` 설정은 저장에서 제외합니다.

공개가 허용된 핸드의 `natural`은 최초 두 장으로 목표를 달성한 상태입니다. 목표가 21점이면 내추럴 블랙잭에 해당합니다. 정산 결과는 특별 배당으로 이긴 경우 `BLACKJACK` 또는 `PERFECT_HAND`입니다. 초기 수락과 콜의 차감액은 서버가 현재 제안에서 계산합니다. 모든 베팅 명령은 현재 상태 버전과 라운드 ID가 일치해야 하며 같은 요청 ID로 재전송할 수 있습니다.

## 게임 즉시 종료

`POST /api/game/end`는 인증된 게임 참가자가 `gameId`, `roundId`, `expectedVersion`, `requestId`를 보내면 최신 방 스냅샷을 반환합니다. 두 식별자가 현재 게임과 라운드를 가리키면 앞서 관측한 버전도 허용합니다. 그사이에 행동이나 정산이 반영되면 서버는 최신 베팅과 정산 상태에서 종료합니다. 이미 닫힌 동일한 게임과 라운드에 대한 재시도는 결과 스냅샷을 반환합니다. 다른 게임이나 라운드에는 `STALE_GAME`, `STALE_ROUND`가 반환됩니다.

종료 후 `game`은 `null`이며 `notice`에 요청자와 상대방의 안내 문구가 각각 표시됩니다. 인증 쿠키는 이어서 사용할 수 있습니다.

## 서비스 설정

`GET /api/settings`는 `{version, revision, initialChips, canModify, roundId, players}`를 반환합니다. 각 플레이어에는 `id`, `name`, `chips`, 읽기 전용 `gold`가 있습니다. 인증된 두 프로필 모두 사용할 수 있고, 변경 명령은 일반 방 스냅샷을 반환합니다. 전적의 `goldEarned`는 현재 기록 세대에 쌓은 골드 수치입니다.

칩 직접 입력은 0 이상 1,000,000,000 이하의 정수입니다. 진행 중인 게임이 있으면 모든 서비스 설정 변경을 막습니다. 확인 시점의 버전과 현재 버전이 다르면 `STALE_STATE`를 반환합니다. 기록 초기화와 전체 초기화는 암호 재검증이 필요하며 같은 요청 ID로 재시도한 명령은 다시 적용하지 않습니다. 전체 초기화에서는 칩을 `INITIAL_CHIPS`로 복원하고 골드와 영구 보관함을 보존합니다.

## 상점

`GET /api/shop/catalog`는 `{products}`를, 인증된 `GET /api/shop/inventory`는 `{id, name, gold, specialAbilities, revision}`을 반환합니다. 구매의 `unitPrice`는 사용자가 확인한 개당 가격이며 서버가 현재 카탈로그에 따라 결제액을 계산합니다. 스페셜 능력 상품 ID는 `precision`, `nullify`, `insurance`입니다.

구매는 `{receipt, wallet}`을 반환합니다. 영수증에는 요청 ID, 상품·수량, 개당·총 결제액, 거래 직후 잔액 및 수량, 시각이 들어갑니다. 같은 요청을 재전송하면 기존 영수증과 최신 지갑을 돌려줍니다. 기존 요청 ID의 상품·수량·확인 가격이 달라지면 `PURCHASE_CONFLICT`, 판매 가격을 다시 확인해야 하면 `PRICE_CHANGED`, 잔액이 부족하면 `INSUFFICIENT_GOLD`를 반환합니다. 미판매 상품은 `PRODUCT_UNAVAILABLE`, 잘못된 필드와 수량은 `INVALID_PURCHASE`를 반환합니다.
