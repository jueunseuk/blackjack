# 멀티플레이 최종 코드 리뷰

2026-12-19 KST 검토 시작. feat/multi의 HEAD, 로컬 master와 merge-base는 모두 16c496777b2d29e75416d8747f3e4aea010a8066입니다. 브랜치 생성 reflog와 기준 트리 8899dc9622c6aa1abd7b7eeb769a918b7fc81026을 대조했습니다. 변경은 모두 작업 트리에 있습니다. 직전 전체 회귀 이후 수정 시각이 지난 파일은 CURRENT_TASK, DEVELOPMENT_STATUS, MULTIPLAYER_PHASES, MULTIPLAYER_TEST_PLAN 문서 네 개였습니다. 직전 테스트 당시 작업 트리 해시는 기록되지 않아 시각만으로 동일성을 단정할 수 없습니다.

## 리뷰 시작 시 변경 파일


- .env.example
- AGENTS.md
- docs/ACHIEVEMENT_MIGRATION.md
- docs/ANIMAL_CARD_ANIMATION_CHECKPOINT.md
- docs/CURRENT_TASK.md
- docs/DATA_MIGRATION_PLAN.md
- docs/DEPLOYMENT_RUNBOOK.md
- docs/DEVELOPMENT_STATUS.md
- docs/MULTIPLAYER_ABILITY_MATRIX.md
- docs/MULTIPLAYER_API.md
- docs/MULTIPLAYER_ARCHITECTURE.md
- docs/MULTIPLAYER_DELIVERY.md
- docs/MULTIPLAYER_GAME_RULES.md
- docs/MULTIPLAYER_PHASES.md
- docs/MULTIPLAYER_REQUIREMENTS.md
- docs/MULTIPLAYER_SECURITY.md
- docs/MULTIPLAYER_TEST_PLAN.md
- docs/MULTIPLAYER_VISUAL_REVIEW.md
- docs/multiplayer-screens/bankruptcy-result.jpg
- docs/multiplayer-screens/eight-seat-4k-board.jpg
- docs/multiplayer-screens/eight-seat-live-board.jpg
- docs/multiplayer-screens/four-seat-lobby.jpg
- docs/multiplayer-screens/game-2-players.jpg
- docs/multiplayer-screens/game-3-players.jpg
- docs/multiplayer-screens/game-6-players.jpg
- docs/multiplayer-screens/member-home.jpg
- docs/multiplayer-screens/migrated-history.jpg
- docs/multiplayer-screens/mobile-multiplayer-result.jpg
- docs/multiplayer-screens/multiplayer-guide.jpg
- README.md
- scripts/migrate-multiplayer.mjs
- server/controllers/http.js
- server/game/abilities.js
- server/game/abilityEffects.js
- server/game/engine.js
- server/game/hit.js
- server/game/specialEffects.js
- server/multiplayer/accounts.js
- server/multiplayer/achievements.js
- server/multiplayer/actions.js
- server/multiplayer/games.js
- server/multiplayer/history.js
- server/multiplayer/migration.js
- server/multiplayer/rooms.js
- server/multiplayer/round.js
- server/multiplayer/settlement.js
- server/multiplayer/spectator.js
- server/multiplayer/wallet.js
- server/repositories/multiplayer.js
- server/services/shop.js
- shared/abilities.js
- shared/multiplayer.js
- src/App.jsx
- src/components/game/AbilitySpotlight.jsx
- src/components/lobby/Settings.jsx
- src/components/spectate/displayPreferences.js
- src/contexts/RoomContext.jsx
- src/multiplayer/MemberApp.jsx
- src/multiplayer/MemberGame.jsx
- src/multiplayer/MemberGuide.jsx
- src/multiplayer/MemberWatch.jsx
- src/multiplayer/RoomLobby.jsx
- src/pages/AchievementsPage.jsx
- src/pages/SpectatePage.jsx
- src/pages/StatisticsPage.jsx
- tests/e2e/multiplayerAccounts.spec.js
- tests/e2e/multiplayerGame.spec.js
- tests/fixtures/browser-server.js
- tests/fixtures/http.js
- tests/fixtures/localRedis.js
- tests/fixtures/multiplayer.js
- tests/integration/http.test.js
- tests/integration/multiplayerAccounts.test.js
- tests/integration/multiplayerGames.test.js
- tests/integration/multiplayerMigration.test.js
- tests/integration/multiplayerRooms.test.js
- tests/integration/multiplayerWallet.test.js
- tests/unit/multiplayerRules.test.js

## 재개 시점과 검토 근거

