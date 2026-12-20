# 다인용 검증 범위

순수 계산과 상태 전환은 단위 테스트에, 유효 세션 및 객체 경계와 동시 요청은 HTTP·Redis 통합 테스트에, 실제 화면과 사용자 흐름은 Chromium에 둡니다. 최종 실행 결과는 [현재 작업 기록](CURRENT_TASK.md)에 보관합니다.

| 영역 | 증거 |
|---|---|
| 회원 및 초기 값, Origin, 세션 교체와 만료 | [회원 API 테스트](../tests/integration/multiplayerAccounts.test.js) |
| 방 정원·마지막 자리, 동일 회원 다중 참가, 방장과 동시 시작 | [방 통합 테스트](../tests/integration/multiplayerRooms.test.js) |
| 2~8인 순회, 동시 수락, Fold, 정상·공동·Bust 정산, 보호막·강탈 | [상태 및 정산](../tests/unit/multiplayerRules.test.js) · [Redis 게임과 응답 재전송](../tests/integration/multiplayerGames.test.js) |
| 적립·영수증·장착·개인 업적 보상 | [계정 경제 통합](../tests/integration/multiplayerWallet.test.js) |
| 실제 저장 키, 백업·누락·중간 실패, 재실행과 전적 | [이전 테스트](../tests/integration/multiplayerMigration.test.js) |
| 신규 회원, 카드·능력·재접속·정산, 피드와 방별 관전 | [신규 회원 브라우저](../tests/e2e/multiplayerAccounts.spec.js) · [다인용 브라우저](../tests/e2e/multiplayerGame.spec.js) |
| 이전 두 사람 서비스 | 같은 테스트 진입점에서 명시적 legacy 모드로 기존 엔진·상점·가이드·동물·관전 흐름을 검증합니다. |

Redis Lua 검증은 루프백에 바인딩한 7.0.15 임시 서버에서 수행합니다. Chromium 테스트는 Playwright와 독립 메모리 저장소를 사용합니다. 실제 운영 업스태시, 휴대폰·TV 하드웨어, Safari·Firefox 실행은 이 환경의 검증 범위에 포함되지 않습니다.

12월 19일 최종 실행은 Vitest 28개 파일의 850개, Playwright Chromium 42개, ESLint와 빌드를 통과했습니다. E2E는 독립 루프백 서버 두 개로 나누어 기존 모드와 회원 모드를 모두 실행했습니다. 동시 두 방 및 이전 계정의 브라우저 흐름은 별도로 실연했습니다. [시각 자료](MULTIPLAYER_VISUAL_REVIEW.md) · [실제 시간과 명령](CURRENT_TASK.md)
