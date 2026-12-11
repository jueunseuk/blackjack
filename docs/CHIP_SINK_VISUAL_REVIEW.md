# 칩 경제 화면 검증

2026년 12월 11일 격리 Chromium에서 촬영했습니다. 모바일은 390×844, 관전판은 1920×1080입니다. 플레이어, 지갑과 카드는 테스트 데이터입니다.

| 화면 | 확인한 내용 |
|---|---|
| [재추첨 확인](chip-sink-screens/mobile-reroll-confirmation.jpg) | 100칩에서 50칩 차감 예정, 남은 이용 횟수, 취소와 확정 |
| [재추첨 완료](chip-sink-screens/mobile-reroll-complete.jpg) | 교체된 카드, 50칩 차감, 남은 횟수 0/1 및 유지된 목표 점수 |
| [칩 부족](chip-sink-screens/mobile-insufficient-chips.jpg) | 49칩 잔액에서 비활성화된 버튼과 설명 |
| [최소 수수료](chip-sink-screens/mobile-minimum-fee.jpg) | 10칩 베팅 승리의 원금·배당·수수료·최종 19칩과 순이익 9칩 |
| [전적 상세](chip-sink-screens/mobile-settlement-history.jpg) | 확정 베팅, 원금, 승리 배당, 수수료 및 순손익 |
| [관전 현황판](chip-sink-screens/tv-settlement-fee.jpg) | 양쪽 공개 결과, 승리 배당·수수료·실제 지급, 정산 순손익과 피드 |
| [정산 가이드](chip-sink-screens/mobile-fee-guide.jpg) | 수수료 정책과 100칩 정산 실전 예시 |
| [재추첨 가이드](chip-sink-screens/mobile-reroll-guide.jpg) | 이용 순서와 비용, 이름이 비슷한 카드 능력의 대상 비교 |

자동 브라우저 테스트에서 재추첨 카드가 45ms 간격으로 등장하고 첫 베팅 이후 구매가 잠기는 것을 확인했습니다. 새 HTML 모달과 게임 본문을 390px 화면에서 확인했으며, 좁은 화면의 공통 헤더는 기존과 같이 일부 링크가 줄바꿈됩니다.
