# BLACKJACK 다인용 서비스 확장

[원본 요구사항](MULTIPLAYER_REQUIREMENTS.md) · [Phase 상태](MULTIPLAYER_PHASES.md) · [기존 감사와 설계](MULTIPLAYER_ARCHITECTURE.md) · [직전 체크포인트](ANIMAL_CARD_ANIMATION_CHECKPOINT.md)

2026년 12월 19일 KST, 깨끗한 `feat/multi`의 `16c4967`에서 시작했습니다. 기준 트리 해시는 `8899dc9622c6aa1abd7b7eeb769a918b7fc81026`이고 첨부 원문 SHA-256은 `26D9E5178B9369BA47AB94041783A2BF6FA4AC0C03FF6FE5007E8F1D380A4728`입니다.

## 현재 진행

회원·방·게임·관전·경제·업적·전적과 가이드 구현을 연결했습니다. 신규 저장 스키마 1과 규칙 12는 기존 단일 방 스키마 7과 규칙 1~11과 분리합니다. 구 경로는 명시적인 legacy 모드와 회귀 테스트에 사용합니다. 18시 작업 재개 때 작업 트리와 원문 해시, 마지막 825개 통과 기록을 대조했습니다.

- 신규 저장소는 필요한 방·게임·지갑·거래 필드만 읽고 단일 HSET으로 비교 결과를 기록합니다.
- 별도의 관전 토큰을 발급하고 과거 데이터는 원문과 체크섬을 보존합니다.
- 회원의 전적 초기화는 재인증과 CAS에서 자기 통계와 노출 시작점만 바꿉니다. 전적 원본 및 타인 기록과 재화는 보존합니다.
- 운영 전환은 승인 이후 실행합니다. [실행 및 복구](DATA_MIGRATION_PLAN.md) · [전환 절차](DEPLOYMENT_RUNBOOK.md)

## 변경 파일

- 서버 인증·방·게임·관전·경제·업적·전적과 저장소는 `server/multiplayer`, `server/repositories/multiplayer.js`, `server/controllers/http.js`에 있습니다. 카드 효과와 자산 정책은 `server/game`, `server/services`의 기존 코드를 공유합니다.
- 회원 홈·방·가이드·관전은 `src/multiplayer`에 있습니다. `StatisticsPage`, `AchievementsPage`, `RoomContext`, 관전 설정과 능력 대형 카드를 함께 사용합니다.
- 이전 프로그램은 `scripts/migrate-multiplayer.mjs`입니다. 새 테스트는 `tests/unit/multiplayerRules.test.js`, `tests/integration/multiplayer*.test.js`, `tests/e2e/multiplayer*.spec.js`에 있습니다.

## 실제 검증

