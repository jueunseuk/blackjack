# 운영 업적 목록

개인 142개, 함께 40개로 총 182개입니다. 보상 단위는 일반 칩입니다. 함께 업적의 보상은 프로필당 수량입니다. 아래 목표는 해당 지표의 판정 기준입니다. 예를 들어 트리플 세븐은 카드 세 장을 확인한 정산을 한 번 달성하는 조건입니다. [요구사항 원문](ACHIEVEMENTS_V2_REQUIREMENTS.md) · [구현과 소급 정책](ACHIEVEMENTS.md)

| 카테고리 | 개인 | 함께 | 전체 |
|---|---:|---:|---:|
| 플레이 | 7 | 7 | 14 |
| 점수 | 13 | 8 | 21 |
| 승패 | 10 | 4 | 14 |
| 연속 기록 | 7 | 0 | 7 |
| 베팅 | 12 | 5 | 17 |
| 카드 | 11 | 1 | 12 |
| 마이너스 카드 | 8 | 0 | 8 |
| 랜덤 능력 | 18 | 5 | 23 |
| 스페셜 능력 | 12 | 2 | 14 |
| 랜덤 이벤트 | 9 | 2 | 11 |
| 상점 | 8 | 0 | 8 |
| 재화 | 19 | 0 | 19 |
| 꾸미기 | 4 | 4 | 8 |
| 수집 | 4 | 2 | 6 |
| 기타 | 0 | 0 | 0 |

## 소급 범위 읽기

- **영구 자료**는 보존된 전체 구매·교환·구제 영수증, 현재 영구 동물 소유권 또는 누적 무료 지급 장부로 복원합니다. 예전 고정 무료 칩은 실제 구간 수가 확인되는 분량을 인정합니다.
- **정산 근거**는 보존된 전적, 해당 통계 또는 기존 장부에서 증명되는 범위입니다. 보존된 정상 정산에 최종 카드와 점수가 있으면 조합도 복원합니다. 공동 조건에는 같은 라운드 양측 전적이 필요합니다.
- **연속 전적**은 순서가 확인되는 구간을 사용합니다. **행동 근거**는 이전 장부의 취소와 구별 가능한 확정 횟수, 전적에 남은 최소 횟수와 이후 실시간 수집을 사용합니다. 추가 원금만 남은 라운드는 최소 한 번입니다.
- **상태 관측**은 현재 인벤토리, 당시 장착 영수증이나 같은 라운드에 고정된 양측 장착 등 조건을 입증하는 상태를 사용합니다. 각각 다른 시점의 최고 기록을 합쳐 동시 장착을 만들지 않습니다. **잔액 관측**은 저장된 잔액과 관측된 최고치를 사용합니다.
- **순서 수집**은 최초 구성 유지, 마이너스 카드가 일으킨 복구, 두 사람의 동일 라운드 복구처럼 최종 스냅샷만으로 확인할 수 없는 사건입니다. 해당 순서를 추적한 라운드부터 인정합니다.

## 개인 업적

