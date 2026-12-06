# 업적 시스템 2차 체크포인트

**목표** · 개인 142개와 함께 40개를 정확히 평가하고, 과거 근거를 보존하며 본인의 칩 보상을 한 번씩 지급한다. [전체 요구사항](ACHIEVEMENTS_V2_REQUIREMENTS.md) · [182개 업적표](ACHIEVEMENTS_CATALOG.md) · [기술 문서](ACHIEVEMENTS.md) · [개발 이력](DEVELOPMENT_STATUS.md)

**재개 순서** · AGENTS.md → 이 문서 → 요구사항 → 기술 문서 → `git status --short`·`git diff`. 기준 커밋은 `a96dc76`, 작업 브랜치는 `feat/ach`다. 미커밋 소스와 기존 미추적 `assets/favicon.svg`를 보존한다. 게임 규칙·칩/골드·상품 가격·인벤토리·기존 전적을 보존한다.

| Phase | 상태 | 결과 |
|---|---|---|
| 1 기존 분석 | VERIFIED | 동일 소스에서 직전 Vitest 488·Chromium 25 성공을 확인하고 시작 시 전체 실행을 생략했다. |
| 2 지표 | VERIFIED | 완료 라운드의 행동, 정상 정산, 실제 카드와 Copy, 공동 조건 및 순서 판정. |
| 3 백필 | VERIFIED | v1 보존. v2 전환 시점, 기록·거래 커서와 표식을 CAS에서 갱신한다. |
| 4 등록 | VERIFIED | 원본 요구사항 표, 별도 목표 배열과 대조. 182개 활성 ID. |
| 5 수령 | VERIFIED | 단일·일괄 수령이 같은 표식과 지갑을 사용한다. 공동 보상은 각자 수령한다. |
| 6 화면 | VERIFIED | 헤더, 배지, 요약·탭·검색·정렬·필터, 공동 기여도, 수령 복구, 가이드 및 과거 기록 안내. |
| 7 회귀 | VERIFIED | 전체 실행과 실패 항목 재검증 완료. 진행 중 게임에서 헤더 업적을 경유해도 라운드 ID·단계·턴이 유지된다. |
| 8 문서 | VERIFIED | 182개 개발 표의 ID·조건·지표·목표·칩을 운영 정의와 대조했다. API·저장 구조와 최종 결과를 기록했다. |

### 결정과 검증 범위

정상 승패는 폴드를 제외하고, 완료 라운드·확정 행동에는 폴드 정산을 포함한다. 레이즈로 직전 금액이 매칭되면 양쪽의 추가 베팅 확정 횟수를 올린다. 과거 실제 마이너스 카드로 확인되는 최소 획득 수와 v1의 취소·복제와 구별 가능한 집계는 겹치는 범위에서 큰 값을 취한다. 공동 조건은 한 라운드 양측의 근거를 사용하고 누락된 기록에서 연속성을 끊는다. 확인할 수 없는 과거 순서·달성 시각은 추정하지 않는다.

182개에 각각 별도 서버나 브라우저를 시작하지 않는다. 변경 전 대비 Vitest는 **단위 189개, HTTP 통합 4개 추가**, Chromium은 **과거 기록 반영 1개 추가**다. 기존 탐색·공동 수령·상점 테스트를 확장했다. Lua 검증은 로컬 Redis 7.0.15, 고유 키 접두사 및 합성 데이터를 사용했다.

### 테스트 이력

날짜는 2026-12-06, 시각은 Asia/Seoul이다. Node.js 24로 실행했다. 아래 `npm`은 Windows의 `npm.cmd`다.