- 12:54 KST · Node 24.23.0 `npm run test` 786/786, 기준 22개 파일.
- 13:01 KST · 회원·기존 HTTP 선택 65개 통과. 격리 서버에 연결하지 않은 두 검증은 별도 실행했습니다.
- 13:06 KST · `BLACKJACK_TEST_REDIS_PORT=6412 npm run test -- tests/integration/multiplayerAccounts.test.js tests/integration/multiplayerMigration.test.js` 10/10 및 `npm run test:e2e -- multiplayerAccounts.spec.js` 1/1. 비밀번호 확인 테스트의 불일치 입력을 브라우저 최소 길이에 맞춰 보정했습니다.
- 13:11 KST · 격리 Redis와 메모리의 `multiplayerRooms.test.js` 5/5. 마지막 자리, 중복 참가와 시작을 확인했습니다.
- 13:16 KST · `multiplayerRules.test.js engine.test.js roundRules.test.js` 159/159. 2~8인 분배, 패스, Fold, Naturals, 팟·수수료 검증.
- 13:36 KST · 격리 Redis를 포함한 회원·방·게임·이전·규칙 테스트 30/30과 ESLint, Vite 빌드 성공. 브라우저 4인 공동 승리·전적·개인 업적을 확인했습니다.
- 13:41 KST · 격리 Redis의 `multiplayerWallet.test.js multiplayerMigration.test.js`와 `multiplayerRules.test.js` 21/21. 초기 지갑, 실제 저장 키 추출, 무료 칩과 영수증·업적 보상 중복 방지, 보호막·강탈·초기 카드 비공개를 확인했습니다. `npm run test:e2e -- multiplayerGame.spec.js` 2/2. 관전 테스트에서 카드 영역을 접근 가능한 section으로 바꾸고 8인 TV 화면을 다시 검증했습니다.
- 13:52 KST · 완료 경기 전적 확장 전 `npm run test:e2e` 41/41. 이후 전적 JSX에 누락된 `Row`를 작업 재개 때 브라우저 로그로 확인해 수정했습니다.
- 13:59 KST · `BLACKJACK_TEST_REDIS_PORT=6412 npm run test` 825/825. 실제 Redis에서 동시 Raise·Call·Fold, 능력 소비·상점 구매, 정각 적립·보상 수령·베팅, 랜덤 전체 재추첨과 첫 확정을 검증했습니다.
- 18:00 KST · 관전 설정과 동시 정산 보완 뒤 `npm run test` 825/825, `npm run lint`, `npm run build` 성공. 가이드·개인 초기화와 능력별·무한 모드·이전 백필 검증을 이어서 추가했습니다.
- 18:07 KST · 독립 루프백 서버에서 `npm run test:e2e -- multiplayerAccounts.spec.js multiplayerGame.spec.js` 7/7. 전적, 개인 초기화, 모바일 가이드, 8인 현황판 설정·대형 카드와 절전 모의 경로를 확인했습니다.
- 18:08 KST · Node 24.23.0과 루프백 Redis 7.0.15에서 `BLACKJACK_TEST_REDIS_PORT=6412 npm run test` 848/848, 28개 파일. 21종 능력과 무한 모드, 이전 도중 백필 복원, 계정별 전적과 공개 업적 DTO를 확인했습니다. `npm run lint`, `npm run build` 성공입니다. Vite는 메인 청크 520.27 kB 경고를 출력했습니다.
- 18:10 KST · 격리 Redis와 루프백 REST에서 `node scripts/migrate-multiplayer.mjs backup`, `apply` 무쓰기, `apply --write` 두 번, `verify --before-activation` 성공. 회원 두 명, 라운드 두 건, 이전·원본 지갑과 원본 필드가 일치했습니다. 격리 Chromium에서 같은 저장 구조로 이전 계정의 재화, 장착, 과거 수령 및 전적과 새 게임의 Choice 새로고침 복구를 확인했습니다.
- 18:11 KST · 별도 Chromium 세션 여섯 개로 회원 네 명과 관전자 두 명의 독립 방을 동시 검증했습니다. 두 방의 타겟 19·27, 덱 1·8과 카드·게임·관전 세션의 범위가 분리되었습니다.
- 18:14 KST · `npm run test:e2e -- --shard=1/2` 23/23, `npm run test:e2e -- --shard=2/2 --config <격리 실행 설정>` 19/19. 두 번째 서버는 동일 설정에서 포트 4227과 독립 결과 경로만 사용했습니다. 이전 단계에서 보였던 전적 `Row` 오류와 가이드 예제 초기화 순서를 수정한 뒤 코드가 고정된 상태로 실행했습니다.
- 18:14 KST · `BLACKJACK_TEST_REDIS_PORT=6412 npm run test` 850/850, 28개 파일. 마지막 검증은 필수 선택 미응답의 CAS와 퍼펙트 핸드 단계, 함께 업적 수령 중복 방지를 보강했습니다. ESLint도 재통과했습니다. 같은 앱 소스·설정의 Vite 및 Chromium 성공 결과를 재사용합니다.

## 다음 검증

개발 검증과 [최종 보고](MULTIPLAYER_DELIVERY.md), [브라우저 화면](MULTIPLAYER_VISUAL_REVIEW.md)을 정리했습니다. 승인된 운영 전환 시 실행 절차에 따라 매핑 정보와 별도 비밀번호를 준비합니다. 운영 Redis, 실제 휴대폰·TV, Safari·Firefox, 동시 사용 규모의 최대 처리량은 별도 범위입니다.

## 최종 코드 리뷰 · 2026-12-19 18:36 KST

독립 리뷰 요청 원문은 Codex 첨부 `d36cb27c-8ece-46e6-a1ba-d9fec834e65f`의 Pasted text.txt입니다. 초기에는 Review 1–9 IN_PROGRESS, 10–11 PENDING이었고 구형 배포 쓰기 차단, 이전 대상과 자산 검증, 업적 최고치 병합을 보완했습니다.

## 최종 리뷰 마감 · 2026-12-20 10:06 KST