18시 체크포인트에는 전체 파일 목록이 있었고 수정 파일은 작업 트리에 있었습니다. 23시 재개 때 실물과 로그를 대조해 HTTP 입구 차단·인증 레코드 체크섬·선택 테스트 64개 완료를 확인했습니다. 당시 Redis 쓰기 순간의 동결 검사, 완료 후 인증 재검증, 운영 절차 및 최종 전체 회귀는 남아 있었습니다. 별도 준비 판단 문서와 이전 검증 문서를 이번 리뷰에서 작성했습니다. 원 요청은 Codex 첨부 `d36cb27c-8ece-46e6-a1ba-d9fec834e65f`, 재개 요청은 `f5101502-a142-49ac-920a-b5c479fc66a3`입니다. 시작 시 스테이징한 파일과 삭제 파일은 없었습니다.

## 발견 목록

심각도는 수정 전 영향을 기준으로 집계합니다. 요구사항 위반으로 확인한 항목은 1–11입니다. 12는 기존 기능의 비용 개선입니다. 13–15는 운영 시 관측하거나 결정할 사항입니다.

| 번호 · 심각도 | 확인한 조건과 결과 | 조치한 위치 | 검증 근거와 상태 |
|---|---|---|---|
| 1 · CRITICAL | 동결 안내 중에도 회원 GET이 무료 칩·타임아웃·업적을 기록할 수 있었고 이미 시작한 CAS도 저장할 수 있었음. 오래된 백업으로 전환하면 확정 거래 유실 가능 | `http.js`의 정적 읽기 허용 목록·drain/frozen, `repositories/maintenance.js`와 두 저장소의 Lua, 운영 스위치 CLI | 실제 Redis에서 적립 CAS 직전 정지 → 동결 → 신규·구 쓰기 거부 → 원문 동일 → 회원 전용 재개 후 한 번 지급. 이전 배포의 Redis 자격 폐기는 운영 전제. VERIFIED |
| 2 · HIGH | 활성화 전 체크섬에서 user가 제외되고 완료 재실행은 아카이브만 검사해 로그인 불가능한 계정도 통과할 수 있었음 | `migration.js`의 authProof, verifyArchive, applyLegacyMigration | 두 회원 로그인·자산·전적 대조. 계정 삭제, 정상 길이의 다른 파생값, 인덱스 삭제·교차 연결, 정규화 충돌 탐지. 일반 verify와 재실행도 인증 연결 검사. CLI에서 UTF-8 비밀번호가 입력 청크 경계에서 나뉘어도 바이트를 모아 한 번 해석하고 두 계정 로그인으로 확인. VERIFIED |
| 3 · HIGH | 과거 백업과 다른 접두어 또는 변경된 원본으로 쓰기 가능. 관계없는 신규 데이터가 있는 목적지에 두 계정을 섞을 수 있었음 | `migrate-multiplayer.mjs`에서 REST origin·접두어, 동결 상태·원본 digest, 빈 목적지 최초 예약을 검사 | 격리 CLI에서 다른 접두어 거부, 첫 무쓰기, 정상 적용·재실행, 원본 보존. 별도 가상 목적지에 기존 계정 필드 1개를 두면 실제 CLI가 LEGACY_TARGET_NOT_EMPTY로 종료하고 필드 1개를 그대로 보존. VERIFIED |
| 4 · HIGH | 손상된 업적 원장을 폐기하고 추정값으로 재구성하거나 비정상 보관함·알 수 없는 영구 필드를 정상 이전으로 처리할 수 있었음 | `migration.js`의 planLegacyMigration, validInventory, dryRunLegacyMigration | 실제 원문 형식, 누락·손상 업적, 소유권 없는 장착, 잘못된 수량 구조, 미지원 필드, 영수증 키·참조와 백필 검증. 실패 시 원본 보존. VERIFIED |
| 5 · HIGH | 모든 회원이 떠난 뒤 게임 GET이 없으면 서버 기한이 지나도 확정 베팅이 계속 묶였음 | `games.js`의 expireRoom과 `expire-multiplayer.mjs` | Redis의 4인 고정 게임에서 회원 요청 없이 복구 실행을 중첩. 세 번의 만료로 한 번 정산, 기존 400칩 팟과 15칩 수수료 확인. 운영 실행기 등록 필요. VERIFIED |
| 6 · HIGH | 정산 뒤 세 명이 다음 라운드에 동의하고 마지막 미응답자가 퇴장해도 이미 동의한 참가자의 화면에서 진행할 수 없었음 | `games.js`의 다음 라운드 생성 조건 | 4인 무한 게임에서 퇴장 CAS가 남은 세 명의 새 베팅 라운드를 생성. VERIFIED |
| 7 · MEDIUM | 이전 업적과 새 업적의 최고 인원·동일 문양 수를 더하면 실제 달성하지 않은 단계의 칩 보상 수령 가능 | `achievements/metrics.js`의 MAX_METRICS | 이전 2인·신규 3인 기록으로 3인만 달성, 4인 미달. 두 지표가 같은 최고값 병합 규칙을 사용. VERIFIED |
| 8 · MEDIUM | 능력 사용 여부가 기록되지 않은 옛 핸드를 능력 미사용 업적으로 계산하거나 히트 후 카드 제거를 최초 두 장 승리로 판정 | `multiplayer/achievements.js`의 tableMetrics·observeTable, `games.js`의 정산 사실 | 미기록 옛 기록과 extraDrawn 핸드의 회귀 테스트. VERIFIED |
| 9 · HIGH | 안전 정수 상한에 가까운 골드 지갑이 베팅 후 승리하면 정산 CAS를 계속 거부할 수 있었음. 시작과 베팅의 잔액 검사도 달랐음 | `actions.js`의 canWager를 시작·협의·다음 참가에 공통 적용 | 최대 6골드 지급 여유의 경계 2개, 유효 일반 게임과 정산 회귀. VERIFIED |
| 10 · MEDIUM | 이전 게임의 영구 재추첨 요청 ID를 새 게임에서 다시 받아 50칩이 차감될 수 있었음 | `games.js`의 reroll 거래 | 이전 영수증이 있으면 충돌 응답과 지갑 보존. 동일 게임의 동시 재전송과 첫 베팅 경합은 기존 멱등 경로 유지. VERIFIED |
| 11 · MEDIUM | 동시 협의 응답 예외가 클라이언트가 아직 관찰할 수 없는 미래 게임 버전도 허용 | `games.js`의 concurrentOffer 검사 | 미래 버전 거부 후 동일 제안의 정상 동시 수락·정각 적립·보상·확정 차감 성공. VERIFIED |
| 12 · LOW | 관전 변경이 없는 폴링에도 전체 공개 카드·이벤트 DTO를 구성 | `spectator.js`의 커서·리비전 비교를 직렬화 앞으로 이동 | 기존 커서 초기화·중복 제거와 8인 보드 회귀. Redis에서 게임 필드를 읽는 비용은 남음. VERIFIED |
| 13 · INFO | 방마다 비교 필드는 독립적이나 한 해시로 트래픽이 집중되고 종료 게임·행동 영수증이 누적됨 | `repositories/multiplayer.js`, `games.js` | 2개 방 경합 실측. 영구 재화·미정산 상태의 TTL 삭제는 시행하지 않음. 실제 트래픽과 장기 보존 비용은 운영 측정 항목 |
| 14 · INFO | 공개 가입에서는 여러 계정의 초기 지급을 같은 테이블에서 한 사람에게 집중시킬 경제적 유인이 있음 | `accounts.js`와 게임 정산 | 가입 출처당 제한과 계정별 중복 생성·거래 방지는 적용됨. 동일인 여부를 보증하지 않음. 최초 지급량·가격은 정책 결정 사항 |
| 15 · INFO | Vite 메인 청크가 520.27 kB이고 gzip은 170.64 kB | 앱 빌드 | 빌드 성공. 로그인·게임 사용을 차단하는 회귀가 없어 화면 재작성은 보류 |