| Phase·시각 | 명령 | 실제 결과·소요 시간 |
|---|---|---|
| 2 · 12:19 | `npm run test -- tests/unit/roundAchievements.test.js tests/unit/engine.test.js tests/integration/achievements.test.js` | 122 성공 / 0 실패, 2.19초 |
| 3 · 12:20 | `npm run test -- tests/integration/achievements.test.js` | 10/10, 1.67초 |
| 4 · 12:22 | `npm run test -- tests/unit/achievements.test.js tests/integration/achievements.test.js` | 204/204, 1.66초 |
| 5 · 12:23 | `npm run test -- tests/integration/achievements.test.js tests/integration/http.test.js tests/unit/economy.test.js` | 104 성공 / 1 실패, 2.49초. 혼합 수령 테스트에서 가상 시계를 한 시간 이동해 접속 유효 구간(30초)을 벗어나 초기화 요청이 409였다. |
| 5 · 12:23 | `npm run test -- tests/integration/achievements.test.js` | 시작을 정각 1초 전으로 옮긴 뒤 11/11, 4.19초. 변경은 테스트 시각 두 곳뿐이며 당시 통과한 HTTP·경제 테스트는 최종 회귀에서 다시 실행했다. |
| 6 · 15:40 | `npm run test:e2e -- tests/e2e/achievements.spec.js tests/e2e/guide.spec.js` | 4 성공 / 1 실패, 58.40초. 상태 선택에 명시적 접근성 이름을 추가했다. |
| 6 · 15:41 | `npm run test -- tests/unit/achievementListing.test.js` | 검색·필터·정렬 1/1, 2.44초 |
| 6 · 15:41 | `npm run test:e2e -- tests/e2e/achievements.spec.js -g "헤더와\|과거 라운드"` | 1 성공 / 1 실패, 11.15초. 연속 필터 조작에서 이전 검색어가 복원되어 최신 브라우저 URL을 사용하도록 수정했다. |
| 6 · 15:42 | `npm run test:e2e -- tests/e2e/achievements.spec.js -g 헤더와` | 1/1, 3.80초. 320·390·768·1440px 확인. |
| 7 · 15:44 | `npm run test -- tests/unit/roundAchievements.test.js tests/integration/achievements.test.js` | 추가 베팅·마이너스 하한 등 16/16, 1.93초 |
| 7 · 15:44 | `npm run test` | 전체 **681/681**, 16.55초 |
| 7 · 15:44 | `npm run lint`, `npm run build` | 전체 ESLint 성공 16.01초, 빌드 성공 1.85초 |
| 7 · 15:44 | `npm run test:e2e` | 전체 **24 성공 / 2 실패**, 4분 9.59초. 백필의 짧은 안내 관측 시점, 기존 상점 테스트의 헤더 버튼 기대값. |
| 7 · 15:49 | `npm run test:e2e -- tests/e2e/achievements.spec.js tests/e2e/shop.spec.js` | 두 파일 **8/8**, 35.94초. 실제 백필의 두 번째 요청을 안내 확인 뒤 진행하고, 상점 헤더의 새 버튼·배지 기대값을 반영했다. |
| 7 · 15:50 | `npm run test:e2e -- tests/e2e/shop.spec.js -g "상점에서 수량"` | 진행 중 라운드의 업적 화면 경유 단언을 추가해 1/1, 8.96초 |
| 7 · 15:50 | `npm exec --offline -- eslint tests/e2e/achievements.spec.js tests/e2e/shop.spec.js` | 마지막 수정 테스트 파일 ESLint 성공, 2.23초 |

전체 회귀는 한 차례 실행했다(네 명령을 격리해 실행, 약 4분 15초 경과). 전체 실행 이후 변경 범위는 문서와 브라우저 테스트로, 영향을 받은 파일을 재실행했다. 테스트용 실제 Redis에서 v1/v2 HSCAN 표식, 동시 단일·일괄·정각 지급, 라운드 정산과 일괄 재전송, 각자의 공동 보상, 초기화와 TTL을 확인했다. 로컬 임시 실행 명령은 `node "$env:TEMP/blackjack-v2-bulk-redis.mjs"`, `node "$env:TEMP/blackjack-v2-settlement-redis.mjs"`다. 실제 운영 Vercel·Upstash·운영 데이터 및 모바일 실기기는 검증 범위에 포함하지 않았다.

### 변경 파일

- 신규 서버 파일은 `server/achievements/{catalog,collectionMetrics,evaluators,roundMetrics}.js`다. 기존 registry·metrics·backfill·service, controllers/http, repositories/redis, services/room·shop을 확장했다.
- 신규 클라이언트 파일은 `src/components/achievements/listing.js`다. AchievementsPage·AchievementCard·Layout·가이드 카탈로그와 경제 문서를 갱신했다.
- 신규 테스트는 `tests/unit/{roundAchievements,achievementListing}.test.js`. 기존 achievements 단위·통합·Chromium, shop Chromium 및 memory·browser-server 픽스처를 확장했다.
- 신규 문서는 현재 파일·원본 요구사항·전체 업적표다. AGENTS.md·README와 docs의 ACHIEVEMENTS·API·DATA_MODEL·REQUIREMENTS·DEVELOPMENT_STATUS를 갱신했다.

완료 조건은 실제 정의 182건 일치, 확인 가능한 과거 반영, 칩 멱등성, 화면 흐름, 자동 테스트 및 문서 대조다. 모두 VERIFIED이며 미해결 오류·설계 결정·남은 구현은 없다. 현재 소스와 연관된 자동 검증 707개에서 미해결 실패는 0개다. 다음 세션에서는 먼저 실제 diff와 이 체크포인트 이후 변경 여부를 확인한다.
