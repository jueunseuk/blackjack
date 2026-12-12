import { ABILITY_CATALOG, ABILITY_LABELS } from "../../shared/abilities.js";
import { cardLabel } from "../../shared/scoring.js";
import { formatChips } from "@/constants/app";

const ending = (reason, targetScore) => {
    if (reason === "bust") return `이 핸드는 ${targetScore}점을 넘긴 채 스탠드해 현재 버스트예요.`;
    return null;
};

export const safeEffectText = ({ type, status, card, blocked }) => {
    const target = card ? ` ${cardLabel(card)}` : "";
    const result = status === "applied" ? "발동" : blocked ? "보호막 차단 · 능력 반환" : status === "returned" ? "미발동 · 능력 반환" : "폴드로 발동 생략";
    return `${ABILITY_CATALOG[type].name}${target} · ${result}`;
};

const abilityMessage = ({ ability, pending, choiceCount, blocked }, name) => {
    const entry = ABILITY_CATALOG[ability];
    if (choiceCount) return `${name}님이 스페셜 능력 ‘${entry.name}’으로 카드 세 장 중 한 장을 고르고 있어요.`;
    if (blocked) return `${name}님의 ${entry.name} 효과가 보호막에 막혔어요.`;
    if (ability === "reorder") return `${name}님이 덱의 다음 세 장을 재배치하고 있어요.`;
    if (ability === "failSafe" || (ability === "goldenGrace" && pending)) return `${name}님이 ${entry.name} 효과를 예약했어요.`;
    if (ability === "goldenGrace" || ability === "goldenBlessing") return `${name}님이 라운드 공통 효과 ‘${entry.name}’을 활성화했어요.`;
    return `${name}님이 ${ABILITY_LABELS[entry.category]} ‘${entry.name}’${pending ? "의 대상을 지정했어요." : " 사용을 확정했어요."}`;
};
const guardedMessage = (event, mine, name) => mine && event.card
    ? `안전장치로 ${cardLabel(event.card)} 카드를 버렸어요. 카드를 받았다면 ${event.attempted}점이에요.`
    : `${name}님이 안전장치 효과를 사용했어요.`;
const chosenMessage = (event, name) => event.card ? `${name}님이 ${event.card.rank}${event.card.suit} 카드를 선택했어요.`
    : `${name}님이 후보 중 한 장을 골랐어요.`;

export const actionFeedback = (event, me, other, targetScore) => {
    if (!event) return "";
    const mine = event.playerId === me.id;
    const name = other.name;
    switch (event.type) {
        case "CARD_DRAWN": return mine ? "카드를 한 장 더 받았어요." : `${name}님이 카드를 한 장 더 받았어요.`;
        case "TURN_PASSED": return mine ? "상대방에게 턴을 넘겼어요." : `${name}님이 턴을 넘겼어요.`;
        case "HAND_REOPENED": return mine ? "내 카드가 바뀌어 스탠드가 해제됐어요. 다음 차례에 다시 행동할 수 있어요."
            : `${name}님의 카드가 바뀌어 스탠드가 해제됐어요.`;
        case "DECK_REORDERED": return `${mine ? me.name : name}님이 다음 카드 세 장의 순서를 확정했어요.`;
        case "HIT_GUARDED": return guardedMessage(event, mine, mine ? me.name : name);
        case "HAND_STOOD": return mine ? ending(event.reason, targetScore) ?? "현재 점수로 승부해요." : `${name}님이 스탠드를 선택했어요.`;
        case "ABILITY_USED": return abilityMessage(event, mine ? me.name : name);
        case "CHOICE_SELECTED": return chosenMessage(event, mine ? me.name : name);
        case "WAGER_CALLED": return "공통 베팅이 확정됐어요. 원래 카드 조작 차례부터 이어집니다.";
        default: return "";
    }
};

export const roundLog = (events, me, other, targetScore, multipleHands) => events.flatMap((event) => {
    const { type, playerId, amount, sequence } = event;
    const mine = playerId === me.id;
    const name = mine ? me.name : other.name;
    const hand = multipleHands && event.handIndex != null ? ` · 핸드 ${event.handIndex + 1}` : "";
    const ownEnding = mine ? ending(event.reason, targetScore) : null;
    const messages = {
        ROUND_STARTED: () => `목표 점수 ${targetScore}점. 이번 라운드의 베팅을 시작했어요.`,
        INITIAL_BET_OFFERED: () => `${name}님이 초기 베팅 ${formatChips(amount)}칩을 제안했어요.`,
        INITIAL_BET_CANCELLED: () => `${name}님이 초기 베팅 협의를 취소했어요.`,
        INITIAL_BET_AGREED: () => `양쪽 초기 베팅 ${formatChips(amount)}칩이 확정됐어요.`,
        WAGER_OFFERED: () => `${name}님이 ${formatChips(amount)}칩을 더 걸어 공통 베팅을 ${formatChips(event.total)}칩으로 제안했어요.`,
        WAGER_RAISED: () => `${name}님이 ${formatChips(amount)}칩을 더 걸어 ${formatChips(event.total)}칩으로 레이즈했어요.`,
        WAGER_CALLED: () => `${name}님이 ${formatChips(amount)}칩을 콜했어요. 양쪽 공통 베팅은 각각 ${formatChips(event.total)}칩이에요.`,
        WAGER_REFUNDED: () => `${name}님에게 미수락 베팅 ${formatChips(amount)}칩을 돌려줬어요.`,
        CARD_DRAWN: () => `${name}님이 카드를 한 장 받았어요${hand}.`,
        TURN_PASSED: () => `${name}님이 턴을 넘겼어요. 연속 ${event.passStreak}회`,
        TURN_CHANGED: () => `${name}님의 카드 조작 차례예요.`,
        HAND_REOPENED: () => actionFeedback(event, me, other, targetScore),
        DECK_REORDERED: () => actionFeedback(event, me, other, targetScore),
        HIT_GUARDED: () => guardedMessage(event, mine, name),
        FAIL_SAFE_RESOLVED: () => `${name}님의 안전장치 확인을 마쳤어요.`,
        HAND_STOOD: () => `${name}님이 스탠드를 선택했어요${hand}.`,
        HAND_DOUBLED: () => `${name}님이 ${formatChips(amount)}칩을 더 걸어 더블 다운했어요${hand}.`,
        HAND_SPLIT: () => `${name}님이 ${formatChips(amount)}칩을 더 걸어 두 핸드로 스플릿했어요.`,
        HAND_FINISHED: () => ownEnding ?? `${name}님이 핸드의 행동을 마쳤어요${hand}.`,
        ABILITY_USED: () => abilityMessage(event, name) +
            (event.removedCard ? ` ${cardLabel(event.removedCard)} 카드가 제거됐어요.` : ""),
        CHOICE_SELECTED: () => chosenMessage(event, name),
        ROUND_FOLDED: () => `${name}님이 이번 라운드를 폴드했어요.`,
        CARD_REVEALED: () => !mine && `${name}님의 비공개 카드 한 장을 공개했어요${hand}.`,
        ROUND_SETTLED: () => "라운드 정산이 끝났어요.",
        NEXT_AGREED: () => `${name}님이 다음 라운드에 동의했어요.`
    };
    const text = messages[type]?.();
    return text ? [{ id: sequence, text }] : [];
});

