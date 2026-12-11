import { useEffect, useId, useRef, useState } from "react";
import { X } from "lucide-react";
import { Link } from "react-router-dom";
import styled from "styled-components";

import { ABILITY_REWORK_VERSION, TURN_RULES_VERSION, abilityDefinition, abilityGuidePath } from "../../../shared/abilities.js";
import { AbilityGuideExcerpt } from "@/components/abilities/AbilityGuideExcerpt";
import { CHIP_RESCUE_MIN, MAX_FREE_CHIPS, MIN_FREE_CHIPS } from "../../../shared/economy.js";
import { actionDetails } from "@/components/game/actionDetails";
import { ACTIONS, BLACKJACK_TARGET, deckComposition, EVENTS, eventTitle, formatChips, GOLD_HELP, NEGATIVE_CARD_RANGE, NEGATIVE_RANKS, TARGET_HELP } from "@/constants/app";
import { breakpoint, Button, motion } from "@/styles/theme";

const payoutHelp = (settings) => `일반 승리는 베팅금 포함 2배이고, 최초 두 장으로 블랙잭 또는 퍼펙트 핸드를 만들고 이기면 ${settings.payout} 배당을 받습니다. 황금 카드는 첫 두 장으로 달성할 수 있는 점수를 높입니다. 폴드와 무승부에는 특별 배당이 적용되지 않습니다.`;
const targetHelp = (round, settings) => `현재 목표는 ${round.targetScore}점입니다. ${settings.targetScore ? "이 게임은 시작 시 확정한 목표를 사용합니다." : TARGET_HELP} 목표를 넘겨도 차례는 계속되고, 초과한 채 핸드를 마치면 버스트입니다.`;
const eventHelp = (event) => (event.luckyNumber ? `이번 라운드의 행운의 숫자는 ${event.luckyNumber}입니다. ` : "") + EVENTS[event.type].help;

const settingsRows = (settings, round) => {
    const { byRank, total } = deckComposition({ ...settings, decks: 1 });
    return [
        ["목표 점수", `${round.targetScore}점`],
        ["이벤트 발생 확률", `${settings.eventChance}%`],
        ["랜덤 능력", settings.abilities ? `게임 시작 때 ${settings.abilityCount}개 지급` : "미사용"],
        ["카드 덱 수", `${settings.decks}덱 · 덱당 ${total}장`],
        ["마이너스 카드", settings.negativeCards ? `덱당 ${NEGATIVE_RANKS.map((rank) => `${rank} 카드 ${byRank[rank]}장`).join(" · ")}` : "미사용"],
        ["최소 베팅", `${formatChips(settings.min)}칩`],
        ["최대 베팅", `${formatChips(settings.max)}칩`],
        ["특별 배당", settings.payout]
    ];
};

