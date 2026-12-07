# 가이드와 능력 화면 비교

2026년 12월 7일에 격리 Chromium에서 테스트 데이터로 촬영했습니다. 수정 전은 `26f99c8`, 수정 후는 현재 작업 트리입니다. 가이드 1440×960, 게임 1100×900, 모바일 390×844, 관전 1920×1080입니다. 상점 수정 후 화면은 여섯 상품의 가격을 담기 위해 페이지 전체를 캡처했습니다.

| 비교 화면 | 수정 전 | 수정 후 |
|---|---|---|
| 랜덤 능력 목차 | [기존 목차](ability-guide-comparison/before-contents.jpg) | [시스템 이해·능력 9종·관련 정보](ability-guide-comparison/after-contents.jpg) |
| 능력 제목과 간격 | [기존 되돌리기 섹션](ability-guide-comparison/before-section.jpg) | [아이콘·한영 제목과 다음 섹션 구분선](ability-guide-comparison/after-section.jpg) |
| 재추첨 실전 예시 | [기존 텍스트 예시](ability-guide-comparison/before-example.jpg) | [마지막 공개 카드 변경과 27점에서 17점으로 복구](ability-guide-comparison/after-example.jpg) |
| 스페셜 능력 연출 | [기존 정밀 보정 연출](ability-guide-comparison/before-spotlight.jpg) | [정밀 보정 효과·진행 바·닫기·자세히 보기](ability-guide-comparison/after-spotlight.jpg) |
| 선택 후보 화면 | [이전 랜덤 선택 두 장](ability-guide-comparison/before-choice.jpg) | [스페셜 선택 세 장과 예상 점수·확정 버튼](ability-guide-comparison/after-choice.jpg) |
| 스페셜 능력 상점 | [기존 상품과 가격](ability-guide-comparison/before-shop.jpg) | [여섯 상품과 조정된 가격](ability-guide-comparison/after-shop.jpg) |
| 스페셜 능력 목차 | [기존 목차](ability-guide-comparison/before-special-toc.jpg) | [구매·안전 발동·능력 6종](ability-guide-comparison/after-special-toc.jpg) |
| 랜덤 이벤트 목차 | [기존 목차](ability-guide-comparison/before-event-toc.jpg) | [발생 조건과 이벤트 5종](ability-guide-comparison/after-event-toc.jpg) |
| 폴드와 재화 변화 | [기존 정산 예시](ability-guide-comparison/before-wager.jpg) | [양쪽 잔액의 전후 변화와 정산표](ability-guide-comparison/after-wager.jpg) |
| 모바일 가이드 | [기존 모바일 재추첨 문서](ability-guide-comparison/before-mobile.jpg) | [재추첨 제목과 세로 흐름](ability-guide-comparison/after-mobile.jpg) · [카드·점수 예시 전체](ability-guide-comparison/after-mobile-example.jpg) |

## 게임과 관전에서 확인한 화면

- 안전 발동에서 핸드 강도를 비교하는 조건과 반환·폴드·취소의 처리 내용을 확인했습니다. [안전 발동 설명](ability-guide-comparison/after-safe-effects.jpg)
- 게임 중 연출에서 자세히 보기를 열어 가이드의 사용 조건과 점수 예시를 읽고 같은 라운드로 돌아갔습니다. [게임 내 모달](ability-guide-comparison/after-details.jpg)
- 랜덤 연출에는 사용자와 효과, 남은 시간이 함께 표시됩니다. [황금의 축복](ability-guide-comparison/after-random-spotlight.jpg)
- 모바일에서 후보의 랭크·문양과 예상 점수 세 개가 한 줄에 표시됩니다. 선택한 후보 테두리와 확정 버튼, 목표 달성·초과·유효 점수를 구분하는 문구를 확인했습니다. 가이드와 후보 화면의 가로 넘침은 320·360·390px에서 검사했습니다. [후보와 확정 버튼](ability-guide-comparison/after-choice-mobile.jpg)
- 관전 현황판에서 플레이어의 스페셜 선택 사용과 대기 상태가 보였습니다. 후보는 소유자 화면에만 나타났고 선택 결과가 확정되자 관전 화면에서 해당 카드 한 장을 확인했습니다. [TV 화면의 스페셜 선택](ability-guide-comparison/after-tv-choice.jpg)
