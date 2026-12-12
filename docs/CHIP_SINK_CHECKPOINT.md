# 칩 경제 시스템 개선

[요구사항 원문](CHIP_SINK_REQUIREMENTS.md) · [직전 완료 체크포인트](TURN_EXPANSION_CHECKPOINT.md) · [Chromium 화면](CHIP_SINK_VISUAL_REVIEW.md)

시작 기준은 브랜치 `feat/ability`의 `d374622`이며 기존 미커밋 변경은 없었습니다. 같은 소스와 의존성 설정의 직전 성공 기록인 Vitest 737개와 Chromium 31개, ESLint, Vite 빌드를 시작 기준으로 사용했습니다. 첨부와 저장한 요구사항의 SHA-256이 일치합니다.

| Phase | 상태 | 범위 |
|---|---|---|
| 1 기존 구현 분석 | VERIFIED | 정산, 게임 시작과 지급, Redis CAS, 거래 영수증, 통계·업적, 관전 API와 가이드를 대조했습니다. |
| 2 서버 정산 수수료 | VERIFIED | 정수 단위·정산 통합 검증과 격리 Redis에서의 동시 확정, 골드 및 전적을 확인했습니다. |
| 3 서버 랜덤 능력 전체 재추첨 | VERIFIED | 프로필별 이용 제한, 자격, 동시 요청, 재전송, 영구 영수증과 공개 경계를 확인했습니다. |
| 4 게임 UI와 관전 | VERIFIED | 확인 모달, 순차 연출, 상태 표시, 정산·전적과 현황판을 Chromium에서 확인했습니다. |
| 5 가이드와 기존 지표 | VERIFIED | 가이드 두 섹션과 수치 예시, 관전 손익, 업적의 확정 베팅과 실제 지급 지표를 확인했습니다. |
| 6 최종 검증 | VERIFIED | Vitest 775/775, Chromium 32/32, ESLint, Vite 빌드, 격리 Redis와 Git 변경 검사를 완료했습니다. |

## 설계와 진행

- 14:03 KST · `engine.js`는 종료 시 핸드별 지급액과 실제 잔액을 계산합니다. `room.js`가 방·전적·방송·업적 및 골드를 한 CAS로 확정합니다. 관전 공개 DTO는 엔진 정산 값을 사용하고, 전적 및 업적은 저장된 순 지급액을 사용합니다. 게임 시작 시 랜덤 능력을 생성하며 첫 베팅 수락으로 카드 플레이가 시작됩니다.
- 규칙 버전 10의 핸드에만 반환 원금, 총 승리 배당, 총 지급액, 수수료를 기록합니다. 20으로 정수 나눗셈을 한 몫과 최소 1칩을 비교하고, 배당이 없으면 0칩입니다. 기존 지급액 필드는 순 지급액을 유지하고 순손익은 해당 지급액에서 확정 베팅을 뺍니다. 패배 보험과 골드 계산은 그대로 유지합니다.
- 첫 라운드의 최초 베팅 협의 중 재추첨을 허용합니다. 제안은 칩을 잠그지 않으며 최신 버전과 잔액을 확인합니다. 사용 기록은 게임과 프로필 단위이며 현재 방 상태와 별도의 영구 거래 영수증을 동일 Redis CAS에서 확정합니다. 영수증은 인증된 요청자에게만 반환합니다.

## 주요 변경 파일

- 공통 정책은 `shared/economy.js`, 정산은 `server/game/engine.js`, 거래 인증·CAS·영수증은 `server/controllers/http.js`, `server/services/room.js`, `server/repositories/redis.js`에 있습니다.
- 초기 지급과 재추첨은 `server/game/abilities.js`의 같은 `drawAbilities` 함수를 사용합니다. 영수증은 상점 백필 범위 밖의 `game:receipt`에 저장하고 `abilityRerollReceipt`는 본인의 재추첨 응답에만 포함합니다. 사용 여부나 추첨 결과를 관전 이벤트로 기록하지 않습니다.
- `GamePage`, `GameAbilities`, `Betting`, `GameTable`, `StatisticsPage`, `BoardParts`와 가이드 문서에 순 지급 및 재추첨 경로를 적용했습니다. 관전의 정산과 점수는 `server/services/broadcast.js`의 실제 지급액을 사용합니다.

## 실제 검증과 다음 작업