const glossary = (settings, round) => {
    const { targetScore, event } = round;
    const { negative, total } = deckComposition({ ...settings, decks: 1 });
    return [
        ["2인 대결", round.rulesVersion >= TURN_RULES_VERSION ? "두 플레이어가 직접 승부하고 서버가 매 라운드의 선공을 무작위로 정합니다."
            : "첫 라운드의 선공을 무작위로 정하고 다음 라운드마다 교대합니다."],
        ["목표 점수 (Target Score)", targetHelp(round, settings)],
        ...(event ? [[eventTitle(event), eventHelp(event)]] : []),
        ["랜덤 능력", "게임 시작 때 무작위로 받아 자신의 카드 조작 차례에 라운드당 하나를 사용할 수 있습니다. 남은 능력은 다음 라운드로 이어집니다."
            + (round.rulesVersion >= ABILITY_REWORK_VERSION ? " RANDOM 표시는 대상이나 뽑을 카드가 서버에서 결정된다는 뜻입니다." : "")],
        ["스페셜 능력", "보관함에서 라운드당 하나를 사용합니다. 랜덤 능력과 별개이며 능력 봉쇄에는 두 분류가 모두 잠깁니다."],
        ...(round.rulesVersion >= ABILITY_REWORK_VERSION ? [["안전 발동", "무효화와 강탈은 대상으로 예약한 뒤 정상 정산에서 판정합니다. 조건을 충족하지 못하면 보관함으로 돌려줍니다. 폴드나 취소 시 소모는 유지됩니다."]] : []),
        ["골드 코인", GOLD_HELP],
        ["칩 충전", `한국 시간 매 정각에 무료 칩 ${MIN_FREE_CHIPS}~${MAX_FREE_CHIPS}개를 자동으로 적립합니다. 미접속 중 지급분도 쌓입니다. 골드를 교환할 수 있고, 라운드 정산 뒤 보유량이 ${CHIP_RESCUE_MIN}칩 미만이면 파산 구제를 신청할 수 있습니다.`],
        ["비공개 카드", "처음 받은 두 장과 전체 점수는 본인만 볼 수 있어요. 히트로 받은 카드는 두 사람에게 보여요. 정산할 때 처음 두 장과 최종 점수를 공개합니다."],
        ["초기 베팅", `두 사람은 ${formatChips(settings.min)}~${formatChips(settings.max)}칩 사이의 같은 금액에 합의합니다. 상대 제안을 수락하거나 더 높은 금액을 제안하세요. 수락하면 양쪽 잔액에서 차감하고 카드를 나눕니다.`],
        ["마이너스 카드", `-1, -2, -3 카드는 각각 덱당 ${NEGATIVE_CARD_RANGE.min}~${NEGATIVE_CARD_RANGE.max}장으로 설정할 수 있어요. 이번 게임의 한 덱은 마이너스 카드 ${negative}장을 포함해 총 ${total}장이에요. 목표를 넘은 상태에서도 히트를 선택할 수 있습니다.`],
        ...Object.entries(ACTIONS).map(([action, [label, english]]) => [`${label} (${english})`, actionDetails[action].description]),
        ["점수 비교", `두 플레이어의 핸드를 비교합니다. 처음 두 장으로 목표를 달성한 핸드가 가장 강하고, 그다음은 ${targetScore}점 이하에서 점수가 높은 핸드예요. 같은 등급에서 점수가 같으면 비깁니다.`],
        ["공통 베팅 제한", "최대 베팅과 두 사람의 보유 칩 한도 안에서 여러 번 제안할 수 있어요. 스탠드한 사람도 상대가 건 베팅에 응답할 수 있습니다."],
        ["버스트 (Bust)", `${targetScore}점을 넘긴 채 스탠드하면 버스트입니다. 두 사람 모두 버스트하면 베팅금을 돌려받습니다. 0점과 음수도 유효합니다.`],
        ["블랙잭과 퍼펙트 핸드", `목표가 ${BLACKJACK_TARGET}점일 때의 블랙잭은 최초 두 장이 에이스와 10점 카드인 경우예요. 다른 목표를 최초 두 장으로 달성하면 퍼펙트 핸드입니다. 카드를 더 받으면 일반 점수로 비교합니다.`],
        ["에이스 (Ace)", `카드를 받을 때마다 에이스를 1 또는 11로 다시 계산합니다. ${targetScore}점 이하의 가장 높은 합계를 쓰고, 모두 ${targetScore}점을 넘으면 가장 낮은 합계를 씁니다.`],
        ["푸시 (Push)", "무승부입니다. 해당 핸드에 베팅한 칩을 전부 돌려받습니다."],
        ["소프트 핸드 (Soft Hand)", `에이스를 하나 이상 11점으로 계산하면서 합계가 ${targetScore}점 이하인 핸드입니다.`],
        ["하드 핸드 (Hard Hand)", "11점으로 계산되는 에이스가 없는 핸드입니다. 에이스가 1점으로 계산되는 경우도 포함합니다."],
        ["배당 (Payout)", payoutHelp(settings)]
    ];
};

