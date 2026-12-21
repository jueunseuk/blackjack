# BLACKJACK

**친구들과 한 테이블에서 플레이하는 2~8인 블랙잭 웹앱입니다.** 방장이 목표 점수와 경기 규칙을 정하고, 참가자는 초기 베팅 뒤에도 카드 차례와 추가 베팅으로 전략을 바꿀 수 있습니다. 마이너스 카드, 랜덤 이벤트, 랜덤·스페셜 능력이 같은 패에서도 다른 선택을 만듭니다.

고정 프로필 두 명이 한 방에서 대결하던 서비스에서 시작해 회원제 멀티플레이로 확장했습니다. 이제 회원마다 지갑·보관함·업적·전적이 유지되고, 기존 두 사용자의 자산과 과거 기록도 새 계정으로 이전됐습니다. 관전자는 가입 없이 방 코드로 LIVE BOARD에 입장할 수 있습니다.

[서비스 열기](https://blackjack-red-alpha.vercel.app/) · [게임 가이드](https://blackjack-red-alpha.vercel.app/guide) · [로컬 실행](#로컬-실행과-테스트)

![BLACKJACK 메인 화면. 왼쪽에 2~8인 게임 소개와 로그인·회원가입 버튼, 오른쪽에 카드 테이블, 아래에 주요 기능 바로가기](docs/images/readme/home.webp)

> 이 문서의 화면은 격리된 로컬 서버에서 테스트 회원과 테스트 경기로 캡처했습니다.

[서비스 화면](#서비스-화면) · [플레이 흐름](#플레이-흐름) · [게임 시스템](#게임-시스템) · [모바일](#모바일) · [기술과 구조](#기술과-구조) · [개발 문서](#개발-문서)

## 서비스 화면

### 계정 만들기와 방 입장

첫 방문에는 메인에서 로그인이나 회원가입으로 들어갑니다. 가입한 회원은 게임방에서 내 지갑을 확인하고, 초대 코드를 입력하거나 새 방을 만듭니다. 방장은 정원·목표 점수·덱과 마이너스 카드·베팅 범위·능력·이벤트를 정할 수 있습니다. 참가자가 준비하면 방장이 게임을 시작합니다.

![4인 대기실. 초대 코드, 방 설정, 접속 및 준비 상태, 방장의 게임 시작 버튼](docs/images/readme/room-ready.webp)

<details>
<summary>로그인·회원가입, 게임방과 초대 코드 화면</summary>

| 로그인 | 회원가입 |
|---|---|
| ![아이디와 비밀번호를 입력하는 로그인 화면](docs/images/readme/login.webp) | ![아이디·닉네임·비밀번호로 가입하는 화면](docs/images/readme/register.webp) |

**로비**에서는 지갑을 확인하고 새 방 만들기 또는 코드 입장을 선택합니다. 받은 코드를 입력하면 해당 방의 준비 화면으로 이어집니다.

| 새 방을 만들기 전 로비 | 초대 코드로 입장 |
|---|---|
| ![지갑, 코드 입력과 새 방 만들기가 표시된 로비](docs/images/readme/lobby.webp) | ![입장할 방의 테스트 초대 코드가 입력된 로비](docs/images/readme/room-join.webp) |

**방 만들기**에서는 참가 인원, 종료 모드, 목표 점수, 베팅·덱·이벤트를 조정합니다. 덱 구성을 미리 확인하고 방을 만들 수 있습니다.

![방 이름과 인원, 종료 모드, 베팅, 덱, 이벤트 설정과 카드 구성 미리보기](docs/images/readme/room-create.webp)

</details>

### 카드 차례, 추가 베팅과 정산

카드가 배분되면 테이블에 목표 점수, 내 카드, 공개된 상대 카드, 현재 팟과 남은 시간이 함께 표시됩니다. 히트·패스·스탠드가 카드 차례를 움직이고, 추가 베팅이 제안되면 남은 참가자가 콜·레이즈·폴드로 응답합니다. 팟에는 이미 확정된 금액만 반영합니다.

![4인 게임 진행 화면. 자신의 카드와 가려진 상대 카드, 차례, 팟, 히트와 스탠드 버튼](docs/images/readme/gameplay.webp)

<details>
<summary>초기 베팅, 추가 베팅, 정산 화면</summary>

| 초기 베팅 | 추가 베팅 |
|---|---|
| ![초기 금액의 제안과 참가자별 수락 상태](docs/images/readme/initial-betting.webp) | ![추가 베팅 제안에 상대가 콜·레이즈·폴드하는 화면](docs/images/readme/additional-betting.webp) |

**정산**에서는 공개 카드와 함께 승패, 지급 칩, 수수료와 골드를 확인합니다. 다음 라운드를 준비하거나 경기 종료 후 전적을 확인할 수 있습니다.

![라운드 종료 후 성적, 개인별 지급액과 팟 수수료가 표시된 테이블](docs/images/readme/settlement.webp)

</details>

### 비회원 관전

방 코드를 입력하면 플레이어 권한 없이 별도 화면에서 공개 카드·차례·공개 능력 연출·팟·확정 결과를 볼 수 있습니다. 참가자별 경기 누적과 진행 내역을 따로 보여 주며 TV 등에서 전체 화면으로 전환할 수 있습니다.

![LIVE BOARD 관전판. 참가자별 공개 카드와 가려진 카드, 경기 누적 및 진행 내역](docs/images/readme/spectator.webp)

### 계정에 남는 보상과 기록

승리로 얻은 골드는 상점에서 스페셜 능력이나 동물 카드 테마를 구매하거나 칩으로 교환하는 데 사용합니다. 내 보관함에서는 문양별 카드 테마를 고르고 다음 라운드부터 적용할 수 있습니다. 전적에서는 완료 경기와 라운드의 확정 결과를, 업적에서는 개인 진행도와 수령 가능한 칩 보상을 확인합니다.

| 상점 | 내 보관함과 카드 꾸미기 |
|---|---|
| ![상점에서 골드 가격과 스페셜 능력 카드 목록을 확인하는 화면](docs/images/readme/shop.webp) | ![소장 동물과 다섯 문양별 장착 및 카드 미리보기](docs/images/readme/inventory.webp) |

<details>
<summary>전적·업적·가이드·계정 설정 화면</summary>

| 게임 전적 | 개인 업적 |
|---|---|
| ![완료 경기와 라운드별 카드 및 정산 내역](docs/images/readme/statistics.webp) | ![개인 업적의 진행도, 필터와 보상 수령](docs/images/readme/achievements.webp) |

| 게임 가이드 | 계정 설정 |
|---|---|
| ![주제별 목차와 4인 추가 베팅 예시](docs/images/readme/guide.webp) | ![닉네임 저장, 비밀번호 변경과 개인 전적 초기화](docs/images/readme/settings.webp) |

가이드에서 방·턴·정산을 주제별로 살피거나 개별 능력 설명으로 바로 이동할 수 있습니다. 계정 설정에서는 닉네임을 변경하고, 현재 비밀번호를 확인해 새 비밀번호를 설정할 수 있습니다. 변경 후에는 새 비밀번호로 다시 로그인합니다.

</details>

## 플레이 흐름

```mermaid
flowchart TD
    A["회원가입 · 로그인"] --> B["방 만들기 또는 코드로 참가"]
    B --> C["참가자 준비 · 방장 시작"]
    C --> D["초기 베팅 제안 · 전원 수락"]
    D --> E["카드 배분 · 히트·패스·스탠드 · 능력 사용"]
    E -->|"추가 베팅 제안"| F["콜·레이즈·폴드로 응답"]
    F -->|"계속 진행"| E
    F -->|"한 명만 남음"| G["승패 판정 · 정산"]
    E -->|"카드 차례 종료"| G
    G -->|"계속"| D
    G -->|"종료"| H["완료 경기와 라운드 전적"]
```

한 라운드의 목표는 점수를 무조건 높이는 것이 아니라 **그 방의 목표를 넘지 않는 가장 강한 손패**를 만드는 것입니다. 목표를 넘겨도 카드 차례가 자동으로 끝나지 않아 마이너스 카드로 돌아올 여지가 있습니다. 지정 라운드·무한·파산 모드는 경기의 종료 조건을 다르게 적용합니다. [규칙과 정산 기준](docs/GAME_RULES.md)

## 게임 시스템

| 시스템 | 플레이에서 달라지는 점 |
|---|---|
| 목표 점수와 마이너스 카드 | 목표를 15~35점에서 고정하거나 라운드마다 바꾸고, 감점 카드를 덱에 넣을 수 있습니다. |
| 랜덤 능력 | 게임에서 지급합니다. 예를 들어 **강제 드로우**는 상대에게 실제 카드 한 장을 공개로 지급해 스탠드를 풀 수 있습니다. |
| 스페셜 능력 | 골드로 구입해 계정에 보관합니다. 예를 들어 **황금의 권능**은 이번 라운드의 실제 승리자에게 지급할 골드를 3배로 만듭니다. |
| 랜덤 이벤트 | 방 확률 설정에 따라 라운드마다 발생합니다. 마이너스 점수 2배, 황금 카드로 뽑힌 한 랭크의 점수 2배, 능력 봉쇄 같은 효과가 카드 선택에 영향을 줍니다. |
| 칩·골드와 추가 베팅 | 칩은 베팅에, 골드는 상점과 칩 교환에 사용합니다. 상점 구매와 개인 업적 보상은 계정에 남습니다. |

| 랜덤 능력 발동 | 스페셜 능력 발동 |
|---|---|
| ![강제 드로우를 사용했을 때의 실제 게임 연출](docs/images/readme/random-ability.webp) | ![황금의 권능 사용과 골드 배율 연출](docs/images/readme/special-ability.webp) |

<details>
<summary>경기 중 랜덤 이벤트 표시</summary>

라운드 상단에서 이번에 적용된 이벤트의 이름과 지정 숫자 등 게임에 필요한 정보를 확인합니다.

![실제 2인 테스트 경기의 목표 점수와 랜덤 이벤트 표시](docs/images/readme/random-event.webp)

</details>

능력 22종의 조건, 전체 이벤트와 정산 예외는 [게임 규칙](docs/GAME_RULES.md)에 정리했습니다. 연쇄 교환은 실제 참가자가 세 명 이상인 게임에서 지급 후보에 들어갑니다.

## 모바일

데스크톱에서는 메뉴와 가이드 사이드바를 펼쳐 두고, 좁은 화면에서는 접이식 메뉴와 주제 선택으로 바꿉니다. 게임 테이블의 좌석 카드와 베팅·행동 버튼도 화면 너비에 맞춰 줄을 바꿉니다.

<p>
  <img src="docs/images/readme/mobile-home.webp" width="315" alt="모바일 메인 화면과 로그인·회원가입 버튼">
  <img src="docs/images/readme/mobile-lobby.webp" width="315" alt="모바일 게임방에서 지갑, 초대 코드와 참가자 준비 상태 확인">
</p>
<p>
  <img src="docs/images/readme/mobile-gameplay.webp" width="315" alt="모바일 게임에서 여러 참가자의 카드와 게임 행동 버튼 확인">
  <img src="docs/images/readme/mobile-guide.webp" width="315" alt="모바일 가이드의 주제 선택과 강제 드로우 사용 예시">
</p>

## 기술과 구조

| 부분 | 사용 기술 |
|---|---|
| Frontend | React, Vite, JavaScript, React Router, styled-components, Lucide |
| Backend | Node.js 24.x, Vercel Node Function, 같은 HTTP 처리기를 사용하는 로컬 Vite 미들웨어 |
| Database | Upstash Redis REST SDK, 해시와 Lua CAS |
| Authentication | scrypt 비밀번호 저장, HttpOnly 회원 세션과 방별 관전 쿠키, Origin 검사 |
| Infrastructure | Vercel Hobby, Upstash Free Tier, Linux cron·flock |
| Testing | Vitest, Testing Library, Playwright, 격리 Redis·메모리 fixture |

```mermaid
flowchart LR
    P["플레이어 브라우저 · React"] -->|"같은 Origin의 JSON API"| A["Vercel · Node Function"]
    W["관전자 브라우저 · LIVE BOARD"] -->|"방별 공개 스냅샷 조회"| A
    A -->|"REST · Lua CAS"| R[("Upstash Redis")]
    L["Linux · 5분 cron + flock"] -->|"만료 행동을 CAS로 처리"| R
```

### 주요 구현

- **인증과 공개 범위** — 회원과 방 참가, 관전 권한을 분리합니다. 회원 세션은 HttpOnly 쿠키와 서버에서 조회하는 만료·다이제스트로 확인합니다. 관전 응답은 공개 카드와 이벤트만 투영하고, 비공개 카드에는 불투명한 별칭을 사용합니다.
- **게임 상태와 동기화** — 서버가 덱·순서·차례·정산 결과를 정합니다. 클라이언트는 폴링으로 서버 스냅샷을 읽고, 관전은 리비전과 이벤트 커서로 변경 내역을 따라갑니다. 계정별 방 참가 슬롯과 게임 상태를 확인해 새로고침·재접속 때 같은 자리를 복구합니다.
- **베팅과 중복 요청 방지** — 예상 Redis 필드와 라운드·제안 버전을 비교해 다른 요청과 충돌하는 쓰기를 걸러냅니다. Lua CAS 한 번에 확정 베팅·정산·잔액·전적을 저장합니다. 사용자별 요청 ID와 영수증으로 재전송에서 중복 차감·지급을 막습니다.
- **연결 종료와 데이터 경계** — 회원 요청이 끊긴 방은 Linux 실행기가 만료 처리를 이어갑니다. 회원 API·cron·개발에 서로 다른 Redis ACL 자격과 역할별 키 범위를 적용하며 개발과 운영의 접두어를 분리합니다.
- **기존 데이터 이전** — 기존 2인 서비스 원본을 보존하면서 두 고정 프로필을 새 회원 계정에 연결했습니다. 자산·전적·영수증을 이어받고, 과거 경기에는 저장 당시의 규칙을 사용합니다.

[아키텍처와 데이터 모델](docs/ARCHITECTURE.md) · [운영과 이전 기록](docs/DEPLOYMENT.md)

## 로컬 실행과 테스트

1. Node.js **24.x**를 준비하고 저장소 루트에서 `npm ci`를 실행합니다.
2. `.env.example`을 `.env.local`로 복사합니다. `BLACKJACK_MODE=multiplayer`, `REDIS_KEY_PREFIX=blackjack:local`, `APP_ORIGIN=http://127.0.0.1:5180`을 지정합니다. `UPSTASH_REDIS_REST_URL`과 `UPSTASH_REDIS_REST_TOKEN`에는 개발 키만 허용하는 REST 주소와 ACL 자격을 넣고, `SESSION_SECRET`에는 별도 개발용 값을 넣습니다. 셸에 먼저 지정한 환경변수가 Vite의 환경파일보다 우선합니다.
3. `npm run dev`를 실행하고 `http://127.0.0.1:5180`에서 회원가입합니다. 두 브라우저 프로필에서 다른 계정으로 로그인하면 한 PC에서 방 참가를 확인할 수 있습니다.

| 목적 | 명령 |
|---|---|
| 단위·통합 테스트 | `npm run test` |
| Chromium 브라우저 테스트 | `npx playwright install chromium` 후 `npm run test:e2e` |
| 정적 검사와 빌드 | `npm run lint` · `npm run build` |

Playwright의 회원 fixture는 메모리 저장소를 사용합니다. Redis CAS를 포함한 통합 테스트의 실행법과 필요한 로컬 ACL 명령은 [개발 환경과 테스트](docs/DEVELOPMENT.md)에 있습니다.

## 프로젝트 구조

```text
src/      React 화면, 공용 UI와 멀티플레이 클라이언트
api/      Vercel Function 진입점
server/   인증, 방·게임 규칙, 정산, Redis 저장소
shared/   규칙 상수, 능력·상품 카탈로그와 공용 정책
scripts/  방 만료, 유지보수, 데이터 이전 도구
tests/    단위·통합·브라우저 테스트와 격리 fixture
docs/     기준 문서와 README 스크린샷
```

## 개발 문서

- [아키텍처](docs/ARCHITECTURE.md) — 클라이언트·서버 구조, 인증, API, Redis와 CAS
- [게임 규칙](docs/GAME_RULES.md) — 방과 경기 모드, 카드·베팅·정산, 능력·이벤트·업적
- [개발](docs/DEVELOPMENT.md) — 로컬 설정, Redis ACL, 개발 실행과 테스트
- [배포와 운영](docs/DEPLOYMENT.md) — Vercel, Upstash, Linux 실행기, 이전과 복구
- [현재 작업](docs/CURRENT_TASK.md) — 최근 검증과 남은 확인 사항