| ID | 이름 | 카테고리 | 달성 조건 | 지표 | 평가 | 목표 | 칩 | 소급 |
|---|---|---|---|---|---|---:|---:|---|
| `PERSONAL_PLAY_ROUNDS_COMPLETED_1` | 첫걸음 | 플레이 | 누적 1라운드 완료 | `play.roundsCompleted` | SELF | 1 | 5 | 정산 근거 |
| `PERSONAL_PLAY_ROUNDS_COMPLETED_10` | 익숙해지는 중 | 플레이 | 누적 10라운드 완료 | `play.roundsCompleted` | SELF | 10 | 10 | 정산 근거 |
| `PERSONAL_PLAY_ROUNDS_COMPLETED_50` | 즐거운 취미 | 플레이 | 누적 50라운드 완료 | `play.roundsCompleted` | SELF | 50 | 20 | 정산 근거 |
| `PERSONAL_PLAY_ROUNDS_COMPLETED_100` | 블랙잭 애호가 | 플레이 | 누적 100라운드 완료 | `play.roundsCompleted` | SELF | 100 | 30 | 정산 근거 |
| `PERSONAL_PLAY_ROUNDS_COMPLETED_500` | 숙련된 플레이어 | 플레이 | 누적 500라운드 완료 | `play.roundsCompleted` | SELF | 500 | 50 | 정산 근거 |
| `PERSONAL_PLAY_ROUNDS_COMPLETED_1000` | 블랙잭 마스터 | 플레이 | 누적 1,000라운드 완료 | `play.roundsCompleted` | SELF | 1000 | 100 | 정산 근거 |
| `PERSONAL_PLAY_ROUNDS_COMPLETED_5000` | 끝없는 여정 | 플레이 | 누적 5,000라운드 완료 | `play.roundsCompleted` | SELF | 5000 | 100 | 정산 근거 |
| `PERSONAL_NORMAL_WINS_1` | 첫 승리 | 승패 | 누적 1회 승리 | `normal.wins` | SELF | 1 | 5 | 정산 근거 |
| `PERSONAL_NORMAL_WINS_10` | 승리의 맛 | 승패 | 누적 10회 승리 | `normal.wins` | SELF | 10 | 10 | 정산 근거 |
| `PERSONAL_NORMAL_WINS_50` | 승부사 | 승패 | 누적 50회 승리 | `normal.wins` | SELF | 50 | 20 | 정산 근거 |
| `PERSONAL_NORMAL_WINS_100` | 백전백승 | 승패 | 누적 100회 승리 | `normal.wins` | SELF | 100 | 30 | 정산 근거 |
| `PERSONAL_NORMAL_WINS_500` | 승리의 역사 | 승패 | 누적 500회 승리 | `normal.wins` | SELF | 500 | 50 | 정산 근거 |
| `PERSONAL_NORMAL_WINS_1000` | 승리의 전설 | 승패 | 누적 1,000회 승리 | `normal.wins` | SELF | 1000 | 100 | 정산 근거 |
| `PERSONAL_NORMAL_LOSSES_10` | 다시 한번 | 승패 | 누적 10회 패배 | `normal.losses` | SELF | 10 | 5 | 정산 근거 |
| `PERSONAL_NORMAL_LOSSES_100` | 포기하지 않는 마음 | 승패 | 누적 100회 패배 | `normal.losses` | SELF | 100 | 20 | 정산 근거 |
| `PERSONAL_RESULT_PUSHES_10` | 막상막하 | 승패 | 누적 10회 무승부 | `result.pushes` | SELF | 10 | 10 | 정산 근거 |
| `PERSONAL_RESULT_PUSHES_50` | 팽팽한 승부 | 승패 | 누적 50회 무승부 | `result.pushes` | SELF | 50 | 20 | 정산 근거 |
| `PERSONAL_NORMAL_WIN_STREAK_2` | 좋은 흐름 | 연속 기록 | 2연승 달성 | `normal.winStreak` | SELF | 2 | 5 | 연속 전적 |
| `PERSONAL_NORMAL_WIN_STREAK_3` | 기세등등 | 연속 기록 | 3연승 달성 | `normal.winStreak` | SELF | 3 | 10 | 연속 전적 |
| `PERSONAL_NORMAL_WIN_STREAK_5` | 멈출 수 없어 | 연속 기록 | 5연승 달성 | `normal.winStreak` | SELF | 5 | 20 | 연속 전적 |
| `PERSONAL_NORMAL_WIN_STREAK_7` | 무적의 순간 | 연속 기록 | 7연승 달성 | `normal.winStreak` | SELF | 7 | 30 | 연속 전적 |
| `PERSONAL_NORMAL_WIN_STREAK_10` | 전설적인 연승 | 연속 기록 | 10연승 달성 | `normal.winStreak` | SELF | 10 | 50 | 연속 전적 |
| `PERSONAL_NORMAL_RECOVERY_3` | 다시 일어서다 | 연속 기록 | 3연패 이상 이후 승리 | `normal.recovery` | SELF | 3 | 10 | 연속 전적 |
| `PERSONAL_NORMAL_RECOVERY_5` | 반전의 시작 | 연속 기록 | 5연패 이상 이후 승리 | `normal.recovery` | SELF | 5 | 20 | 연속 전적 |
| `PERSONAL_SCORE_TARGETS_REACHED_1` | 완벽한 순간 | 점수 | 목표 점수 정확히 1회 달성 | `score.targetsReached` | SELF | 1 | 5 | 정산 근거 |
| `PERSONAL_SCORE_TARGETS_REACHED_10` | 정교한 계산 | 점수 | 목표 점수 정확히 10회 달성 | `score.targetsReached` | SELF | 10 | 10 | 정산 근거 |
| `PERSONAL_SCORE_TARGETS_REACHED_50` | 완벽주의자 | 점수 | 목표 점수 정확히 50회 달성 | `score.targetsReached` | SELF | 50 | 20 | 정산 근거 |
| `PERSONAL_SCORE_TARGETS_REACHED_100` | 계산의 달인 | 점수 | 목표 점수 정확히 100회 달성 | `score.targetsReached` | SELF | 100 | 30 | 정산 근거 |
| `PERSONAL_SCORE_TARGETS_REACHED_500` | 오차 없는 승부 | 점수 | 목표 점수 정확히 500회 달성 | `score.targetsReached` | SELF | 500 | 100 | 정산 근거 |
| `PERSONAL_SCORE_ONE_BELOW_WINS_1` | 아슬아슬 | 점수 | 목표 점수보다 1점 낮게 승리 | `score.oneBelowWins` | SELF | 1 | 5 | 정산 근거 |
| `PERSONAL_SCORE_NATURAL_WINS_1` | 행운의 두 장 | 점수 | Natural로 1회 승리 | `score.naturalWins` | SELF | 1 | 10 | 정산 근거 |
| `PERSONAL_SCORE_NATURAL_WINS_10` | 타고난 행운 | 점수 | Natural로 10회 승리 | `score.naturalWins` | SELF | 10 | 20 | 정산 근거 |
| `PERSONAL_SCORE_NATURAL_WINS_50` | 선택받은 자 | 점수 | Natural로 50회 승리 | `score.naturalWins` | SELF | 50 | 50 | 정산 근거 |
| `PERSONAL_SCORE_TARGET_TYPES_21` | 숫자의 정복자 | 점수 | 15~35의 모든 목표 점수를 각각 정확히 달성 | `score.targetTypes` | SELF·개별식 | 21 | 100 | 정산 근거 |
| `PERSONAL_SCORE_ONE_POINT_WINS_1` | 한 끗 차이 | 점수 | 상대보다 정확히 1점 높은 유효 점수로 승리 | `score.onePointWins` | SELF | 1 | 10 | 정산 근거 |
| `PERSONAL_SCORE_ZERO_1` | 아무것도 없는 | 점수 | 최종 점수 정확히 0점으로 종료 | `score.zero` | SELF | 1 | 10 | 정산 근거 |
| `PERSONAL_SCORE_NEGATIVE_1` | 미지의 영역 | 점수 | 최종 점수 0점 미만으로 종료 | `score.negative` | SELF | 1 | 10 | 정산 근거 |
| `PERSONAL_BET_INITIAL_CONFIRMED_1` | 첫 베팅 | 베팅 | 초기 베팅 1회 확정 | `bet.initialConfirmed` | SELF | 1 | 5 | 정산 근거 |
| `PERSONAL_BET_INITIAL_CONFIRMED_50` | 꾸준한 승부 | 베팅 | 초기 베팅 50회 확정 | `bet.initialConfirmed` | SELF | 50 | 10 | 정산 근거 |
| `PERSONAL_BET_INITIAL_CONFIRMED_500` | 베팅의 달인 | 베팅 | 초기 베팅 500회 확정 | `bet.initialConfirmed` | SELF | 500 | 50 | 정산 근거 |
| `PERSONAL_SETTLED_BET_ADDITIONAL_CONFIRMED_1` | 판을 키우다 | 베팅 | 추가 베팅 1회 확정 | `settled.bet.additionalConfirmed` | SELF | 1 | 5 | 행동 근거 |
| `PERSONAL_SETTLED_BET_ADDITIONAL_CONFIRMED_20` | 한 번 더 | 베팅 | 추가 베팅 20회 확정 | `settled.bet.additionalConfirmed` | SELF | 20 | 10 | 행동 근거 |
| `PERSONAL_SETTLED_BET_ADDITIONAL_CONFIRMED_100` | 대담한 선택 | 베팅 | 추가 베팅 100회 확정 | `settled.bet.additionalConfirmed` | SELF | 100 | 30 | 행동 근거 |
| `PERSONAL_SETTLED_BET_CALLS_50` | 받아주지 | 베팅 | Call 50회 | `settled.bet.calls` | SELF | 50 | 20 | 행동 근거 |
| `PERSONAL_SETTLED_BET_RAISES_50` | 더 높이 | 베팅 | Raise 50회 | `settled.bet.raises` | SELF | 50 | 20 | 행동 근거 |
| `PERSONAL_BET_WAGERED_1000` | 천 칩의 여정 | 베팅 | 누적 1,000칩 베팅 | `bet.wagered` | SELF | 1000 | 10 | 정산 근거 |
| `PERSONAL_BET_WAGERED_10000` | 만 칩의 여정 | 베팅 | 누적 10,000칩 베팅 | `bet.wagered` | SELF | 10000 | 20 | 정산 근거 |
| `PERSONAL_BET_WAGERED_100000` | 십만 칩의 여정 | 베팅 | 누적 100,000칩 베팅 | `bet.wagered` | SELF | 100000 | 50 | 정산 근거 |
| `PERSONAL_BET_WAGERED_1000000` | 백만 칩의 여정 | 베팅 | 누적 1,000,000칩 베팅 | `bet.wagered` | SELF | 1000000 | 100 | 정산 근거 |
| `PERSONAL_SETTLED_CARDS_HITS_1` | 한 장 더 | 카드 | Hit 1회 | `settled.cards.hits` | SELF | 1 | 5 | 행동 근거 |
| `PERSONAL_SETTLED_CARDS_HITS_100` | 카드 수집가 | 카드 | Hit 100회 | `settled.cards.hits` | SELF | 100 | 10 | 행동 근거 |
| `PERSONAL_SETTLED_CARDS_HITS_1000` | 끝없는 선택 | 카드 | Hit 1,000회 | `settled.cards.hits` | SELF | 1000 | 50 | 행동 근거 |
| `PERSONAL_CARDS_ORIGINAL_WINS_1` | 신중한 결정 | 카드 | 최초 두 장만으로 승리 | `cards.originalWins` | SELF | 1 | 10 | 순서 수집 |
| `PERSONAL_CARDS_LONGEST_REAL_10` | 욕심쟁이 | 카드 | 실제 카드 10장 이상으로 라운드 종료 | `cards.longestReal` | SELF | 10 | 20 | 정산 근거 |
| `PERSONAL_CARDS_TRIPLE_SEVENS_1` | 트리플 세븐 | 카드 | 7 카드 3장 이상 동시 보유로 종료 | `cards.tripleSevens` | SELF | 1 | 20 | 정산 근거 |
| `PERSONAL_CARDS_FOUR_ACES_1` | 에이스의 축복 | 카드 | Ace 4장 이상 동시 보유로 종료 | `cards.fourAces` | SELF | 1 | 30 | 정산 근거 |
| `PERSONAL_CARDS_ROYAL_FAMILY_1` | 로열 패밀리 | 카드 | J, Q, K 동시 보유로 종료 | `cards.royalFamily` | SELF | 1 | 10 | 정산 근거 |
| `PERSONAL_CARDS_ALL_SUITS_1` | 네 가지 문양 | 카드 | 일반 문양 네 종류 동시 보유로 종료 | `cards.allSuits` | SELF | 1 | 10 | 정산 근거 |
| `PERSONAL_CARDS_ALL_SUIT_TYPES_1` | 오색 카드 | 카드 | 일반 문양 네 종류와 마이너스 카드 동시 보유로 종료 | `cards.allSuitTypes` | SELF | 1 | 20 | 정산 근거 |
| `PERSONAL_CARDS_FOUR_OF_AKIND_1` | 쌍둥이 가족 | 카드 | 동일 Rank의 실제 카드 4장 이상 동시 보유로 종료 | `cards.fourOfAKind` | SELF | 1 | 20 | 정산 근거 |
| `PERSONAL_SETTLED_NEGATIVE_GAINED_1` | 빼기의 시작 | 마이너스 카드 | 마이너스 카드 1회 획득 | `settled.negative.gained` | SELF | 1 | 5 | 행동 근거 |
| `PERSONAL_SETTLED_NEGATIVE_GAINED_50` | 빼기의 재미 | 마이너스 카드 | 마이너스 카드 50회 획득 | `settled.negative.gained` | SELF | 50 | 10 | 행동 근거 |
| `PERSONAL_SETTLED_NEGATIVE_GAINED_500` | 마이너스 전문가 | 마이너스 카드 | 마이너스 카드 500회 획득 | `settled.negative.gained` | SELF | 500 | 50 | 행동 근거 |
| `PERSONAL_CARDS_TRIO_1` | 마이너스 삼총사 | 마이너스 카드 | -1, -2, -3 실제 카드 동시 보유로 종료 | `cards.trio` | SELF | 1 | 20 | 정산 근거 |
| `PERSONAL_NEGATIVE_RECOVERY_WINS_1` | 기사회생 | 마이너스 카드 | 목표 초과 후 마이너스 카드로 복구하여 1회 승리 | `negative.recoveryWins` | SELF | 1 | 10 | 순서 수집 |
| `PERSONAL_NEGATIVE_RECOVERY_WINS_10` | 위기를 기회로 | 마이너스 카드 | 목표 점수를 초과한 뒤 실제 마이너스 카드로 복구하여 정상 승리 10회 | `negative.recoveryWins` | SELF | 10 | 20 | 순서 수집 |
| `PERSONAL_NEGATIVE_RECOVERY_WINS_50` | 역전의 달인 | 마이너스 카드 | 목표 점수를 초과한 뒤 실제 마이너스 카드로 복구하여 정상 승리 50회 | `negative.recoveryWins` | SELF | 50 | 50 | 순서 수집 |
| `PERSONAL_NEGATIVE_PERFECT_WINS_1` | 완벽한 복구 | 마이너스 카드 | 마이너스 카드로 정확한 목표 점수까지 복구하고 정확한 목표 점수로 승리 | `negative.perfectWins` | SELF | 1 | 30 | 순서 수집 |
| `PERSONAL_SETTLED_ABILITY_1` | 새로운 가능성 | 랜덤 능력 | 랜덤 능력 1회 사용 | `settled.ability` | SELF | 1 | 5 | 정산 근거 |
| `PERSONAL_SETTLED_ABILITY_10` | 능력 사용자 | 랜덤 능력 | 랜덤 능력 10회 사용 | `settled.ability` | SELF | 10 | 10 | 정산 근거 |
| `PERSONAL_SETTLED_ABILITY_50` | 능력 전문가 | 랜덤 능력 | 랜덤 능력 50회 사용 | `settled.ability` | SELF | 50 | 20 | 정산 근거 |
| `PERSONAL_SETTLED_ABILITY_100` | 능력의 달인 | 랜덤 능력 | 랜덤 능력 100회 사용 | `settled.ability` | SELF | 100 | 30 | 정산 근거 |
| `PERSONAL_SETTLED_ABILITY_500` | 능력 마스터 | 랜덤 능력 | 랜덤 능력 500회 사용 | `settled.ability` | SELF | 500 | 50 | 정산 근거 |
| `PERSONAL_ABILITY_VARIETY_5` | 다재다능 | 랜덤 능력 | 서로 다른 랜덤 능력 5종 사용 | `ability.variety` | SELF·개별식 | 5 | 20 | 정산 근거 |
| `PERSONAL_ABILITY_INITIAL_10` | 만능 플레이어 | 랜덤 능력 | 선택을 제외한 랜덤 능력 9종 모두 사용 | `ability.initial` | SELF·개별식 | 9 | 30 | 정산 근거 |
| `PERSONAL_ABILITY_UNUSED_WINS_10` | 실력으로 승부 | 랜덤 능력 | 랜덤·스페셜 능력을 모두 사용하지 않고 10회 승리 | `ability.unusedWins` | SELF | 10 | 10 | 정산 근거 |
| `PERSONAL_ABILITY_UNUSED_WINS_50` | 순수한 실력 | 랜덤 능력 | 랜덤·스페셜 능력을 모두 사용하지 않고 50회 승리 | `ability.unusedWins` | SELF | 50 | 30 | 정산 근거 |
| `PERSONAL_SETTLED_ABILITY_UNDO_10` | 없던 일로 | 랜덤 능력 | Undo 10회 사용 | `settled.ability.undo` | SELF | 10 | 10 | 정산 근거 |
| `PERSONAL_SETTLED_ABILITY_REDRAW_10` | 새로운 기회 | 랜덤 능력 | Redraw 10회 사용 | `settled.ability.redraw` | SELF | 10 | 10 | 정산 근거 |
| `PERSONAL_SETTLED_ABILITY_REVERSE_10` | 거꾸로 세상 | 랜덤 능력 | Reverse 10회 사용 | `settled.ability.reverse` | SELF | 10 | 10 | 정산 근거 |
| `PERSONAL_SETTLED_ABILITY_SWAP_10` | 바꿔 볼까 | 랜덤 능력 | Swap 10회 사용 | `settled.ability.swap` | SELF | 10 | 10 | 정산 근거 |
| `PERSONAL_SETTLED_ABILITY_COPY_10` | 데칼코마니 | 랜덤 능력 | Copy 10회 사용 | `settled.ability.copy` | SELF | 10 | 10 | 정산 근거 |
| `PERSONAL_SETTLED_ABILITY_ERASE_10` | 지우개 | 랜덤 능력 | Erase 10회 사용 | `settled.ability.erase` | SELF | 10 | 10 | 정산 근거 |
| `PERSONAL_SETTLED_ABILITY_GOLDEN_BLESSING_10` | 황금빛 축복 | 랜덤 능력 | Golden Blessing 10회 사용 | `settled.ability.goldenBlessing` | SELF | 10 | 10 | 정산 근거 |
| `PERSONAL_SETTLED_ABILITY_FORCED_DRAW_10` | 원치 않는 선물 | 랜덤 능력 | Forced Draw 10회 사용 | `settled.ability.forcedDraw` | SELF | 10 | 10 | 정산 근거 |
| `PERSONAL_SETTLED_ABILITY_DONATE_10` | 나눔의 미학 | 랜덤 능력 | Donate 10회 사용 | `settled.ability.donate` | SELF | 10 | 10 | 정산 근거 |
| `PERSONAL_SETTLED_SPECIAL_1` | 특별한 선택 | 스페셜 능력 | 스페셜 능력 1회 사용 | `settled.special` | SELF | 1 | 5 | 정산 근거 |
| `PERSONAL_SETTLED_SPECIAL_10` | 비장의 무기 | 스페셜 능력 | 스페셜 능력 10회 사용 | `settled.special` | SELF | 10 | 10 | 정산 근거 |
| `PERSONAL_SETTLED_SPECIAL_50` | 특별한 전략가 | 스페셜 능력 | 스페셜 능력 50회 사용 | `settled.special` | SELF | 50 | 30 | 정산 근거 |
| `PERSONAL_SETTLED_SPECIAL_100` | 스페셜 마스터 | 스페셜 능력 | 스페셜 능력 100회 사용 | `settled.special` | SELF | 100 | 50 | 정산 근거 |
| `PERSONAL_SPECIAL_INITIAL_5` | 모든 가능성 | 스페셜 능력 | 초기 스페셜 능력 5종 모두 사용 | `special.initial` | SELF·개별식 | 5 | 30 | 정산 근거 |
| `PERSONAL_SETTLED_ABILITY_CHOICE_10` | 선택의 순간 | 스페셜 능력 | 이전 랜덤 선택과 스페셜 선택을 합산해 10회 사용 | `special.choiceCombined` | SELF·개별식 | 10 | 10 | 정산 근거 |
| `PERSONAL_SPECIAL_INSURANCE_PAYOUTS_5` | 안전제일 | 스페셜 능력 | Insurance 보상 5회 실제 수령 | `special.insurancePayouts` | SELF | 5 | 10 | 정산 근거 |
| `PERSONAL_SETTLED_ACTIVATED_NULLIFY_5` | 무효 선언 | 스페셜 능력 | Nullify 5회 실제 발동 | `settled.activated.nullify` | SELF | 5 | 10 | 정산 근거 |
| `PERSONAL_SETTLED_SPECIAL_SURGICAL_REMOVAL_5` | 정교한 제거 | 스페셜 능력 | Surgical Removal 5회 사용 | `settled.special.surgicalRemoval` | SELF | 5 | 10 | 정산 근거 |
| `PERSONAL_SETTLED_SPECIAL_PRECISION_5` | 오차 수정 | 스페셜 능력 | Precision 5회 사용 | `settled.special.precision` | SELF | 5 | 10 | 정산 근거 |
| `PERSONAL_SETTLED_ACTIVATED_STEAL_5` | 내 카드로 | 스페셜 능력 | Steal 5회 실제 발동 | `settled.activated.steal` | SELF | 5 | 10 | 정산 근거 |
| `PERSONAL_ABILITY_COMBINED_WINS_1` | 준비된 전략 | 스페셜 능력 | 같은 라운드에서 랜덤·스페셜 능력을 각각 사용하고 승리 | `ability.combinedWins` | SELF | 1 | 20 | 정산 근거 |
| `PERSONAL_EVENT_ROUNDS_1` | 예상 밖의 순간 | 랜덤 이벤트 | 랜덤 이벤트 1회 경험 | `event.rounds` | SELF | 1 | 5 | 정산 근거 |
| `PERSONAL_EVENT_ROUNDS_50` | 변화무쌍 | 랜덤 이벤트 | 랜덤 이벤트 50회 경험 | `event.rounds` | SELF | 50 | 20 | 정산 근거 |
| `PERSONAL_EVENT_ROUNDS_200` | 혼돈에 익숙한 자 | 랜덤 이벤트 | 랜덤 이벤트 200회 경험 | `event.rounds` | SELF | 200 | 50 | 정산 근거 |
| `PERSONAL_EVENT_INITIAL_5` | 모든 운명 | 랜덤 이벤트 | 초기 랜덤 이벤트 5종 모두 경험 | `event.initial` | SELF·개별식 | 5 | 20 | 정산 근거 |
| `PERSONAL_EVENT_WINS_NEGATIVE_DAY_10` | 두 배의 마이너스 | 랜덤 이벤트 | 마이너스의 날 이벤트에서 10회 승리 | `event.wins.negativeDay` | SELF | 10 | 10 | 정산 근거 |
| `PERSONAL_EVENT_WINS_GOLDEN_CARD_10` | 황금빛 승리 | 랜덤 이벤트 | 황금 카드 이벤트에서 10회 승리 | `event.wins.goldenCard` | SELF | 10 | 10 | 정산 근거 |
| `PERSONAL_EVENT_LUCKY_PAYOUTS_10` | 행운의 주인공 | 랜덤 이벤트 | 행운의 숫자 추가 배당 10회 획득 | `event.luckyPayouts` | SELF | 10 | 20 | 정산 근거 |
| `PERSONAL_EVENT_WINS_LIMITED_CHOICE_10` | 제한 속의 자유 | 랜덤 이벤트 | 제한된 선택 이벤트에서 10회 승리 | `event.wins.limitedChoice` | SELF | 10 | 10 | 정산 근거 |
| `PERSONAL_EVENT_WINS_ABILITY_LOCK_10` | 능력은 필요 없어 | 랜덤 이벤트 | 능력 봉쇄 이벤트에서 10회 승리 | `event.wins.abilityLock` | SELF | 10 | 10 | 정산 근거 |
| `PERSONAL_SHOP_PRODUCTS_1` | 첫 쇼핑 | 상점 | 상품 최초 구매 | `shop.products` | SELF | 1 | 5 | 영구 자료 |
| `PERSONAL_SHOP_PRODUCTS_10` | 단골손님 | 상점 | 상품 구매 거래 10회 | `shop.products` | SELF | 10 | 10 | 영구 자료 |
| `PERSONAL_SHOP_PRODUCTS_50` | 우수 고객 | 상점 | 상품 구매 거래 50회 | `shop.products` | SELF | 50 | 20 | 영구 자료 |
| `PERSONAL_SHOP_PRODUCTS_100` | 쇼핑 마스터 | 상점 | 상품 구매 거래 100회 | `shop.products` | SELF | 100 | 30 | 영구 자료 |
| `PERSONAL_SHOP_SPECIAL_QUANTITY_10` | 전략적 소비 | 상점 | 스페셜 능력 누적 10개 구매 | `shop.specialQuantity` | SELF | 10 | 10 | 영구 자료 |
| `PERSONAL_SHOP_SPECIAL_QUANTITY_50` | 비밀 병기 창고 | 상점 | 스페셜 능력 누적 50개 구매 | `shop.specialQuantity` | SELF | 50 | 20 | 영구 자료 |
| `PERSONAL_SHOP_PRODUCT_GOLD_100` | 아낌없이 주는 골드 | 상점 | 상품 구매에 누적 100골드 소비 | `shop.productGold` | SELF | 100 | 20 | 영구 자료 |
| `PERSONAL_SHOP_PRODUCT_GOLD_1000` | 큰손 | 상점 | 상품 구매에 누적 1,000골드 소비 | `shop.productGold` | SELF | 1000 | 50 | 영구 자료 |
| `PERSONAL_WALLET_GOLD_EARNED_1` | 황금의 시작 | 재화 | 누적 1골드 획득 | `wallet.goldEarned` | SELF | 1 | 5 | 정산 근거 |
| `PERSONAL_WALLET_GOLD_EARNED_10` | 작은 부자 | 재화 | 누적 10골드 획득 | `wallet.goldEarned` | SELF | 10 | 10 | 정산 근거 |
| `PERSONAL_WALLET_GOLD_EARNED_100` | 황금 수집가 | 재화 | 누적 100골드 획득 | `wallet.goldEarned` | SELF | 100 | 20 | 정산 근거 |
| `PERSONAL_WALLET_GOLD_EARNED_1000` | 황금의 제왕 | 재화 | 누적 1,000골드 획득 | `wallet.goldEarned` | SELF | 1000 | 50 | 정산 근거 |
| `PERSONAL_SHOP_EXCHANGES_1` | 첫 환전 | 재화 | 골드로 칩 1회 교환 | `shop.exchanges` | SELF | 1 | 5 | 영구 자료 |
| `PERSONAL_WALLET_FREE_CHIPS_100` | 티끌 모아 태산 | 재화 | 무료 칩 누적 100개 획득 | `wallet.freeChips` | SELF | 100 | 10 | 영구 자료 |
| `PERSONAL_WALLET_FREE_CHIPS_1000` | 차곡차곡 | 재화 | 무료 칩 누적 1,000개 획득 | `wallet.freeChips` | SELF | 1000 | 20 | 영구 자료 |
| `PERSONAL_WALLET_FREE_CHIPS_10000` | 기다림의 결실 | 재화 | 무료 칩 누적 10,000개 획득 | `wallet.freeChips` | SELF | 10000 | 50 | 영구 자료 |
| `PERSONAL_SHOP_RESCUES_1` | 다시 시작 | 재화 | 파산 구제 최초 이용 | `shop.rescues` | SELF | 1 | 5 | 영구 자료 |
| `PERSONAL_WALLET_PEAK_CHIPS_1000` | 작은 저축 | 재화 | 칩 1,000개 보유 달성 | `wallet.peakChips` | SELF | 1000 | 5 | 잔액 관측 |
| `PERSONAL_WALLET_PEAK_CHIPS_5000` | 든든한 지갑 | 재화 | 칩 5,000개 보유 달성 | `wallet.peakChips` | SELF | 5000 | 10 | 잔액 관측 |
| `PERSONAL_WALLET_PEAK_CHIPS_10000` | 칩 부자 | 재화 | 칩 10,000개 보유 달성 | `wallet.peakChips` | SELF | 10000 | 20 | 잔액 관측 |
| `PERSONAL_WALLET_PEAK_CHIPS_50000` | 여유로운 승부 | 재화 | 칩 50,000개 보유 달성 | `wallet.peakChips` | SELF | 50000 | 50 | 잔액 관측 |
| `PERSONAL_WALLET_PEAK_GOLD_10` | 황금 저금통 | 재화 | 골드 10개 보유 달성 | `wallet.peakGold` | SELF | 10 | 5 | 잔액 관측 |
| `PERSONAL_WALLET_PEAK_GOLD_50` | 황금 창고 | 재화 | 골드 50개 보유 달성 | `wallet.peakGold` | SELF | 50 | 10 | 잔액 관측 |
| `PERSONAL_WALLET_PEAK_GOLD_100` | 황금 보물 | 재화 | 골드 100개 보유 달성 | `wallet.peakGold` | SELF | 100 | 20 | 잔액 관측 |
| `PERSONAL_WALLET_FREE_PERIODS_24` | 정각의 선물 | 재화 | 무료 칩 누적 24회 지급 | `wallet.freePeriods` | SELF | 24 | 5 | 영구 자료 |
| `PERSONAL_WALLET_FREE_PERIODS_168` | 꾸준한 기다림 | 재화 | 무료 칩 누적 168회 지급 | `wallet.freePeriods` | SELF | 168 | 10 | 영구 자료 |
| `PERSONAL_WALLET_FREE_PERIODS_720` | 시간의 선물 | 재화 | 무료 칩 누적 720회 지급 | `wallet.freePeriods` | SELF | 720 | 20 | 영구 자료 |
| `PERSONAL_WALLET_ANIMALS_OWNED_1` | 첫 번째 친구 | 수집 | 동물 1종 소유 | `wallet.animalsOwned` | SELF | 1 | 5 | 영구 자료 |
| `PERSONAL_WALLET_ANIMALS_OWNED_3` | 귀여운 친구들 | 수집 | 동물 3종 이상 소유 | `wallet.animalsOwned` | SELF | 3 | 10 | 영구 자료 |
| `PERSONAL_WALLET_INITIAL_ANIMALS_6` | 작은 동물원 | 수집 | 초기 동물 6종 모두 소유 | `wallet.initialAnimals` | SELF·개별식 | 6 | 20 | 영구 자료 |
| `PERSONAL_STYLE_FILLED_1` | 나만의 카드 | 꾸미기 | 동물 카드 스타일 최초 장착 | `style.filled` | SELF·개별식 | 1 | 5 | 상태 관측 |
| `PERSONAL_STYLE_SAME_5` | 통일된 취향 | 꾸미기 | 다섯 문양에 동일한 동물 장착 | `style.same` | SELF·개별식 | 5 | 10 | 상태 관측 |
| `PERSONAL_STYLE_VARIETY_5` | 다채로운 취향 | 꾸미기 | 다섯 문양에 서로 다른 동물 장착 | `style.variety` | SELF·개별식 | 5 | 10 | 상태 관측 |
| `PERSONAL_STYLE_FILLED_5` | 완벽한 꾸미기 | 꾸미기 | 다섯 문양에 모두 동물 스타일 장착 | `style.filled` | SELF·개별식 | 5 | 5 | 상태 관측 |
| `PERSONAL_WALLET_INITIAL_SPECIALS_5` | 능력 보관함 | 수집 | 초기 스페셜 능력 5종 동시 소유 | `wallet.initialSpecials` | SELF·개별식 | 5 | 10 | 상태 관측 |

