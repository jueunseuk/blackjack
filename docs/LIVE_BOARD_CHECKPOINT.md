# BLACKJACK LIVE BOARD 체크포인트

[요구사항 원문](LIVE_BOARD_REQUIREMENTS.md) · [완료된 업적 작업 체크포인트](ACHIEVEMENTS_V2_CHECKPOINT.md) · [개발 이력](DEVELOPMENT_STATUS.md)

기준은 `81f695a`, 작업 트리는 깨끗했다. 이후 변경은 이 문서와 관전 구현에 기록한다. 보존 범위는 기존 게임·재화·업적·꾸미기 규칙과 영구 데이터다. 시작 기준과 비교해 무료 칩 최대량만 후속 커밋에서 변경되어 관련 기준 테스트를 실행한다.

| Phase | 상태 | 증거와 다음 작업 |
|---|---|---|
| 1 구조 | VERIFIED | 서버 라운드 이벤트에 순서가 있고 상대 행동에도 확정 능력이 공개된다. 기존 플레이어 카드 애니메이션과 별도로 서버 확정 이벤트 기반 강조를 추가할 수 있다. 관전은 플레이어 방 조회 대신 전용 서명 세션 및 읽기 전용 DTO를 사용한다. |
| 2 게임 UI | VERIFIED | 타겟 UI와 양쪽 특수·스페셜 연출을 실제 플레이어 화면에서 확인했다. |
| 3 서버 | VERIFIED | 선택 HTTP·단위 테스트와 격리 Redis Lua에서 권한, 개인정보, 커서, 정산·업적·칩 보상 경합을 확인했다. |
| 4 관전 UI | VERIFIED | 세 Chromium 세션에서 대기, 로비, 카드, 베팅, 결과, 피드를 확인했다. |
| 5 중계 효과 | VERIFIED | 단계별 카드·능력·공개·정산·업적과 미발동 검증. |
| 6 TV·안정성 | VERIFIED | Chromium HD·FHD·QHD·4K·데스크톱·390px, 전체 화면 및 설정 보존·온라인 복귀·17장 배치를 검증했다. |
| 7 검증 | VERIFIED | Vitest·Chromium·ESLint·빌드 및 격리 Redis 검증 완료. |
| 8 문서 | VERIFIED | 가이드, API, 데이터 모델과 실제 스크린숏·결과 기록 완료. |

재개 시 AGENTS.md → 이 문서 → 요구사항 → 개발 문서 → Git 상태 및 이 문서 이후 diff를 확인한다.

타겟 숫자 및 양쪽 능력 연출, 관전 전용 인증과 공개 스트림을 구현했다. 플레이어 요청의 CAS에서 이벤트를 기록하고 관전 GET은 읽기만 한다. 과거 진행 중인 게임은 보존된 현재 게임 전적만 한 번 복원한다. 20:38 KST 기준 선택 테스트는 105/106(2.66초). 이전 커밋의 최대 3칩 정책에 맞게 분포 테스트의 고정 기대값을 범위 기준으로 수정했다. 해당 테스트와 관전자 권한·누출 검증이 남았다.

관전 UI와 효과, 화면 설정과 관전 가이드를 구현했다. 첫 서버 전체 관련 실행은 187/188(20:46, Vitest 2.00초)으로 고정 5칩 배열을 범위 상수에 맞춰 수정했다. 신규 격리 HTTP 테스트의 트랜잭션 권한·커서·재전송은 통과했고, 비공개 비교 시나리오에서 플레이어 2의 능력 ID를 쓰던 테스트를 플레이어 1 세션으로 수정했다. 첫 Chromium 실행은 양쪽 가림, Hit, 동물 스타일, 능력, 정산까지 진행했고 숨겨진 상세 피드와 같은 업적 문구를 찾던 단언을 실제 알림으로 지정했다. 수정 이후 선택 테스트를 진행 중이다.

