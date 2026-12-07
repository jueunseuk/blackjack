# 가이드 디자인과 능력 시스템 개편

[요구사항 원문](ABILITY_GUIDE_UPDATE_REQUIREMENTS.md) · [이전 가이드 개편 체크포인트](GUIDE_REWRITE_CHECKPOINT.md) · [브라우저 화면 비교](ABILITY_GUIDE_VISUAL_REVIEW.md)

첨부 원문은 `4b992159-cf98-4c82-a6f9-4370fa9649ae/Pasted text.txt`입니다. 깨끗한 `feat/ability`의 `26f99c8`에서 시작했습니다. 같은 커밋의 이전 체크포인트에서 전체 검증 기록을 확인했습니다.

| Phase | 상태 | 구현과 검증 |
|---|---|---|
| 1 기존 구현 분석 | VERIFIED | 가이드·연출·능력·상품 카탈로그, 소유자 후보 응답, CAS와 영수증, 업적 지표와 관전 투영을 확인했습니다. |
| 2 가이드 디자인 | VERIFIED | 문서별 그룹 목차, 활성 위치·해시·포커스·동작 줄이기, 아이콘이 있는 제목과 사례의 카드·수치 전후 변화를 확인했습니다. |
| 3 대형 연출 | VERIFIED | 두 플레이어와 독립 관전 세션에서 수동·자동 닫기, 뒤쪽 버튼 차단, 대기열, 가이드 모달과 관전 설정을 확인했습니다. |
| 4 가격 | VERIFIED | 여섯 상품의 서버 가격·수량 구매·골드 부족·구형 가격 요청·기존 영수증 재전송을 확인했습니다. |
| 5 스페셜 선택 | VERIFIED | 카드·수량 CAS, 같은 후보 복구, 동시 요청과 응답 유실, 조건·덱·게임 취소, 이전 두 장 선택을 단위·HTTP·방 통합 테스트로 확인했습니다. |
| 6 선택 UI와 관전 | VERIFIED | 세 카드의 예상 점수와 확정, 공개된 카드·동물 장착·접근 권한을 세 브라우저 컨텍스트에서 확인했습니다. |
| 7 업적과 콘텐츠 | VERIFIED | 랜덤 고정 9종, Choice 합산, 스페셜 고정 5종, 기존 달성·미수령·수령·소급 진행을 확인했습니다. 가이드와 서버 규칙·API·업적 문서를 맞췄습니다. |
| 8 최종 검증 | VERIFIED | ESLint, 전체 Vitest 702개, 전체 Chromium 29개, 최종 화면 관련 Chromium 9개, Vite 빌드 및 Git 변경 검사가 통과했습니다. |

## 결정과 변경 파일

- `shared/abilities.js`, `server/game/{roundRules,abilities,abilityEffects,specialEffects}.js`, `server/services/{room,broadcast}.js`에서 규칙 버전 8과 스페셜 선택 `specialChoice`를 적용합니다. 규칙 6·7의 인벤토리, 대기 중인 두 후보, 결과와 버전은 당시 방식으로 처리합니다. 새 거래에서만 새 가격을 적용합니다.
- 후보 세 장과 능력 소비·사용 기록을 한 CAS로 확정합니다. 소유자 응답에서 `scoreHand`로 예상 점수를 계산합니다. 최종 선택 CAS에서는 한 장 추가, 두 장 폐기, 대기 해제와 공개 이벤트를 함께 기록합니다. 실패 전후의 CAS와 같은 요청 ID의 재시도를 검증했습니다.
- `server/achievements/{catalog,collectionMetrics,evaluators,metrics,service}.js`에서 변경한 업적 세 개의 정의 버전을 올렸습니다. 기존 업적 ID·집계·완료·수령과 백필 커서를 유지합니다. 능력 사용과 실제 카드 추가를 각각 한 번 집계합니다.
- `src/guide/GuideContent.jsx`, `src/guide/documents/`, `src/pages/GuidePage.jsx`에 문서 내 탐색과 예시를 적용했습니다. `src/components/game/{AbilitySpotlight,GameAbilities}.jsx`, `src/hooks/useLiveCues.js`, 게임·상점·관전·전적 화면이 공통 능력 ID와 메타데이터를 읽습니다. 자세히 보기는 가이드의 동일한 본문을 불러옵니다.
- `tests/integration/specialChoice.test.js`, `tests/e2e/abilityChoice.spec.js`와 기존 능력·업적·거래·관전·시뮬레이션 테스트에서 후보 비공개, 예약·선택 원자성 및 기존 기록 보존을 다룹니다.

