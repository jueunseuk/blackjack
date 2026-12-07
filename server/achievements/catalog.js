import { customEvaluator } from "./evaluators.js";

const icons = { PLAY: "trophy", RESULT: "award", STREAK: "sparkles", SCORE: "target", BETTING: "chips", CARDS: "cards",
    NEGATIVE: "cards", ABILITY: "sparkles", SPECIAL_ABILITY: "sparkles", EVENT: "sparkles", SHOP: "chips", CURRENCY: "chips",
    COSMETICS: "collection", COLLECTION: "collection" };

const series = (scope, category, source, metric, entries) => entries.map(([id, name, description, target, chips, version = 1]) => {
    const domain = metric.startsWith("style.") || metric.startsWith("wallet.") ? "wallet" : metric.startsWith("shop.") ? "shop" : "game";
    return { id, name, description, scope, category, condition: { metric, source, operator: "GTE", target },
        reward: { type: "CHIPS", amount: chips }, version, enabled: true, retroactive: true, icon: icons[category],
        domains: [domain], evaluate: customEvaluator(metric, source, target) };
});

export const catalog = [
    ...series("PERSONAL", "PLAY", "SELF", "play.roundsCompleted", [
        ["PERSONAL_PLAY_ROUNDS_COMPLETED_1", "첫걸음", "누적 1라운드 완료", 1, 5],
        ["PERSONAL_PLAY_ROUNDS_COMPLETED_10", "익숙해지는 중", "누적 10라운드 완료", 10, 10],
        ["PERSONAL_PLAY_ROUNDS_COMPLETED_50", "즐거운 취미", "누적 50라운드 완료", 50, 20],
        ["PERSONAL_PLAY_ROUNDS_COMPLETED_100", "블랙잭 애호가", "누적 100라운드 완료", 100, 30],
        ["PERSONAL_PLAY_ROUNDS_COMPLETED_500", "숙련된 플레이어", "누적 500라운드 완료", 500, 50],
        ["PERSONAL_PLAY_ROUNDS_COMPLETED_1000", "블랙잭 마스터", "누적 1,000라운드 완료", 1000, 100],
        ["PERSONAL_PLAY_ROUNDS_COMPLETED_5000", "끝없는 여정", "누적 5,000라운드 완료", 5000, 100]
    ]),
    ...series("PERSONAL", "RESULT", "SELF", "normal.wins", [
        ["PERSONAL_NORMAL_WINS_1", "첫 승리", "누적 1회 승리", 1, 5],
        ["PERSONAL_NORMAL_WINS_10", "승리의 맛", "누적 10회 승리", 10, 10],
        ["PERSONAL_NORMAL_WINS_50", "승부사", "누적 50회 승리", 50, 20],
        ["PERSONAL_NORMAL_WINS_100", "백전백승", "누적 100회 승리", 100, 30],
        ["PERSONAL_NORMAL_WINS_500", "승리의 역사", "누적 500회 승리", 500, 50],
        ["PERSONAL_NORMAL_WINS_1000", "승리의 전설", "누적 1,000회 승리", 1000, 100]
    ]),
    ...series("PERSONAL", "RESULT", "SELF", "normal.losses", [
        ["PERSONAL_NORMAL_LOSSES_10", "다시 한번", "누적 10회 패배", 10, 5],
        ["PERSONAL_NORMAL_LOSSES_100", "포기하지 않는 마음", "누적 100회 패배", 100, 20]
    ]),
    ...series("PERSONAL", "RESULT", "SELF", "result.pushes", [
        ["PERSONAL_RESULT_PUSHES_10", "막상막하", "누적 10회 무승부", 10, 10],
        ["PERSONAL_RESULT_PUSHES_50", "팽팽한 승부", "누적 50회 무승부", 50, 20]
    ]),
    ...series("PERSONAL", "STREAK", "SELF", "normal.winStreak", [
        ["PERSONAL_NORMAL_WIN_STREAK_2", "좋은 흐름", "2연승 달성", 2, 5],
        ["PERSONAL_NORMAL_WIN_STREAK_3", "기세등등", "3연승 달성", 3, 10],
        ["PERSONAL_NORMAL_WIN_STREAK_5", "멈출 수 없어", "5연승 달성", 5, 20],
        ["PERSONAL_NORMAL_WIN_STREAK_7", "무적의 순간", "7연승 달성", 7, 30],
        ["PERSONAL_NORMAL_WIN_STREAK_10", "전설적인 연승", "10연승 달성", 10, 50]
    ]),
    ...series("PERSONAL", "STREAK", "SELF", "normal.recovery", [
        ["PERSONAL_NORMAL_RECOVERY_3", "다시 일어서다", "3연패 이상 이후 승리", 3, 10],
        ["PERSONAL_NORMAL_RECOVERY_5", "반전의 시작", "5연패 이상 이후 승리", 5, 20]
    ]),
    ...series("PERSONAL", "SCORE", "SELF", "score.targetsReached", [
        ["PERSONAL_SCORE_TARGETS_REACHED_1", "완벽한 순간", "목표 점수 정확히 1회 달성", 1, 5],
        ["PERSONAL_SCORE_TARGETS_REACHED_10", "정교한 계산", "목표 점수 정확히 10회 달성", 10, 10],
        ["PERSONAL_SCORE_TARGETS_REACHED_50", "완벽주의자", "목표 점수 정확히 50회 달성", 50, 20],
        ["PERSONAL_SCORE_TARGETS_REACHED_100", "계산의 달인", "목표 점수 정확히 100회 달성", 100, 30],
        ["PERSONAL_SCORE_TARGETS_REACHED_500", "오차 없는 승부", "목표 점수 정확히 500회 달성", 500, 100]
    ]),
    ...series("PERSONAL", "SCORE", "SELF", "score.oneBelowWins", [
        ["PERSONAL_SCORE_ONE_BELOW_WINS_1", "아슬아슬", "목표 점수보다 1점 낮게 승리", 1, 5]
    ]),
    ...series("PERSONAL", "SCORE", "SELF", "score.naturalWins", [
        ["PERSONAL_SCORE_NATURAL_WINS_1", "행운의 두 장", "Natural로 1회 승리", 1, 10],
        ["PERSONAL_SCORE_NATURAL_WINS_10", "타고난 행운", "Natural로 10회 승리", 10, 20],
        ["PERSONAL_SCORE_NATURAL_WINS_50", "선택받은 자", "Natural로 50회 승리", 50, 50]
    ]),
    ...series("PERSONAL", "SCORE", "SELF", "score.targetTypes", [
        ["PERSONAL_SCORE_TARGET_TYPES_21", "숫자의 정복자", "15~35의 모든 목표 점수를 각각 정확히 달성", 21, 100]
    ]),
    ...series("PERSONAL", "SCORE", "SELF", "score.onePointWins", [
        ["PERSONAL_SCORE_ONE_POINT_WINS_1", "한 끗 차이", "상대보다 정확히 1점 높은 유효 점수로 승리", 1, 10]
    ]),
    ...series("PERSONAL", "SCORE", "SELF", "score.zero", [
        ["PERSONAL_SCORE_ZERO_1", "아무것도 없는", "최종 점수 정확히 0점으로 종료", 1, 10]
    ]),
    ...series("PERSONAL", "SCORE", "SELF", "score.negative", [
        ["PERSONAL_SCORE_NEGATIVE_1", "미지의 영역", "최종 점수 0점 미만으로 종료", 1, 10]
    ]),
    ...series("PERSONAL", "BETTING", "SELF", "bet.initialConfirmed", [
        ["PERSONAL_BET_INITIAL_CONFIRMED_1", "첫 베팅", "초기 베팅 1회 확정", 1, 5],
        ["PERSONAL_BET_INITIAL_CONFIRMED_50", "꾸준한 승부", "초기 베팅 50회 확정", 50, 10],
        ["PERSONAL_BET_INITIAL_CONFIRMED_500", "베팅의 달인", "초기 베팅 500회 확정", 500, 50]
    ]),
    ...series("PERSONAL", "BETTING", "SELF", "settled.bet.additionalConfirmed", [
        ["PERSONAL_SETTLED_BET_ADDITIONAL_CONFIRMED_1", "판을 키우다", "추가 베팅 1회 확정", 1, 5],
        ["PERSONAL_SETTLED_BET_ADDITIONAL_CONFIRMED_20", "한 번 더", "추가 베팅 20회 확정", 20, 10],
        ["PERSONAL_SETTLED_BET_ADDITIONAL_CONFIRMED_100", "대담한 선택", "추가 베팅 100회 확정", 100, 30]
    ]),
    ...series("PERSONAL", "BETTING", "SELF", "settled.bet.calls", [
        ["PERSONAL_SETTLED_BET_CALLS_50", "받아주지", "Call 50회", 50, 20]
    ]),
    ...series("PERSONAL", "BETTING", "SELF", "settled.bet.raises", [
        ["PERSONAL_SETTLED_BET_RAISES_50", "더 높이", "Raise 50회", 50, 20]
    ]),
    ...series("PERSONAL", "BETTING", "SELF", "bet.wagered", [
        ["PERSONAL_BET_WAGERED_1000", "천 칩의 여정", "누적 1,000칩 베팅", 1000, 10],
        ["PERSONAL_BET_WAGERED_10000", "만 칩의 여정", "누적 10,000칩 베팅", 10000, 20],
        ["PERSONAL_BET_WAGERED_100000", "십만 칩의 여정", "누적 100,000칩 베팅", 100000, 50],
        ["PERSONAL_BET_WAGERED_1000000", "백만 칩의 여정", "누적 1,000,000칩 베팅", 1000000, 100]
    ]),
    ...series("PERSONAL", "CARDS", "SELF", "settled.cards.hits", [
        ["PERSONAL_SETTLED_CARDS_HITS_1", "한 장 더", "Hit 1회", 1, 5],
        ["PERSONAL_SETTLED_CARDS_HITS_100", "카드 수집가", "Hit 100회", 100, 10],
        ["PERSONAL_SETTLED_CARDS_HITS_1000", "끝없는 선택", "Hit 1,000회", 1000, 50]
    ]),
    ...series("PERSONAL", "CARDS", "SELF", "cards.originalWins", [
        ["PERSONAL_CARDS_ORIGINAL_WINS_1", "신중한 결정", "최초 두 장만으로 승리", 1, 10]
    ]),
    ...series("PERSONAL", "CARDS", "SELF", "cards.longestReal", [
        ["PERSONAL_CARDS_LONGEST_REAL_10", "욕심쟁이", "실제 카드 10장 이상으로 라운드 종료", 10, 20]
    ]),
    ...series("PERSONAL", "CARDS", "SELF", "cards.tripleSevens", [
        ["PERSONAL_CARDS_TRIPLE_SEVENS_1", "트리플 세븐", "7 카드 3장 이상 동시 보유로 종료", 1, 20]
    ]),
    ...series("PERSONAL", "CARDS", "SELF", "cards.fourAces", [
        ["PERSONAL_CARDS_FOUR_ACES_1", "에이스의 축복", "Ace 4장 이상 동시 보유로 종료", 1, 30]
    ]),
    ...series("PERSONAL", "CARDS", "SELF", "cards.royalFamily", [
        ["PERSONAL_CARDS_ROYAL_FAMILY_1", "로열 패밀리", "J, Q, K 동시 보유로 종료", 1, 10]
    ]),
    ...series("PERSONAL", "CARDS", "SELF", "cards.allSuits", [
        ["PERSONAL_CARDS_ALL_SUITS_1", "네 가지 문양", "일반 문양 네 종류 동시 보유로 종료", 1, 10]
    ]),
    ...series("PERSONAL", "CARDS", "SELF", "cards.allSuitTypes", [
        ["PERSONAL_CARDS_ALL_SUIT_TYPES_1", "오색 카드", "일반 문양 네 종류와 마이너스 카드 동시 보유로 종료", 1, 20]
    ]),
    ...series("PERSONAL", "CARDS", "SELF", "cards.fourOfAKind", [
        ["PERSONAL_CARDS_FOUR_OF_AKIND_1", "쌍둥이 가족", "동일 Rank의 실제 카드 4장 이상 동시 보유로 종료", 1, 20]
    ]),
    ...series("PERSONAL", "NEGATIVE", "SELF", "settled.negative.gained", [
        ["PERSONAL_SETTLED_NEGATIVE_GAINED_1", "빼기의 시작", "마이너스 카드 1회 획득", 1, 5],
        ["PERSONAL_SETTLED_NEGATIVE_GAINED_50", "빼기의 재미", "마이너스 카드 50회 획득", 50, 10],
        ["PERSONAL_SETTLED_NEGATIVE_GAINED_500", "마이너스 전문가", "마이너스 카드 500회 획득", 500, 50]
    ]),
    ...series("PERSONAL", "NEGATIVE", "SELF", "cards.trio", [
        ["PERSONAL_CARDS_TRIO_1", "마이너스 삼총사", "-1, -2, -3 실제 카드 동시 보유로 종료", 1, 20]
    ]),
    ...series("PERSONAL", "NEGATIVE", "SELF", "negative.recoveryWins", [
        ["PERSONAL_NEGATIVE_RECOVERY_WINS_1", "기사회생", "목표 초과 후 마이너스 카드로 복구하여 1회 승리", 1, 10],
        ["PERSONAL_NEGATIVE_RECOVERY_WINS_10", "위기를 기회로", "목표 점수를 초과한 뒤 실제 마이너스 카드로 복구하여 정상 승리 10회", 10, 20],
        ["PERSONAL_NEGATIVE_RECOVERY_WINS_50", "역전의 달인", "목표 점수를 초과한 뒤 실제 마이너스 카드로 복구하여 정상 승리 50회", 50, 50]
    ]),
    ...series("PERSONAL", "NEGATIVE", "SELF", "negative.perfectWins", [
        ["PERSONAL_NEGATIVE_PERFECT_WINS_1", "완벽한 복구", "마이너스 카드로 정확한 목표 점수까지 복구하고 정확한 목표 점수로 승리", 1, 30]
    ]),
    ...series("PERSONAL", "ABILITY", "SELF", "settled.ability", [
        ["PERSONAL_SETTLED_ABILITY_1", "새로운 가능성", "랜덤 능력 1회 사용", 1, 5],
        ["PERSONAL_SETTLED_ABILITY_10", "능력 사용자", "랜덤 능력 10회 사용", 10, 10],
        ["PERSONAL_SETTLED_ABILITY_50", "능력 전문가", "랜덤 능력 50회 사용", 50, 20],
        ["PERSONAL_SETTLED_ABILITY_100", "능력의 달인", "랜덤 능력 100회 사용", 100, 30],
        ["PERSONAL_SETTLED_ABILITY_500", "능력 마스터", "랜덤 능력 500회 사용", 500, 50]
    ]),
    ...series("PERSONAL", "ABILITY", "SELF", "ability.variety", [
        ["PERSONAL_ABILITY_VARIETY_5", "다재다능", "서로 다른 랜덤 능력 5종 사용", 5, 20]
    ]),
    ...series("PERSONAL", "ABILITY", "SELF", "ability.initial", [
        ["PERSONAL_ABILITY_INITIAL_10", "만능 플레이어", "선택을 제외한 랜덤 능력 9종 모두 사용", 9, 30, 2]
    ]),
    ...series("PERSONAL", "ABILITY", "SELF", "ability.unusedWins", [
        ["PERSONAL_ABILITY_UNUSED_WINS_10", "실력으로 승부", "랜덤·스페셜 능력을 모두 사용하지 않고 10회 승리", 10, 10],
        ["PERSONAL_ABILITY_UNUSED_WINS_50", "순수한 실력", "랜덤·스페셜 능력을 모두 사용하지 않고 50회 승리", 50, 30]
    ]),
    ...series("PERSONAL", "ABILITY", "SELF", "settled.ability.undo", [
        ["PERSONAL_SETTLED_ABILITY_UNDO_10", "없던 일로", "Undo 10회 사용", 10, 10]
    ]),
    ...series("PERSONAL", "ABILITY", "SELF", "settled.ability.redraw", [
        ["PERSONAL_SETTLED_ABILITY_REDRAW_10", "새로운 기회", "Redraw 10회 사용", 10, 10]
    ]),
    ...series("PERSONAL", "SPECIAL_ABILITY", "SELF", "special.choiceCombined", [
        ["PERSONAL_SETTLED_ABILITY_CHOICE_10", "선택의 순간", "이전 랜덤 선택과 스페셜 선택을 합산해 10회 사용", 10, 10, 2]
    ]),
    ...series("PERSONAL", "ABILITY", "SELF", "settled.ability.reverse", [
        ["PERSONAL_SETTLED_ABILITY_REVERSE_10", "거꾸로 세상", "Reverse 10회 사용", 10, 10]
    ]),
    ...series("PERSONAL", "ABILITY", "SELF", "settled.ability.swap", [
        ["PERSONAL_SETTLED_ABILITY_SWAP_10", "바꿔 볼까", "Swap 10회 사용", 10, 10]
    ]),
    ...series("PERSONAL", "ABILITY", "SELF", "settled.ability.copy", [
        ["PERSONAL_SETTLED_ABILITY_COPY_10", "데칼코마니", "Copy 10회 사용", 10, 10]
    ]),
    ...series("PERSONAL", "ABILITY", "SELF", "settled.ability.erase", [
        ["PERSONAL_SETTLED_ABILITY_ERASE_10", "지우개", "Erase 10회 사용", 10, 10]
    ]),
    ...series("PERSONAL", "ABILITY", "SELF", "settled.ability.goldenBlessing", [
        ["PERSONAL_SETTLED_ABILITY_GOLDEN_BLESSING_10", "황금빛 축복", "Golden Blessing 10회 사용", 10, 10]
    ]),
    ...series("PERSONAL", "ABILITY", "SELF", "settled.ability.forcedDraw", [
        ["PERSONAL_SETTLED_ABILITY_FORCED_DRAW_10", "원치 않는 선물", "Forced Draw 10회 사용", 10, 10]
    ]),
    ...series("PERSONAL", "ABILITY", "SELF", "settled.ability.donate", [
        ["PERSONAL_SETTLED_ABILITY_DONATE_10", "나눔의 미학", "Donate 10회 사용", 10, 10]
    ]),
    ...series("PERSONAL", "SPECIAL_ABILITY", "SELF", "settled.special", [
        ["PERSONAL_SETTLED_SPECIAL_1", "특별한 선택", "스페셜 능력 1회 사용", 1, 5],
        ["PERSONAL_SETTLED_SPECIAL_10", "비장의 무기", "스페셜 능력 10회 사용", 10, 10],
        ["PERSONAL_SETTLED_SPECIAL_50", "특별한 전략가", "스페셜 능력 50회 사용", 50, 30],
        ["PERSONAL_SETTLED_SPECIAL_100", "스페셜 마스터", "스페셜 능력 100회 사용", 100, 50]
    ]),
    ...series("PERSONAL", "SPECIAL_ABILITY", "SELF", "special.initial", [
        ["PERSONAL_SPECIAL_INITIAL_5", "모든 가능성", "초기 스페셜 능력 5종 모두 사용", 5, 30]
    ]),
    ...series("PERSONAL", "SPECIAL_ABILITY", "SELF", "special.insurancePayouts", [
        ["PERSONAL_SPECIAL_INSURANCE_PAYOUTS_5", "안전제일", "Insurance 보상 5회 실제 수령", 5, 10]
    ]),
    ...series("PERSONAL", "SPECIAL_ABILITY", "SELF", "settled.activated.nullify", [
        ["PERSONAL_SETTLED_ACTIVATED_NULLIFY_5", "무효 선언", "Nullify 5회 실제 발동", 5, 10]
    ]),
    ...series("PERSONAL", "SPECIAL_ABILITY", "SELF", "settled.special.surgicalRemoval", [
        ["PERSONAL_SETTLED_SPECIAL_SURGICAL_REMOVAL_5", "정교한 제거", "Surgical Removal 5회 사용", 5, 10]
    ]),
    ...series("PERSONAL", "SPECIAL_ABILITY", "SELF", "settled.special.precision", [
        ["PERSONAL_SETTLED_SPECIAL_PRECISION_5", "오차 수정", "Precision 5회 사용", 5, 10]
    ]),
    ...series("PERSONAL", "SPECIAL_ABILITY", "SELF", "settled.activated.steal", [
        ["PERSONAL_SETTLED_ACTIVATED_STEAL_5", "내 카드로", "Steal 5회 실제 발동", 5, 10]
    ]),
    ...series("PERSONAL", "SPECIAL_ABILITY", "SELF", "ability.combinedWins", [
        ["PERSONAL_ABILITY_COMBINED_WINS_1", "준비된 전략", "같은 라운드에서 랜덤·스페셜 능력을 각각 사용하고 승리", 1, 20]
    ]),
    ...series("PERSONAL", "EVENT", "SELF", "event.rounds", [
        ["PERSONAL_EVENT_ROUNDS_1", "예상 밖의 순간", "랜덤 이벤트 1회 경험", 1, 5],
        ["PERSONAL_EVENT_ROUNDS_50", "변화무쌍", "랜덤 이벤트 50회 경험", 50, 20],
        ["PERSONAL_EVENT_ROUNDS_200", "혼돈에 익숙한 자", "랜덤 이벤트 200회 경험", 200, 50]
    ]),
    ...series("PERSONAL", "EVENT", "SELF", "event.initial", [
        ["PERSONAL_EVENT_INITIAL_5", "모든 운명", "초기 랜덤 이벤트 5종 모두 경험", 5, 20]
    ]),
    ...series("PERSONAL", "EVENT", "SELF", "event.wins.negativeDay", [
        ["PERSONAL_EVENT_WINS_NEGATIVE_DAY_10", "두 배의 마이너스", "마이너스의 날 이벤트에서 10회 승리", 10, 10]
    ]),
    ...series("PERSONAL", "EVENT", "SELF", "event.wins.goldenCard", [
        ["PERSONAL_EVENT_WINS_GOLDEN_CARD_10", "황금빛 승리", "황금 카드 이벤트에서 10회 승리", 10, 10]
    ]),
    ...series("PERSONAL", "EVENT", "SELF", "event.luckyPayouts", [
        ["PERSONAL_EVENT_LUCKY_PAYOUTS_10", "행운의 주인공", "행운의 숫자 추가 배당 10회 획득", 10, 20]
    ]),
    ...series("PERSONAL", "EVENT", "SELF", "event.wins.limitedChoice", [
        ["PERSONAL_EVENT_WINS_LIMITED_CHOICE_10", "제한 속의 자유", "제한된 선택 이벤트에서 10회 승리", 10, 10]
    ]),
    ...series("PERSONAL", "EVENT", "SELF", "event.wins.abilityLock", [
        ["PERSONAL_EVENT_WINS_ABILITY_LOCK_10", "능력은 필요 없어", "능력 봉쇄 이벤트에서 10회 승리", 10, 10]
    ]),
    ...series("PERSONAL", "SHOP", "SELF", "shop.products", [
        ["PERSONAL_SHOP_PRODUCTS_1", "첫 쇼핑", "상품 최초 구매", 1, 5],
        ["PERSONAL_SHOP_PRODUCTS_10", "단골손님", "상품 구매 거래 10회", 10, 10],
        ["PERSONAL_SHOP_PRODUCTS_50", "우수 고객", "상품 구매 거래 50회", 50, 20],
        ["PERSONAL_SHOP_PRODUCTS_100", "쇼핑 마스터", "상품 구매 거래 100회", 100, 30]
    ]),
    ...series("PERSONAL", "SHOP", "SELF", "shop.specialQuantity", [
        ["PERSONAL_SHOP_SPECIAL_QUANTITY_10", "전략적 소비", "스페셜 능력 누적 10개 구매", 10, 10],
        ["PERSONAL_SHOP_SPECIAL_QUANTITY_50", "비밀 병기 창고", "스페셜 능력 누적 50개 구매", 50, 20]
    ]),
    ...series("PERSONAL", "SHOP", "SELF", "shop.productGold", [
        ["PERSONAL_SHOP_PRODUCT_GOLD_100", "아낌없이 주는 골드", "상품 구매에 누적 100골드 소비", 100, 20],
        ["PERSONAL_SHOP_PRODUCT_GOLD_1000", "큰손", "상품 구매에 누적 1,000골드 소비", 1000, 50]
    ]),
    ...series("PERSONAL", "CURRENCY", "SELF", "wallet.goldEarned", [
        ["PERSONAL_WALLET_GOLD_EARNED_1", "황금의 시작", "누적 1골드 획득", 1, 5],
        ["PERSONAL_WALLET_GOLD_EARNED_10", "작은 부자", "누적 10골드 획득", 10, 10],
        ["PERSONAL_WALLET_GOLD_EARNED_100", "황금 수집가", "누적 100골드 획득", 100, 20],
        ["PERSONAL_WALLET_GOLD_EARNED_1000", "황금의 제왕", "누적 1,000골드 획득", 1000, 50]
    ]),
    ...series("PERSONAL", "CURRENCY", "SELF", "shop.exchanges", [
        ["PERSONAL_SHOP_EXCHANGES_1", "첫 환전", "골드로 칩 1회 교환", 1, 5]
    ]),
    ...series("PERSONAL", "CURRENCY", "SELF", "wallet.freeChips", [
        ["PERSONAL_WALLET_FREE_CHIPS_100", "티끌 모아 태산", "무료 칩 누적 100개 획득", 100, 10],
        ["PERSONAL_WALLET_FREE_CHIPS_1000", "차곡차곡", "무료 칩 누적 1,000개 획득", 1000, 20],
        ["PERSONAL_WALLET_FREE_CHIPS_10000", "기다림의 결실", "무료 칩 누적 10,000개 획득", 10000, 50]
    ]),
    ...series("PERSONAL", "CURRENCY", "SELF", "shop.rescues", [
        ["PERSONAL_SHOP_RESCUES_1", "다시 시작", "파산 구제 최초 이용", 1, 5]
    ]),
    ...series("PERSONAL", "CURRENCY", "SELF", "wallet.peakChips", [
        ["PERSONAL_WALLET_PEAK_CHIPS_1000", "작은 저축", "칩 1,000개 보유 달성", 1000, 5],
        ["PERSONAL_WALLET_PEAK_CHIPS_5000", "든든한 지갑", "칩 5,000개 보유 달성", 5000, 10],
        ["PERSONAL_WALLET_PEAK_CHIPS_10000", "칩 부자", "칩 10,000개 보유 달성", 10000, 20],
        ["PERSONAL_WALLET_PEAK_CHIPS_50000", "여유로운 승부", "칩 50,000개 보유 달성", 50000, 50]
    ]),
    ...series("PERSONAL", "CURRENCY", "SELF", "wallet.peakGold", [
        ["PERSONAL_WALLET_PEAK_GOLD_10", "황금 저금통", "골드 10개 보유 달성", 10, 5],
        ["PERSONAL_WALLET_PEAK_GOLD_50", "황금 창고", "골드 50개 보유 달성", 50, 10],
        ["PERSONAL_WALLET_PEAK_GOLD_100", "황금 보물", "골드 100개 보유 달성", 100, 20]
    ]),
    ...series("PERSONAL", "CURRENCY", "SELF", "wallet.freePeriods", [
        ["PERSONAL_WALLET_FREE_PERIODS_24", "정각의 선물", "무료 칩 누적 24회 지급", 24, 5],
        ["PERSONAL_WALLET_FREE_PERIODS_168", "꾸준한 기다림", "무료 칩 누적 168회 지급", 168, 10],
        ["PERSONAL_WALLET_FREE_PERIODS_720", "시간의 선물", "무료 칩 누적 720회 지급", 720, 20]
    ]),
    ...series("PERSONAL", "COLLECTION", "SELF", "wallet.animalsOwned", [
        ["PERSONAL_WALLET_ANIMALS_OWNED_1", "첫 번째 친구", "동물 1종 소유", 1, 5],
        ["PERSONAL_WALLET_ANIMALS_OWNED_3", "귀여운 친구들", "동물 3종 이상 소유", 3, 10]
    ]),
    ...series("PERSONAL", "COLLECTION", "SELF", "wallet.initialAnimals", [
        ["PERSONAL_WALLET_INITIAL_ANIMALS_6", "작은 동물원", "초기 동물 6종 모두 소유", 6, 20]
    ]),
    ...series("PERSONAL", "COSMETICS", "SELF", "style.filled", [
        ["PERSONAL_STYLE_FILLED_1", "나만의 카드", "동물 카드 스타일 최초 장착", 1, 5]
    ]),
    ...series("PERSONAL", "COSMETICS", "SELF", "style.same", [
        ["PERSONAL_STYLE_SAME_5", "통일된 취향", "다섯 문양에 동일한 동물 장착", 5, 10]
    ]),
    ...series("PERSONAL", "COSMETICS", "SELF", "style.variety", [
        ["PERSONAL_STYLE_VARIETY_5", "다채로운 취향", "다섯 문양에 서로 다른 동물 장착", 5, 10]
    ]),
    ...series("PERSONAL", "COSMETICS", "SELF", "style.filled", [
        ["PERSONAL_STYLE_FILLED_5", "완벽한 꾸미기", "다섯 문양에 모두 동물 스타일 장착", 5, 5]
    ]),
    ...series("PERSONAL", "COLLECTION", "SELF", "wallet.initialSpecials", [
        ["PERSONAL_WALLET_INITIAL_SPECIALS_5", "능력 보관함", "초기 스페셜 능력 5종 동시 소유", 5, 10]
    ]),
    ...series("COOPERATIVE", "PLAY", "GROUP", "play.roundsCompleted", [
        ["COOPERATIVE_PLAY_ROUNDS_COMPLETED_1", "우리의 첫 게임", "함께 1라운드 완료", 1, 5],
        ["COOPERATIVE_PLAY_ROUNDS_COMPLETED_10", "함께하는 시간", "함께 10라운드 완료", 10, 10],
        ["COOPERATIVE_PLAY_ROUNDS_COMPLETED_50", "우리만의 취미", "함께 50라운드 완료", 50, 20],
        ["COOPERATIVE_PLAY_ROUNDS_COMPLETED_100", "소중한 백 번", "함께 100라운드 완료", 100, 30],
        ["COOPERATIVE_PLAY_ROUNDS_COMPLETED_500", "쌓여가는 추억", "함께 500라운드 완료", 500, 50],
        ["COOPERATIVE_PLAY_ROUNDS_COMPLETED_1000", "천 번의 추억", "함께 1,000라운드 완료", 1000, 100],
        ["COOPERATIVE_PLAY_ROUNDS_COMPLETED_5000", "끝나지 않는 이야기", "함께 5,000라운드 완료", 5000, 100]
    ]),
    ...series("COOPERATIVE", "SCORE", "GROUP", "score.sameValid", [
        ["COOPERATIVE_SCORE_SAME_VALID_1", "마음이 통했어", "같은 라운드에서 동일한 유효 점수 달성", 1, 5]
    ]),
    ...series("COOPERATIVE", "SCORE", "GROUP", "score.bothExact", [
        ["COOPERATIVE_SCORE_BOTH_EXACT_1", "완벽한 두 사람", "같은 라운드에서 둘 다 정확한 목표 점수 달성", 1, 10],
        ["COOPERATIVE_SCORE_BOTH_EXACT_10", "완벽한 호흡", "같은 정상 정산 라운드에서 두 사람 모두 목표 점수 정확히 달성 10회", 10, 20],
        ["COOPERATIVE_SCORE_BOTH_EXACT_50", "환상의 호흡", "같은 정상 정산 라운드에서 두 사람 모두 목표 점수 정확히 달성 50회", 50, 50]
    ]),
    ...series("COOPERATIVE", "SCORE", "GROUP", "score.bothNatural", [
        ["COOPERATIVE_SCORE_BOTH_NATURAL_1", "행운도 함께", "같은 라운드에서 둘 다 Natural 달성", 1, 30]
    ]),
    ...series("COOPERATIVE", "SCORE", "GROUP", "score.bothOneBelow", [
        ["COOPERATIVE_SCORE_BOTH_ONE_BELOW_1", "아슬아슬한 우리", "같은 라운드에서 둘 다 목표보다 정확히 1점 낮게 종료", 1, 10]
    ]),
    ...series("COOPERATIVE", "SCORE", "GROUP", "score.bothRecovered", [
        ["COOPERATIVE_SCORE_BOTH_RECOVERED_1", "다시 돌아온 우리", "같은 라운드에서 둘 다 목표 점수를 초과했다가 유효 점수로 복구", 1, 20]
    ]),
    ...series("COOPERATIVE", "SCORE", "EACH", "score.targetsReached", [
        ["COOPERATIVE_SCORE_TARGETS_REACHED_100", "함께하는 완벽함", "두 사람 각각 정확한 목표 점수 100회 달성", 100, 30]
    ]),
    ...series("COOPERATIVE", "BETTING", "GROUP", "bet.initialConfirmed", [
        ["COOPERATIVE_BET_INITIAL_CONFIRMED_1", "의견 일치", "초기 베팅이 확정된 라운드 최초 완료", 1, 5]
    ]),
    ...series("COOPERATIVE", "BETTING", "GROUP", "bet.roundsWithAdditional", [
        ["COOPERATIVE_BET_ROUNDS_WITH_ADDITIONAL_20", "대담한 두 사람", "추가 베팅이 확정된 라운드 20회 완료", 20, 10],
        ["COOPERATIVE_BET_ROUNDS_WITH_ADDITIONAL_100", "우리의 승부", "추가 베팅이 확정된 라운드 100회 완료", 100, 30]
    ]),
    ...series("COOPERATIVE", "BETTING", "SUM", "bet.wagered", [
        ["COOPERATIVE_BET_WAGERED_10000", "함께한 만 칩", "공동 누적 베팅 10,000칩", 10000, 20],
        ["COOPERATIVE_BET_WAGERED_100000", "함께한 십만 칩", "공동 누적 베팅 100,000칩", 100000, 50]
    ]),
    ...series("COOPERATIVE", "ABILITY", "GROUP", "ability.bothUsed", [
        ["COOPERATIVE_ABILITY_BOTH_USED_1", "능력자 커플", "같은 라운드에서 둘 다 랜덤 능력 사용", 1, 5],
        ["COOPERATIVE_ABILITY_BOTH_USED_20", "환상의 콤비", "둘 다 랜덤 능력을 사용한 라운드 20회 완료", 20, 20]
    ]),
    ...series("COOPERATIVE", "SPECIAL_ABILITY", "GROUP", "special.bothUsed", [
        ["COOPERATIVE_SPECIAL_BOTH_USED_1", "특별한 두 사람", "같은 라운드에서 둘 다 스페셜 능력 사용", 1, 10],
        ["COOPERATIVE_SPECIAL_BOTH_USED_10", "비장의 승부", "둘 다 스페셜 능력을 사용한 라운드 10회 완료", 10, 20]
    ]),
    ...series("COOPERATIVE", "ABILITY", "GROUP", "ability.bothCombined", [
        ["COOPERATIVE_ABILITY_BOTH_COMBINED_1", "모든 능력을 다해", "같은 라운드에서 두 사람 모두 랜덤·스페셜 능력을 각각 사용", 1, 30]
    ]),
    ...series("COOPERATIVE", "ABILITY", "GROUP", "ability.bothUnused", [
        ["COOPERATIVE_ABILITY_BOTH_UNUSED_50", "정정당당", "두 사람 모두 어떤 능력도 사용하지 않은 정상 점수 정산 라운드 50회 완료", 50, 20]
    ]),
    ...series("COOPERATIVE", "ABILITY", "EACH", "ability.initial", [
        ["COOPERATIVE_ABILITY_INITIAL_10", "능력의 정복자", "두 사람 각각 선택을 제외한 랜덤 능력 9종 모두 사용", 9, 30, 2]
    ]),
    ...series("COOPERATIVE", "COSMETICS", "GROUP", "style.matches", [
        ["COOPERATIVE_STYLE_MATCHES_1", "커플 카드", "동일한 문양 하나 이상에 두 사람 모두 동일한 동물 장착", 1, 5]
    ]),
    ...series("COOPERATIVE", "COSMETICS", "GROUP", "style.bothFilled", [
        ["COOPERATIVE_STYLE_BOTH_FILLED_5", "우리의 취향", "두 사람 모두 다섯 문양에 동물 스타일 장착", 5, 10]
    ]),
    ...series("COOPERATIVE", "COSMETICS", "GROUP", "style.matches", [
        ["COOPERATIVE_STYLE_MATCHES_5", "커플 덱", "두 사람의 다섯 문양 장착 스타일이 모두 동일하고 DEFAULT가 없음", 5, 10]
    ]),
    ...series("COOPERATIVE", "COSMETICS", "GROUP", "style.bothVariety", [
        ["COOPERATIVE_STYLE_BOTH_VARIETY_5", "각자의 취향", "두 사람 모두 각자의 다섯 문양에 서로 다른 다섯 동물을 장착", 5, 10]
    ]),
    ...series("COOPERATIVE", "COLLECTION", "GROUP", "wallet.commonAnimals", [
        ["COOPERATIVE_WALLET_COMMON_ANIMALS_3", "귀여움은 두 배", "두 사람이 공통으로 소유한 동물 3종 이상", 3, 10]
    ]),
    ...series("COOPERATIVE", "COLLECTION", "EACH", "wallet.initialAnimals", [
        ["COOPERATIVE_WALLET_INITIAL_ANIMALS_6", "우리만의 동물원", "두 사람 모두 초기 동물 6종 소유", 6, 20]
    ]),
    ...series("COOPERATIVE", "RESULT", "GROUP", "result.drawRounds", [
        ["COOPERATIVE_RESULT_DRAW_ROUNDS_10", "사이좋게 반반", "공동 무승부 10회", 10, 10],
        ["COOPERATIVE_RESULT_DRAW_ROUNDS_50", "양보 없는 승부", "공동 무승부 50회", 50, 20]
    ]),
    ...series("COOPERATIVE", "EVENT", "GROUP", "event.rounds", [
        ["COOPERATIVE_EVENT_ROUNDS_100", "예측 불가능", "함께 랜덤 이벤트 100회 경험", 100, 30]
    ]),
    ...series("COOPERATIVE", "EVENT", "GROUP", "event.initial", [
        ["COOPERATIVE_EVENT_INITIAL_5", "모든 순간을 함께", "초기 랜덤 이벤트 5종 모두 함께 경험", 5, 20]
    ]),
    ...series("COOPERATIVE", "CARDS", "GROUP", "cards.bothSeven", [
        ["COOPERATIVE_CARDS_BOTH_SEVEN_1", "카드에 진심인 우리", "같은 라운드에서 둘 다 실제 카드 7장 이상으로 종료", 1, 20]
    ]),
    ...series("COOPERATIVE", "RESULT", "EACH", "normal.wins", [
        ["COOPERATIVE_NORMAL_WINS_100", "영원한 라이벌", "두 사람 각각 정상 승리 100회", 100, 30],
        ["COOPERATIVE_NORMAL_WINS_500", "최고의 라이벌", "두 사람 각각 정상 승리 500회", 500, 50]
    ])
].map((entry, order) => ({ ...entry, order }));
