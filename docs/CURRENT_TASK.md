# 황금의 권능과 라운드 공통 골드 배율

[요구사항 원문](GOLDEN_DOMINION_REQUIREMENTS.md) · [직전 완료 체크포인트](CHIP_SINK_CHECKPOINT.md)

시작 기준은 깨끗한 `feat/ability` 작업 트리의 커밋 `2b77d67`입니다. 직전 완료와 소스·설정·의존성을 대조해 Vitest 775개, Chromium 32개, ESLint, Vite 및 격리 Redis의 성공 기록을 시작 기준으로 사용했습니다. 첨부 원문과 요구사항 문서의 SHA-256이 일치합니다.

| Phase | 상태 | 범위 |
|---|---|---|
| 1 코드와 데이터 분석 | VERIFIED | 카탈로그, 사용 조건과 방 CAS, 정산과 업적, 관전 공개 DTO 및 가이드를 대조했습니다. |
| 2 라운드·재화 정책 | VERIFIED | 공통·이전 버전의 배율과 지급, 동시 사용·정산, 데이터 보존을 선택 검증했습니다. |
| 3 카드·게임·관전 UI 및 가이드 | VERIFIED | 이름과 왕관·세 코인 SVG, 양쪽 공통 표시, 도움말, 관전과 가이드 브라우저를 확인했습니다. |
| 4 최종 검증 | VERIFIED | Vitest 786/786, Chromium 전체 32/33 및 수정 범위 6/6, ESLint, Vite, 격리 Redis와 Git을 확인했습니다. |

## 설계와 진행

- 16:22 KST · 기존 축복은 라운드의 불리언으로 관리하며 중복 요청을 사용 전에 거부합니다. 기존 가호는 플레이어별 객체에 저장합니다. 새 게임은 버전 11을 사용하고 권능의 활성화 상태를 라운드에 저장합니다. 첫 배율을 켜는 행동과 보관함 차감은 기존 CAS에 기록합니다.
- `goldenGrace`의 상품·효과·보관함·영수증·지표 ID와 가격 2골드, Epic 희귀도를 유지합니다. 화면 명칭과 그래픽은 권능으로 통일하고 진행 중인 버전 9·10 게임은 기존 사용자의 승리 배율을 계속 적용합니다.
- 새 버전의 골드 지급량은 정산한 실제 승자 지표에 반영합니다. 보상을 늘린 축복·권능 사용의 발동 지표는 새 버전의 확정 전적에서 사용자를 기준으로 집계하며 기존 기록과 백필 상태를 보존합니다.

## 주요 변경 파일

- `shared/abilities.js`와 `shared/strategy.js`의 이름·버전·공통 배율 규칙을 `server/game/{engine,specialEffects,roundRules}.js`와 플레이어·관전 서비스에 연결했습니다. Redis 금액 검증과 기존 CAS를 재사용합니다.
- `server/achievements/metrics.js`는 새 버전의 양쪽 전적에 저장한 확정 배율로 축복·권능 사용자 발동을 한 번 계산합니다. 이전 규칙의 지표는 기존 수식과 ID를 사용합니다.
- `AbilityCard`, `AbilitySpotlight`, `GameProgress`, `GameTable`, `StatisticsPage`, `SpectatePage`에 공통 표시를 반영했습니다. 가이드에서 여섯 사례와 1·2·3·6골드 보상을 설명합니다.

## 실제 검증과 다음 작업

- 첨부 원문과 기준 Git 상태를 확인했습니다.
- 16:28:38 KST · `npm run test -- tests/unit/turnExpansion.test.js tests/integration/goldenDominion.test.js tests/integration/turnExpansion.test.js tests/integration/settlementFee.test.js tests/unit/broadcast.test.js tests/integration/spectate.test.js` 59/62. 권능 발동이 사용과 정산에서 거듭 집계되는 것을 발견해 정산에서 한 번 기록하도록 고쳤습니다.
- 16:30:18 KST · 위 선택 Vitest 62/62. `npm run test:e2e -- goldenDominion.spec.js turnExpansion.spec.js --output <임시 경로>` 1/3. 연출 검증의 동작 줄이기 설정과 기존 테스트의 상품명을 수정했습니다.
- 16:31:55 KST · 선택 Chromium 3/3, 전체 Vitest 786/786, ESLint와 Vite 빌드 성공. 메인 청크 512.11 kB 경고가 있습니다. 같은 시각 격리 전체 Chromium을 시작했습니다.
- 16:33:05 KST · 격리 Redis 7.0.15와 로컬 REST 어댑터에서 `node <임시 경로>/blackjack-golden-dominion-redis.mjs` 성공. 중복 소비 방지, 상대 승리 6골드의 단일 지급, 기존 구매 영수증, 확정 칩 수수료와 버전 10의 개인 배율을 확인하고 저장소를 종료했습니다.
- 16:34:03 KST · 최종 가이드 문구와 화면 캡처 기준 적용 후 `npm run lint`와 `npm run build`를 재실행해 성공했습니다. `npm run test:e2e -- goldenDominion.spec.js --output <임시 경로>` Chromium 1/1을 확인했습니다.

- 16:31:55~16:38:17 KST · `npm run test:e2e -- --config <격리 설정> --output <임시 경로>` Chromium 32/33. 턴 교대 시나리오 한 건에서 두 테스트 프로필이 동시에 입장해 B가 방장이 됐습니다. 권능 및 턴 교대 테스트가 서버의 방장 선정 규칙에 맞춰 A를 먼저 입장시키도록 수정했습니다.

- 16:38:46 KST · 테스트의 방장 입장 순서 수정 뒤 `npm run lint` 성공.
- 16:38:47~16:39:54 KST · `npm run test:e2e -- goldenDominion.spec.js turnExpansion.spec.js --repeat-each=2 --output <임시 경로>` Chromium 6/6. 최종 Git 변경 검사, 화면 링크 5개와 요구사항 원문 해시를 확인했습니다.

## Chromium 화면

모바일 390×844, 데스크톱 1120×880, 관전판 1920×1080에서 상점 가격과 상세 설명, 서버가 확정한 공통 효과와 승자 보상을 확인했습니다. 화면은 격리 테스트 데이터입니다.

| 화면 | 확인한 항목 |
|---|---|
| [보관함](golden-dominion-screens/dominion-inventory.jpg) | 보유 카드, 새 이름, 영웅 테두리와 왕관 그래픽 |
| [능력 사용 연출](golden-dominion-screens/dominion-spotlight.jpg) | 황금 왕관·코인 SVG와 라운드 공통 ×3 안내 |
| [실시간 관전](golden-dominion-screens/dominion-live-board.jpg) | 서로 다른 플레이어가 활성화한 효과와 공통 ×6 |
| [관전 정산](golden-dominion-screens/dominion-settlement.jpg) | 폴드 승자의 6골드, 배율과 기존 칩 정산 수수료 |
| [스페셜 능력 가이드](golden-dominion-screens/dominion-guide.jpg) | 가격, 공통 적용, 상대 승리 가능성과 사례 |

## 완료와 검증 범위

요청한 로컬 구현과 검증을 완료했습니다. Vite의 512.11 kB 메인 청크 경고가 남아 있습니다. 브라우저 검증은 Chromium에서, 재화 검증은 로컬 REST 어댑터에 연결한 Redis 7.0.15에서 실행했습니다. 운영 Vercel·Upstash와 모바일 실기기는 별도 검증 범위입니다. 변경은 로컬 작업 트리에 있습니다.
