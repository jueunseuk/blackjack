import { useEffect, useId, useRef, useState } from "react";
import { X } from "lucide-react";
import styled from "styled-components";

import { actionDetails } from "@/components/game/actionDetails";
import { ACTIONS, formatChips } from "@/constants/app";
import { breakpoint, Button, motion } from "@/styles/theme";

const yesNo = (value) => value ? "허용" : "제한";
const settingsRows = (settings) => [
    ["카드 덱 수", `${settings.decks}덱`],
    ["최소 베팅", `${formatChips(settings.min)}칩`],
    ["최대 베팅", `${formatChips(settings.max)}칩`],
    ["블랙잭 배당", settings.payout],
    ["더블 다운", yesNo(settings.double)],
    ["스플릿", yesNo(settings.split)]
];

const glossary = (settings) => [
    ["2인 대결", "두 플레이어가 직접 승부하고 딜러는 카드 배분과 게임 진행을 담당합니다. 첫 라운드의 선행 플레이어를 무작위로 정하고 다음 라운드마다 교대합니다."],
    ["비공개 카드", "처음 받은 두 장과 전체 점수는 본인만 볼 수 있어요. 히트, 더블 다운, 스플릿으로 받은 카드는 두 사람에게 보여요. 두 사람의 모든 핸드가 끝나면 처음 두 장과 최종 점수를 공개합니다."],
    ["베팅 (Bet)", `현재 ${formatChips(settings.min)}~${formatChips(settings.max)}칩을 10칩 단위로 베팅할 수 있어요. 두 사람은 다른 금액을 베팅할 수 있습니다.`],
    ...Object.entries(ACTIONS).map(([action, [label, english]]) => [
        `${label} (${english})`,
        `${actionDetails[action].description}${settings[action] === false ? " 현재 게임 설정에서 이 행동을 제한하고 있어요." : ""}`
    ]),
    ["점수 비교", "상대방의 가장 강한 유효 핸드와 내 각 핸드를 따로 비교합니다. 블랙잭이 가장 강하고, 그다음은 21 이하에서 점수가 높은 핸드예요. 양쪽의 유효한 점수가 같으면 비깁니다."],
    ["버스트 (Bust)", "카드 합계가 21을 초과한 핸드입니다. 상대방의 모든 핸드가 버스트하면 내 유효한 핸드는 승리하고 내 버스트 핸드는 패배해요. 양쪽 모두 유효한 핸드가 없으면 모든 베팅금을 돌려받습니다."],
    ["블랙잭 (Natural Blackjack)", "처음 받은 두 카드가 에이스와 10점 카드인 상태예요. 일반 21에 이기고, 상대도 블랙잭이면 비깁니다. 스플릿으로 만든 21은 일반 21입니다."],
    ["푸시 (Push)", "무승부입니다. 해당 핸드에 베팅한 칩을 전부 돌려받습니다."],
    ["소프트 핸드 (Soft Hand)", "에이스를 11점으로 계산해도 합계가 21 이하인 핸드입니다."],
    ["하드 핸드 (Hard Hand)", "11점으로 계산되는 에이스가 없는 핸드입니다. 에이스가 1점으로 계산되는 경우도 포함합니다."],
    ["배당 (Payout)", `시스템이 내 핸드의 결과와 베팅액을 기준으로 칩을 지급합니다. 일반 승리는 베팅금 포함 2배, 블랙잭 승리는 현재 ${settings.payout} 배당으로 베팅금 포함 ${settings.payout === "3:2" ? "2.5" : "2.2"}배를 받습니다. 패배한 핸드는 지급액이 0칩입니다.`]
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
