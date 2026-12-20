# 동물 카드 테마 애니메이션

[요구사항 원문](ANIMAL_CARD_ANIMATION_REQUIREMENTS.md) · [직전 완료 체크포인트](GOLDEN_DOMINION_CHECKPOINT.md)

2026년 12월 17일 `feat/shop`의 `5f63d6f`에서 시작했습니다. 작업 트리는 깨끗했고 `317d3b8`과 시작 커밋의 소스·설정·의존성이 같았습니다. 이전 Vitest 786/786, Chromium 전체 32/33과 수정 범위 6/6, ESLint와 빌드 기록을 대조했습니다. 첨부 원문 SHA-256은 `BF8B269756E768238C4DA700C232276A855212853BA6D47C9059733BBBFF5DB3`입니다.

| 단계 | 상태 | 구현 및 검증 |
|---|---|---|
| 1 기존 그래픽과 깜빡임 | VERIFIED | 카바숑 기본 눈, 표정 반응, 공통 SVG와 카드 배치를 확인했습니다. |
| 2 공통 눈 깜빡임 | VERIFIED | 30개 조합에서 두 눈이 동시에 닫혔다 열리고 카드마다 시작점이 다른 것을 확인했습니다. |
| 3 공통 몸 움직임 | VERIFIED | 몸통·머리와 앞발을 움직이며 카드 모서리와 쿠션 문양의 위치를 유지했습니다. |
| 4 동물별 보조 움직임 | VERIFIED | 귀·날개·호흡·기울기를 실제 브라우저 프레임에서 확인했습니다. |
| 5 전체 문양과 화면 적용 | VERIFIED | 30개 조합, 카드 선택, 상점·보관함·장착, 양쪽 게임과 관전 화면을 확인했습니다. |
| 6 성능과 접근성 | VERIFIED | CSS 변환과 미디어 쿼리를 사용합니다. 관전 페이지에서 일시 정지 상태와 재개 후 시간을 측정했습니다. |
| 7 실제 브라우저 | VERIFIED | 390×844 모바일 게임, 1920×1080 현황판, 34·42·123·246px 카드와 30개 조합의 프레임을 확인했습니다. |
| 8 최종 테스트와 문서 | VERIFIED | ESLint, Vitest 786개, Vite 빌드, Chromium 전체 35개와 보완 시나리오 2개를 통과했습니다. |

## 기존 구현과 결정

- 카바숑은 공통 SVG의 눈 그룹을 `scaleY(.09)`로 압축했습니다. 6초 반복 중 45~50%인 약 300ms가 깜빡임 구간이었으며 눈썹과 눈 사이의 높이 차도 같은 변환에 포함됐습니다. 일회성 표정 반응은 420ms였습니다. 카드와 상점 모두 크기에 맞춰 같은 SVG를 렌더링했습니다.
- 기존 원화 경로와 팔레트를 사용합니다. 눈썹에서 분리한 양쪽 눈은 각자의 중심을 기준으로 세로 16%까지 접히며 3.8~5.5초마다 129~187ms 동안 깜빡입니다. 몸과 앞발은 고정한 쿠션 앞뒤에서 같은 3.4~4.8초 주기의 호흡과 흔들림을 공유합니다. 토끼와 카바숑에는 귀, 병아리에는 날개, 수달에는 몸통 기울기, 햄스터에는 호흡, 고양이에는 고개 기울기를 더했습니다.
- SVG 인스턴스 ID에서 눈과 몸의 지속 시간과 시작점을 구합니다. 반복 변환 그룹을 유지하고 일회성 표정 반응을 해당 부분에서 재생합니다. 공개 카드 섹션의 폴링 후 SVG 노드와 CSS 애니메이션 인스턴스가 유지되는지 비교했습니다.
- SVG 그림이 움직이는 동안 귀가 뷰포트 경계에서 잘리지 않도록 카드 안쪽 여백을 사용할 수 있게 했습니다. SVG 그리드의 최소 높이를 지정해 그리기 영역과 기존 숫자·문양 배치를 유지했습니다.
- 카드 전체의 이동·뒤집기는 바깥 카드 요소에서 처리하고 동물은 안쪽 SVG 그룹에서 움직입니다. 숨은 카드는 기존 뒷면을 사용합니다. 페이지의 `visibilitychange`에서 루트 속성을 갱신하고 CSS를 일시 정지합니다. 사용자 동작 줄이기 설정에서는 정지한 SVG를 표시합니다.

