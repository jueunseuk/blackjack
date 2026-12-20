# 로컬 개발과 테스트

## 실행

Node.js 24.x에서 설치하고 저장소 루트에서 실행합니다. 프런트엔드와 API가 같은 Vite 프로세스의 `http://127.0.0.1:5180`을 사용합니다. 포트를 다른 프로세스가 사용하면 Vite가 시작 오류를 냅니다. [package.json](../package.json) · [Vite 설정](../vite.config.js)

```powershell
npm.cmd ci
if (!(Test-Path -LiteralPath .env.local)) { Copy-Item .env.example .env.local }
# .env.local을 아래 표대로 채운 뒤 실행합니다.
npm.cmd run dev
```

macOS·Linux에서는 `npm`을 사용합니다. 가입 뒤 브라우저 프로필을 분리해 두 계정으로 방을 만들고 참가합니다. 두 번째 탭에서 같은 계정으로 다시 로그인하면 이전 세션을 교체합니다.

## 개발 환경변수와 Redis 권한

| 변수 | 개발 값 |
|---|---|
| `BLACKJACK_MODE`, `BLACKJACK_MAINTENANCE` | `multiplayer`, `open` |
| `REDIS_KEY_PREFIX` | **`blackjack:local`**. 예시 파일의 `blackjack:dev`를 복사한 뒤 바꿉니다. 운영은 `blackjack:dev`입니다. |
| `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` | 개발용 REST 주소와 `blackjack-local` ACL 자격. 같은 Upstash DB를 쓸 때도 이 ACL과 키 범위를 개발 전용으로 제한합니다. |
| `APP_ORIGIN` | `http://127.0.0.1:5180`. 브라우저의 스킴·호스트·포트와 일치해야 합니다. |
| `SESSION_SECRET` | 개발 전용 무작위 값(32바이트 이상). 회원 관전 서명에 사용합니다. |
| `INITIAL_CHIPS` | 기본 1000. 가입에서 허용하는 정수 범위는 100~1,000,000,000입니다. |

`blackjack-local` 역할은 `blackjack:local:multiplayer:v1`, `blackjack:local:multiplayer:v1:limit:*`, `blackjack:local:maintenance`에만 접근합니다. 회원 API용 명령은 `EVAL GET HMGET HGET HSET INCR EXPIRE`이며 각각 Lua 안에서도 허용해야 합니다. 유지보수 키는 읽기만 하며 값이 없으면 `open`으로 해석합니다. 개발에는 관리·마이그레이션·운영 역할을 사용하지 않습니다. REST SDK는 `REDIS_URL`의 TCP 주소를 사용하지 않습니다. 운영 DB와 완전히 분리하려면 격리 테스트 서버나 별도 REST 호환 개발 저장소를 사용합니다. [Redis 저장소](../server/repositories/multiplayer.js) · [Upstash REST ACL](https://upstash.com/docs/redis/features/restapi#running-acl-commands-over-rest)

실제 값은 Git에서 제외된 `.env.local`에만 둡니다. Vite 시작 시 모드별 파일이 일반 파일보다 우선하며 셸 환경변수는 두 파일 모두보다 우선합니다. 접두어·토큰·주소를 상속받은 터미널은 해당 환경변수를 지운 뒤 Vite를 다시 시작합니다. 비밀에는 `VITE_` 접두어를 붙이지 마세요. [Vite 환경 변수](https://vite.dev/guide/env-and-mode#env-files)

```powershell
Remove-Item Env:REDIS_KEY_PREFIX -ErrorAction SilentlyContinue
Remove-Item Env:UPSTASH_REDIS_REST_URL, Env:UPSTASH_REDIS_REST_TOKEN -ErrorAction SilentlyContinue
npm.cmd run dev
```

`GET /api/service`의 `multiplayer: true`는 앱 모드만 확인합니다. 개발용으로 설정된 저장소에서 회원가입과 재로그인까지 확인합니다. `403 ORIGIN`이면 주소와 `APP_ORIGIN`을 비교합니다. `503 CONFIG`면 환경값과 초기 칩을, `503 SERVICE_UNAVAILABLE`이면 현재 프로세스가 읽은 접두어·REST 연결·ACL을 확인합니다. 토큰이나 실제 비밀번호를 로그에 출력하지 않습니다.

## 격리 검증

- `npm run lint`, `npm run build`, `npm run test`가 기본 검증입니다. 게임 계산과 카탈로그는 단위 테스트, 회원 권한·동시성·정산·이전은 통합 테스트를 사용합니다. 단일 영역은 `npm run test -- tests/integration/multiplayerAccounts.test.js`처럼 선택합니다.
- 실제 Lua 통합 검증은 개발자 PC 루프백의 일회용 Redis를 사용합니다. `BLACKJACK_TEST_REDIS_PORT`에 그 포트를 지정하면 테스트가 임시 키 접두어를 생성합니다. 운영 자격이나 운영 스냅샷을 테스트 설정에 넣지 않습니다. [로컬 Redis fixture](../tests/fixtures/localRedis.js)
- `npx playwright install chromium` 이후 `npm run test:e2e`를 실행합니다. 기본 4175 포트의 fixture 서버가 메모리 저장소를 사용합니다. 자동 테스트 없이 직접 UI를 볼 때는 `node tests/fixtures/browser-server.js`를 실행하고, `POST http://127.0.0.1:4175/__browser/reset?scenario=members`로 회원 모드를 준비한 뒤 해당 로컬 주소에서 가입합니다. 초기화와 재시작은 fixture의 테스트 계정과 방을 비웁니다. [Playwright 설정](../playwright.config.js)
- [업적 원본 기준표](ACHIEVEMENTS_V2_REQUIREMENTS.md)는 레거시 Registry의 독립적인 테스트 입력입니다. 현재 회원용 목록은 [회원 업적 구현](../server/multiplayer/achievements.js)을 따릅니다.

## 변경 지점

능력의 저장 ID·대상·가격은 [카탈로그](../shared/abilities.js), 효과는 [랜덤 효과](../server/game/abilityEffects.js)와 [스페셜 효과](../server/game/specialEffects.js)에서 관리합니다. 상품·영수증·재화 변경은 [회원 지갑](../server/multiplayer/wallet.js)을 거칩니다. 능력별 상세와 링크는 [회원 가이드](../src/multiplayer/MemberGuide.jsx), 동물 그래픽은 [원화 등록](../src/components/cosmetics/animalArtwork.jsx)과 공통 스타일에서 관리합니다. 장착 ID·구매 및 수령 증거는 영구 저장되므로 이름이나 디자인 변경과 구분합니다.
