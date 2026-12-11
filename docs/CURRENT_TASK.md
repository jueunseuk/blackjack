# 턴 교대·능력 확장·파산 구제

[요구사항 원문](TURN_AND_ABILITY_EXPANSION_REQUIREMENTS.md) · [이전 작업](ABILITY_GUIDE_CHECKPOINT.md) · [Chromium 스크린샷](TURN_EXPANSION_VISUAL_REVIEW.md)

기준은 깨끗한 `48e30d8`의 `feat/ability`입니다. 이전 체크포인트와 실제 엔진을 확인했습니다.

| Phase | 상태 | 범위 |
|---|---|---|
| 1 분석 | VERIFIED | 현재 라운드 교대, 카드 처리, 선택·영수증 CAS, 공개 이벤트와 업적 지표를 대조했습니다. |
| 2 턴 | VERIFIED | 양쪽 Pass·제한, 콜 이후 차례, 양쪽 스탠드 정산, 스탠드 해제를 단위·통합 확인했습니다. |
| 3 재화·가호 | VERIFIED | 부족분 지급, 적립과 경합, 과거 구제 영수증, 1·2·3·6골드와 정산 재시도를 확인했습니다. |
| 4 리롤 | VERIFIED | 실제·복제·융합·보호 카드와 덱 부족·초기 카드 보존을 확인했습니다. |
| 5.1 보호막 | VERIFIED | 무작위 공격은 재선정 없이 차단하고 직접 공격은 거부합니다. 이미 예약한 공격의 정상 정산 반환을 확인했습니다. |
| 5.2 재배치 | VERIFIED | 동일 후보 복구, 소유자 검증, 동시 확정, 패스 이후 상대의 실제 획득을 확인했습니다. |
| 5.3 융합 | VERIFIED | 음수·0점·Ace·이벤트·가상 카드 및 확정 재전송을 확인했습니다. |
| 5.4 안전장치 | VERIFIED | 유지·폐기·초과 후 복구·턴 유지·카드 획득 제한·공개 권한을 확인했습니다. |
| 6 상호작용 | VERIFIED | 버전 8의 기존 스탠드와 선택, 보호막과 리롤, 안전장치·강제 드로우, 점수·골드·영수증 CAS를 확인했습니다. |
| 7 UI | VERIFIED | Pass와 안내, 재배치와 융합, 여섯 능력 그래픽, 상점·전적을 연결했습니다. |
| 8 관전·업적 | VERIFIED | 통합 API, 지표와 1920×1080 화면의 공개 상태·6골드를 확인했습니다. |
| 9 가이드 | VERIFIED | 턴·능력·골드·구제 문서와 예시를 갱신했습니다. |
| 10 검증 | VERIFIED | 전체 Vitest 737/737, 전체 Chromium 31/31, ESLint·Vite 빌드·Git 변경 검사 통과. |

## 설계 결정

- 새 게임에는 버전 9를 부여합니다. 버전 8까지는 원래 효과와 턴으로 진행합니다.
- 기준 코드에는 첫 라운드 무작위, 다음 라운드 교대가 구현되어 있습니다. 요구사항 6절에 따라 버전 9는 매 라운드 선공을 무작위로 뽑습니다. 이전 게임은 저장된 규칙을 따릅니다.
- 황금의 축복은 승자 공통 ×2, 황금의 가호는 구매 능력을 사용한 플레이어가 이길 때 ×3으로 해석합니다.
- 융합에서 높은 Ace 기여도는 핸드 배열 순서로 배정합니다. 재배치는 실제 덱 순서를 보존한 채 기존 대기 상태와 CAS를 사용합니다.

## 주요 파일과 실제 검증

- 턴·능력은 `server/game/{engine,abilities,abilityEffects,specialEffects,events}.js`, 권한과 CAS는 `server/{controllers/http,services/room,services/broadcast}.js`에 있습니다.
- 공통 상품·점수·구제는 `shared/{abilities,scoring,economy}.js`, 업적은 `server/achievements/metrics.js`입니다. 기존 정의와 백필 커서를 유지합니다.
- UI는 `GamePage.jsx`, `GameActions.jsx`, `GameAbilities.jsx`, `PlayingCard.jsx`, `AbilitySpotlight.jsx`, `SpectatePage.jsx` 및 `src/guide/documents/`에 있습니다.
- 기준 작업의 성공 기록은 `48e30d8`의 [이전 체크포인트](ABILITY_GUIDE_CHECKPOINT.md)에서 확인했습니다. 작업 시작 시 작업 트리는 깨끗했습니다.

