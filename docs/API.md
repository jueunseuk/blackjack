# JSON API

| 메서드 | /api 이하 경로 | 요청 본문 또는 쿼리 |
| --- | --- | --- |
| GET | auth/profiles | 공개 프로필 선택 목록 |
| POST | auth/join | `playerId`, `password` |
| GET | auth/session, room, game/state, statistics | 인증된 화면 상태 |
| POST | room/heartbeat | 빈 객체, 접속 갱신 |
| PATCH | room/settings | `settings` |
| POST | room/ready, room/start | 준비에 `ready` 사용 |
| POST | game/bet/propose | `amount`는 초기 제안 또는 상향 제안의 목표 금액 |
| POST | game/bet/accept, game/bet/cancel | 현재 초기 제안 수락 또는 협의 취소 |
| POST | game/action | `action`은 `hit`, `stand`, `double`, `split`, `bet`, `call`, `raise`, `fold` 중 하나. `bet`, `raise`에는 누적 공통 목표 금액 `amount` 사용 |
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

변경 명령에는 `requestId`(UUID), `expectedVersion`, `roundId`를 보냅니다. 대기실과 서비스 설정 변경의 `roundId`는 `null`입니다. POST와 PATCH는 동일 Origin의 브라우저에서 JSON Content-Type과 `X-Blackjack-Request: 1` 헤더를 보내야 합니다. 응답은 성공 시 `{success:true,data}`, 실패 시 `{success:false,error:{code,message}}`입니다. 응답에는 `Cache-Control: no-store`가 적용됩니다.

## 플레이어별 게임 응답

게임 응답의 `round`에는 선행 플레이어인 `starterId`, `rulesVersion`, 카드 조작 `turn`, 최근 진행 이벤트 최대 128개가 포함됩니다. 베팅 협의 상태에서는 `offer`에 `playerId`, `responderId`, `amount`를 제공합니다. `bets`에는 선수별 차감된 누적 공통 베팅, `initialBet`에는 수락한 최초 금액, `individualBets`에는 개별 베팅 시작 여부를 담습니다. `game.betting`은 다음 목표 금액의 허용 범위 `min`·`max`와 응답자의 `callAmount`를 제공합니다. `deckRemaining`은 남은 카드 수입니다.

이벤트는 라운드별 증가하는 `sequence`, `type`, 서버 시각 `at`을 제공합니다. 초기 합의는 `INITIAL_BET_AGREED`, 공통 추가 베팅은 `WAGER_OFFERED`, `WAGER_RAISED`, `WAGER_CALLED`로 표시합니다. 폴드 시 미수락 차액이 있으면 `WAGER_REFUNDED`가 먼저 기록되고, `ROUND_FOLDED`가 카드 공개와 최종 정산에 앞섭니다. 게임을 조회할 때 마지막 `revision`과 두 접속 상태의 비트 문자열 `presence`를 보내면 변경이 없는 응답은 `unchanged`가 됩니다.

상대 최초 카드의 응답에는 무작위 `id`와 `isHidden: true`만 들어갑니다. 상대 점수, 소프트 핸드, 내추럴 여부와 구체적 종료 사유는 진행 중 제공하지 않습니다. `game.actions`는 요청한 플레이어의 행동만 반환합니다. 정산 요청에서 라운드가 `ROUND_RESULT`로 바뀌면 `CARD_REVEALED` 이벤트가 최초 카드별 공개 정보를 전달하고 `ROUND_SETTLED`가 뒤따릅니다. 이전 `CARD_DEALT` 이벤트의 상대 뒷면은 유지됩니다.

기록 조회 응답은 `{historyGeneration, rows, next}`를 반환합니다. 정산 기록은 `rulesVersion`으로 구분합니다. 새로 정산한 기록은 `initialBet`, `additionalBet`, `totalBet`, `foldResult`와 당시 `targetScore`, `decks`, `negativeCards`, `negativeCardCounts`를 포함합니다. 이전 기록에서 목표와 카드 개수가 누락된 경우 21점과 각 4장을 반환합니다.

`room/settings`의 `settings.targetScore`는 15~30 사이 정수이며 기본값은 21입니다. `negativeCardCounts`에는 `"-1"`, `"-2"`, `"-3"`의 0~6 사이 정수가 각각 필요합니다. 기본값은 모두 4입니다. `negativeCards`는 Boolean이며 기본값은 `true`입니다. 미사용 상태로 저장할 때도 종류별 개수를 보관합니다. 서버는 게임을 시작할 때 설정을 확정합니다. 시작 후에는 `game.settings`의 목표로 점수와 결과를 계산합니다.

공개가 허용된 핸드의 `natural`은 최초 두 장으로 목표를 달성한 상태입니다. 목표가 21점이면 내추럴 블랙잭에 해당합니다. 정산 결과는 특별 배당으로 이긴 경우 `BLACKJACK` 또는 `PERFECT_HAND`입니다. 초기 수락과 콜의 차감액은 서버가 현재 제안에서 계산합니다. 모든 베팅 명령은 현재 상태 버전과 라운드 ID가 일치해야 하며 같은 요청 ID로 재전송할 수 있습니다.

## 게임 즉시 종료

`POST /api/game/end`는 인증된 게임 참가자가 `gameId`, `roundId`, `expectedVersion`, `requestId`를 보내면 최신 방 스냅샷을 반환합니다. 두 식별자가 현재 게임과 라운드를 가리키면 앞서 관측한 버전도 허용합니다. 그사이에 행동이나 정산이 반영되면 서버는 최신 베팅과 정산 상태에서 종료합니다. 이미 닫힌 동일한 게임과 라운드에 대한 재시도는 결과 스냅샷을 반환합니다. 다른 게임이나 라운드에는 `STALE_GAME`, `STALE_ROUND`가 반환됩니다.

종료 후 `game`은 `null`이며 `notice`에 요청자와 상대방의 안내 문구가 각각 표시됩니다. 인증 쿠키는 이어서 사용할 수 있습니다.

## 서비스 설정

`GET /api/settings`는 `{version, revision, initialChips, canModify, roundId, players}`를 반환합니다. 각 플레이어에는 `id`, `name`, `chips`가 있습니다. 인증된 두 프로필 모두 사용할 수 있고, 변경 명령은 일반 방 스냅샷을 반환합니다.

직접 입력은 0 이상 1,000,000,000 이하의 정수입니다. 진행 중인 게임이 있으면 결과 화면과 연결 중단을 포함해 모든 서비스 설정 변경을 막습니다. 확인 시점의 버전과 현재 버전이 다르면 `STALE_STATE`를 반환합니다. 기록 초기화와 전체 초기화는 암호 재검증이 필요하며 같은 요청 ID로 재시도한 처리 완료 명령은 다시 적용되지 않습니다. 기록만 초기화하면 잔액을 유지하며, 전체 초기화는 잔액을 `INITIAL_CHIPS`로 복원합니다.