**집계** · CRITICAL 1, HIGH 6, MEDIUM 4, LOW 1, INFO 3. 결함 및 비용 개선 12건은 수정했습니다. 운영 조건은 [준비 판단](PRODUCTION_READINESS.md)에 기록합니다.

## Review Phase별 결론

| Phase | 상태 | 실제로 확인한 경계 |
|---|---|---|
| 1 구조 | REVIEWED | User·UserProfile·Wallet·Inventory는 회원 UUID별 영구 필드, AuthSession은 계정당 하나. Room·membership·GameSession·참가자·Round는 별도 ID. settlement·transaction·개인 통계·업적·아카이브 키를 한 HSET으로 기록. SpectatorSession은 서명된 방 쿠키, PublicEvent는 해당 round에 저장. 구 2인 전용 IDS는 구 엔진·이전 입력에 사용. 종료 후 코드·참여 슬롯은 비활성화되며 전적과 종료 게임 원본은 남음 |
| 2 인증 | VERIFIED | 소문자 로그인 인덱스와 신규 자산을 같은 CAS로 등록. 독립 Salt와 비동기 scrypt, 미등록 로그인도 동일 비용, 출처·아이디 제한, HttpOnly·Secure·SameSite, Origin·사용자 정의 헤더 검사. 세션 교체·만료·로그아웃, 회원 모드에서 예전 auth/join 및 고정 프로필 거부. 가입 충돌로 사용 중인 로그인 이름은 구별될 수 있음. 구 공용 암호는 명시적 legacy 모드에만 존재 |
| 3 방·턴 | VERIFIED | 난수 방 코드 16자(32자 알파벳, 80비트), 코드 중복·정원·회원당 한 방·준비·방장·시작 CAS. 초대 코드는 URL fragment에 저장. 2~8인 순서, 제한 Pass, Fold·Stand·영향받은 상대만 재개, 늦은 협의와 퇴장 처리 |
| 4 베팅·재화 | VERIFIED | 초기·추가 베팅은 제안 버전별 전원 동의 후 차액만 차감. Fold가 남긴 확정분, 전원 Bust/동점, 단독·공동 Natural, lucky·보험·골드와 공동 수수료의 나머지 배분 확인. 유효 베팅 상한 1000, 최대 8인. 정산 원금+실제 추가 배당+보험−수수료와 지갑 합계 일치. Redis 경합 시 게임·여러 지갑·결과·지급 표식이 한 건으로 확정 |
| 5 능력 | VERIFIED | 최신 Registry의 랜덤 10종·스페셜 11종을 항목별 테스트. 소유자·분류별 사용 제한, 보호막, 같은 카드에 대한 순차 예약의 재검증·반환, Choice·재배치, 안전장치, 융합, 황금 중복, 재추첨까지 대조. [21종 대응표](MULTIPLAYER_ABILITY_MATRIX.md) |
| 6 재접속·종료 | VERIFIED | 저장된 90초 기한, 관전과 별도인 회원 heartbeat, 장시간 이탈한 방장 위임. 회원 재조회와 운영자 만료 처리에서 같은 게임·라운드·버전 CAS. 지정 횟수는 정상 정산만 증가. 무한 모드는 정산 후 종료. 파산은 최종 지갑으로 판정. 모든 연결이 끊겼을 때의 실행 주체를 Runbook에 지정 |
| 7 비공개·관전 | VERIFIED | 자기 지갑·인벤토리·후보와 관전 DTO 분리, 최초 카드 별칭, 타인의 점수·Natural·Bust·안전장치 폐기 카드와 덱 순서 비공개. 오류는 공개 메시지, API 응답 no-store. SPA는 SSR 사용자 스냅샷을 삽입하지 않음. 공개된 공격 대상이나 행동으로 추론 가능한 효과는 게임 규칙에 포함. 이벤트 최대 128, 커서 결손·새 라운드는 스냅샷 복원, 전체 화면·표시 설정·절전 모의·2~8인 배치 검사 |
| 8 개인 업적·상점 | VERIFIED | 함께 업적 40개 대응, 개인 7단계, 기록 근거·최고치 병합과 수령 보존. 주문·무료 칩·골드 교환·구제·장착·보상은 회원 범위와 확정 자산으로 검사. Redis에서 실제 구매와 능력 소모, 적립·수령과 베팅 경합 검증 |
| 9 이전·복구 | VERIFIED | 실제 legacy Redis 영구 해시의 필드와 새 계정·원문·영수증 참조를 대조. 동일 DB/접두어, 동결, 원본 다이제스트, 배치 커서·재실행, 인증 연결 및 초기 자산 확인. [항목별 대조와 복구 시험](DATA_MIGRATION_VERIFICATION.md) |
| 10 성능 | REVIEWED | 동일 Redis 해시에서 독립 8인 방 2개·16명·관전 세션 16개. 동시 입장·준비·수락·능력·관전·정산. 한 표본에서 게임 서비스 저장소 호출 읽기 430, 쓰기 시도 184, CAS 충돌 116, 최댓값 39,734바이트(분배 뒤 game 필드), 1,476ms. 테스트의 회원 초기 시딩은 호출 수에서 제외. 같은 방의 의도적 경합을 포함하며 운영 처리량·상한 추정치는 아님 |
| 11 전환 | REVIEWED | 동결·전체 백업·제한된 회원 쓰기·일반 개방을 분리. 전체 백업과 앱 해시 복원, 직접 URL·구 자격 증명 폐기, 승인·중단·복구 순서와 실제 명령을 명시. [Runbook](DEPLOYMENT_RUNBOOK.md) |

폴링은 활성 게임 1.5초, 대기실 heartbeat 4초, 관전은 게임 중 1.5초·대기 4초입니다. 게임/방 쓰기는 최대 12번 재시도하고 일반 Redis 호출은 2.5초 제한을 둡니다. Vercel 함수 설정은 10초여서 느린 외부 호출에서 응답이 먼저 종료될 수 있습니다. 이때 보관한 동일 요청 ID로 다시 조회·실행합니다. 전적은 라운드 20개·종료 게임 10개 단위입니다. 만료 회원 세션은 인증 시 거부되며 다음 로그인에서 같은 필드를 교체합니다. 별도의 만료 세션 누적 목록은 없습니다.