- `feat/multi`의 HEAD와 `master` 분기 기준은 `16c4967`입니다. 미커밋 작업 트리를 보존했고 스테이징한 파일은 없습니다. [11개 Review Phase와 전체 발견 목록](FINAL_CODE_REVIEW.md)
- Review 1·10·11은 REVIEWED, Review 2–9는 VERIFIED입니다. 동결 경쟁과 마이그레이션의 계정 연결·복원, 다인 정산과 전원 이탈 복구, 업적 보정까지 확인했습니다. 12건을 수정했고 운영에서 확인할 조건을 남겼습니다.
- 12월 19일 23:35:31 KST에 Node 24.23.0과 격리 Redis 7.0.15 포트 6412에서 `BLACKJACK_TEST_REDIS_PORT=6412 npm run test`가 31개 파일 **864/864**를 통과했습니다. `npm run lint`와 `npm run build` 완료 로그를 대조했습니다. 빌드의 메인 청크 520.27 kB 경고는 남았습니다.
- `npm run test:e2e` Chromium 전체 **42/42**, 보완 후 회원 E2E **7/7**, Firefox·WebKit 핵심 흐름 **각 2/2**를 로그에서 확인했습니다. 격리 Redis CLI의 동결·이전·재실행과 복원 근거도 확인했습니다. [데이터 이전 검증](DATA_MIGRATION_VERIFICATION.md)
- 마지막 전체 회귀 이후의 미커밋 파일 수정 시각을 대조했습니다. 이 세션은 `actions.js`의 끝 빈 줄을 정리하고 전환·복구 순서와 체크포인트를 갱신했습니다. 소스의 다른 내용은 같았으므로 전체 회귀를 재실행하지 않았습니다. `git diff --check HEAD`, 스테이징 검사와 추적되지 않은 소스·문서의 공백 검사를 통과했습니다.
- 마감 시점 소스·설정·테스트·자산 등 문서 제외 Git 파일 186개의 SHA-256 목록 다이제스트는 `F6334B2CC15D7D195D9DF5A6E3E8B9CB08A34A4756372C51203E83F52614D495`입니다. 경로별 SHA-256을 파일 경로순으로 줄바꿈해 집계한 값이며 직전 실행 당시의 다이제스트는 기록되지 않았습니다.
- **CONDITIONAL GO.** 승인된 운영 창에서 구 배포의 쓰기 권한 폐기, 안전한 드레인·동결, 공급자 백업 복원·Dry Run, 두 계정 연결 및 일반 개방 전 만료 실행기 가동을 확인해야 합니다. 운영 Redis 접근, 운영 이전, 커밋, Push, Production 배포는 수행하지 않았습니다. [운영 판단](PRODUCTION_READINESS.md) · [Runbook](DEPLOYMENT_RUNBOOK.md)

## 운영 전환 사전 준비 · 2026-12-20

- **코드 동일성 VERIFIED.** 시작 시 `feat/multi`는 깨끗했고 기존 로컬 커밋 `a58c1aecf5aa3ca511048da48c2428bd2f6ce8fc`에 리뷰 산출물이 들어 있었습니다. 기준 커밋 `16c4967`과 비교한 변경은 89개 파일입니다. 문서를 제외한 186개 파일의 SHA-256 목록 다이제스트가 마감 기록과 일치했습니다. 새 기능과 재검증이 필요한 코드 변경은 없습니다.
- **운영 절차 REVIEWED.** [Runbook](DEPLOYMENT_RUNBOOK.md)에 릴리스 포함·제외 범위, 동일 SHA의 legacy 드레인·회원 스테이징, 공식 Origin에서 보호된 Smoke와 일반 개방, 기존 URL·REST 자격 폐기, 환경변수와 계정 매핑, 선택 가능한 비밀 표준 입력, 전체 백업의 별도 DB 복원, 외부 systemd 분 단위 실행과 복귀 분기를 기록했습니다.
- **문서 예제 VERIFIED.** 10:19–10:20 KST에 PowerShell 명령 블록 8개의 구문과 매핑 예제 JSON, 합성 유니코드 입력의 PowerShell→Node UTF-8 파이프, `systemd-analyze calendar`의 1분 주기, `git diff --check`를 로컬에서 확인했습니다. 실행 코드는 리뷰 다이제스트와 같으므로 기존 자동 테스트를 재실행하지 않았습니다.
- **운영 창 조건 PENDING.** Vercel·Upstash 프로젝트 설정과 권한, 실제 두 계정 매핑, 복원 DB 및 실행기, 운영 창과 단계별 승인은 담당자가 확인해야 합니다. 운영 Redis, Vercel 배포나 자격 증명은 조회·변경하지 않았고 이전·커밋·Push도 수행하지 않았습니다.

## 운영 이전과 일반 공개 완료 · 2026-12-20

