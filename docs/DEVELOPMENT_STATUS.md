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

30초 연결 판정과 10분 재접속 만료는 서버 요청에서 처리한다. 클라이언트가 없는 동안에는 다음 요청 시 처리된다. 명시적 나가기는 즉시 연결을 끊고 미정산 라운드에 재접속 유예를 적용한다.

## 2차 게임 UX

- `GamePage.jsx`와 `src/components/game`에 단계 안내, 활성 핸드, 행동별 도움말과 사용 불가 사유, 현재 설정 및 라운드 기록을 추가했다. 도움말은 좁은 화면에서 하단 시트, 넓은 화면에서 모달로 표시한다.
- `useRoundPresentation.js`와 `roundPresentation.js`에서 화면 재생을 관리한다. 순차 배분, 히트, 더블 다운, 스플릿, 딜러 공개와 연속 점수, 결과 배지, 칩 증감을 표시한다. 라운드 교체, 새로고침, 연결 복구, 동작 줄이기에서는 최신 스냅샷을 즉시 쓴다.
- `server/game/events.js`, `engine.js`, `room.js`에서 현재 라운드의 공개 이벤트를 기존 CAS에 포함한다. 추가 라이브러리와 데이터 마이그레이션은 필요 없다. 기존 버전에서 시작한 라운드의 기록은 새 행동부터 생긴다.
- Node.js 24.23.0에서 ESLint, Vitest 32개, Vite 빌드, Playwright 1개가 통과했다. 독립 Chromium 컨텍스트 두 개에서 3개 라운드를 수행하며 320, 360, 390, 768, 1280px와 동작 줄이기를 확인했다.
- 브라우저 검증은 격리된 저장소를 사용했다. 가시성 변경은 브라우저 이벤트로 재현하고, 재접속 만료는 테스트 서버 시계를 앞당겼다. 실제 모바일 Safari와 Vercel·Upstash 운영 환경의 이번 변경 검증은 배포 검토 범위에 남아 있다.
