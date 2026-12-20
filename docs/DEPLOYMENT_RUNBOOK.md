# 회원 서비스 운영 전환 Runbook

모든 배포·접근 차단·자격 증명 변경·운영 Redis 명령은 승인된 작업 창에서 단계별로 실행합니다. 작업 기록에는 담당자, 릴리스 SHA, 배포 ID, 상태 전환 시각, 백업 ID와 다이제스트, 검증 결과만 남깁니다. [운영 조건](PRODUCTION_READINESS.md) · [격리 이전·복원 근거](DATA_MIGRATION_VERIFICATION.md)

운영 기준은 **Vercel Hobby·Basic Build Machine, Upstash Free Tier**, 공식 Origin은 `https://blackjack-red-alpha.vercel.app`입니다. Upstash 무료 계정은 DB 1개, 월 50만 Commands·10 GB 대역폭, 250 MB 저장 한도이므로 별도 Upstash 복원 DB 대신 [RDB 로컬 검증](#3-백업-복원-계정-이전)을 사용합니다. [Upstash 요금과 한도](https://upstash.com/docs/redis/overall/billing)

## 1. 릴리스와 권한을 준비

- 코드 기준은 로컬 `feat/multi`의 `a58c1aecf5aa3ca511048da48c2428bd2f6ce8fc`, 분기 기준은 `16c4967`입니다. 이 커밋에 회원·legacy 공용 코드(`api/`, `server/`, `shared/`, `src/`), 운영 CLI 3개, 테스트·fixture, `package.json`·잠금 파일·Vite/Vercel 설정, `.env.example`과 운영 문서가 들어 있습니다. 검증용 화면은 문서 증거로 포함합니다. 승인 시 현재 문서 두 개만 후속 커밋으로 기록할 수 있습니다. `git diff --name-only a58c1ae HEAD`에서 코드·설정 차이가 생기면 해당 검증을 다시 합니다.
- 실제 `.env*`(`.env.example` 제외), `.vercel/`, 로컬 의존성·빌드 출력·테스트 결과, 운영 백업·RDB·실제 매핑·비밀·로그는 릴리스 목록에서 제외합니다. 운영 파일은 저장소 밖 접근이 제한된 암호화 경로에 둡니다. 승인 후 검증한 SHA의 깨끗한 체크아웃에서 배포합니다.
- 운영자가 준비할 정보는 Vercel 프로젝트·Production 브랜치·현재 및 과거 배포 URL과 별칭, 보호 관리 권한, Upstash 운영 DB ID·REST endpoint·`REDIS_KEY_PREFIX`·ACL/백업 관리 권한, 두 기존 사용자 연락 수단과 항상 켜진 Linux 실행기입니다. 관리 자격과 앱 자격은 별도 보관합니다.
- Preview를 쓰는 경우 테스트 전용 Redis만 연결하며 무료 DB 여유가 없으면 로컬 검증을 사용합니다. 운영 전환은 **동일한 SHA**를 각각 다른 서버 환경값으로 Production에 스테이징합니다. 순서는 legacy `drain` → 신규 회원 `open`입니다. 승인 전 자동 Production 배포·도메인 전환을 차단하고 연결된 CI·Deploy Hook도 확인합니다. [Vercel Git 설정](https://vercel.com/docs/project-configuration/git-configuration) · [스테이징 배포](https://vercel.com/docs/deployments/promoting-a-deployment)
- 런타임은 검증한 **Node.js 24.x**를 사용합니다. `package.json`의 `engines.node: "24.x"`가 Vercel 프로젝트의 현재 26.x 설정보다 우선하므로 대시보드를 따로 바꿀 필요는 없습니다. 새 legacy·회원 배포 로그에 24.x가 적용되었는지 확인합니다. 기존 배포에는 소급되지 않습니다. Basic Build Machine, Vite, `npm run build`, `dist`를 유지합니다. [Vercel Node.js 버전 우선순위](https://vercel.com/docs/functions/runtimes/node-js/node-js-versions)

| 변수 | legacy 호환 | 신규 회원 | 운영 실행기·관리 CLI |
|---|---|---|---|
| `BLACKJACK_MODE` | `legacy` | `multiplayer` | 실행기 `multiplayer` |
| `BLACKJACK_MAINTENANCE` | 드레인 시 `drain`, 복귀 시 `open` | `open`. 사전 접근은 Vercel 보호와 Redis 스위치로 차단 | 실행기 `open`. 실제 동결은 Redis에서 확인 |
| `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` | 운영 원본과 새 legacy 전용 REST 자격 | 같은 DB의 별도 회원 REST 자격 | 같은 DB, 실행기 전용 및 운영자 전용 REST 자격 분리 |
| `REDIS_KEY_PREFIX` | 실제 운영 접두어 명시 | legacy와 같은 접두어 | CLI와 실행기에 같은 값 명시. 기본 접두어 사용 이력이 있으면 실제 `blackjack:<환경>` 값부터 확인 |
| `SESSION_SECRET` | legacy 세션 서명용 32바이트 이상. 기존 세션을 유지할 키를 확정 | 환경별 새 무작위 비밀 32바이트 이상. 회원 관전 쿠키 서명용 | 필요 없음 |
| `APP_ORIGIN` | 실제 브라우저가 접속하는 공식 HTTPS Origin | 같은 공식 HTTPS Origin. 성공 Smoke는 이 주소에서 실행 | 필요 없음 |
| `INITIAL_CHIPS` | 기존 설정 유지 | 초기 가입값. 기본 1000. 이전 재화는 원본 값 사용 | 필요 없음 |
| `ROOM_PASSWORD`, `PLAYER_ONE_NAME`, `PLAYER_TWO_NAME` | 기존 호환 빌드에만 보관. 표시명은 선택 | Production, 회원 Preview 및 회원 재배포 환경에서 제거 | 필요 없음 |

실제 비밀은 Vercel 서버 환경변수와 비밀 관리 도구에 직접 등록합니다. `VITE_` 접두어, CLI 인자, 파일 출력과 셸 기록에 넣지 않습니다. Vercel 환경값은 새 배포에 적용됩니다. 환경을 정한 뒤 스테이징하고 배포 ID를 기록합니다. 스테이징은 기존 도메인을 옮기지 않습니다. `APP_ORIGIN`을 공식 주소로 고정했으므로 직접 URL에서는 접근 보호와 `GET /api/service`만 확인하고 로그인·쓰기 Smoke는 공식 주소에서 합니다. [Vercel 환경변수](https://vercel.com/docs/environment-variables/managing-environment-variables) · [배포 명령](https://vercel.com/docs/cli/deploy)

## 2. 구 배포와 자격 증명을 차단하고 동결

1. 승인 후 Vercel 프로젝트의 **Settings → Deployment Protection → Vercel Authentication → All Deployments**를 적용합니다. Hobby에서도 무료이며 Password Protection은 필요 없습니다. 운영자와 기존 두 사용자가 공식 Origin에 접속할 방법을 미리 확인합니다. Hobby의 외부 사용자 승인 한도는 계정당 1명입니다. 필요하면 현재 검증할 배포에 한해 비공개 Shareable Link를 사용합니다. 링크도 Hobby 계정당 총 1개이므로 legacy 단계가 끝난 후 폐기하고 새 회원 배포에 다시 발급합니다. 공식 Origin에서 실제로 동작하는지 확인하고 이 단계가 끝나면 링크를 폐기합니다. 기존 예외·자동화 우회·별칭·예약 작업도 점검합니다. 비로그인 브라우저에서 공식·직접·과거 Preview URL의 `/api/service` 또는 `/api/auth/profiles`가 보호되는지 확인합니다. 메뉴가 없거나 필요한 접근을 구성할 수 없으면 전환을 보류합니다. [Vercel 배포 보호](https://vercel.com/docs/deployment-protection) · [인증과 외부 사용자](https://vercel.com/docs/deployment-protection/methods-to-protect-deployments/vercel-authentication) · [공유 링크](https://vercel.com/docs/deployment-protection/methods-to-bypass-deployment-protection/sharable-links)
2. Upstash DB의 **ACL**에서 `default`를 끄기 전에 별도 관리자 REST 접근을 확보합니다. 권한 있는 관리 경로에서 `ACL GENTOKEN <이름>`의 반환값을 비밀 저장소로 받아 그 이름의 `ACL SETUSER`에 `on`과 `>토큰`, 검증한 키 패턴·명령을 적용합니다. 같은 토큰을 해당 역할의 REST 자격으로 사용합니다. 값은 기록하지 않습니다.

   | ACL 역할 | 키와 권한 |
   |---|---|
   | 관리자 | ACL 관리와 장애 복구. Vercel·cron 밖에 보관 |
   | legacy 호환 | `<prefix>:room`, `<prefix>:limit:*`, 유지보수 키 읽기 |
   | 회원 API | `<prefix>:multiplayer:v1`, `<prefix>:multiplayer:v1:limit:*`, 유지보수 키 읽기 |
   | cron | 회원 해시 조회·만료 정산, 유지보수 키 읽기 |
   | 이전 CLI | 동결 상태에서 원본 해시 읽기·회원 해시 이전·유지보수 상태 전환 |

   각 역할은 `EVAL`과 해당 Lua 내부 명령을 허용해야 합니다. 호환·회원 CAS는 `HMGET`·`HGET`·`HSET`, cron에는 `HSCAN`도 필요합니다. 앱 자격에는 ACL 관리와 유지보수 키 쓰기를 부여하지 않습니다. 구 토큰으로 접속하는 배포·TCP 소비자 목록을 확인합니다. 새 관리자와 제한된 역할의 Upstash REST 권한을 확인하고, 구 배포가 보호된 상태에서 콘솔 **ACL → default Off**를 적용합니다. 이때 기존 Standard와 Read Only REST 토큰이 함께 거부되어야 합니다. 기본 사용자 없이는 백업·내보내기를 진행할 수 없거나 다른 소비자가 기본 사용자를 필요로 하면, 승인하에 기본 자격을 먼저 재발급하고 새 값은 가능한 한 운영자 전용으로 보관합니다. 예전 토큰은 같은 읽기 요청에서 인증이 거부되는지 확인합니다. 열린 TCP 연결은 별도로 종료합니다. 관리자 접근·백업 메뉴 또는 새 역할의 검증에 실패하면 동결로 넘어가지 않습니다. [Upstash REST ACL](https://upstash.com/docs/redis/features/restapi#running-acl-commands-over-rest) · [Upstash 자격 재발급](https://upstash.com/docs/devops/developer-api/redis/reset_password)
3. Vercel Production 변수에 legacy `drain`과 새 자격을 설정하고 스테이징합니다. 보호된 상태에서 아래 배포를 승격해 기존 두 사용자와 공식 Origin에서 신규 시작·다음 라운드 거부를 확인합니다. 기존 오래된 배포로 즉시 롤백하면 폐기된 토큰을 사용하게 되므로 복귀도 검증된 호환 커밋의 새 배포를 사용합니다. [스테이징과 승격](https://vercel.com/docs/deployments/promoting-a-deployment)

```powershell
vercel deploy --prod --skip-domain
```

Vercel에서 스테이징 배포의 SHA와 보호를 확인하고 검증한 배포 ID를 입력합니다.

```powershell
$legacyDeploymentId = Read-Host "검증한 legacy 배포 ID"
if (-not $legacyDeploymentId) { throw "배포 ID 확인 필요" }
vercel promote $legacyDeploymentId
if ($LASTEXITCODE -ne 0) { throw "legacy 승격 확인 필요" }
node scripts/multiplayer-maintenance.mjs status
```

4. 각 명령 종료 코드와 현재 상태를 확인합니다. 초기 상태가 `open`이면 `node scripts/multiplayer-maintenance.mjs open legacy-open --write`를 한 번 실행합니다. 진행 게임은 기존 규칙으로 정산 후 종료하거나 기존 종료 기능으로 환급합니다. 두 지갑과 활성 게임 없음, 금지된 시작 요청과 구 자격 차단을 확인한 뒤 동결합니다. 모든 호환 코드의 쓰기는 Redis 명령 안에서 동결 상태를 다시 검사합니다. 적립·자동 정산이 포함된 GET과 시도 제한도 동결 후에는 기록하지 못합니다. legacy의 `drain` 빌드 위에서 Redis의 완전 동결을 적용할 수 있습니다.

```powershell
node scripts/multiplayer-maintenance.mjs legacy-open frozen --write
node scripts/multiplayer-maintenance.mjs status
```

## 3. 백업, 복원, 계정 이전

5. 동결 이후 Upstash 운영 DB의 **Backups → Backup & Export**에서 **Backup**으로 공급자 백업을 만들고, **Export**로 RDB를 생성해 완료 후 내려받습니다. 백업·내보내기 ID·시각·크기, RDB와 응용 JSON의 SHA-256, CLI 필드 다이제스트를 별도 기록합니다. 두 작업이 끝날 때까지 `frozen`을 유지합니다. 메뉴가 보여도 실제 완료·다운로드가 확인되기 전에는 이전하지 않습니다. [Upstash 백업](https://upstash.com/docs/redis/features/backup) · [RDB 내보내기](https://upstash.com/docs/redis/howto/importexport#exporting-data)

```powershell
$privateDirectory = Read-Host "저장소 밖 암호화 디렉터리의 절대 경로"
if (-not (Test-Path -LiteralPath $privateDirectory -PathType Container)) {
    throw "보호된 백업 경로 확인 필요"
}
$privateDirectory = (Resolve-Path -LiteralPath $privateDirectory).ProviderPath
$repoPath = (Get-Location).ProviderPath.TrimEnd([IO.Path]::DirectorySeparatorChar)
if ($privateDirectory -eq $repoPath -or $privateDirectory.StartsWith($repoPath + [IO.Path]::DirectorySeparatorChar, [StringComparison]::OrdinalIgnoreCase)) {
    throw "백업 디렉터리는 현재 저장소 밖에 있어야 합니다"
}
$backupPath = Join-Path $privateDirectory "backup.json"
$mappingPath = Join-Path $privateDirectory "mapping.json"
node scripts/migrate-multiplayer.mjs backup $backupPath
if ($LASTEXITCODE -ne 0) { throw "백업 중단" }
Get-FileHash -Algorithm SHA256 -LiteralPath $backupPath
```

6. **별도 Upstash DB의 복원 검증은 격리 로컬 Redis의 RDB 로드와 데이터 대조로 대체합니다.** RDB 원본은 보존하고 복사본만 씁니다. 호환 버전의 Redis가 없는 경우 준비하거나 로드 오류 원인을 먼저 해결합니다. 운영 네트워크·자격을 연결하지 않은 Linux/VM에서 빈 작업 디렉터리를 만들고 비어 있는 포트를 확인합니다. 아래는 `rdb_file`과 생성한 빈 `restore_dir`을 저장소 밖의 보호 경로로 지정한 예입니다. [Redis RDB 지속성과 로딩](https://redis.io/docs/latest/operate/oss_and_stack/management/persistence/)

```sh
umask 077
sha256sum "$rdb_file"
redis-check-rdb "$rdb_file"
cp -- "$rdb_file" "$restore_dir/dump.rdb"
redis-server --bind 127.0.0.1 --protected-mode yes --port 6418 \
  --dir "$restore_dir" --dbfilename dump.rdb --appendonly no --save ""
```

별도 셸의 저장소 루트에서 운영과 동일한 **접두어 문자열만** `REDIS_KEY_PREFIX`에 설정하고 로컬에 복사한 원본 JSON 경로를 `backup_json`으로 지정합니다. 다음 명령은 루프백만 읽고 원본과 복원본의 전체 응용 해시를 기존 다이제스트 함수로 비교합니다.

```sh
node --input-type=module - "$REDIS_KEY_PREFIX" "$backup_json" <<'JS'
import { readFileSync } from "node:fs";
import { extractLegacy } from "./server/multiplayer/migration.js";
import { localRedisClient } from "./tests/fixtures/localRedis.js";

const [prefix, file] = process.argv.slice(2);
const expected = JSON.parse(readFileSync(file, "utf8"));
const redis = localRedisClient(6418);
const gate = await redis.eval('return redis.call("GET", KEYS[1])', [`${prefix}:maintenance`], []);
const restored = await extractLegacy(redis, prefix);
const count = Object.keys(restored.fields).length;
if (gate !== "frozen" || count !== Object.keys(expected.fields).length || restored.digest !== expected.digest) {
    throw new Error("RDB_RESTORE_MISMATCH");
}
console.log(JSON.stringify({ gate, fields: count, digest: restored.digest }));
JS
```

두 플레이어의 잔액·전적·영구 거래와 업적을 포함하는 응용 해시가 일치하는지 확인합니다. TTL이 만료되는 시도 제한 키는 복원 시각에 따라 다를 수 있습니다. RDB Export는 관리형 ACL·서비스 설정과 Redis Functions까지 복원하는 시험이 아닙니다. 공급자 백업과 ACL 역할 설정 기록을 별도 보존합니다. CLI 실제 쓰기는 검증한 **운영 원본의 DB·접두어**를 사용하며 백업의 REST origin을 검사합니다. 기존 Free DB에 Backup Restore나 RDB Import를 실행하면 대상 데이터를 지우므로 로컬 검증 경로에서 실행하지 않습니다. [Upstash 내보내기 범위와 가져오기 동작](https://upstash.com/docs/redis/howto/importexport)
7. 신원을 확인한 두 사람을 저장된 `PLAYER_ONE`, `PLAYER_TWO` 슬롯에 각각 연결합니다. 실제 `mapping.json`은 두 키 아래 `id`, `login`, `name`만 둡니다. `id`는 PowerShell에서 `[Guid]::NewGuid().ToString()`으로 각각 생성한 UUID를 사용합니다. `login`은 영문·숫자·밑줄 4~24자로 소문자 정규화 후에도 달라야 합니다. `name`은 2~16자로 기존 닉네임 또는 합의한 표기를 씁니다. 예전 공용 비밀번호나 표시명만으로 소유권을 결정하지 않습니다. Dry Run의 `authentication=PLANNED`, 계정 2개, 필드·영수증 수, 다이제스트를 대조하고 활성 게임이나 미지원 필드가 있으면 중단합니다.

```json
{
    "PLAYER_ONE": { "id": "<첫 번째 UUID>", "login": "<첫 번째 아이디>", "name": "<첫 번째 닉네임>" },
    "PLAYER_TWO": { "id": "<두 번째 UUID>", "login": "<두 번째 아이디>", "name": "<두 번째 닉네임>" }
}
```

매핑 파일을 보호 경로에 준비한 뒤 `node scripts/migrate-multiplayer.mjs dry-run $backupPath $mappingPath`로 실제 입력을 검증합니다.

8. 두 비밀번호는 서로 달라야 하며 각각 12자 이상, UTF-8 128바이트 이하입니다. 각 사용자는 자기 비밀번호만 신원을 확인한 별도 비공개 채널로 전달받습니다. CLI는 두 고정 키의 JSON을 UTF-8 표준 입력으로 받습니다. 1Password나 다른 비밀 관리 CLI를 쓰면 두 고정 키의 JSON을 표준 출력으로 연결합니다. 아래 승인된 보호 셸 예시는 네이티브 파이프가 UTF-8 바이트를 유지하는 PowerShell 7.4 이상입니다. [1Password CLI read](https://developer.1password.com/docs/cli/reference/commands/read/) · [PowerShell 파이프라인](https://learn.microsoft.com/en-us/powershell/module/microsoft.powershell.core/about/about_pipelines#using-native-commands-in-the-pipeline)

```powershell
op read "op://BLACKJACK/migration/passwords-json" | node scripts/migrate-multiplayer.mjs apply $backupPath $mappingPath --write
if ($LASTEXITCODE -ne 0) { throw "이전 중단" }
```

1Password 또는 다른 비밀 관리 CLI가 없으면 같은 명령에 마스킹 입력을 연결합니다. 호스트에서 스크립트 추적·화면 기록을 끄고 사용 후 셸을 닫습니다. 평문은 자식 프로세스의 표준 입력을 만들 때 메모리에만 존재합니다. [PowerShell 마스킹 입력](https://learn.microsoft.com/en-us/powershell/module/microsoft.powershell.utility/read-host) · [파이프 인코딩](https://learn.microsoft.com/en-us/powershell/module/microsoft.powershell.core/about/about_preference_variables?view=powershell-5.1)

```powershell
$OutputEncoding = [Text.UTF8Encoding]::new($false)
$first = Read-Host "PLAYER_ONE 비밀번호" -AsSecureString
$second = Read-Host "PLAYER_TWO 비밀번호" -AsSecureString
try {
    ConvertTo-Json -Compress -InputObject @{
        PLAYER_ONE = [PSCredential]::new("PLAYER_ONE", $first).GetNetworkCredential().Password
        PLAYER_TWO = [PSCredential]::new("PLAYER_TWO", $second).GetNetworkCredential().Password
    } | node scripts/migrate-multiplayer.mjs apply $backupPath $mappingPath --write
    if ($LASTEXITCODE -ne 0) { throw "이전 중단" }
} finally {
    $first.Dispose()
    $second.Dispose()
}
```

9. 실제 `apply --write`는 별도 승인 후 위의 **한 경로**로 실행합니다. 목적지에 다른 데이터가 있거나 동결 원본·매핑이 다르면 중단합니다. 응답이 유실되면 같은 환경과 백업·매핑으로 재실행합니다. `COMPLETE`, `authentication=VERIFIED`와 두 사람의 지갑·보관함·업적·통계·전적 인덱스를 확인한 뒤 회원 쓰기를 엽니다.

```powershell
node scripts/migrate-multiplayer.mjs verify $backupPath $mappingPath --before-activation
if ($LASTEXITCODE -ne 0) { throw "활성화 금지" }
```

## 4. 보호된 Smoke와 개방

10. Vercel의 Production 변수를 신규 회원 표대로 바꾸고 `vercel deploy --prod --skip-domain`으로 같은 SHA를 스테이징합니다. 직접 URL 접근 보호와 서비스 모드를 확인합니다. **All Deployments를 유지한 채** 확인한 회원 배포 ID를 `vercel promote`의 인자로 지정해 공식 도메인을 연결합니다. 이때 Redis가 `frozen`이어야 합니다. 공개 Origin과 보호·구 자격 차단 상태가 확인되면 회원 쓰기만 엽니다.

```powershell
node scripts/multiplayer-maintenance.mjs frozen member-open --write
node scripts/multiplayer-maintenance.mjs status
```

11. 기존 두 회원이 공식 주소에서 각자 로그인해 지갑·장착·이전 전적·수령을 대조합니다. 정각이 지나 적립이 생기면 시각과 변화량을 적습니다. 승인된 Smoke 계정으로 회원가입·방 참가·정산·관전·업적을 확인하고 구 공용 인증 API가 회원 권한을 주지 않는지 확인합니다. Smoke 거래는 운영 원장에 남습니다. 이후 `node scripts/migrate-multiplayer.mjs verify $backupPath $mappingPath`로 보관 원본과 인증 연결을 재검증합니다. 이 단계에서 지갑은 정상 거래로 바뀔 수 있습니다.
12. 아래 cron 실행기의 첫 정상 종료와 Upstash 사용량을 확인한 뒤 공식 주소를 공개합니다. Vercel은 **Standard Protection**으로 바꿔 Production 도메인만 열고 공식 `blackjack-red-alpha.vercel.app`이 올바른 회원 배포로 연결되는지와 과거 고유 URL이 보호되는지 비로그인 브라우저에서 확인합니다. 보호가 풀리는 과거 별칭은 먼저 제거하거나 호스트별로 차단합니다. 임시 공유 링크를 폐기하고 구 토큰은 폐기 상태로 유지합니다. [Vercel 보호 범위](https://vercel.com/docs/deployment-protection)

### 방 만료 실행기

현재 코드는 Node CLI입니다. URL을 호출하고 하루 1회로 제한되는 Hobby Vercel Cron 대신, 이미 확보한 상시 Linux 서버의 cron에서 실행합니다. 릴리스 SHA를 고정하고 Node 24.x와 `npm ci --omit=dev`로 의존성을 설치합니다. 전용 비로그인 사용자 `blackjack`, 실제 Node 절대 경로, 쓰기 가능한 전용 `/var/lib/blackjack`을 준비합니다. `/etc/blackjack/expiry.env`는 관리자 소유이며 관리자와 실행 전용 계정만 읽게 합니다. 여기에 표의 실행기 값과 cron 전용 토큰을 셸 대입 형식으로 넣습니다. 토큰이 있는 파일은 작업 디렉터리 밖에 둡니다. [Vercel Cron 제한](https://vercel.com/docs/schedules/cron-jobs/usage-and-pricing)

```sh
#!/bin/sh
# /opt/blackjack/run-expiry.sh
set -eu
umask 077
set -a
. /etc/blackjack/expiry.env
set +a
cd /opt/blackjack/release
exec /usr/bin/node scripts/expire-multiplayer.mjs --write
```

```cron
# sudo crontab -u blackjack -e
* * * * * /usr/bin/flock -n /var/lib/blackjack/expiry.lock /usr/bin/timeout -k 10s 120s /bin/sh /opt/blackjack/run-expiry.sh >> /var/lib/blackjack/expiry.log 2>&1
```

회원 쓰기가 열린 뒤 같은 사용자·잠금·환경으로 한 번 수동 실행하고 종료 코드와 `advanced`를 확인한 다음 등록합니다. `flock -n`은 이전 실행이 끝나지 않으면 다음 실행을 건너뜁니다. cron 로그를 회전하고 실행 누락, 실패, Redis 명령·대역폭·저장량을 관측합니다. 동결·복구 중에는 cron을 중지합니다. [crontab 형식](https://man7.org/linux/man-pages/man5/crontab.5.html) · [flock 중복 방지](https://man7.org/linux/man-pages/man1/flock.1.html)

### 실행기 월간 Redis Commands 추정

Upstash는 외부 `EVAL`과 내부 `redis.call`을 각각 셉니다. 한 번 실행할 때 `HSCAN` 페이지당 **2 Commands**, 진행 중인 방의 room·game 읽기에 방당 **4 Commands**가 듭니다. 만료된 행동을 실제 처리하면 지갑 조회와 CAS가 추가됩니다. 정산·종료 없는 만료 갱신은 게임 참가자가 `N`명일 때 방당 기본 조회 외 **`N + 13` Commands**가 추가됩니다. 최종 정산·게임 종료, 동시 수정 재시도에는 더 듭니다. 스캔은 회원·거래·기록이 들어 있는 같은 해시에서 이루어져 진행 방이 없어도 이력이 쌓이면 여러 페이지를 읽을 수 있습니다. [Upstash 명령 집계](https://upstash.com/docs/redis/overall/billing#how-billing-works) · [실행기 소스](../scripts/expire-multiplayer.mjs)

30일간 매분 43,200회 실행할 때의 **실행기 단독** 추정입니다. 아래는 실제 만료 처리·재시도·웹 트래픽을 제외하고 스캔이 한 페이지인 경우입니다.

| 매 실행에 조회하는 진행 방 | 월 Commands | 50만 대비 |
|---|---:|---:|
| 0개 | 86,400 | 17.3% |
| 1개 | 259,200 | 51.8% |
| 2개 | 432,000 | 86.4% |
| 3개 | 604,800 | 121.0% |

31일이면 유휴 1페이지도 89,280 Commands입니다. 월간 예측은 `실행 횟수 × (2 × 평균 스캔 페이지 + 4 × 평균 조회 방) + 만료 처리 Commands`로 계산합니다. 웹 API와 같은 한도를 쓰므로 최소 Smoke 이후 사용량을 확인해 남은 월 예산을 추정합니다. 매분 주기로 예산이 부족하면 개방 전에 담당자가 5분 주기(`*/5`)와 만료 지연을 승인해야 합니다. 5분 주기의 30일 유휴 1페이지는 17,280 Commands입니다. 한 번의 실행은 방마다 만료 행동 하나만 처리하므로 주기를 늘리면 전원 이탈 방의 정산이 여러 주기에 걸릴 수 있습니다. 무료 한도 안에서 양쪽 조건을 충족하지 못하면 개방을 보류합니다.

## 중단과 복구

- 드레인·동결 실패 시 다음 단계로 진행하지 않습니다. 공식 URL 보호를 유지하고 활성 게임과 확정 베팅을 검증된 legacy 호환 배포에서 정리합니다.
- 회원 쓰기를 열기 전에는 운영자 승인 후 `node scripts/multiplayer-maintenance.mjs frozen legacy-open --write`로 원본을 열고, 같은 SHA에 legacy `open`과 새 호환 자격을 적용해 보호 상태에서 재배포·승격합니다. 두 지갑과 대기실을 확인한 뒤 접근을 복구합니다. 원본이 바뀌면 기존 백업과 이전 상태를 보존하고 재시도 계획을 새로 승인합니다.
- `member-open` 이후에는 기존 회원 로그인과 Smoke도 쓰기를 할 수 있습니다. 일반 접속·cron을 닫고 `node scripts/multiplayer-maintenance.mjs member-open frozen --write`로 재동결합니다. 두 스키마와 백업·영수증을 보존하고 현재 회원 거래를 기준으로 전진 복구합니다. 기존 운영 DB에 백업을 덮어쓰지 않습니다.

## 운영 공개 후 인계

2026-12-20 운영자 보고 기준 `a58c1ae`를 배포·승격했고 기존 두 회원 이전과 로그인·자산·멀티플레이를 검증했습니다. `member-open`, Standard Protection, Vercel Hobby·Upstash Free Tier를 유지합니다. `default` 재발급으로 구 자격을 무효화했고 임시 legacy·migration ACL을 비활성화했으며 Protection Bypass Secret을 폐기했습니다. [실제 이전 결과](DATA_MIGRATION_VERIFICATION.md)

운영 cron은 Linux `/home/returns/workspace/blackjack`에서 Node 24.23.0, `run-expire.sh`, `.env.cron`, `flock`을 사용해 5분마다 실행합니다. 운영자가 수동·자동 실행을 확인했습니다. 환경 파일은 전용 계정에만 읽기를 허용하고 Git에서 제외합니다.

### Git 반영과 자동 배포

원격 기본 브랜치는 `master`입니다. 로컬 `feat/multi`는 `a58c1ae`, 원격 `master`는 `16c4967`입니다. Vercel Production Branch가 `master`인지는 대시보드에서 별도로 확인합니다. 승인 후 문서만 명시적으로 스테이징해 후속 커밋을 만들고 기존 `.gitignore` 변경은 별도로 검토합니다. 환경 파일·백업·매핑은 제외합니다.

자동 배포 차단을 유지하고 깨끗한 작업 트리에서 다음 명령을 순서대로 실행합니다. 각 명령이 실패하면 중단합니다. 원격이 분기했거나 브랜치 보호가 적용된 경우에는 강제 Push 없이 검토한 PR 경로를 사용합니다. [Vercel Git 배포](https://vercel.com/docs/git)

```powershell
git fetch origin master
git switch master
git merge --ff-only origin/master
git merge --ff-only feat/multi
git diff --name-status a58c1ae HEAD
# 승인한 문서 외 변경이 없는 것을 확인한 뒤
git push origin master
```

원격 SHA, Vercel Production Branch·회원 환경변수·회원 전용 REST 자격·공개 도메인과 현재 서비스·cron 상태를 확인합니다. 다음 Push의 자동 배포까지 승인된 뒤 Ignored Build Step을 `Only build production` 또는 합의한 정책으로 바꿉니다. 설정 복구는 그 자체로 현재 운영 배포를 검증하는 단계가 아니며, 새 배포가 필요하면 별도 승인합니다. [Vercel 빌드 정책](https://vercel.com/docs/project-configuration/project-settings#ignored-build-step)

### Legacy 임시 worktree

`C:/junsu/blackjack-legacy-release`는 `a58c1ae`에 분리돼 있고 점검 시 `.gitignore` 수정, 무시된 `.env.local`, `.vercel/`이 있었습니다. 해당 경로의 IDE·프로세스를 닫고 `git -C C:/junsu/blackjack-legacy-release status --short --ignored`로 다시 확인합니다. 필요한 변경을 보존하고 자격·링크 파일은 보호된 위치로 옮기거나 승인 후 정리합니다. 작업 트리가 깨끗해지면 주 저장소에서 `git worktree remove C:/junsu/blackjack-legacy-release`를 실행합니다. [Git worktree 제거](https://git-scm.com/docs/git-worktree#Documentation/git-worktree.txt-remove)

### 남은 위험과 관측

- 공급자 전체 백업·RDB·운영 복원 리허설은 운영자 위험 수용으로 생략했습니다. `backup.json`과 Legacy 원본을 보존하지만 DB 전체 장애 및 공개 이후 신규 거래의 복구 범위는 입증하지 못했습니다.
- Upstash 월 50만 Commands·10 GB 대역폭·250 MB 저장량의 누적과 예상 소진일을 확인합니다. 5분 cron의 유휴 1페이지는 30일 17,280 Commands이고 웹 폴링·추가 스캔·정산은 별도입니다. [Upstash 명령 집계](https://upstash.com/docs/redis/overall/billing#how-billing-works)
- cron의 마지막 성공 시각·종료 코드·`advanced`·잠금 스킵을 확인합니다. 접속자가 없는 방의 정산은 5분 주기에 따라 지연될 수 있습니다.
- Vercel 인증 오류·503, Redis ACL 오류·CAS 충돌·지연, 정산 후 지갑과 전적의 불일치, 구 URL 보호 및 구 자격 무효 상태를 확인합니다.