## 실제 검증

시각은 2026-12-07 KST입니다. Node.js 24.23.0과 격리된 메모리 저장소를 사용했습니다.

| 시각 | 실행 | 결과 |
|---|---|---|
| 20:26~20:27 | 로컬 Chromium 캡처 | 기존 문서·상점·게임의 수정 전 화면을 `26f99c8`에서 촬영했습니다. |
| 20:51~20:52 | `npm run test -- tests/unit/abilities.test.js tests/unit/specialAbilities.test.js tests/unit/achievements.test.js tests/integration/specialChoice.test.js tests/integration/http.test.js tests/integration/room.test.js tests/integration/achievements.test.js tests/integration/spectate.test.js` | 선택 검증 490/490. |
| 20:53~20:54 | `npm run test:e2e -- tests/e2e/guide.spec.js tests/e2e/abilityChoice.spec.js tests/e2e/shop.spec.js` | 선택 브라우저 검증 7/7. |
| 20:57~21:03 | 첫 `npm run test:e2e` | 28/29. 전적에 규칙 버전 8의 2인 대결 이름을 등록한 뒤 설정 브라우저 테스트를 재실행했습니다. |
| 21:00 | 첫 `npm run test`, `npm run lint`, `npm run build` | Vitest 701/702, ESLint·빌드 성공. 스페셜 능력 시뮬레이션에서 실제 후보 확정을 거치도록 수정했습니다. |
| 21:00:54 | `npm run test -- tests/simulation/strategy.test.js` | 4/4. 수정한 시뮬레이션이 여섯 스페셜 능력을 다룹니다. |
| 21:03:58 | `npm run test`, `npm run lint`, `npm run build` | Vitest 702/702, ESLint·빌드 성공. |
| 21:04~21:05 | `npm run test:e2e -- tests/e2e/settings.spec.js` | 2/2. 전적 표시와 두 종류의 초기화를 검증했습니다. |
| 21:05:13~21:10:32 | `npm run test:e2e` | 전체 Chromium 29/29. 실행 중 시각 보정이 반영되어 해당 화면은 별도로 재검증했습니다. |
| 21:07 | 로컬 Chromium 캡처와 320·360·390px 가로 넘침 검사 | 수정 후 문서·게임·상점·TV 화면을 캡처했습니다. 캡처를 대조하고 능력 이름 크기와 후보 선택 패널의 위치를 보정한 결과를 저장했습니다. |
| 21:09:22 | `npm run test -- tests/unit/abilities.test.js tests/unit/specialAbilities.test.js tests/unit/achievements.test.js` | 관련 단위 328/328. |
| 21:09:22 | `npm run test -- tests/integration/specialChoice.test.js tests/integration/http.test.js tests/integration/room.test.js tests/integration/achievements.test.js tests/integration/spectate.test.js` | 관련 통합 162/162. |
| 21:10:47 | `npm run lint`, `npm run test`, `npm run build` | 시각 보정 후 ESLint, Vitest 702/702, Vite 빌드 성공. |
| 21:10:47~21:12:16 | `npm run test:e2e -- tests/e2e/abilityChoice.spec.js tests/e2e/guide.spec.js tests/e2e/cosmetics.spec.js tests/e2e/spectate.spec.js --output <격리 임시 경로>` | 화면 관련 재검증 9/9. 후보·독립 닫기·자동 종료, 가이드, 카드 디자인과 관전을 확인했습니다. |
| 21:12 | `git -c core.safecrlf=false diff --check` 및 문서 링크·원본 대조 | Git 변경 검사 성공. 비교 문서가 가리키는 이미지 26개와 이전 체크포인트 원본을 확인했습니다. |

요청 범위에 남은 작업은 없습니다. 모바일·TV 실기기, Chromium 외 브라우저, 실제 Upstash Redis와 Vercel은 직접 검증하지 않았습니다. 운영 데이터에 접근하거나 푸시·배포하지 않았습니다.
