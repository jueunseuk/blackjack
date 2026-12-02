# JSON API

| 메서드 | /api 이하 경로 | 요청 |
| --- | --- | --- |
| GET | auth/profiles | 공개 프로필 선택 목록 |
| POST | auth/join | playerId, password |
| GET | auth/session, room, game/state, statistics | 인증된 화면 상태 |
| POST | room/heartbeat | 빈 객체, 접속 갱신 |
| PATCH | room/settings | settings |
| POST | room/ready, room/start | ready는 Boolean, start는 공통 필드 |
| POST | game/bet/confirm, game/bet/cancel | 확정에 amount 사용 |
| POST | game/action | action은 hit, stand, double, split 중 하나 |
| POST | game/next, game/lobby | 다음 라운드 동의 또는 정산 후 복귀 |
| POST | room/leave, game/leave, auth/logout | 세션 종료 |
| POST | player/refill | 무료 칩 충전 |
| GET | statistics/history?offset=0 | 최대 20개 기록과 다음 offset |

명령에는 requestId(UUID), expectedVersion, roundId(대기실에서는 null)를 넣는다. POST와 PATCH에는 JSON Content-Type과 `X-Blackjack-Request: 1` 헤더가 필요하다. 성공은 `{success:true,data}`, 실패는 `{success:false,error:{code,message}}` 형태다. 게임을 조회할 때 마지막 revision과 두 접속 상태를 비트 문자열로 보낼 수 있으며, 상태가 동일하면 unchanged를 반환한다.

게임 응답의 `game.round.events`는 현재 라운드에서 공개할 수 있는 최근 이벤트 최대 128개를 오름차순으로 제공한다. 각 이벤트에 라운드 내 단조 증가하는 `sequence`, `type`, 서버 시각 `at`을 포함한다. 이벤트에 따라 `playerId`, 0부터 시작하는 `handIndex`, `amount`, `balance`, `score`, `reason`, 공개된 `card`를 포함한다. 이벤트 식별에는 라운드 ID와 순번을 함께 사용한다.

초기 딜러 뒷면 이벤트에 들어가는 추가 필드는 `hidden: true`뿐이다. 해당 카드는 서버 정산 이후 `DEALER_CARD_REVEALED`에 포함된다. 이전 버전에서 시작한 라운드의 이벤트 배열은 비어 있을 수 있으며, 클라이언트는 기존 스냅샷으로 복원한다.