2026-12-06 KST 기준 선택 실행은 20:49 `npm run test -- tests/integration/spectate.test.js tests/unit/economy.test.js` 38/38(1.37초), 20:50 `npm run test:e2e -- tests/e2e/spectate.spec.js` 1/1(25.9초), 20:52 `npm run test -- tests/unit/broadcast.test.js tests/integration/spectate.test.js` 6/6(1.77초), `BLACKJACK_CAPTURE_BOARD=1 npm run test:e2e -- tests/e2e/spectate.spec.js` 1/1(26.9초). 가이드 라우트를 분리하고 능력 전후 카드 비교에서 동일 별칭을 쓰도록 정정했다.

20:53 최종 `npm run test` 687/687(4.14초), `npm run lint` 성공(3.37초), `npm run build` 성공(1.44초). 전체 `npm run test:e2e`는 아래 결과에 기록했다. 20:53 로컬 Redis 7.0.15와 REST 브리지에서 관전 GET 20회가 상태를 수정하지 않으며 정산·일괄 업적 보상과 경합해도 공개 정산 이벤트 1개, 정확한 잔액과 라운드 수를 확인했다.

서버 주요 파일은 `server/services/broadcast.js`, `server/services/room.js`, `server/controllers/http.js`, `server/achievements/service.js`, Redis 저장소다. 화면은 `src/pages/SpectatePage.jsx`, `src/components/spectate/`, `src/hooks/useSpectate.js`와 타겟·능력 공유 컴포넌트에 있다. [사용 스크린숏과 데이터 계약](LIVE_BOARD.md) · [API](API.md) · [저장 구조](DATA_MODEL.md)

20:55~20:56 격리 Chromium에서 전환 숫자 9개, 새로고침 시 확정 숫자만 표시, 폴드 정산과 스코어를 확인했다. 브라우저의 Screen Wake Lock 대기 표시 및 모의 API를 통한 획득·재획득·설정 해제를 확인했다. 별도 테스트 브리지와 보조 Chromium 서버를 종료했다. 최종 결과는 아래에 기록했다. 실물 TV 장시간 사용 및 제조사 절전 동작은 브라우저 검증의 범위 밖이다.

20:57 전체 Chromium의 기존 칩 가이드 테스트가 현재 1~3칩 정책을 1~5칩으로 기대해 실패했다. 사용자 가이드의 생산 코드와 공통 경제 정책은 일치한다. 기존 테스트를 정책 상수 참조로 고치고 README·게임 규칙·AGENTS의 잔여 문구를 맞췄다. 해당 가이드를 전체 종료 뒤 재실행했다.

## 최종 상태

| 2026-12-06 KST | 실행 | 결과 |
|---|---|---|
| 20:53~20:58 | `npm run test:e2e` | 26 성공·1 실패, 5분 0.42초. 새 관전 시나리오는 통과했고 기존 칩 가이드의 고정 상한 기대값만 실패했다. |
| 20:58 | `npm run test:e2e -- tests/e2e/guide.spec.js` | 2/2, 19.67초. 가이드 기대값과 문서만 변경해 관련 파일을 재실행했다. 전체 27개 검증에 미해결 실패가 없다. |
| 20:58 | `npm run lint` | 1.76초, 성공. 가이드 재실행과 겹친 직전 린트는 Playwright가 출력 디렉터리를 재생성하면서 실패해 가이드 종료 후 다시 실행했다. |
| 20:58 | `git diff --check` | 성공. |

전체 검증은 구현 완료 시 한 차례 실행했다. 최종 배포용 코드 변경 없이 테스트 기대값과 문서만 정리해 Vitest 687개·Vite 빌드 결과를 유지한다. 남은 구현 항목과 미해결 재현 오류는 없다. 브라우저 16:9 검증을 완료했다. 실제 TV 하드웨어의 절전, 오버스캔 및 몇 시간 동안의 물리적 구동은 실기기에서 확인할 수 있다.
