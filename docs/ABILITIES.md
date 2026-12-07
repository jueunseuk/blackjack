# 능력 추가 방법

## 파일과 역할

| 파일 | 역할 |
| --- | --- |
| `shared/abilities.js` | 분류, 저장 ID, 이름, 효과와 조건 설명, 선택 방식, 색상, 희귀도, 활성 상태, 판매 여부 및 가격 |
| `server/game/abilityEffects.js` | 무작위로 지급하는 랜덤 능력의 조건과 효과 |
| `server/game/specialEffects.js` | 구매하는 스페셜 능력의 조건, 효과와 선택적인 정산 처리 |
| `server/game/abilities.js` | 공통 턴·능력 봉쇄·두 분류별 사용 제한, 대상 검사, 차감과 이벤트 |
| `shared/scoring.js`, `server/game/engine.js` | 점수 평가, 승패와 확정 베팅 정산 |
| `src/components/abilities/AbilityCard.jsx` | 공통 카드와 타입별 SVG 모티브 |
| `src/components/game/AbilitySpotlight.jsx`, `src/hooks/useLiveCues.js` | 게임과 관전의 대형 연출, 표시 시간과 대기열 |
| `src/guide/catalog.js` | 가이드 문서의 경로, 순서와 관련 문서 |
| `src/guide/documents/abilities.jsx` | 카탈로그 ID를 앵커로 사용하는 능력별 가이드와 실전 예시 |

## 새 스페셜 능력

1. `shared/abilities.js`의 `SPECIAL_ABILITIES`에 고유 ID를 추가합니다. 한국어와 영어 이름, 효과, 조건, 대상 선택, 희귀도, 판매 여부와 가격을 채웁니다. 이 ID는 구매 영수증, 영구 보관함, 라운드 전적에 저장되므로 배포 뒤에도 동일하게 사용합니다. 판매만 내리려면 `purchasable`을 조정하고, 능력 자체를 막으려면 `enabled`를 조정합니다.
2. `server/game/specialEffects.js`에서 같은 ID에 `apply`를 등록합니다. 대상 후보나 카드 수 검사가 있으면 `availability`, 고유 입력 검사가 있으면 `validate`에 둡니다. 바뀐 핸드를 `affected`로 전달하면 공통 코드가 점수와 버스트를 재평가하고 공개 범위를 적용합니다. 무효화와 강탈은 정상 정산에서 `handStrength`가 승인할 때만 실효를 확정하는 예약 처리의 예입니다.
3. `AbilityCard.jsx`의 SVG 모티브와 아이콘에 같은 ID를 추가합니다. 기존 선택 방식은 게임 화면에서 바로 사용합니다. 새 입력 방식이 필요할 때만 `GameAbilities.jsx`와 `GamePage.jsx`에서 확장하고 서버 입력 검증도 함께 추가합니다. 상점 목록, 보관함과 가이드 카드의 이름·가격·희귀도는 카탈로그에서 읽습니다. `abilities.jsx`에 같은 ID의 상세 규칙과 실전 예시를 작성합니다.
4. `tests/unit/specialAbilities.test.js`에서 조건, 효과와 점수 경계값을 검증합니다. `tests/integration/http.test.js`에는 인증, 구매 가격, 수량 차감, 재전송과 실제 게임 결과를 검증하는 사례를 추가할 수 있습니다. 카드 선택이나 이동 동작은 Playwright에 추가합니다.

랜덤 능력은 `NORMAL_ABILITIES`와 `server/game/abilityEffects.js`의 같은 ID에 등록합니다. 활성 랜덤 능력은 새 게임의 무작위 지급에 같은 확률로 포함됩니다. 정산이나 조회에서는 저장된 규칙 버전과 ID로 효과를 결정합니다. 공개 후보에서 무작위로 뽑는 효과는 `pickTargets`와 CAS 재시도용 `prepare`를 활용할 수 있습니다.

랜덤 능력의 인스턴스 ID와 영구 스페셜 능력의 카탈로그 ID는 서로 다른 입력 필드를 사용합니다. 새 능력의 UI에는 공개 메타데이터, 승인된 대상 ID와 응답만 전달합니다. 상대의 숨은 카드·점수, 미사용 능력, 후보 카드와 덱 원본은 서버에서 보관합니다.

## 스페셜 선택

규칙 버전 8의 `specialChoice`는 공통 선택 경로에서 실제 덱 카드 세 장을 뽑아 보관합니다. 능력 한 개 차감, 스페셜 사용 표식, 후보와 요청 영수증을 한 CAS에 저장합니다. 후보의 `previewScore`는 확정 시 쓰는 `scoreHand`로 계산해 현재 소유 세션에만 반환합니다. 선택 요청은 저장된 후보 ID 한 장을 검증하고 공개 추가, 두 장 폐기, 대기 상태 해제와 요청 영수증을 같은 CAS에서 확정합니다. 이전 게임에서 `choice` ID와 두 장 후보는 저장된 규칙 버전으로 처리합니다. [API 계약](API.md) · [저장 구조](DATA_MODEL.md)

게임 및 관전 대형 연출에서는 서버가 확정한 능력과 공개 효과만 표시합니다. 랜덤은 4초, 스페셜은 5초 동안 읽을 수 있고 자동 종료합니다. 자세히 보기는 앵커 ID로 기존 가이드의 설명과 예시를 불러옵니다. [관전 화면](LIVE_BOARD.md)

## 재화 거래 검증

- 게임 종료, 세션 변경과 초기화에도 적립 경계, 재화, 보관함과 영구 영수증을 보존하는지 검증합니다.
- 스페셜 구매와 골드 교환, 파산 구제는 공통 거래 경로를 사용합니다. 상점 거래를 별도 일반 내역과 영구 영수증으로 저장합니다. 지급할 칩과 차감할 골드, 영구 보유 수량은 하나의 CAS에서 갱신합니다.
- 라운드의 능력 효과, 분류별 사용 표식과 영구 아이템 차감은 같은 CAS에서 반영합니다. 잘못된 입력, 이전 라운드, 응답 유실과 동시 요청을 각각 검증합니다.
- 미발동 반환은 정상 점수 비교에서 정산·전적과 함께 처리합니다. 동일한 라운드를 재전송해 수량이 두 번 반환되지 않는지 확인합니다.
- `npm run lint`, `npm run test`, `npm run test:e2e`, `npm run build`를 실행합니다. 거래와 초기화 검증은 격리한 Redis 환경에서 진행합니다.
