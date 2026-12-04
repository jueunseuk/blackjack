# 프로젝트 작업 지침

- 사용자 대상 UI와 설명은 한국어로 작성한다. 블랙잭 용어는 영어를 병기할 수 있다.
- React, Vite, JavaScript, styled-components, React Router DOM, Lucide, Context를 사용한다. 서버는 Vercel Node Functions와 Upstash Redis를 사용한다.
- src는 화면과 클라이언트 상태, api는 HTTP 진입점, server는 권한·규칙·Redis, tests는 검증, docs는 운영 문서를 담당한다.
- ESM, const 우선, 화살표 함수, 큰따옴표, 세미콜론, 공백 4칸을 사용한다. 짧은 문장과 JSX props에는 불필요한 줄바꿈을 피한다. src import는 @ 별칭을 우선한다.
- React 컴포넌트는 PascalCase, 훅은 use, 이벤트 핸들러는 handle 접두사를 사용한다. API 요청은 apis 또는 hooks의 함수를 사용한다.
- styled-components ThemeProvider 및 transient props를 사용하고 모바일 우선으로 구성한다.
- 서버가 카드, 게임 상태, 칩의 기준이다. 결과와 칩 변경은 Redis CAS에 함께 기록한다. 요청 식별자, 버전, 라운드 ID를 확인한다.
- HttpOnly 세션, Origin 검증, 시도 제한을 유지한다. 비밀과 미공개 카드를 응답, 번들, 로그에 넣지 않는다.
- 2인 대결에서 최초 카드의 비공개 속성은 스플릿해도 유지한다. 서버는 인증된 플레이어 기준으로 현재 핸드와 진행 이벤트를 필터링한다.
- 카드 턴과 베팅 응답 턴을 따로 관리한다. 점수로 턴을 자동 종료하지 않으며, 공통 베팅의 확정분과 미수락 차액 및 핸드별 개별 베팅을 구분한다.
- 폴드·정산·게임 종료의 결과와 칩 차감·반환은 한 CAS에서 기록한다. 폴드는 라운드 전적에, 미정산 게임 취소는 환급에만 반영한다.
- 보유 칩과 기록 변경은 게임 세션이 없을 때만 허용한다. 기록 초기화는 입장 암호를 재검증하고, 같은 CAS에서 통계를 초기화하고 기록 세대를 바꾼다.
- 변경 후 npm run lint, npm run test, npm run build를 실행한다. 테스트는 운영 Redis에 연결하지 않는다.
- 요청 밖의 기능이나 리팩토링을 피한다. 운영 배포와 운영 데이터 삭제는 사용자 승인을 얻는다.
