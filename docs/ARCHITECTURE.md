# 아키텍처

BLACKJACK은 회원과 영구 자산이 방과 독립된 2~8인 블랙잭입니다. 신규 회원 게임은 규칙 13을 저장합니다. 시작한 회원 게임과 이전 2인 기록은 저장된 규칙을 따릅니다. [게임 규칙](GAME_RULES.md)

## 구성

| 위치 | 역할 |
|---|---|
| `src/` | React·React Router DOM SPA. styled-components, Lucide, Context로 게임과 공용 상점·전적·업적 화면을 구성합니다. |
| `src/multiplayer/` | 랜딩, 반응형 헤더, 로그인·회원가입, 방·게임, 주제별 가이드와 LIVE BOARD. `/`, `/login`, `/register`, `/guide`, `/spectate`는 공개 화면입니다. 로그인이 필요한 메뉴는 원래 경로를 복구하며, 이전 `/#join=…` 초대 링크는 `/lobby`로 연결합니다. |
| `api/index.js`, `server/controllers/http.js` | Vercel Node Function의 진입점과 공용 HTTP 처리기. Vite 개발 미들웨어도 같은 처리기를 실행합니다. 클라이언트는 같은 Origin의 `/api/`를 호출합니다. |
| `server/multiplayer/` | 회원, 방, 게임·정산, 관전, 전적, 지갑·업적, 데이터 이전. 기존 카드와 능력 관련 로직은 `server/game/`, `shared/`를 재사용합니다. |
| `server/repositories/` | Upstash REST 저장소, Redis CAS, 유지보수 스위치. 레거시 모드는 `<prefix>:room`에서 별도 인증과 스키마를 사용합니다. |
| `scripts/`, `tests/` | 운영자가 실행하는 만료·유지보수·이전 CLI와 단위·통합·브라우저 테스트. |

`GET /api/service`가 회원 앱과 기존 호환 앱을 선택하는 데 쓰입니다. 운영 회원 모드에서 기존 공용 암호로 회원 권한을 얻을 수 없습니다. [앱 진입점](../src/App.jsx) · [Vercel 설정](../vercel.json)

회원 가이드는 14개 주제를 사이드바와 모바일 선택 메뉴에 배치하며, 능력별 상세 앵커와 이벤트 카드·턴 예시를 제공합니다. LIVE BOARD는 전체 화면, 연출과 내역 표시 설정, 브라우저 지원 범위의 절전 방지를 제공합니다. [회원 가이드](../src/multiplayer/MemberGuide.jsx) · [LIVE BOARD](../src/multiplayer/MemberWatch.jsx)

## 인증과 권한

- 아이디는 영문·숫자·밑줄 4~24자로 소문자 정규화합니다. 닉네임은 문자·숫자·공백·밑줄·하이픈 2~16자이며 앞뒤 공백을 제거하고 NFC로 정규화합니다. 가입과 비밀번호 변경은 12자 이상·UTF-8 128바이트 이하를 검증합니다. 비밀번호는 계정별 난수 솔트와 scrypt로 저장합니다.
- `blackjack_member` 쿠키에는 UUID와 난수 토큰이 들어갑니다. Redis에는 토큰 다이제스트와 만료 시각을 저장합니다. 최신 로그인으로 교체하는 계정당 한 개의 세션이며, 유효기간은 7일입니다. 로그아웃과 비밀번호 변경은 기존 세션을 무효화합니다. 비밀번호 변경은 현재 암호를 다시 검증하고 새 해시와 세션 무효화를 같은 CAS에서 기록합니다.
- 쿠키는 HttpOnly·SameSite=Strict이고 운영 HTTPS에서는 Secure를 붙입니다. 프로필·방·상점·전적·업적 권한은 서버가 세션과 소유권으로 판단합니다. 변경 요청은 같은 Origin과 `X-Blackjack-Request: 1`을 요구하며 JSON 본문을 사용합니다. 가입, 로그인, 비밀번호 확인에는 경로별 시도 제한을 적용합니다.
- `/spectate`는 방 코드로 별도 쿠키 `blackjack_room_spectator`를 발급하는 24시간 읽기 전용 세션입니다. GET은 플레이어의 접속 상태나 잔액을 갱신하지 않습니다. 커서와 리비전으로 해당 방의 공개 상태와 이벤트만 조회합니다. 비공개 카드는 불투명 별칭과 공통 뒷면을 사용합니다. 최초 카드가 이동한 경우도 공개 정책을 따르며, 선택·재배치 후보와 예상 점수, 안전장치 폐기 카드, 다른 회원의 비공개 자산은 응답에서 걸러냅니다.

