# BLACKJACK

회원이 방을 만들어 2~8명이 대결하는 한국어 블랙잭입니다. 방 코드로 참가하며 관전은 회원가입 없이 같은 코드로 입장합니다. 카드 차례와 추가 베팅, 랜덤·스페셜 능력, 방별 경기 모드와 이벤트를 제공합니다. 개인 지갑, 상점 보관함, 전적과 업적은 계정에 저장됩니다.

## 개발 실행

Node.js 24.x에서 `npm ci`로 설치합니다. `.env.example`을 `.env.local`에 복사한 뒤 개발 전용 REST 자격과 독립된 접두어 `blackjack:local`을 지정합니다. `npm run dev`를 실행하면 `http://127.0.0.1:5180`에서 화면과 API를 함께 사용할 수 있습니다. [개발 환경과 테스트](docs/DEVELOPMENT.md)

## 프로젝트 문서

- [아키텍처](docs/ARCHITECTURE.md) — 앱과 서버, 권한, API, Redis 저장과 CAS
- [게임 규칙](docs/GAME_RULES.md) — 규칙 12, 베팅·정산·능력, 경제와 업적
- [개발](docs/DEVELOPMENT.md) — 로컬 환경변수·ACL과 격리 테스트
- [배포와 운영](docs/DEPLOYMENT.md) — Vercel, Upstash, cron, 이전 결과와 복구
- [현재 작업](docs/CURRENT_TASK.md) — 검증과 남은 확인 사항
