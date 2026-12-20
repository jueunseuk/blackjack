# BLACKJACK

회원가입 후 방을 만들어 2~8명이 대결하는 한국어 블랙잭입니다. 방 코드로 참가하고, 준비한 참가자가 두 명 이상이면 방장이 시작할 수 있습니다. 관전은 회원가입 없이 같은 방 코드로 입장합니다.

각 라운드에서 전체 참가자가 초기 베팅에 동의하면 카드를 받습니다. 베팅이 확정된 뒤 히트, 패스, 스탠드, 폴드와 추가 베팅을 진행합니다. 방장은 라운드 지정, 무한, 파산 종료 모드와 목표 점수·덱·능력·이벤트를 설정할 수 있습니다. 개인 지갑, 상점, 내 보관함, 전적, 업적, 동물 카드 테마를 계정에 저장합니다.

## 개발 실행

1. Node.js 24에서 `npm ci`를 실행합니다.
2. `.env.example`을 `.env.local`로 복사하고 전용 개발 Redis의 REST 주소와 토큰을 입력합니다.
3. `SESSION_SECRET`은 환경별로 서로 다른 32바이트 이상 무작위 키를 사용합니다. `REDIS_KEY_PREFIX`는 환경별로 분리합니다.
4. `npm run dev`의 주소를 열고 서로 다른 브라우저 프로필에서 계정을 만들어 방 코드로 참가합니다.

`APP_ORIGIN`을 설정하면 해당 주소의 상태 변경 요청만 허용합니다. 비밀에 `VITE_` 접두어를 붙이지 않습니다. 기존 서비스 호환 모드는 운영 전환 준비 또는 구형 회귀 검증에 사용합니다. [전환 절차](docs/DEPLOYMENT_RUNBOOK.md)

## 검증

- `npm run lint`, `npm run test`, `npm run build`
- 브라우저 설치 `npx playwright install chromium`, 브라우저 검증 `npm run test:e2e`
- 격리 Redis 통합 검증은 루프백의 일회용 Redis 포트를 `BLACKJACK_TEST_REDIS_PORT`에 지정합니다. Redis 테스트에는 매번 별도의 임시 키 접두어를 사용합니다.
- `npm run test -- tests/simulation/strategy.test.js --silent=false`는 난수 분포와 기존 규칙의 플레이 시뮬레이션을 확인합니다.

[다인용 설계](docs/MULTIPLAYER_ARCHITECTURE.md) · [게임 규칙](docs/MULTIPLAYER_GAME_RULES.md) · [능력](docs/MULTIPLAYER_ABILITY_MATRIX.md) · [데이터 이전](docs/DATA_MIGRATION_PLAN.md) · [최근 검증](docs/CURRENT_TASK.md)