[계정과 세션](../server/multiplayer/accounts.js) · [요청 및 권한 검사](../server/controllers/http.js) · [관전 응답](../server/multiplayer/spectator.js)

## Redis 저장과 동시성

| 키 또는 해시 필드 | 내용 |
|---|---|
| `<prefix>:multiplayer:v1` | 회원 스키마 1. 한 Redis 해시에서 아래 필드를 별도로 저장합니다. |
| `login:<정규화 아이디>`, `user:<uuid>`, `session:<uuid>` | 로그인 인덱스, 자격 레코드, 활성 세션. |
| `profile:<uuid>`, `wallet:<uuid>`, `inventory:<uuid>` | 프로필, 칩·골드와 적립 기준, 능력 보유량과 동물 소유권·장착. |
| `room:<id>`, `code:<code>`, `membership:<uuid>`, `game:<id>` | 방과 초대 코드, 회원별 참가 슬롯, 참가자·덱·차례·팟·정산·공개 이벤트를 가진 실제 게임 상태. |
| `statistics:<uuid>`, `history:…`, `completed-game:…`, `game-summary:…` | 계정별 전적 세대·라운드 기록·완료 경기 인덱스와 요약. |
| `achievements:<uuid>`, 영수증 필드, `migration:legacy…` | 개인 업적 지표와 수령, 사용자별 거래 증거, 기존 원본 아카이브와 이전 표식. |
| `<prefix>:multiplayer:v1:limit:*`, `<prefix>:maintenance` | TTL이 있는 시도 제한, 서비스 쓰기 스위치. 운영 접두어와 개발 접두어는 ACL까지 분리합니다. |

서버는 필요한 필드를 `HMGET`으로 읽고 Lua에서 예상 원문을 비교한 뒤 한 번의 `HSET`으로 관련 결과를 확정합니다. 가입·초기 자산, 방 정원·참가 슬롯, 정산·지갑·기록, 상품·보상·영수증 같이 함께 성공해야 하는 값을 하나의 CAS에 묶습니다. 명령에 따라 방·게임·라운드 ID, 예상 버전, 제안 버전과 요청 UUID를 검사합니다. 재시도는 동일 요청의 선정 결과나 영수증을 재사용합니다. 다른 방은 같은 비교 필드를 공유하지 않지만, 단일 해시의 크기·명령 예산은 공통 제약입니다. [회원 Redis 저장소](../server/repositories/multiplayer.js) · [운영 설정](DEPLOYMENT.md)

- 규칙 13의 황금 카드 랭크는 라운드 이벤트의 `goldenRank`에 저장합니다. 필드가 없는 이전 황금 카드 이벤트는 랭크 7을 14점으로 계산합니다. 게임·관전·전적은 저장된 이벤트를 표시합니다.
- 랜덤 능력 카탈로그에 표시된 `minRules`와 `minPlayers`를 중앙 지급 정책이 해석합니다. 게임 시작과 전체 재추첨은 현재 참가자 수와 버전으로 후보를 먼저 만들고, 요청의 재시도에서는 같은 결과를 재사용합니다. 실제 사용 검증은 현재 턴·대상·공개 카드 상태를 별도로 확인합니다.
- 연쇄 교환은 세 손패와 능력 소비, 공개 이벤트를 게임 필드의 CAS로 함께 확정합니다. 관전 응답은 이동한 공개 카드만 표시하며 참가자 식별자를 방 내 좌석 별칭으로 바꿉니다. 전적에는 사용자의 교환 방향과 결과를 저장합니다. Redis 키나 스키마의 마이그레이션은 필요하지 않습니다.

## 회원 API

모든 경로는 `/api/` 아래입니다. 세부 본문과 상태 코드는 HTTP 처리기와 관련 통합 테스트를 기준으로 봅니다.

| 그룹 | 진입점 |
|---|---|
| 계정 | GET `auth/session`, POST `auth/register`·`auth/login`·`auth/logout`·`auth/profile`·`auth/password` |
| 방과 게임 | GET `rooms/current`, POST `rooms/{create,join,ready,settings,cede,remove,start,leave,close,heartbeat}`, GET `games/current`, POST `games/action` |
| 관전 | POST `spectate/auth`·`spectate/logout`, GET `spectate/state` |
| 영구 재화 | GET `shop/inventory`, POST `shop/{purchase,exchange,rescue,animal,equip}`, GET `transactions/receipt` |
| 업적과 전적 | GET `achievements`, POST `achievements/claim`·`achievements/claim-all`, GET `statistics`·`statistics/history`·`statistics/games`, POST `settings/reset/statistics` |

[HTTP 처리기](../server/controllers/http.js) · [개발 및 검증](DEVELOPMENT.md)
