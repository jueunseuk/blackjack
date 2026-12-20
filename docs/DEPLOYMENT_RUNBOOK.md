# 회원 서비스 운영 전환 Runbook

이 절차는 승인된 운영 창에서 실행합니다. 배포 산출물은 Node 24.x, Vite `dist`, 신규 저장 스키마 1·규칙 12입니다. 구 서비스는 원래 저장 스키마와 규칙 1~11을 사용합니다. 운영 작업자는 전환 시각, 담당자, 검증한 커밋과 산출물 식별자, 두 배포 ID, 명령 종료 코드, 백업 다이제스트와 계정별 비교 결과를 비공개 변경 기록에 남깁니다.

## 1. 소스와 접근 경계 확정

1. [준비 상태](PRODUCTION_READINESS.md)의 검증 결과와 배포할 소스를 대조합니다. 현재 미커밋 변경을 포함하는 정확한 릴리스 커밋과 복귀용 legacy 빌드를 승인 절차에서 고정합니다. 격리 환경에서 `npm ci`, `npm run lint`, `npm run test`, `npm run build`, `npm run test:e2e`를 사용할 수 있습니다. Redis 통합 테스트는 독립 로컬 Redis 포트를 `BLACKJACK_TEST_REDIS_PORT`에 지정합니다.
2. 운영자 전용 콘솔에서 기존 Redis DB, REST origin, `REDIS_KEY_PREFIX`와 비밀 주입 경로를 확인합니다. 원래 서비스가 기본 접두어를 사용했다면 실제 `blackjack:<VERCEL_ENV>` 값을 명시합니다. 서비스 변수는 `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`, `SESSION_SECRET`, `APP_ORIGIN`, `INITIAL_CHIPS`, `BLACKJACK_MODE`, `BLACKJACK_MAINTENANCE`입니다. Production Origin을 고정합니다. Preview·개발에는 별도 DB를 사용합니다.
3. 운영 키를 가진 배포·별칭·직접 배포 URL·예약 작업을 목록화합니다. 아래 Redis 쓰기 차단을 포함한 호환 빌드를 `BLACKJACK_MODE=legacy`, `BLACKJACK_MAINTENANCE=drain`으로 준비하고 먼저 검증합니다. 해당 빌드에만 새 Redis 자격 증명을 부여하고 예전 배포의 쓰기 자격을 폐기합니다. 배포 보호 또는 접근 차단을 직접 URL에도 적용하고 구 자격 증명이 더 이상 유효하지 않음을 확인합니다. 기존 배포가 계속 쓸 수 있거나 보호 범위를 확인할 수 없으면 여기서 중단합니다. 새 회원 빌드는 운영자에게만 접근을 허용하고 `BLACKJACK_MAINTENANCE=frozen`으로 둡니다. [Vercel 배포 보호](https://vercel.com/docs/deployment-protection) · [Upstash REST 자격 증명](https://upstash.com/docs/redis/features/restapi)
4. 두 기존 사용자의 신원을 별도 채널에서 확인합니다. `mapping.json`에 `PLAYER_ONE`, `PLAYER_TWO`별로 영구 UUID, 정규화 후에도 다른 로그인 아이디, 닉네임을 기록합니다. UUID는 `node -e "console.log(require('node:crypto').randomUUID())"`로 생성할 수 있습니다. 닉네임과 과거 공용 암호로 계정을 연결하지 않습니다. 사용자별 독립 비밀번호 두 개는 비밀 관리 도구에서 생성·전달합니다.

## 2. 드레인과 완전 동결

5. 운영자 쉘에 위 REST 자격 증명과 접두어를 주입한 뒤 저장소 루트에서 상태를 읽습니다. 최초 상태가 open인 경우에만 다음 전환을 실행합니다.

```powershell
node scripts/multiplayer-maintenance.mjs status
node scripts/multiplayer-maintenance.mjs open legacy-open --write
```

6. 드레인 빌드가 신규 시작과 다음 라운드를 거부하는지 확인합니다. 현재 라운드는 기존 규칙으로 정산하고 게임을 종료합니다. 중단이 필요한 경우 기존 게임 종료 절차의 확정금 환급·기록을 확인합니다. 구 대기실에서 활성 게임 없음과 두 지갑을 확인합니다. 신규 트래픽을 차단하고 호환 빌드도 `BLACKJACK_MAINTENANCE=frozen`으로 전환합니다.
7. 다음 명령이 반환한 시점을 DB 동결 시점으로 기록합니다. 두 저장소의 Lua가 같은 Redis 상태를 쓰기 직전에 검사합니다. 이 명령 전에 완료한 거래는 백업에 들어가고, 이후 도착한 진행 중 요청도 쓰기가 거부됩니다. 운영자 외 접근을 막고 대기 중 요청을 마감합니다. 서버의 정적 서비스 정보와 카탈로그는 읽을 수 있습니다. 계정·게임 상태, 업적 백필, 세션, 시도 제한, 정각 적립 또는 타임아웃의 쓰기가 계속되면 진행을 멈춥니다.

```powershell
node scripts/multiplayer-maintenance.mjs legacy-open frozen --write
node scripts/multiplayer-maintenance.mjs status
```

## 3. 백업·복원 확인과 실제 이전

8. 동결 상태에서 공급자 DB 전체 백업을 생성하고 ID·시각을 기록합니다. 별도로 접근 제한·암호화된 경로에서 구 서비스 해시의 **전체 필드 값**을 추출합니다. Windows에서는 대상 디렉터리 ACL을 먼저 확인합니다. JSON에는 플레이어 상태, 기존 세션 관련 정보와 적립 시드가 들어갈 수 있습니다.

```powershell
node scripts/migrate-multiplayer.mjs backup backup.json
Get-FileHash -Algorithm SHA256 -LiteralPath backup.json
node scripts/migrate-multiplayer.mjs dry-run backup.json mapping.json
```

9. 보호된 사본의 파일 해시와 CLI의 정렬된 원본 필드 다이제스트를 별도로 보관합니다. 공급자 전체 백업을 이번 확인용으로 새로 만든 빈 복구 DB에 복원하고 원본과 격리된 호환 빌드에서 두 지갑, 마지막 전적·수령·장착을 대조합니다. 복구 DB용 이전 리허설은 그 DB에서 새 CLI 백업을 만들어 진행합니다. CLI가 원본 REST origin과 접두어를 바인딩합니다. [Upstash 백업과 복구](https://upstash.com/docs/redis/features/backup)
10. 운영자가 계정 2개, 매핑 대상, 활성 전적 연속성, 필드·영수증 수, 원본 스키마와 다이제스트를 검토합니다. Dry Run의 `authentication=PLANNED`는 예정된 두 계정을 의미합니다. 미지원 필드·불일치·활성 게임이 있으면 쓰지 않고 원본과 코드를 확인합니다.
11. 실제 이전 승인 후 비밀 관리 도구의 표준 출력을 CLI 표준 입력으로 연결합니다. 다음은 권한 제한된 1Password 항목 `op://BLACKJACK/migration/passwords-json`에 두 키의 JSON을 저장한 경우의 명령입니다. 운영 비밀번호는 명령 인자·기록·문서에 넣지 않습니다. Windows PowerShell 5에서는 파이프 인코딩을 UTF-8로 지정합니다. 먼저 `op whoami`로 승인된 계정과 보관함을 확인합니다. [1Password CLI read](https://developer.1password.com/docs/cli/reference/commands/read/)

```powershell
$OutputEncoding = [Text.UTF8Encoding]::new($false)
op read "op://BLACKJACK/migration/passwords-json" | node scripts/migrate-multiplayer.mjs apply backup.json mapping.json --write
if ($LASTEXITCODE -ne 0) { throw "이전 중단" }
node scripts/migrate-multiplayer.mjs verify backup.json mapping.json --before-activation
if ($LASTEXITCODE -ne 0) { throw "활성화 금지" }
```

12. `COMPLETE`, `authentication=VERIFIED`, 동일 원본·매핑과 두 계정의 총계를 확인합니다. 일반 검증과 완료 후 재시도도 로그인 인덱스와 계정 인증 레코드를 확인합니다. 활성화 전 검증은 두 사람의 지갑·보관함·업적·통계·전적 인덱스까지 비교합니다. 새 목적지에 기존 필드가 있거나 원본이 변하면 멈춥니다. 중간 응답 유실은 같은 환경·백업·매핑으로 재실행합니다. 완료 표식과 원본은 보존합니다.

## 4. 제한된 Smoke Test와 일반 개방

13. 기존 배포의 자격 증명 폐기 및 직접 URL 차단 상태를 재확인합니다. 회원 빌드에 `BLACKJACK_MODE=multiplayer`, `BLACKJACK_MAINTENANCE=open`을 적용하고 `ROOM_PASSWORD`, `PLAYER_ONE_NAME`, `PLAYER_TWO_NAME`을 제거합니다. 아직 일반 접속을 열지 않습니다. 회원 로그인도 세션을 기록하므로 DB를 회원 전용 쓰기 상태로 바꾼 뒤에 실제 로그인을 확인합니다.

```powershell
node scripts/multiplayer-maintenance.mjs frozen member-open --write
node scripts/multiplayer-maintenance.mjs status
```

14. 보호된 배포에 두 사용자가 서로 다른 브라우저 세션으로 로그인합니다. 각자의 UUID·지갑·장착·이전 전적·수령 내역을 기준표와 대조합니다. 정각 적립이 생기면 거래 시각과 증가량을 따로 기록합니다. 구 인증 API가 회원 권한을 주지 않는지도 확인합니다.
15. 운영자가 승인한 Smoke 회원으로 신규 가입·방 생성·입장·준비·초기 베팅·게임 행동·정산을 실행합니다. 합계, 수수료, 골드, 개인 전적을 확인합니다. 별도 관전 세션의 숨은 카드·연출과 개인 업적을 확인합니다. Smoke 거래는 운영 원장에 남깁니다.
16. `node scripts/migrate-multiplayer.mjs verify backup.json mapping.json`으로 보관 원본과 인증 연결을 다시 확인합니다. 회원 쓰기가 열린 뒤에는 지갑이 바뀔 수 있습니다. 운영 전용 실행기에서 `BLACKJACK_MODE=multiplayer`, `BLACKJACK_MAINTENANCE=open`과 회원 DB 자격 증명을 설정합니다. `node scripts/expire-multiplayer.mjs --write`를 매분 실행하도록 등록하고 첫 정상 종료를 확인합니다. 회원이 접속하지 않은 방도 실행마다 현재 만료된 행동을 하나씩 진행합니다.
17. 인증·자산 검증, Smoke Test와 실행기 확인을 마친 뒤 일반 라우팅과 접속을 엽니다. 이전 배포와 원본 해시는 보호된 상태로 보관합니다. 실행기 오류·지연, API 503·재시도, 응답 크기, Redis 요청량·메모리 증가, 보호된 URL 접근을 관측합니다.

## 중단과 복구

- **드레인 이전 또는 진행 중**에는 라운드 ID와 확정 베팅을 대조합니다. 서비스가 유효한 요청을 완료하지 못하면 원본 보존 상태에서 해당 게임의 기존 정산·환급을 재개합니다.
- **동결 이후 최초 회원 쓰기 전**에는 검증 오류를 보존하고 회원 빌드를 닫습니다. 운영자가 구 서비스 복귀를 승인하면 `node scripts/multiplayer-maintenance.mjs frozen legacy-open --write`로 원본의 쓰기를 열고, 보호된 legacy 호환 빌드의 `BLACKJACK_MAINTENANCE`를 `open`으로 적용합니다. 현재 대기실과 두 지갑을 확인한 뒤 라우팅을 복구합니다. 목적지 충돌이나 진행 커서는 보존합니다. 이후 다시 이전할 때 원본이 바뀌면 기존 백업과 목적지 작업을 보존하고 충돌을 검토한 뒤 새 전환 계획을 승인합니다.
- **회원 쓰기 이후**에는 일반 접속을 닫고 `node scripts/multiplayer-maintenance.mjs member-open frozen --write`로 재동결합니다. 원본·신규 DB·두 백업·거래 표식을 보존하고 세션, 새 계정, 베팅·지급·수령 영수증을 대조한 뒤 전진 복구합니다. 과거 백업으로 신규 지갑을 덮는 복귀는 새 거래를 유실합니다.
- 모든 단계에서 값이 예상과 다르거나 보호된 쓰기 경계를 증명할 수 없으면 다음 명령을 실행하기 전에 중단합니다.
