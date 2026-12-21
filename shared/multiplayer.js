export const FIRST_MULTIPLAYER_RULES_VERSION = 12;
export const RANKED_GOLDEN_CARD_RULES_VERSION = 13;
export const MULTIPLAYER_RULES_VERSION = 13;
export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 8;
export const MAX_ROUNDS = 100;
export const MODE_LABELS = { fixed: "라운드 지정", endless: "무한", bankruptcy: "파산" };
export const ACTION_SECONDS = 90;
export const RECONNECT_SECONDS = 120;
export const CODE_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";

export const normalizeRoomCode = (value) => typeof value === "string" ? value.toUpperCase().replace(/[\s-]/g, "") : "";
export const formatRoomCode = (value) => value.match(/.{1,4}/g)?.join("-") ?? value;
export const isMultiplayerId = (value) => typeof value === "string" && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(value);
