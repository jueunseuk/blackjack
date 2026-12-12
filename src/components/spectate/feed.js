import { ABILITY_CATALOG, ABILITY_LABELS, isChoiceAbility } from "../../../shared/abilities.js";
import { cardLabel as labelCard } from "../../../shared/scoring.js";
import { eventTitle } from "../../../shared/strategy.js";

const cardLabel = (card) => card && !card.isHidden ? labelCard(card) : "";
const chips = (amount) => `${(amount ?? 0).toLocaleString("ko-KR")}칩`;
const affectedCards = (event) => [...new Set((event.changed ?? []).map(({ card }) => cardLabel(card)))].join(" · ");

export const describeEvent = (event, names) => {
    const { type, playerId, amount, total, ability, pending, card, effect, awards } = event;
    const name = names[playerId];
    const messages = {
        GAME_STARTED: () => "새 게임을 시작했습니다.",
        GAME_ENDED: () => "이번 경기의 중계가 끝났습니다.",
        ROUND_STARTED: () => `라운드 시작 · 목표 ${event.target ?? "—"}점${event.rule ? ` · ${eventTitle(event.rule)}` : ""}`,
        PLAYER_READY: () => `${name} · ${event.ready ? "준비 완료" : "준비 해제"}`,
        PLAYER_CONNECTED: () => `${name} 님이 연결되었습니다.`,
        PLAYER_DISCONNECTED: () => `${name} 님의 재접속을 기다립니다.`,
        INITIAL_BET_OFFERED: () => `${name} 님이 ${chips(amount)}을 제안했습니다.`,
        INITIAL_BET_AGREED: () => `두 플레이어가 ${chips(amount)} 베팅에 합의했습니다.`,
        INITIAL_BET_CANCELLED: () => `${name} 님이 초기 베팅 제안을 철회했습니다.`,
        WAGER_OFFERED: () => `${name} 님이 ${chips(total)}으로 추가 베팅을 제안했습니다.`,
        WAGER_RAISED: () => `${name} 님이 직전 금액을 수락하고 ${chips(total)}으로 레이즈했습니다.`,
        WAGER_CALLED: () => `${name} 콜 · 양쪽 ${chips(total)} 확정`,
        WAGER_REFUNDED: () => `${name} · 미수락 베팅 ${chips(amount)} 반환`,
        CARD_DEALT: () => "",
        CARD_DRAWN: () => `${name} 히트 · ${cardLabel(card) || "카드 한 장"} 획득`,
        CARD_REVEALED: () => `${name} · ${cardLabel(card)} 공개`,
        TURN_CHANGED: () => `${name} 님의 카드 조작 차례입니다.`,
        TURN_PASSED: () => `${name} 님이 턴을 넘겼습니다. 연속 ${event.passStreak}회${event.passStreak >= 2 ? " · 패스 제한" : ""}`,
        HAND_STOOD: () => `${name} 님이 스탠드했습니다.`,
        HAND_REOPENED: () => `${name} 님의 카드가 변경되어 스탠드가 해제되었습니다.`,
        DECK_REORDERED: () => `${name} 님이 다음 카드 세 장의 순서를 확정했습니다.`,
        HIT_GUARDED: () => `${name} 님이 안전장치 효과를 사용했습니다.`,
        FAIL_SAFE_RESOLVED: () => `${name} 님의 안전장치 확인을 마쳤습니다.`,
        HAND_SPLIT: () => `${name} 님이 스플릿을 확정했습니다.`,
        HAND_DOUBLED: () => `${name} 님이 더블 다운을 확정했습니다.`,
        ABILITY_USED: () => {
            const entry = ABILITY_CATALOG[ability];
            const title = `${name} · ${ABILITY_LABELS[entry.category]} ${entry.name}`;
            if (event.blocked) return `${title} 사용 · 보호막으로 차단`;
            if (ability === "goldenGrace") return `${title} 사용 · ${pending ? "사용자의 승리 골드 ×3" : "라운드 공통 승리 골드 ×3"}`;
            if (ability === "goldenBlessing") return `${title} 사용 · 라운드 공통 승리 골드 ×2`;
            if (ability === "failSafe") return `${title} 사용 · 다음 히트에 예약`;
            if (ability === "reorder") return `${title} 사용 · 덱 순서 선택 중`;
            if (pending) return `${title} 대상 지정 · 최종 정산에서 판정`;
            if (isChoiceAbility(ability)) return `${title} 사용 · ${event.choiceCount ? "카드 세 장 중 한 장을 선택 중" : "후보 선택 중"}`;
            const action = { swap: "교환", redraw: "교체", copy: "복제", reverse: "반전", forcedDraw: "상대에게 지급", donate: "상대에게 이동",
                reroll: "교체", shield: "보호", fusion: "생성" }[ability];
            const removed = event.removed ? `${cardLabel(event.removed)} 제거` : "";
            const changed = affectedCards(event);
            return `${title} 사용${removed ? ` · ${removed}` : ""}${changed ? ` · ${changed} ${action ?? "변경"}` : ""}`;
        },
        CHOICE_SELECTED: () => card ? `${name} 님이 ${cardLabel(card)} 카드를 선택했습니다.`
            : `${name} 님이 후보 카드 선택을 완료했습니다. ${affectedCards(event)}`,
        SAFE_EFFECT: () => `${names[effect.playerId]} · ${ABILITY_CATALOG[effect.type].name} ${effect.status === "applied" ? "발동" :
            effect.blocked ? "보호막 차단 · 능력 반환" : effect.status === "returned" ? "미발동 · 능력 반환" : "폴드로 발동 생략"}`,
        ROUND_FOLDED: () => `${name} 님이 폴드했습니다.`,
        ROUND_SETTLED: () => Object.entries(event.result).filter(([, value]) => value)
            .map(([id, value]) => `${names[id]} ${value.net > 0 ? "+" : ""}${chips(value.net)}${value.settlementFee > 0 ? ` · 수수료 ${chips(value.settlementFee)}` : ""}${value.gold ? ` · +${value.gold}골드` : ""}`).join(" / "),
        ROUND_CANCELLED: () => `라운드 취소${Object.entries(event.refunds).filter(([, sum]) => sum).map(([id, sum]) => ` · ${names[id]} ${chips(sum)} 환급`).join("")}`,
        NEXT_AGREED: () => `${name} 님이 다음 라운드에 동의했습니다.`,
        ACHIEVEMENTS: () => awards.length === 1 ? `${names[awards[0].playerId] ?? "함께 업적"} · ${awards[0].name} 달성` : `새 업적 ${awards.length}개 달성`
    };
    return messages[type]?.() ?? "";
};

export const importance = (event) => {
    if (["ROUND_SETTLED", "ROUND_CANCELLED", "SAFE_EFFECT", "ACHIEVEMENTS"].includes(event.type)) return 3;
    if (["ABILITY_USED", "CHOICE_SELECTED", "WAGER_CALLED", "WAGER_RAISED", "ROUND_FOLDED", "HAND_REOPENED", "TURN_PASSED", "DECK_REORDERED"].includes(event.type)) return 2;
    return 1;
};
