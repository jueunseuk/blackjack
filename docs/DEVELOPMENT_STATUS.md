# 개발 상태

## 구현 완료

| 단계 | 주요 파일과 결정 |
| --- | --- |
| 프로젝트 초기화 | package.json, package-lock.json, vite.config.js, eslint.config.js. Node.js 24, npm, 단일 Vite 개발 서버 |
| 게임 엔진 | server/game/engine.js. 라운드별 암호학적 셔플, 독립 핸드, 서버 정산 |
| API와 저장소 | api/index.js, server/controllers/http.js, server/services/room.js, server/repositories/redis.js. 서명 세션, 서버 권한 확인, Lua CAS, 영구 저장 |
| 프론트엔드 | src/pages, src/contexts, src/components. 한국어 모바일 우선 UI, 세션 복구, 버전 기반 폴링, 접속 일시 정지 및 재개 |
| 배포 준비 | vercel.json, .env.example, README.md. API와 SPA를 같은 도메인에서 제공하도록 구성 |

## 검증 결과

- Node.js 24.23.0에서 ESLint, Vitest 26개, Vite 프로덕션 빌드 통과
- Playwright Chromium의 독립 컨텍스트 두 개에서 암호 오류, 방 설정 동기화, 베팅, 스플릿, 새로고침, 연결 중단 및 복구, 정산, 전적 조회 통과
- 320, 360, 390, 768, 1280px 뷰포트에서 가로 넘침 검사 통과
- npm 감사 결과 취약점 0건
- 기본 Vite 개발 서버에서 /game 직접 요청과 공개 프로필 API, 단일 핸들러 경로 확인
- 테스트 저장소에 대해 동시 정산 중복 방지, 추가 베팅 포함 취소 환급, Redis 장애 응답을 검증

## 남은 환경 검증

개발용 Upstash REST 자격 증명이 필요하다. 실제 Lua 실행과 Vite 재시작 후 전적 보존을 개발용 DB에서 확인한다. Vercel Preview에서 직접 URL과 API 리라이트 및 2인 플레이를 검증하고, 승인 후 운영 배포한다. 계정 및 환경 변수 설정 순서는 README에 기록했다.

30초 연결 판정과 10분 재접속 만료는 서버 요청에서 처리한다. 클라이언트가 없는 동안에는 다음 요청 시 처리된다. 명시적 나가기는 즉시 연결을 끊고 미정산 라운드에 재접속 유예를 적용한다.
