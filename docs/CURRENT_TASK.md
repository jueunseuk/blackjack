# 아기 동물 컬렉션 그래픽 개선

기준 커밋 `29e069d`의 깨끗한 작업 트리에서 시작했다. [관전 시스템 완료 기록](LIVE_BOARD_CHECKPOINT.md) · [꾸미기 개발 문서](COSMETICS.md). 요구사항 원문은 첨부 `e179ae8c-5246-42c9-9755-503ec19612b5/Pasted text.txt`이다.

| 단계 | 상태 | 결과 |
|---|---|---|
| 1 기존 디자인 | VERIFIED | 수정을 시작하기 전 격리 Chromium에서 실제 30장, 대표 6종, 상점·상세·보관함·게임·전적·FHD와 4K 관전을 캡처했다. 얼굴 윤곽이 문양에 따라 바뀌고 귀만 달라져 작은 크기에서 종을 구분하기 어려웠다. |
| 2 공통 그림체 | VERIFIED | 고유 얼굴과 눈 배치, 따뜻한 털 음영, 작은 반사광과 볼터치, 앞발이 문양을 안는 구조. SVG마다 독립된 그라디언트를 쓴다. |
| 3 동물별 원화 | VERIFIED | 토끼의 이어진 긴 귀, 병아리의 솜털·날개·부리, 수달의 크림색 주둥이·수염·꼬리, 카바숑의 양쪽 눈·귀 패치, 햄스터의 볼주머니, 고양이의 둥근 귀·수염·줄무늬를 완료했다. |
| 4 문양별 배치 | VERIFIED | 하트 쿠션, 살구색 다이아, 라일락 스페이드, 세이지 클로버와 파란 마이너스 쿠션을 30장에 적용했다. 문양에 맞게 자세, 발 간격, 음수 색인 여백을 조정했다. |
| 5 시각 검토·수정 | VERIFIED | 첫 브라우저 시트에서 토끼 귀와 랭크의 간격, 클로버와 입 사이 여백, 수달 수염, 고양이 볼 윤곽, 병아리 볏과 카바숑 정수리를 수정했다. 상세에 대표 원화와 동일 크기 카드 다섯 장을 배치했다. |
| 6 최종 검증 | VERIFIED | 전체 Vitest·Chromium·ESLint·빌드 통과. 최종 여백 보정 후 관련 검사 성공. [전후 비교 자료](COSMETICS.md#비교-이미지) |

변경 파일은 `src/components/cosmetics/{animalArtwork,AnimalSuitArtwork,AnimalShop,AnimalInventory}.jsx`, `src/components/game/PlayingCard.jsx`, `tests/unit/card.test.jsx`, `tests/e2e/cosmetics.spec.js`다. 상품 ID, 카탈로그, 장착 자료와 서버 코드는 기존 구현을 사용한다.

## 검증 기록

2026-12-06 KST, Node 24, 로컬 메모리 저장소와 Chromium을 사용했다.

| 시각 | 실행 | 결과 |
|---|---|---|
| 21:20 | 임시 Chromium 캡처 스크립트 `capture.cjs before` | 구현 전 매트릭스·대표 원화와 실제 화면 원본 확보 |
| 21:25 | `capture.cjs draft` · `npm run test -- tests/unit/card.test.jsx` | 첫 원화 검토, 11/11 |
| 21:28 | `npm run test -- tests/unit/card.test.jsx` | 10/11. 추가한 SVG 참조 단언의 CSS 접두사 선택자가 jsdom에서 참조를 찾지 못했다. |
| 21:29 | 같은 카드 단위 테스트 | 11/11. 실제 fill 속성에서 참조를 가져와 해당 SVG의 모든 정의와 대조한다. |
| 21:29 | `npm run test:e2e -- tests/e2e/cosmetics.spec.js -g "동물 수집과\|전체 30개"` | 2/2. 패치에 실제 눈 좌표와 귀 안쪽이 포함되며 중앙을 제외하는지, 360~1440px의 30장 배치를 확인했다. |
| 21:30 | `npm run test` · `npm run lint` · `npm run build` | Vitest 687/687, 16개 파일, 2.89초. ESLint와 Vite 프로덕션 빌드 성공. |
| 21:31~21:35 | `npm run test:e2e` | Chromium 전체 28/28, 4.7분. 실제 두 플레이어, 관전 세션, 구매·장착·카드 교환·정산·전적·공통 뒷면과 동작 줄이기 포함. |
| 21:33~21:35 | 임시 Chromium `legibility.cjs` | 축소 카드에서 일부 귀와 모서리 문양, 음수 카드에서 아래 랭크와 원화 영역이 겹쳤다. 색인 글자 크기로 여백을 계산하고 음수 원화 위쪽의 빈 공간을 잘랐다. 최종 검사에서 34·42·68·123·246px × 30장 모두 색인 글자 영역 샘플과 SVG 채움 교차 0건. |
| 21:35 | `npm run test -- tests/unit/card.test.jsx` · `npm run lint` · `npm run build` | 최종 여백 반영 후 11/11, 린트 성공, 빌드 성공. SVG 정의 누락 시 실패하는 단언 보강 후 카드 테스트 11/11 재확인. |
| 21:35~21:36 | `npm run test:e2e -- tests/e2e/cosmetics.spec.js` | 최종 꾸미기 5/5, 22.5초. 최소 게임 카드와 두 TV 카드 크기의 색인 영역 분리를 회귀 단언에 추가했다. |
| 21:35~21:36 | 임시 Chromium `capture.cjs after`, `capture.cjs surfaces`, `compare.cjs` | 최종 30장, 보관함·장착·미리보기·두 플레이어의 라운드와 전적·FHD/4K를 캡처했다. 다섯 결과 시트를 열어 확인했다. |

전체 회귀 중 추가로 조정한 범위는 카드 내부의 배치와 그 검사다. 최종 변경 뒤 관련 단위·브라우저·빌드를 다시 확인했다. 이전 관전 체크포인트는 당시 원본과 같은 Git 블롭으로 보관했다. 실물 휴대폰·TV의 색감과 실제 시청 거리에서의 가독성은 미검증 범위다. 운영 데이터 접근, 푸시, 배포 없이 로컬 구현과 검증을 완료했다.
