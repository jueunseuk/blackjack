import { GOLDEN_DOMINION_RULES_VERSION, NORMAL_ABILITIES } from "./abilities.js";
import { TARGET_SCORE_RANGE } from "./settings.js";

// The legacy client lists only the random abilities available in its rules.
export const ABILITIES = Object.fromEntries(Object.entries(NORMAL_ABILITIES).filter(([, { enabled, minRules = 0 }]) =>
    enabled && minRules <= GOLDEN_DOMINION_RULES_VERSION));

export const LUCKY_RANGE = { min: 2, max: 10 };
export const LUCKY_PERCENT = 50;
export const LUCKY_CAP = 300;
export const HAND_LIMIT = 5;
export const goldMultiplier = (round, playerId) => {
    const dominion = round.rulesVersion >= GOLDEN_DOMINION_RULES_VERSION ? round.goldenDominion : round.goldenGrace?.[playerId];
    return (round.goldenBlessing ? 2 : 1) * (dominion ? 3 : 1);
};
export const GOLDEN_POINTS = 14;
export const GOLDEN_CARD_MULTIPLIER = 2;
export const rankPoints = (rank) => rank === "A" ? 1 : ["J", "Q", "K"].includes(rank) ? 10 : Number(rank);
export const NEGATIVE_MULTIPLIER = 2;
export const TARGET_HELP = `목표 점수는 매 라운드 시작 시 ${TARGET_SCORE_RANGE.min}~${TARGET_SCORE_RANGE.max}점 사이에서 무작위로 결정됩니다.`;

export const EVENTS = {
    negativeDay: { name: "마이너스의 날", english: "Negative Day", short: `마이너스 점수 ${NEGATIVE_MULTIPLIER}배`, help: "이번 라운드에서는 모든 마이너스 카드의 점수가 2배로 적용됩니다. 목표 점수를 초과하더라도 더 큰 폭으로 점수를 낮출 수 있습니다." },
    goldenCard: { name: "황금 카드", english: "Golden Card", short: `숫자 7은 ${GOLDEN_POINTS}점`, help: `이번 라운드에서는 숫자 7 카드가 ${GOLDEN_POINTS}점으로 계산됩니다. 카드를 추가로 받을 때 주의하세요.` },
    luckyNumber: { name: "행운의 숫자", english: "Lucky Number", short: `승리 시 장당 +${LUCKY_PERCENT}%`, help: `지정된 숫자 카드를 보유한 채 점수 비교에서 승리하면 한 장당 해당 핸드의 확정 베팅액의 ${LUCKY_PERCENT}%를 추가로 받습니다. 최대 ${LUCKY_CAP}%까지 적용되며 복제 카드와 J·Q·K는 제외됩니다.` },
    limitedChoice: { name: "제한된 선택", english: "Limited Choice", short: `핸드당 최대 ${HAND_LIMIT}장`, help: `이번 라운드에서는 핸드당 최대 ${HAND_LIMIT}장의 카드만 보유할 수 있습니다. 다섯 장에 도달해도 카드 조작 차례는 이어집니다.` },
    abilityLock: { name: "능력 봉쇄", english: "Ability Lock", short: "두 종류의 능력 잠김", help: "이번 라운드에서는 랜덤 능력과 스페셜 능력을 사용할 수 없습니다. 보유한 능력은 다음 라운드에서도 유지됩니다." }
};
export const rankedGoldenCard = {
    short: "선정된 랭크의 점수 2배",
    help: "방 덱에 포함된 랭크 중 하나를 같은 확률로 뽑습니다. 문양과 관계없이 해당 랭크의 점수를 모두 2배로 계산합니다. 에이스는 2점 또는 22점, 마이너스 카드는 음수 그대로 2배입니다."
};
export const goldenCardScore = ({ goldenRank }) => goldenRank === undefined ? `7 → ${GOLDEN_POINTS}점`
    : goldenRank === "A" ? "A → 2점 또는 22점" : `${goldenRank} → ${rankPoints(goldenRank) * GOLDEN_CARD_MULTIPLIER}점`;
export const eventTitle = (event, { includeLegacyGoldenScore = false } = {}) => EVENTS[event.type].name +
    (event.type === "goldenCard" && (event.goldenRank !== undefined || includeLegacyGoldenScore) ? ` · ${goldenCardScore(event)}`
    : event.luckyNumber ? ` ${event.luckyNumber}` : "");

export const GOLD_HELP = "라운드에서 승리하면 얻는 영구 재화입니다. 상점에서 스페셜 능력 구매와 칩 교환에 사용할 수 있습니다. 로그아웃하거나 전체 초기화를 해도 보유 골드는 보존됩니다.";