- 운영자 보고 기준 `a58c1ae`로 회원 서비스를 배포·승격했습니다. Vercel Hobby와 Upstash Free Tier, 접두어 `blackjack:dev`를 유지합니다. Redis 상태는 `member-open`이며 Vercel은 Standard Protection으로 일반 공개했습니다.
- 기존 테스트 회원 `r2turns`를 운영자가 제거한 뒤 기존 회원 두 명을 이전했습니다. 원본 287필드, 전체 전적 166개, 활성 전적 146개, 영수증 36개입니다. `apply`·`verify`는 `COMPLETE`와 `authentication=VERIFIED`를 반환했습니다. 두 계정 로그인·자산·멀티플레이를 운영자가 확인했습니다.
- `backup.json`과 기존 `blackjack:dev:room`을 보존했습니다. 공급자 전체 백업, RDB Export 및 복원 리허설은 운영자 위험 수용으로 생략했습니다. [운영 이전 증거와 복구 한계](DATA_MIGRATION_VERIFICATION.md)
- `default` 자격을 재발급해 구 토큰을 무효화했고 임시 legacy·migration ACL을 비활성화하고 Vercel Protection Bypass Secret을 폐기했습니다. Linux의 `/home/returns/workspace/blackjack`에서 Node 24.23.0, `run-expire.sh`, `.env.cron`, `flock`으로 5분 단위 만료 작업을 운영하며 수동·자동 실행을 운영자가 확인했습니다.
- 로컬 `feat/multi`는 `a58c1ae`, 원격 기본 브랜치와 `master`는 `16c4967`이며 원격 `feat/multi`는 없습니다. 문서와 기존 `.gitignore` 변경만 미커밋입니다. Legacy 임시 worktree는 detached 상태로 보존 중입니다. Vercel 자동 배포는 차단 상태입니다. [Git 반영·정리·관측](DEPLOYMENT_RUNBOOK.md#운영-공개-후-인계)
- 이번 단계에서는 Git 상태와 문서만 확인했습니다. Merge, Push, 배포, 운영 Redis 변경, worktree 삭제와 전체 회귀는 수행하지 않았습니다.

## 회원 화면 UX 개선 · 2026-12-20 13:07 KST

- `feat/guide`의 기준 커밋은 `2f071c6`입니다. 이번 대화의 디자인·UX 요청에 따라 헤더, 회원 가이드, 랜딩과 진입 경로를 개편했습니다.
- `MemberHeader.jsx`는 넓은 화면의 가로 메뉴와 좁은 화면의 접이식 메뉴, 현재 위치와 계정 영역을 제공합니다. `MemberGuide.jsx`는 14개 주제, 두 능력 목록과 개별 상세, 랜덤 이벤트와 단계별 예시를 제공합니다.
- `MemberHome.jsx`와 `MemberApp.jsx`는 `/` 랜딩, `/login`·`/register`, `/lobby`를 연결합니다. 보호 페이지는 로그인 후 원래 경로로 돌아가며 `/#join=…` 초대 링크와 기존 능력 링크를 지원합니다. 화면 전환과 가이드 설명을 수정했고 서버 측 규칙·인증·저장 코드는 기존 버전을 사용합니다.
- 13:07 KST · Node 24.23.0과 격리 Redis 7.0.15에서 `BLACKJACK_TEST_REDIS_PORT=6431 npm run test` 864/864. `npm run lint`, `npm run build`, `git diff --check` 통과. Vite 기본 청크 520.52 kB 경고가 남습니다.
- 13:02~13:07 KST · `npm run test:e2e -- --config <격리 설정> --shard=N/3`과 변경 대상 재검증을 합쳐 Chromium 43/43. 첫 실행에서 확인한 모바일 메뉴 조작, 가이드 선택 요소, 회원가입 화면 전환 대기를 테스트에 반영했습니다. `multiplayerAccounts.spec.js` 3/3, `multiplayerGame.spec.js` 5/5를 관련 변경 후 재검증했습니다.
- Chromium에서 320·360·390·768·1440px로 랜딩, 헤더, 가이드와 예시의 가로 넘침과 배치를 점검했습니다. Firefox·WebKit에서 랜딩, 접이식 메뉴, 이벤트 선택과 능력 딥링크를 확인했습니다. 검증은 격리 환경에서 진행했으며 실기기 검증은 남아 있습니다.

## 회원 비밀번호 변경 · 2026-12-20 14:57 KST

- 계정 설정에 세 입력란과 개별 표시 버튼을 추가했습니다. 변경이 확정되면 로그인 화면에 성공 안내를 표시합니다. 회원가입과 변경은 12자 이상, UTF-8 128바이트 이하 정책을 공유합니다.
- `POST /api/auth/password`는 기존 Origin 검사와 회원 세션을 사용합니다. 현재 비밀번호 확인은 계정별 60초에 5회까지 허용합니다. 새 salt·해시와 기존 세션 무효화를 같은 CAS에 기록합니다.
- 14:55 KST · Node 24.23.0과 격리 Redis 7.0.15에서 `BLACKJACK_TEST_REDIS_PORT=6433 npm run test -- tests/integration/multiplayerAccounts.test.js` 13/13. 권한, 비밀번호 검증, 동시 변경, 기존 세션·비밀번호 차단, 자산·인벤토리·업적·전적 보존을 확인했습니다.
- 14:56 KST · Chromium Playwright에서 회원가입, 모바일 비밀번호 변경·재로그인, 다인용 정산과 전적 초기화 3/3. 변경 파일 ESLint와 `npm run build` 통과. 기존 Vite 기본 청크 520.52 kB 경고가 남습니다.
