# 회원 서비스 API

모든 경로는 `/api/` 아래입니다. 상태를 바꾸는 요청은 JSON, 같은 Origin, `X-Blackjack-Request: 1`을 요구합니다. 참가·게임·상품·보상 요청에서 사용자 ID는 권한의 근거가 되지 않습니다.

| 경로 | 권한과 결과 |
|---|---|
| GET service | 현재 서비스 모드 |
| POST auth/register, auth/login | 계정 생성 또는 세션 교체. 아이디 4~24자의 영문·숫자·밑줄이며 대소문자를 구분하지 않습니다. 닉네임은 문자·숫자·내부 공백·밑줄·하이픈 2~16자입니다. |
| GET auth/session, POST auth/logout, auth/profile | 자기 계정과 지갑, 서버 세션 폐기, 닉네임 저장 |
| GET rooms/current, POST rooms/heartbeat | 자기 참가 방 및 연결 상태. 방 ID를 지정하면 자기 참여 슬롯과 일치해야 합니다. |
| POST rooms/create, join, ready, settings, cede, remove, start, leave, close | 방 코드, 정원, 참가 및 방장 권한. 게임 도중의 퇴장은 게임 행동에서 처리합니다. |
| GET games/current, POST games/action | 자기 방의 게임 스냅샷 및 행동. 변경은 방·게임·라운드 ID와 `expectedVersion`, `actionId`가 필요합니다. 베팅 응답은 `offerVersion`을 검사합니다. |
| POST spectate/auth, POST spectate/logout, GET spectate/state | 방 코드로 별도 쿠키를 발급합니다. 공개 DTO, 이벤트 커서와 리비전을 사용합니다. |
| GET shop/inventory, POST shop/purchase, exchange, rescue, animal, equip | 자기 지갑·인벤토리의 사용자별 거래 및 원래 영수증 |
| GET achievements, POST achievements/claim, claim-all | 개인 업적 읽기와 보상 원자 지급 |
| GET statistics, GET statistics/history, GET statistics/games | 자기 통계, 현재 세대의 새·이전 라운드 기록, 완료 경기와 참가자별 결과 |
| POST settings/reset/statistics | 자기 계정 비밀번호와 요청 UUID를 확인합니다. 활성 방 게임이 없을 때 새 개인 기록 세대를 엽니다. |
| GET transactions/receipt | 본인 영수증 조회. `scope`는 shop·game·achievement이고 `requestId`는 UUID입니다. |

게임의 최초 카드는 본인에게만 공개합니다. 같은 카드에는 권한 범위에 따른 불투명 별칭을 부여하고, 선택 후보·안전장치 폐기 카드·다른 사람의 지갑 및 인벤토리를 관전 DTO에서 제외합니다. 확정 정산으로 갱신되는 공개 업적 이벤트에는 게임 조건에 해당하는 업적 이름과 좌석 식별자만 넣습니다. 권한이 없는 방의 응답에는 상태 스냅샷이 없습니다.