- `Get-FileHash -Algorithm SHA256`으로 첨부 원문을 대조했습니다.
- 14:05:45 KST · `npm run test -- tests/unit/economy.test.js tests/integration/settlementFee.test.js` 52/64. 단위 테스트는 통과했고, 통합 테스트의 조회 경로를 실제 전적 API로 수정했습니다.
- 14:07:53 KST · `npm run test -- tests/unit/economy.test.js tests/integration/settlementFee.test.js tests/integration/turnExpansion.test.js` 68/68.
- 14:12 KST · 재추첨·정산·관전·방송 25/27과 정산 관련 기존 선택 회귀 330/383을 확인했습니다. 적립 DTO 이름과 버전 10의 기대 순 지급액을 조정했습니다.
- 14:14:55 KST · 관련 12개 파일 459/462. 저장된 스플릿과 더블 다운의 폴드 기대값에는 기존 무수수료 조건을 적용했습니다.
- 14:16 KST · 전체 Chromium을 실행했습니다. 새 시나리오가 브라우저 서버의 시작 칩 100칩 검증에 걸려 테스트 시작 잔액을 조정했습니다.
- 14:18:51 KST · 격리 Redis 7.0.15와 로컬 REST 어댑터에서 `node <임시 경로>/blackjack-chip-sink-redis.mjs` 성공. 재추첨 중복과 교환 경합, 영수증·칩 차감 원자성, 수수료·골드의 단일 정산, 관전 순손익과 TTL 미설정을 확인했습니다. 같은 시각 ESLint를 통과했습니다.
- 14:18:51~14:19:15 KST · `npm run test:e2e -- --config <격리 설정> chipSink.spec.js --output <임시 경로>` Chromium 1/1. 390×844 모바일 UI, 카드 순차 등장, 49칩 비활성, 무승부, 재접속 및 1920×1080 관전 결과를 확인했습니다.
- 14:19:30 KST · 전체 Vitest 771/775. 골드 배율 단위 검증의 새 게임 최종 지급액을 20칩에서 19칩으로 조정했습니다. 관련 재검증과 전체 실행을 이어갔습니다.
- 14:20:12 KST · `npm run test -- tests/integration/abilityReroll.test.js tests/integration/settlementFee.test.js tests/unit/turnExpansion.test.js` 50/50. 응답 유실 후 영수증 복구와 업적 보상·적립 동시성도 확인했습니다.
- 14:21:30~14:21:40 KST · `npm run test` Vitest 775/775, `npm run lint` 성공, `npm run build` 성공. Vite 메인 청크 508.46 kB 경고가 있습니다.
- 14:16~14:22 KST · `npm run test:e2e -- --output <격리 임시 경로>` 초기 전체 Chromium 30/32. 새 테스트의 시작 잔액과 이전 관전 골드 시나리오의 수수료 반영 기대값을 수정하고 관련 브라우저 테스트와 전체 검증을 다시 실행했습니다.
- 14:22:39~14:23:22 KST · `npm run test:e2e -- chipSink.spec.js turnExpansion.spec.js --output <격리 임시 경로>` 3/3. 확정 카드의 45ms 간격 연출과 차감, 목표 유지, 전적, 칩 부족, 관전, 가이드 화면을 캡처했습니다.
- 14:24:35 KST · 격리 Redis 구매와 정산을 재검증했습니다. 테스트 방의 전체 초기화 뒤에도 게임 거래 영수증과 칩·골드가 보존되는 것을 확인했습니다.
- 14:25:04 KST · 최종 브라우저 테스트 코드 수정에 대한 `npm run lint` 재검증 성공. `git -c core.safecrlf=false diff --check`, 화면 링크 8개와 요구사항 원문 해시를 확인했습니다.
- 14:20:14~14:26:24 KST · `npm run test:e2e -- --config <격리 설정> --output <격리 임시 경로>` Chromium 32/32. 모바일과 관전판의 추가 화면 캡처는 3/3 선택 실행에서 확인했습니다.

## 완료와 검증 범위

요청한 로컬 구현과 검증을 완료했습니다. Vite 메인 청크 508.46 kB 크기 안내가 남아 있습니다. 브라우저 검증은 Chromium으로, 저장소 검증은 로컬 REST 어댑터에 연결한 Redis 7.0.15로 실행했습니다. 운영 Vercel·Upstash와 모바일 실기기는 별도 검증 범위입니다. 변경은 로컬 작업 트리에 있습니다.
