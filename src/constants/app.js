export { ABILITY_COUNT_RANGE, BET_STEP, BLACKJACK_TARGET, deckComposition, EVENT_PROBABILITIES, GAME_DEFAULTS as DEFAULTS, NEGATIVE_CARD_RANGE, NEGATIVE_RANKS, TARGET_SCORE_RANGE } from "../../shared/settings.js";
export { ABILITIES, EVENTS, eventTitle, GOLD_HELP, HAND_LIMIT, LUCKY_PERCENT, LUCKY_CAP, TARGET_HELP } from "../../shared/strategy.js";

export const APP_NAME = "Blackjack";
export const ROOM_NAME = "프라이빗 테이블";
export const POLL = { game: 1000, lobby: 2000, paused: 3000, heartbeat: 5000, background: 30000, maximum: 30000 };
export const CARD_ACTIONS = ["hit", "stand", "double", "split"];
export const ACTIONS = {
    hit: ["히트", "Hit"], stand: ["스탠드", "Stand"], double: ["더블 다운", "Double Down"], split: ["스플릿", "Split"],
    bet: ["추가 베팅", "Bet"], call: ["콜", "Call"], raise: ["레이즈", "Raise"], fold: ["기권", "Fold"]
};
export const RESULTS = { BLACKJACK: "블랙잭", PERFECT_HAND: "퍼펙트 핸드", WIN: "승리", LOSE: "패배", PUSH: "무승부", BUST: "버스트", FOLD_WIN: "폴드 승리", FOLD_LOSS: "폴드 패배" };
export const formatChips = (chips) => chips.toLocaleString("ko-KR");
