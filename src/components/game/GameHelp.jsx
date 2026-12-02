import { useEffect, useId, useRef, useState } from "react";
import { X } from "lucide-react";
import styled from "styled-components";

import { actionDetails } from "@/components/game/actionDetails";
import { ACTIONS, formatChips } from "@/constants/app";
import { breakpoint, Button, motion } from "@/styles/theme";

const soft17 = (settings) => settings.soft17 === "Hit" ? "카드 받기 (Hit)" : "카드 멈추기 (Stand)";
const yesNo = (value) => value ? "허용" : "제한";
const settingsRows = (settings) => [
    ["카드 덱 수", `${settings.decks}덱`],
    ["최소 베팅", `${formatChips(settings.min)}칩`],
    ["최대 베팅", `${formatChips(settings.max)}칩`],
    ["블랙잭 배당", settings.payout],
    ["딜러 소프트 17", soft17(settings)],
    ["더블 다운", yesNo(settings.double)],
    ["스플릿", yesNo(settings.split)]
];

const glossary = (settings) => [
    ["베팅 (Bet)", `이번 라운드에 걸 칩을 선택합니다. 현재 ${formatChips(settings.min)}~${formatChips(settings.max)}칩을 10칩 단위로 베팅할 수 있어요.`],
    ...Object.entries(ACTIONS).map(([action, [label, english]]) => [
        `${label} (${english})`,
        `${actionDetails[action].description}${settings[action] === false ? " 현재 게임 설정에서 이 행동을 제한하고 있어요." : ""}`
    ]),
    ["버스트 (Bust)", "카드 합계가 21을 초과하면 해당 핸드는 패배합니다."],
    ["블랙잭 (Blackjack)", "처음 받은 두 카드가 에이스와 10점 카드인 상태입니다. 스플릿으로 만든 21은 일반 21로 계산합니다."],
    ["푸시 (Push)", "딜러와 비긴 상태입니다. 해당 핸드에 베팅한 칩을 전부 돌려받습니다."],
    ["핸드 (Hand)", "카드 묶음 하나를 기준으로 딜러와 승부합니다. 스플릿하면 두 핸드를 따로 진행합니다."],
    ["소프트 핸드 (Soft Hand)", "에이스를 11점으로 계산해도 합계가 21 이하인 핸드입니다. 예를 들어 에이스와 6은 소프트 17입니다."],
    ["하드 핸드 (Hard Hand)", "11점으로 계산되는 에이스가 없는 핸드입니다. 에이스가 1점으로 계산되는 경우도 포함합니다."],
    ["배당 (Payout)", `게임 결과에 따라 받는 칩입니다. 일반 승리는 베팅금 포함 2배, 블랙잭 승리는 현재 ${settings.payout} 배당으로 베팅금 포함 ${settings.payout === "3:2" ? "2.5" : "2.2"}배를 받습니다.`],
    ["딜러 (Dealer)", `정해진 규칙에 따라 자동으로 진행합니다. 16 이하에서는 카드를 받고 하드 17 이상에서는 멈춥니다. 현재 소프트 17 규칙은 '${soft17(settings)}'입니다.`]
];

export const GameHelp = ({ settings, detail, onClose, fallbackFocus }) => {
    const dialog = useRef(null);
    const close = useRef(null);
    const trigger = useRef(null);
    const pressedBackdrop = useRef(false);
    const titleId = useId();
    const [lastDetail, setLastDetail] = useState("all");
    const visibleDetail = detail ?? lastDetail;
    const action = visibleDetail.action;
    const title = action ? `${ACTIONS[action][0]} 도움말` : visibleDetail === "settings" ? "현재 게임 설정" : "게임 도움말";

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
            {action ? <>
                <p><strong>{ACTIONS[action][1]} · {actionDetails[action].caption}</strong></p>
                <p>{actionDetails[action].description}</p>
                {visibleDetail.reason && <Reason><strong>사용할 수 없는 이유</strong><p>{visibleDetail.reason}</p></Reason>}
            </> : <Definitions $settings={visibleDetail === "settings"}>
                {(visibleDetail === "settings" ? settingsRows(settings) : glossary(settings)).map(([term, explanation]) => (
                    <div key={term}><dt>{term}</dt><dd>{explanation}</dd></div>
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
