export const APP_NAME = "Blackjack";
export const ROOM_NAME = "프라이빗 테이블";
export const POLL = { game: 1000, lobby: 2000, paused: 3000, heartbeat: 5000, background: 30000, maximum: 30000 };
export const ACTIONS = { hit: ["히트", "Hit"], stand: ["스탠드", "Stand"], double: ["더블 다운", "Double Down"], split: ["스플릿", "Split"] };
export const RESULTS = { BLACKJACK: "블랙잭", WIN: "승리", LOSE: "패배", PUSH: "무승부", BUST: "버스트" };
export const DEFAULTS = { decks: 6, min: 10, max: 500, payout: "3:2", soft17: "Stand", double: true, split: true };
export const formatChips = (chips) => chips.toLocaleString("ko-KR");
