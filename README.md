# Blackjack

한 방에서 두 플레이어가 서로 대결하는 한국어 블랙잭입니다. 같은 금액으로 초기 베팅에 합의한 뒤 시작하며, 매 라운드 제안과 카드 행동의 선공이 교대합니다. 최초 두 장과 상대 점수는 정산까지 비공개이며, 추가로 받는 카드는 바로 공개합니다.

서버가 매 라운드 목표 점수를 15~35점에서 균등하게 뽑고 베팅 전에 이벤트와 함께 공개합니다. 방장은 시작 전에 이벤트 확률, 특수 능력 지급과 -1·-2·-3 카드의 덱당 개수를 설정합니다. 목표를 넘은 뒤에도 히트할 수 있습니다. 플레이 중 벳, 콜, 레이즈로 공통 베팅을 늘리고 폴드로 라운드를 포기할 수 있습니다.

게임 화면에서 라운드 단계와 활성 핸드, 행동별 도움말과 사용 불가 사유, 현재 설정을 볼 수 있습니다. 진행 기록을 펼치면 이번 라운드에서 놓친 행동을 확인할 수 있습니다. 브라우저에서 동작 줄이기를 켜면 최신 카드와 결과가 바로 표시됩니다.

상단 로고는 항상 홈을 엽니다. 활성 게임은 홈의 **게임 이어하기**로 돌아갈 수 있습니다. 게임 화면의 **나가기**는 미정산 게임에 기존 10분 재접속 유예를 적용합니다. 화면 하단의 **게임 종료**는 어느 플레이어든 확인 후 테이블을 즉시 닫고, 실제 차감된 미정산 베팅을 양쪽에 반환합니다.

홈의 **설정**에서 입장한 플레이어가 두 프로필의 보유 칩을 변경할 수 있습니다. 게임이 종료된 뒤에는 입장 암호를 다시 입력해 전적을 초기화하고 필요하면 칩도 최초 지급량으로 복원할 수 있습니다. 골드 코인은 라운드 승리로 획득하며 기록·칩 초기화에서 제외됩니다.

## 로컬에서 실행

Node.js 24와 npm을 준비합니다.

1. `npm install`을 실행합니다.
2. Upstash 콘솔에서 개발용 Redis 데이터베이스를 만들고 REST URL과 REST Token을 복사합니다.
3. 프로젝트 루트에 `.env.local`을 만들고 아래 값을 입력합니다.
4. `npm run dev`를 실행하고 출력된 주소를 엽니다. Vite가 같은 주소에서 API도 제공합니다.
5. 일반 창과 시크릿 창 또는 별도 기기에서 각각 다른 프로필로 입장합니다. 둘 다 준비하고 방장이 시작합니다.

| 변수 | 값 |
| --- | --- |
| ROOM_PASSWORD | 두 사람이 공유할 방 암호 |
| SESSION_SECRET | 최소 32바이트의 무작위 서명 키. `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"`로 생성 |
| PLAYER_ONE_NAME / PLAYER_TWO_NAME | 프로필 표시 이름 |
| INITIAL_CHIPS | 최초 지급, 무료 충전 목표, 전체 초기화 시 적용할 잔액. 기본값 1,000, 범위 100–1,000,000,000 |
| UPSTASH_REDIS_REST_URL / UPSTASH_REDIS_REST_TOKEN | Upstash 데이터베이스의 REST 자격 증명 |
| REDIS_KEY_PREFIX | 개발, Preview, Production에 각각 고유한 접두사 |
| APP_ORIGIN | 선택 사항. 하나의 고정 도메인만 허용할 때 브라우저의 Origin을 지정 |

`.env.local`은 Git에서 제외됩니다. 비밀 환경 변수 이름에 `VITE_`를 붙이면 브라우저 번들에 노출될 수 있습니다.

## 테스트

- `npm run lint`, `npm run test`, `npm run build`
- 브라우저를 처음 준비할 때 `npx playwright install chromium`, 이후 `npm run test:e2e`
- 자동 통합 및 브라우저 테스트에는 격리된 테스트 저장소가 사용됩니다.
- `npm run test -- tests/simulation/strategy.test.js --silent=false`로 난수 분포와 플레이 시뮬레이션의 상세 수치를 볼 수 있습니다.
- 실제 데이터 연결은 개발용 Upstash를 설정한 뒤 두 창에서 한 라운드를 정산하고 Vite를 재시작한 후 잔액과 전적을 다시 조회해 확인합니다.

## Vercel 설정

1. 이 저장소를 Git 호스팅에 올린 후 Vercel의 New Project에서 가져옵니다.
2. 프로젝트 루트를 저장소 루트로 두고 프레임워크를 Vite, Node.js 버전을 24.x로 설정합니다. 빌드는 `npm run build`, 출력은 `dist`입니다.
3. Vercel 환경 변수에 위 설정을 등록합니다. Preview와 Production의 Redis 데이터베이스나 `REDIS_KEY_PREFIX`를 분리합니다. 방 암호와 세션 키도 환경별로 정합니다.
4. Preview에서 `/guide`와 `/settings` 직접 접근, 독립 브라우저 2개의 입장과 재접속, 상대 카드가 가려진 응답, 정산 후 전적, 테스트 데이터로 설정 변경과 초기화를 확인합니다.
5. 스키마 3·4의 진행 중인 게임은 저장된 덱과 고정 목표로 계속됩니다. 스키마 1·2의 진행 중인 게임에는 기존 이관과 같이 미정산 베팅을 반환합니다. 새 상태에는 스키마 5를 지원하는 빌드가 필요합니다. 골드 잔액과 중복 지급 표식을 보존하려면 방 해시 전체 삭제를 피합니다.

[Vercel의 Vite 가이드](https://vercel.com/docs/frameworks/frontend/vite) · [Vercel Functions 제한](https://vercel.com/docs/functions/limitations)

## 구성과 운영 특성

React + Vite 화면은 `src`, 단일 Node Function 진입점은 `api`, 게임 엔진과 Redis 저장소는 `server`에 있습니다. 칩 직접 입력 한도는 `shared/settings.js`에 있습니다. 게임 규칙과 운영 세부 사항은 [게임 규칙](docs/GAME_RULES.md), [API](docs/API.md), [데이터 모델](docs/DATA_MODEL.md)에서 확인할 수 있습니다.

연결은 정상 Heartbeat에서 30초 뒤 끊긴 것으로 간주합니다. 10분 유예가 지난 라운드는 다음 인증 요청에서 취소되고, 미정산 베팅과 추가 베팅이 반환됩니다. 브라우저가 장시간 백그라운드에 머물면 연결이 일시 정지될 수 있습니다.
