# 다인용 브라우저 검토

Playwright Chromium을 루프백에서 실행했습니다. 대표 자료에는 로컬 테스트 회원과 재현한 기존 기록을 사용했습니다.

| 화면 | 확인한 내용 | 캡처 |
|---|---|---|
| 회원 홈과 대기실 | 390px 가입·입력 검증, 로그인, 지갑, 초대, 준비 및 방장 시작 | [회원 홈](multiplayer-screens/member-home.jpg) · [4인 대기실](multiplayer-screens/four-seat-lobby.jpg) |
| 2·3·6인 게임 | 다른 플레이어의 카드 뒷면과 자기 카드, 참가자별 테이블 | [2인](multiplayer-screens/game-2-players.jpg) · [3인](multiplayer-screens/game-3-players.jpg) · [6인](multiplayer-screens/game-6-players.jpg) |
| 모바일 4인 정산 | 화면 새로고침 이후 복구, 지정 상대 능력, 공동 승리, 팟과 수수료, 전적 및 업적 | [공동 정산](multiplayer-screens/mobile-multiplayer-result.jpg) |
| 파산 모드 | 초기 및 추가 베팅, 최종 잔액의 파산 판정과 종료 | [게임 결과](multiplayer-screens/bankruptcy-result.jpg) |
| 8인 LIVE BOARD | 16장 비공개 이후 공개 카드 및 능력, 누적 결과, 관전 설정 저장과 절전 훅의 활성화. 768px·1920px·3840px 가로 잘림 확인 | [Full HD](multiplayer-screens/eight-seat-live-board.jpg) · [4K](multiplayer-screens/eight-seat-4k-board.jpg) |
| 가이드 | 360px 베팅 전후, 능력 아이콘, 딥링크와 실제 카드 예시 | [가이드](multiplayer-screens/multiplayer-guide.jpg) |
| 이전 계정 | 실제 로그인 이후 자산, 장착, 보상 수령, 원본 규칙의 정산과 두 참가자 조회. 신규 계정과 같은 방에서 선택 후보 복구 | [이전 전적](multiplayer-screens/migrated-history.jpg) |

8인 Full HD에서 문서 높이 1080px를 확인했습니다. 별도 브라우저 흐름에서 두 방의 목표 19·27, 덱 1·8과 관전 세션을 동시에 분리해 확인했습니다. 기존 30개 동물·문양 조합의 눈과 몸 움직임, 카드 숫자와 문양, 카드 이동 및 모의 브라우저 API로 화면 절전 잠금과 해제를 검증했습니다.

브라우저 인원은 2·3·4·6·8명을 대표로 사용했습니다. 5·7명을 포함한 전체 인원수의 카드 배분과 턴·정산은 엔진 테스트에서 확인했습니다. 실제 TV와 휴대폰, Safari 및 Firefox, 장시간 애니메이션 프레임률은 이 검증 범위에 포함하지 않았습니다.