| 2026-12-11 KST | 명령 | 결과 |
|---|---|---|
| 02:59 | `npm run test -- tests/unit/abilities.test.js tests/unit/engine.test.js tests/unit/specialAbilities.test.js tests/integration/specialChoice.test.js tests/unit/roundRules.test.js` | 279/284. 이전 턴·지급·스탠드 단언을 새 규칙에 맞췄습니다. |
| 03:10 | `npm run test -- tests/unit/turnExpansion.test.js tests/integration/turnExpansion.test.js tests/integration/room.test.js tests/integration/http.test.js tests/unit/engine.test.js tests/unit/specialAbilities.test.js tests/unit/abilities.test.js tests/simulation/strategy.test.js` | 423/425. 다회 시작 테스트의 선공과 강제 드로우 후 스탠드 단언을 보완했습니다. |
| 03:12:15 | `npm run test`, `npm run lint` | Vitest 737/737, ESLint 성공. Node 24.23.0과 격리 메모리 저장소 사용. |
| 03:12:14 | `npm run test:e2e -- --output <임시 경로>` | 신규 Playwright 콜백에서 인자 구조 분해가 필요했습니다. 코드를 수정한 뒤 03:12:30에 전체를 재실행했습니다. |

| 03:12:30~03:17:40 | `npm run test:e2e -- --output <임시 경로>` | Chromium 27/31. 이전 핸드 표시와 세 가지 시나리오의 초기 단언을 조정했습니다. |
| 03:17:10 | `npm run test -- tests/unit/turnExpansion.test.js tests/unit/roundPresentation.test.js` | 관련 단위 36/36. |
| 03:17:10 | `npm run test -- tests/integration/turnExpansion.test.js tests/integration/specialChoice.test.js tests/integration/spectate.test.js tests/integration/http.test.js tests/integration/room.test.js` | 관련 통합 155/155. |
| 03:18:10~03:19:31 | 재검증 Chromium 5건 | 4/5. 교환·스탠드 해제, 이전 다중 핸드, 새 행동 버튼은 재검증 통과. 다음 라운드 제목 동기화 이후 재배치·가호 시나리오를 실행하도록 수정했습니다. |
| 03:20~03:21 | 임시 로컬 Redis 7.0.15, REST 어댑터와 `node <임시 경로>/verify.mjs` | 실제 저장소의 Lua CAS로 동시 재배치와 덱 순서, 6골드 단일 지급, 구제 경합과 영수증 재전송, TTL 미설정을 확인했습니다. 3·6골드가 가능하도록 기존 지급 액수 검증을 확장했습니다. |
| 03:21:40 | `npm run lint`, `npm run test`, `npm run build` | ESLint, Vitest 737/737, Vite 빌드 통과. 기본 청크 504.45 kB 경고가 있습니다. |

| 03:23~03:26 | 임시 Chromium 캡처와 `npm run test:e2e -- --config <임시 설정> turnExpansion.spec.js --output <임시 경로>` | 스크린샷 검토 후 패스 색과 재배치 모바일 줄바꿈을 보정했습니다. 관련 Chromium 2/2. 모바일 360·390px, 데스크톱, TV 1920×1080 화면 12장을 저장했습니다. |
| 03:24:56 | `npm run lint`, `npm run test`, `npm run build` | 최종 스타일에서 ESLint, Vitest 737/737, 빌드 통과. 기본 청크 504.47 kB 경고가 있습니다. |

| 03:21:40~03:27:36 | `npm run test:e2e -- --output <격리 임시 경로>` | 전체 Chromium 31/31. 진행 중 적용한 화면 보정은 별도 Chromium 2건으로 다시 확인했습니다. |
| 03:27 | `git -c core.safecrlf=false diff --check` | 변경 검사 성공. 첨부 원본과 문서의 해시 및 스크린샷 링크 12개를 확인했습니다. |

요청 범위의 후속 작업은 없습니다. 로컬 Redis와 캡처 서버는 종료했습니다. 운영 Upstash·Vercel, Chromium 외 브라우저와 휴대폰·TV 실기기는 직접 검증하지 않았습니다. 운영 데이터에 접근하거나 푸시·배포하지 않았습니다. 모바일 공통 헤더 링크 줄바꿈과 Vite 청크 크기 경고를 확인했습니다.