## 변경 파일

- 원화 그룹과 공통 SVG · [동물별 원화](../src/components/cosmetics/animalArtwork.jsx), [애니메이션 스타일](../src/components/cosmetics/AnimalSuitArtwork.jsx)
- 화면 연결 · [게임 카드](../src/components/game/PlayingCard.jsx), [상점](../src/components/cosmetics/AnimalShop.jsx), [탭 표시 상태](../src/main.jsx)
- 브라우저 검증 · [30개 조합과 게임·관전](../tests/e2e/animalMotion.spec.js), [상점·보관함·장착·교환](../tests/e2e/cosmetics.spec.js), [카드 선택](../tests/e2e/abilityChoice.spec.js), [보호막·리롤·융합](../tests/e2e/turnExpansion.spec.js), [격리 시나리오](../tests/fixtures/browser-server.js)
- 유지보수 · [동물 컬렉션과 캡처](COSMETICS.md#애니메이션-프레임), [개발 상태](DEVELOPMENT_STATUS.md)

## 실제 검증

- 14:15 KST · 기준 Git과 첨부 SHA-256을 확인했습니다.
- 14:20 KST · `npm run test -- tests/unit/card.test.jsx tests/unit/roundPresentation.test.js` 18/18, `npm run lint` 성공.
- 14:21 KST · `npm run test:e2e -- animalMotion.spec.js cosmetics.spec.js abilityChoice.spec.js --output <임시 경로>` 초기 관련 범위 통과.
- 14:23~14:29 KST · 탭 정지 테스트가 CSS 정지 반영 전 시간을 읽은 사례가 있어 `animation.ready`를 기다리게 수정했습니다. SVG 경계 검증과 34px 회귀에서 발견한 그리드 높이 문제를 보정했습니다. 프레임 촬영은 두 번째 주기의 지정 시점을 사용해 30개 조합의 양쪽 눈이 각각 설정한 상태인지 확인합니다.
- 14:29 KST · Node 24.23.0에서 `npm run lint` 성공, `npm run test` 786/786, `npm run build` 성공. Vite 메인 청크 경고는 514.97 kB입니다.
- 14:29 KST · `npm run test:e2e -- --config <4188 임시 설정> animalMotion.spec.js cosmetics.spec.js --output <임시 경로>` 7/7. 실제 Chromium 프레임을 5.7초 동안 읽어 30개 조합의 눈·몸과 보조 움직임을 확인했습니다.
- 14:29~14:34 KST · `npm run test:e2e -- --config <포트별 임시 설정> --shard=<1/2 또는 2/2> --output <임시 경로>` Chromium 35/35. 4189의 1/2 구간 23/23, 4190의 2/2 구간 12/12입니다. 임시 설정은 저장소의 Playwright 설정을 가져와 테스트 서버 포트와 테스트 경로만 지정했습니다.
- 14:31 KST · `npm run test:e2e -- --config <4188 임시 설정> animalMotion.spec.js -g "모바일 게임과 관전" --output <임시 경로>` 1/1. 모바일에서 내 자리를 화면 중앙에 둔 캡처를 저장했습니다.
- 14:34 KST · `npm run test:e2e -- --config <4188 임시 설정> turnExpansion.spec.js --output <임시 경로>` 2/2. 기존 시나리오에 실제 동물 테마를 장착했습니다. 첫 실행에서 모션을 검사하는 플레이어가 동작 줄이기 모드여서 해당 테스트의 미디어 설정을 수정한 뒤 다시 실행했습니다. 동물 카드의 보호막·리롤·융합과 융합 카드 표시를 확인했습니다.
- 14:34 KST · `npm run lint`, `git diff --check` 성공. 눈을 뜬 순간·감은 순간·다시 뜬 순간과 모바일·관전 캡처를 개발 문서에 연결했습니다.

## 직접 검증 범위

Chromium과 테스트 메모리 저장소를 사용했습니다. 모바일과 TV는 브라우저 뷰포트로 재현했고 탭 전환은 `visibilitychange`와 문서 숨김 상태로 재현했습니다. 실제 휴대폰·TV 하드웨어와 Safari·Firefox에서는 직접 실행하지 않았습니다. 운영 환경에서 사용되는 데이터나 배포 권한과 독립된 경로로 검증했습니다.
