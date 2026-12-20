# 배포와 운영

## 운영 기준

| 항목 | 확인된 운영 구성 |
|---|---|
| Vercel | Hobby, Basic Build Machine, `https://blackjack-red-alpha.vercel.app`. Vite 빌드 출력 `dist`와 Node Function을 배포합니다. 저장소 런타임은 Node.js 24.x입니다. |
| Upstash | Redis Free Tier, 운영 접두어 **`blackjack:dev`**. 월 500,000 Commands, 10 GB 대역폭, 데이터 250 MB 한도를 공유합니다. |
| 만료 실행기 | Linux `/home/returns/workspace/blackjack`, Node 24.23.0, `run-expire.sh`와 `.env.cron`, `flock`을 사용해 5분마다 실행합니다. |
| 마지막 운영 확인 | 2026-12-20 운영자 보고 기준 `a58c1ae`로 회원 전환과 일반 공개 완료. Redis `member-open`, Vercel Standard Protection, Git 자동 빌드 차단 상태였습니다. |

저장소에는 이후 헤더·가이드·랜딩과 비밀번호 변경이 병합되었습니다(`31a6d8c`). 현재 Production SHA·Protection·Ignored Build Step은 배포 창에서 대시보드와 대조합니다. [Vercel Node 버전](https://vercel.com/docs/functions/runtimes/node-js/node-js-versions) · [Upstash 요금](https://upstash.com/pricing/redis)

## Production 변수와 ACL

| 변수 | 운영 회원 앱 | 만료 실행기 |
|---|---|---|
| `BLACKJACK_MODE` / `BLACKJACK_MAINTENANCE` | `multiplayer` / `open` | `multiplayer` / `open` |
| `REDIS_KEY_PREFIX` | `blackjack:dev` | `blackjack:dev` |
| `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN` | 운영 REST 주소와 `blackjack-member` 자격 | 같은 주소와 별도 `blackjack-cron` 자격 |
| `APP_ORIGIN` | 위 공식 HTTPS Origin | 사용하지 않음 |
| `SESSION_SECRET` / `INITIAL_CHIPS` | 별도 무작위 관전 서명 키(32바이트 이상) / 가입 기본값 1000 | 사용하지 않음 |

운영 회원 앱에서 레거시 `ROOM_PASSWORD`와 고정 프로필 이름은 제거합니다. 비밀과 백업·매핑 파일은 Git 밖 보호된 위치에 보관합니다. Vercel Preview에는 개발에 독립된 저장소 또는 개발 ACL만 연결합니다. [Vercel 환경변수](https://vercel.com/docs/environment-variables/managing-environment-variables) · [로컬 환경](DEVELOPMENT.md)

| 역할 | 키와 필요한 명령 |
|---|---|
| `blackjack-member` | 운영 회원 해시·`:multiplayer:v1:limit:*`와 `:maintenance`. `EVAL GET HMGET HGET HSET INCR EXPIRE` |
| `blackjack-cron` | 운영 회원 해시 및 `:maintenance`. `EVAL HSCAN GET HMGET HGET HSET` |
| `blackjack-admin` | ACL 관리와 복구를 맡는 별도 운영자 자격. 유지보수 상태 변경은 `EVAL GET SET`을 사용합니다. |
| `blackjack-legacy`, `blackjack-migration` | 당시 전환용 역할. 완료 후 비활성화했습니다. 복구 창에서 재발급이 필요하면 승인한 목적과 키에 한정합니다. |
| `blackjack-local` | 개발 접두어 전용. 운영 회원·실행기·관리자 자격과 분리합니다. |

위 명령은 Lua 내부 호출까지 포함합니다. 앱·cron·개발 역할에는 ACL 관리나 유지보수 키 쓰기 권한을 주지 않습니다. 운영 전환에서 `default` 자격을 재발급해 구 토큰을 무효화하고 임시 Protection Bypass Secret도 폐기했습니다. 배포를 되돌릴 때 이전 환경의 폐기된 토큰을 되살리지 마세요. [Upstash REST ACL](https://upstash.com/docs/redis/features/restapi#running-acl-commands-over-rest) · [Redis 저장소](../server/repositories/multiplayer.js)

## 일반 릴리스와 롤백

1. 승인한 커밋의 깨끗한 체크아웃에서 관련 검증 결과와 변경 범위를 확인합니다. Production 브랜치, 적용 Node 버전, 회원 전용 자격, 공식 Origin, 직접 URL 보호와 현재 배포 ID를 기록합니다. 문서 변경만 배포하려고 자동 빌드를 켤 필요는 없습니다.
2. 수동 스테이징이 필요하면 `vercel deploy --prod --skip-domain`으로 도메인을 연결하지 않고 준비합니다. 직접 URL에서는 보호와 `GET /api/service`를 확인합니다. `APP_ORIGIN`을 공식 주소로 고정한 경우 로그인 등 상태 변경 Smoke는 승인한 배포를 공식 도메인에 연결한 뒤 그 Origin에서 실행합니다. [스테이징과 승격](https://vercel.com/docs/deployments/promoting-a-deployment)
3. 승인된 배포 ID에 `vercel promote <deployment-id>`를 사용합니다. 서비스 모드, 로그인, 방 참가·정산, 관전, 지갑과 전적, cron 상태를 점검합니다. 운영 Smoke 거래는 원장에 남습니다. Git 자동 배포 재개는 운영 설정과 다음 Push의 배포 정책을 검토한 후 승인합니다. [Vercel 보호](https://vercel.com/docs/deployment-protection) · [Ignored Build Step](https://vercel.com/docs/project-configuration/project-settings#ignored-build-step)
4. 앱 문제는 회원 스키마 1과 현재 ACL을 처리할 수 있는 검증된 회원 배포로 복구합니다. 이전 2인 서비스로 전환하거나 Redis를 덮어쓰면 회원 모드 이후의 거래를 잃을 수 있습니다.

## Linux 방 만료 실행기

실제 설정은 `*/5 * * * *`입니다. Vercel Hobby Cron의 빈도 제약 때문에 HTTP Cron 대신 Linux에서 [Node 실행기](../scripts/expire-multiplayer.mjs)를 사용합니다. 실행기는 `PLAYING` 방을 검색하고 기한이 지난 행동을 CAS로 한 번 처리합니다. 방이 여러 번의 만료 처리를 필요로 하면 여러 주기에 걸쳐 정산될 수 있습니다. [Vercel Cron 한도](https://vercel.com/docs/schedules/cron-jobs/usage-and-pricing)

- `run-expire.sh`에 실제 Node 24 절대 경로와 `scripts/expire-multiplayer.mjs --write`를 사용합니다. 접근을 제한한 `.env.cron`에서 전용 ACL 자격을 읽고 `flock -n`으로 중복 실행을 피합니다. 변경 후 같은 사용자·환경으로 한 번 실행해 종료 코드와 `advanced`를 확인합니다. `advanced: 0`은 처리할 만료가 없을 때 정상입니다.
- 마지막 성공 시각, `TIMEOUT_RECOVERY_FAILED`, 락 스킵, 처리량·API 503·ACL 오류·지갑과 전적의 불일치를 확인합니다. 여러 주기 동안 성공 기록이 없으면 방 만료 지연을 조사합니다.
- 30일 5분 주기는 8,640회입니다. 유휴 상태에서 스캔 한 페이지라면 약 17,280 Commands입니다. 조회만 할 때 페이지당 2, 진행 방당 4 Commands가 들며 실제 정산, CAS 재시도와 웹 폴링은 추가됩니다. 해시가 커질수록 스캔 페이지도 늘 수 있습니다. Command·대역폭·저장량을 콘솔에서 함께 추적합니다. [Upstash 명령 집계](https://upstash.com/docs/redis/overall/billing#how-billing-works)

## 데이터 이전 기록

2026-12-20 `blackjack:dev`에서 기존 `PLAYER_ONE`·`PLAYER_TWO`를 회원 두 명에 연결했습니다. 동결 원본 287필드, 전체 전적 166개(활성 146개), 영수증 36개였으며 운영 `apply`·`verify`는 `COMPLETE` 및 `authentication=VERIFIED`를 반환했습니다. 운영자가 로그인·자산·멀티플레이를 확인했습니다. `backup.json`과 `blackjack:dev:room`은 보존했습니다.

**공급자 전체 백업, RDB Export, 운영 복원 리허설은 위험 수용으로 생략했습니다.** 보관한 응용 JSON은 당시 레거시 해시만 포함합니다. 신규 회원 해시와 전환 이후 거래를 포함한 DB 전체 복구는 입증되지 않았습니다. Free Tier에서 별도 복원 DB를 확보하기 어렵다면 RDB 복사본을 격리 로컬 Redis로 복원해 검증할 수 있습니다. ACL·공급자 설정 및 실제 서비스 복구는 별도 범위입니다. [Upstash 백업](https://upstash.com/docs/redis/features/backup) · [RDB 내보내기와 가져오기](https://upstash.com/docs/redis/howto/importexport)

## 장애 대응과 복구 검증

1. 운영 승인 후 일반 접속을 제한하고 cron을 멈춥니다. 관리 자격에서 `node scripts/multiplayer-maintenance.mjs status`로 상태를 확인합니다. 쓰기 동결이 필요할 때만 `node scripts/multiplayer-maintenance.mjs member-open frozen --write`를 실행한 뒤 상태를 재확인합니다. 베팅 정산뿐 아니라 일부 회원 GET도 적립·만료·업적을 기록할 수 있으므로 화면 접근 차단과 서버 Lua 동결을 함께 확인합니다. [유지보수 CLI](../scripts/multiplayer-maintenance.mjs)
2. 살아 있는 데이터와 영수증을 우선 보존합니다. 공급자 전체 백업과 RDB Export를 확보할 수 있으면 작업 시각, ID·크기·SHA-256을 기록합니다. 기존 `backup.json`·`mapping.json` 및 원본 해시는 보존합니다. 데이터 없이 곧바로 기존 DB에 Import 또는 Restore를 실행하면 데이터를 덮어쓸 수 있습니다.
3. 복원 검증은 운영 비밀이 없는 격리 환경에서 합니다. RDB 사본을 `redis-check-rdb`로 검사한 뒤 빈 작업 디렉터리에 `dump.rdb`로 놓고 호환 Redis를 루프백의 빈 포트에 띄웁니다. 예를 들어 `redis-server --bind 127.0.0.1 --port 6418 --dir <빈-복원-디렉터리> --dbfilename dump.rdb --appendonly no --save ""`를 사용합니다. 복원한 회원 해시·계정 인덱스·지갑·인벤토리·이력·영수증을 해당 백업 시점의 확인값과 비교하고, 레거시 해시는 같은 시점의 `backup.json` 필드 수와 [원본 다이제스트](../server/multiplayer/migration.js)를 대조합니다. TTL 키는 백업 이후 경과 시간을 고려합니다.
4. `member-open` 이후 복구는 이후 확정한 회원 거래와 영수증을 보존하는 전진 복구를 기준으로 합니다. 복구 상태와 롤백 가능 범위를 확인한 뒤 승인된 경우에 `node scripts/multiplayer-maintenance.mjs frozen member-open --write`로 재개합니다. 공식 Origin에서 점검한 뒤 접근과 cron을 복구합니다.

### 이전 CLI를 다시 조사해야 하는 경우

신규 운영에서 이 CLI를 반복 실행하는 절차는 없습니다. 이미 이전한 데이터를 조사하거나 격리 리허설을 할 때 [이전 CLI 소스](../scripts/migrate-multiplayer.mjs)를 확인합니다.

- 동결 시 `backup <backup.json>`이 레거시 응용 해시를 내보냅니다. `dry-run <backup.json> <mapping.json>`은 파일만 확인합니다. 매핑은 `PLAYER_ONE`·`PLAYER_TWO` 아래 서로 다른 UUID `id`, 정규화 후 고유한 `login`, 닉네임 `name`만 넣습니다. 실제 매핑과 백업은 저장소 외부에 둡니다.
- 승인된 신규 이전에만 `apply <backup.json> <mapping.json> --write`를 사용합니다. 암호는 서로 다른 두 비밀을 UUID 매핑과 분리해 `PLAYER_ONE`·`PLAYER_TWO`의 JSON으로 보호된 UTF-8 표준 입력에 연결합니다. 이후 `verify <backup.json> <mapping.json> --before-activation`으로 동결 원본과 초기 자산·계정 연결을 확인합니다.
- `LEGACY_TARGET_NOT_EMPTY`는 회원 해시가 이미 있고 `migration:legacy` 표식이 없을 때 발생합니다. 임의 삭제 대신 목적지, 표식, 원본과 매핑 다이제스트를 먼저 확인합니다. `verify`는 이전 당시 사용자 인증 레코드의 증명값을 비교하므로 정상적인 비밀번호 변경 이후에도 `LEGACY_AUTH_MISMATCH`가 날 수 있습니다. 운영 중 계정 상태는 최신 인증과 보존된 이전 기록을 각각 확인합니다.