export const turnStatusFor = (frame, game, id, status) => {
    if (game.paused) return { label: "상대방의 재접속 대기 중" };
    if (status !== "online") return { label: "연결 확인 중" };
    const { stage, offer, turn, hold } = frame;
    if (stage === "dealing") return { label: "카드를 나누는 중" };
    if (stage === "reveal" || (stage === "result" && hold)) return { label: "라운드 결과 정산 중" };
    if (game.abilities?.choice?.ability === "reorder") return { label: game.abilities.choice.playerId === id ? "덱 순서를 확정할 차례" : "상대방의 덱 재배치 대기 중" };
    if (game.abilities?.choice) return { label: game.abilities.choice.playerId === id ? "후보 카드 선택 차례" : "상대방의 카드 선택 대기 중" };
    if (offer && (stage === "betting" || stage === "wager")) {
        const mine = offer.responderId === id;
        return { label: mine ? "BETTING TURN · 베팅 응답 차례" : "상대방의 베팅 응답 대기 중", mine };
    }
    if (stage === "player") {
        const mine = turn?.id === id;
        return { label: mine ? "YOUR TURN · 내 차례" : "OPPONENT'S TURN · 상대방 차례", mine };
    }
    if (stage === "betting") {
        const mine = game.round.starterId === id;
        return { label: mine ? "초기 베팅 제안 차례" : "상대방의 초기 베팅 제안 대기 중", mine };
    }
    return { label: "라운드 정산 완료" };
};

export const guidanceFor = (frame, game, me, other, status, needsChips) => {
    if (game.paused) return "상대 플레이어의 재접속을 기다리고 있어요.";
    if (status !== "online") return "연결을 확인하고 있어요.";
    if (frame.stage === "betting") {
        if (frame.offer) return "두 사람이 같은 금액에 동의하면 카드를 나눠요.";
        if (needsChips) return "최소 베팅에 필요한 칩이 부족해요.";
        return "이번 라운드의 첫 베팅 금액을 정해 주세요.";
    }
    if (frame.stage === "dealing") return "두 플레이어에게 카드를 한 장씩 나눠 주고 있어요.";
    if (game.abilities?.choice?.ability === "reorder") return "카드 세 장의 순서가 확정되면 기존 카드 차례를 이어갑니다.";
    if (game.abilities?.choice) return game.abilities.choice.playerId === me.id ? "후보 중 가져갈 공개 카드 한 장을 골라 주세요." : "상대가 후보 중 한 장을 고르고 있어요.";
    if (frame.stage === "wager") return "카드 조작을 잠시 멈추고 공통 베팅을 협의합니다.";
    if (frame.stage === "reveal") return frame.foldedBy
        ? `${frame.foldedBy === me.id ? me.name : other.name}님이 폴드했어요. 비공개 카드를 공개합니다.`
        : "두 플레이어의 행동이 끝났어요. 비공개 카드를 공개합니다.";
    if (frame.stage === "result") {
        if (frame.move?.kind === "final-scores") return "두 플레이어의 최종 점수를 확인해 주세요.";
        if (frame.hold) return "각 핸드의 승패와 지급 칩을 확인해 주세요.";
        if (frame.agreed[me.id]) return "다음 라운드에 동의했어요. 상대방의 선택을 기다리고 있어요.";
        if (frame.agreed[other.id]) return "상대방이 다음 라운드를 준비했어요.";
        if (needsChips) return "정산 완료. 최소 베팅에 필요한 칩을 충전하거나 대기실에서 베팅 설정을 바꿀 수 있어요.";
        return "정산 완료. 결과를 확인하고 다음 라운드를 선택해 주세요.";
    }
    return frame.turn?.id === me.id ? "카드를 받거나 현재 점수로 턴을 마칠 수 있어요."
        : `${other.name}님이 카드 행동을 선택하고 있어요.`;
};