## 함께 업적

| ID | 이름 | 카테고리 | 달성 조건 | 지표 | 평가 | 목표 | 칩 | 소급 |
|---|---|---|---|---|---|---:|---:|---|
| `COOPERATIVE_PLAY_ROUNDS_COMPLETED_1` | 우리의 첫 게임 | 플레이 | 함께 1라운드 완료 | `play.roundsCompleted` | GROUP | 1 | 5 | 정산 근거 |
| `COOPERATIVE_PLAY_ROUNDS_COMPLETED_10` | 함께하는 시간 | 플레이 | 함께 10라운드 완료 | `play.roundsCompleted` | GROUP | 10 | 10 | 정산 근거 |
| `COOPERATIVE_PLAY_ROUNDS_COMPLETED_50` | 우리만의 취미 | 플레이 | 함께 50라운드 완료 | `play.roundsCompleted` | GROUP | 50 | 20 | 정산 근거 |
| `COOPERATIVE_PLAY_ROUNDS_COMPLETED_100` | 소중한 백 번 | 플레이 | 함께 100라운드 완료 | `play.roundsCompleted` | GROUP | 100 | 30 | 정산 근거 |
| `COOPERATIVE_PLAY_ROUNDS_COMPLETED_500` | 쌓여가는 추억 | 플레이 | 함께 500라운드 완료 | `play.roundsCompleted` | GROUP | 500 | 50 | 정산 근거 |
| `COOPERATIVE_PLAY_ROUNDS_COMPLETED_1000` | 천 번의 추억 | 플레이 | 함께 1,000라운드 완료 | `play.roundsCompleted` | GROUP | 1000 | 100 | 정산 근거 |
| `COOPERATIVE_PLAY_ROUNDS_COMPLETED_5000` | 끝나지 않는 이야기 | 플레이 | 함께 5,000라운드 완료 | `play.roundsCompleted` | GROUP | 5000 | 100 | 정산 근거 |
| `COOPERATIVE_SCORE_SAME_VALID_1` | 마음이 통했어 | 점수 | 같은 라운드에서 동일한 유효 점수 달성 | `score.sameValid` | GROUP | 1 | 5 | 정산 근거 |
| `COOPERATIVE_SCORE_BOTH_EXACT_1` | 완벽한 두 사람 | 점수 | 같은 라운드에서 둘 다 정확한 목표 점수 달성 | `score.bothExact` | GROUP | 1 | 10 | 정산 근거 |
| `COOPERATIVE_SCORE_BOTH_EXACT_10` | 완벽한 호흡 | 점수 | 같은 정상 정산 라운드에서 두 사람 모두 목표 점수 정확히 달성 10회 | `score.bothExact` | GROUP | 10 | 20 | 정산 근거 |
| `COOPERATIVE_SCORE_BOTH_EXACT_50` | 환상의 호흡 | 점수 | 같은 정상 정산 라운드에서 두 사람 모두 목표 점수 정확히 달성 50회 | `score.bothExact` | GROUP | 50 | 50 | 정산 근거 |
| `COOPERATIVE_SCORE_BOTH_NATURAL_1` | 행운도 함께 | 점수 | 같은 라운드에서 둘 다 Natural 달성 | `score.bothNatural` | GROUP | 1 | 30 | 정산 근거 |
| `COOPERATIVE_SCORE_BOTH_ONE_BELOW_1` | 아슬아슬한 우리 | 점수 | 같은 라운드에서 둘 다 목표보다 정확히 1점 낮게 종료 | `score.bothOneBelow` | GROUP | 1 | 10 | 정산 근거 |
| `COOPERATIVE_SCORE_BOTH_RECOVERED_1` | 다시 돌아온 우리 | 점수 | 같은 라운드에서 둘 다 목표 점수를 초과했다가 유효 점수로 복구 | `score.bothRecovered` | GROUP | 1 | 20 | 순서 수집 |
| `COOPERATIVE_SCORE_TARGETS_REACHED_100` | 함께하는 완벽함 | 점수 | 두 사람 각각 정확한 목표 점수 100회 달성 | `score.targetsReached` | EACH | 100 | 30 | 정산 근거 |
| `COOPERATIVE_BET_INITIAL_CONFIRMED_1` | 의견 일치 | 베팅 | 초기 베팅이 확정된 라운드 최초 완료 | `bet.initialConfirmed` | GROUP | 1 | 5 | 정산 근거 |
| `COOPERATIVE_BET_ROUNDS_WITH_ADDITIONAL_20` | 대담한 두 사람 | 베팅 | 추가 베팅이 확정된 라운드 20회 완료 | `bet.roundsWithAdditional` | GROUP | 20 | 10 | 정산 근거 |
| `COOPERATIVE_BET_ROUNDS_WITH_ADDITIONAL_100` | 우리의 승부 | 베팅 | 추가 베팅이 확정된 라운드 100회 완료 | `bet.roundsWithAdditional` | GROUP | 100 | 30 | 정산 근거 |
| `COOPERATIVE_BET_WAGERED_10000` | 함께한 만 칩 | 베팅 | 공동 누적 베팅 10,000칩 | `bet.wagered` | SUM | 10000 | 20 | 정산 근거 |
| `COOPERATIVE_BET_WAGERED_100000` | 함께한 십만 칩 | 베팅 | 공동 누적 베팅 100,000칩 | `bet.wagered` | SUM | 100000 | 50 | 정산 근거 |
| `COOPERATIVE_ABILITY_BOTH_USED_1` | 능력자 커플 | 랜덤 능력 | 같은 라운드에서 둘 다 랜덤 능력 사용 | `ability.bothUsed` | GROUP | 1 | 5 | 정산 근거 |
| `COOPERATIVE_ABILITY_BOTH_USED_20` | 환상의 콤비 | 랜덤 능력 | 둘 다 랜덤 능력을 사용한 라운드 20회 완료 | `ability.bothUsed` | GROUP | 20 | 20 | 정산 근거 |
| `COOPERATIVE_SPECIAL_BOTH_USED_1` | 특별한 두 사람 | 스페셜 능력 | 같은 라운드에서 둘 다 스페셜 능력 사용 | `special.bothUsed` | GROUP | 1 | 10 | 정산 근거 |
| `COOPERATIVE_SPECIAL_BOTH_USED_10` | 비장의 승부 | 스페셜 능력 | 둘 다 스페셜 능력을 사용한 라운드 10회 완료 | `special.bothUsed` | GROUP | 10 | 20 | 정산 근거 |
| `COOPERATIVE_ABILITY_BOTH_COMBINED_1` | 모든 능력을 다해 | 랜덤 능력 | 같은 라운드에서 두 사람 모두 랜덤·스페셜 능력을 각각 사용 | `ability.bothCombined` | GROUP | 1 | 30 | 정산 근거 |
| `COOPERATIVE_ABILITY_BOTH_UNUSED_50` | 정정당당 | 랜덤 능력 | 두 사람 모두 어떤 능력도 사용하지 않은 정상 점수 정산 라운드 50회 완료 | `ability.bothUnused` | GROUP | 50 | 20 | 정산 근거 |
| `COOPERATIVE_ABILITY_INITIAL_10` | 능력의 정복자 | 랜덤 능력 | 두 사람 각각 선택을 제외한 랜덤 능력 9종 모두 사용 | `ability.initial` | EACH·개별식 | 9 | 30 | 정산 근거 |
| `COOPERATIVE_STYLE_MATCHES_1` | 커플 카드 | 꾸미기 | 동일한 문양 하나 이상에 두 사람 모두 동일한 동물 장착 | `style.matches` | GROUP·개별식 | 1 | 5 | 상태 관측 |
| `COOPERATIVE_STYLE_BOTH_FILLED_5` | 우리의 취향 | 꾸미기 | 두 사람 모두 다섯 문양에 동물 스타일 장착 | `style.bothFilled` | GROUP·개별식 | 5 | 10 | 상태 관측 |
| `COOPERATIVE_STYLE_MATCHES_5` | 커플 덱 | 꾸미기 | 두 사람의 다섯 문양 장착 스타일이 모두 동일하고 DEFAULT가 없음 | `style.matches` | GROUP·개별식 | 5 | 10 | 상태 관측 |
| `COOPERATIVE_STYLE_BOTH_VARIETY_5` | 각자의 취향 | 꾸미기 | 두 사람 모두 각자의 다섯 문양에 서로 다른 다섯 동물을 장착 | `style.bothVariety` | GROUP·개별식 | 5 | 10 | 상태 관측 |
| `COOPERATIVE_WALLET_COMMON_ANIMALS_3` | 귀여움은 두 배 | 수집 | 두 사람이 공통으로 소유한 동물 3종 이상 | `wallet.commonAnimals` | GROUP·개별식 | 3 | 10 | 영구 자료 |
| `COOPERATIVE_WALLET_INITIAL_ANIMALS_6` | 우리만의 동물원 | 수집 | 두 사람 모두 초기 동물 6종 소유 | `wallet.initialAnimals` | EACH·개별식 | 6 | 20 | 영구 자료 |
| `COOPERATIVE_RESULT_DRAW_ROUNDS_10` | 사이좋게 반반 | 승패 | 공동 무승부 10회 | `result.drawRounds` | GROUP | 10 | 10 | 정산 근거 |
| `COOPERATIVE_RESULT_DRAW_ROUNDS_50` | 양보 없는 승부 | 승패 | 공동 무승부 50회 | `result.drawRounds` | GROUP | 50 | 20 | 정산 근거 |
| `COOPERATIVE_EVENT_ROUNDS_100` | 예측 불가능 | 랜덤 이벤트 | 함께 랜덤 이벤트 100회 경험 | `event.rounds` | GROUP | 100 | 30 | 정산 근거 |
| `COOPERATIVE_EVENT_INITIAL_5` | 모든 순간을 함께 | 랜덤 이벤트 | 초기 랜덤 이벤트 5종 모두 함께 경험 | `event.initial` | GROUP·개별식 | 5 | 20 | 정산 근거 |
| `COOPERATIVE_CARDS_BOTH_SEVEN_1` | 카드에 진심인 우리 | 카드 | 같은 라운드에서 둘 다 실제 카드 7장 이상으로 종료 | `cards.bothSeven` | GROUP | 1 | 20 | 정산 근거 |
| `COOPERATIVE_NORMAL_WINS_100` | 영원한 라이벌 | 승패 | 두 사람 각각 정상 승리 100회 | `normal.wins` | EACH | 100 | 30 | 정산 근거 |
| `COOPERATIVE_NORMAL_WINS_500` | 최고의 라이벌 | 승패 | 두 사람 각각 정상 승리 500회 | `normal.wins` | EACH | 500 | 50 | 정산 근거 |