export const GameHelp = ({ settings, round, detail, onClose, fallbackFocus }) => {
    const dialog = useRef(null);
    const close = useRef(null);
    const trigger = useRef(null);
    const pressedBackdrop = useRef(false);
    const titleId = useId();
    const [lastDetail, setLastDetail] = useState("all");
    const visibleDetail = detail ?? lastDetail;
    const { action, ability, rule, reason, guide } = visibleDetail;
    const card = ability && abilityDefinition(ability, round.rulesVersion);
    const ruleDetails = {
        target: ["목표 점수", targetHelp(round, settings)],
        event: round.event ? [eventTitle(round.event), eventHelp(round.event)] : ["랜덤 이벤트", "이번 라운드에 적용된 이벤트가 없습니다."],
        gold: ["골드 코인", GOLD_HELP],
        payout: ["특별 배당과 보상", payoutHelp(settings) + (round.event?.type === "luckyNumber" ? " " + eventHelp(round.event) : "")]
    };
    const explanation = action ? [ACTIONS[action][0], actionDetails[action].description, `${ACTIONS[action][1]} · ${actionDetails[action].caption}`]
        : card ? [card.name, card.help, card.english] : ruleDetails[rule];
    const article = { gold: "gold", event: "events", payout: "payout", target: "cards" }[rule] ?? (["hit", "pass", "stand"].includes(action) ? "gameplay" : "betting");
    const guidePath = card ? abilityGuidePath(card.id) : `/guide/${article}${rule === "event" && round.event ? `#${round.event.type}` : action === "pass" ? "#pass-stand" : ""}`;
    const title = explanation ? `${explanation[0]} 도움말` : visibleDetail === "settings" ? "현재 게임 설정" : "게임 도움말";

    useEffect(() => {
        const element = dialog.current;
        if (detail) {
            setLastDetail(detail);
            if (!element.open) {
                trigger.current = document.activeElement;
                element.showModal();
                close.current.focus();
            }
        } else if (element.open) {
            element.close();
        }
    }, [detail]);

    const handleClose = () => {
        if (trigger.current?.isConnected) trigger.current.focus();
        else fallbackFocus.current?.focus();
        onClose();
    };

    return <Sheet ref={dialog} aria-labelledby={titleId} onClose={handleClose}
        onPointerDown={(event) => { pressedBackdrop.current = event.target === event.currentTarget; }}
        onClick={(event) => {
            if (pressedBackdrop.current && event.target === event.currentTarget) dialog.current.close();
            pressedBackdrop.current = false;
        }}>
        <Header><h2 id={titleId}>{title}</h2><Close type="button" ref={close} onClick={() => dialog.current.close()}><X size={16} aria-hidden="true" />닫기</Close></Header>
        <Content>
            {explanation ? <>
                {guide && card ? <AbilityGuideExcerpt type={card.id} rulesVersion={round.rulesVersion} /> : <>
                    {explanation[2] && <p><strong>{explanation[2]}</strong></p>}
                    <p>{explanation[1]}</p>
                    {card && <><p>{card.condition}</p>{card.safe && <p>발동 여부는 정산 결과에 표시됩니다. 폴드와 게임 취소 시에는 예약 수량이 소모됩니다.</p>}</>}
                </>}
                {reason && <Reason><strong>사용할 수 없는 이유</strong><p>{reason}</p></Reason>}
                <div><Button as={Link} to={guidePath}>게임 가이드에서 보기</Button></div>
            </> : <Definitions $settings={visibleDetail === "settings"}>
                {(visibleDetail === "settings" ? settingsRows(settings, round) : glossary(settings, round)).map(([term, description]) => (
                    <div key={term}><dt>{term}</dt><dd>{description}</dd></div>
                ))}
            </Definitions>}
        </Content>
    </Sheet>;
};

const Sheet = styled.dialog`
    position: fixed; inset: 0; width: min(100%, 36rem); max-width: none; max-height: 88dvh; padding: 0; margin: auto auto 0;
    border: 1px solid ${({ theme }) => theme.border}; border-radius: 16px 16px 0 0;
    color: ${({ theme }) => theme.text}; background: ${({ theme }) => theme.surface}; overflow: hidden;
    opacity: 0; transform: translateY(16px);
    transition: opacity ${motion.exit}ms ${motion.ease}, transform ${motion.exit}ms ${motion.ease}, display ${motion.exit}ms allow-discrete, overlay ${motion.exit}ms allow-discrete;
    &[open] { display: grid; grid-template-rows: auto minmax(0, 1fr); opacity: 1; transform: translateY(0); transition-duration: ${motion.sheet}ms; }
    &::backdrop { background: #000a; opacity: 0; transition: opacity ${motion.exit}ms ${motion.ease}, display ${motion.exit}ms allow-discrete, overlay ${motion.exit}ms allow-discrete; }
    &[open]::backdrop { opacity: 1; transition-duration: ${motion.sheet}ms; }
    @starting-style {
        &[open] { opacity: 0; transform: translateY(16px); }
        &[open]::backdrop { opacity: 0; }
    }
    @media (min-width: ${breakpoint.tablet}) { margin: auto; max-height: min(84dvh, 46rem); border-radius: 14px; }
`;
const Header = styled.header`
    display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 12px 16px;
    border-bottom: 1px solid ${({ theme }) => theme.border};
`;
const Close = styled(Button)`padding-inline: 10px; flex: 0 0 auto;`;
const Content = styled.div`
    display: grid; align-content: start; gap: 12px; overflow-y: auto; overscroll-behavior: contain;
    padding: 16px 16px calc(16px + env(safe-area-inset-bottom)); font-size: .9375rem;
`;
const Reason = styled.div`
    border-left: 2px solid ${({ theme }) => theme.warning}; background: ${({ theme }) => theme.raised}; border-radius: 6px; padding: 10px 12px;
    p { margin-top: 3px; color: ${({ theme }) => theme.muted}; }
`;
const Definitions = styled.dl`
    display: grid; gap: 12px; margin: 0;
    div { display: grid; gap: 3px; grid-template-columns: ${({ $settings }) => $settings ? "minmax(8rem, 1fr) minmax(0, 1fr)" : "1fr"}; }
    div + div { border-top: 1px solid ${({ theme }) => theme.border}; padding-top: 12px; }
    dt { font-weight: 700; overflow-wrap: anywhere; }
    dd { margin: 0; color: ${({ theme }) => theme.muted}; overflow-wrap: anywhere; }
`;
