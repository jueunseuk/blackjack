import { useEffect, useRef, useState } from "react";
import styled, { css, keyframes } from "styled-components";

import { TargetNumber } from "@/components/game/TargetNumber";
import { HelpButton } from "@/components/game/HelpButton";
import { RoundGoldBonus } from "@/components/game/RoundGoldBonus";
import { ABILITIES, EVENTS, eventTitle, TARGET_HELP } from "@/constants/app";
import { breakpoint, motion } from "@/styles/theme";

const steps = [["betting", "베팅"], ["dealing", "카드 배분"], ["player", "플레이어 행동"], ["reveal", "카드 공개"], ["result", "결과 확인"]];

const RoundRules = ({ round, animateNewRound, blessing, players, onHelp }) => {
    const [animate] = useState(() => {
        try {
            return animateNewRound && sessionStorage.getItem("blackjack:seen-round") !== round.id;
        } catch {
            return false;
        }
    });
    useEffect(() => {
        try {
            sessionStorage.setItem("blackjack:seen-round", round.id);
        } catch {
            // The rules remain available when the browser disables session storage.
        }
    }, [round.id]);
    const { event, targetScore } = round;
    return <RuleRow $animate={animate}>
        <TargetPlate><HelpButton label="목표 점수 도움말" description={TARGET_HELP} onClick={() => onHelp({ rule: "target" })} align="start">
            <TargetNumber score={targetScore} animate={animate} />
        </HelpButton></TargetPlate>
        {event && <HelpButton label={`${eventTitle(event)} 도움말`} description={EVENTS[event.type].help} onClick={() => onHelp({ rule: "event" })} align="start">
            <span><strong>{eventTitle(event)}</strong><small>{EVENTS[event.type].short}</small></span>
        </HelpButton>}
        {round.goldMultiplier > 1 && <GoldBonusHelp><HelpButton label="라운드 골드 보상 도움말"
            description={round.goldMultiplier === 6 ? "황금의 축복과 황금의 권능이 함께 활성화됐습니다." : "이번 라운드의 승자에게 적용합니다."}
            onClick={() => onHelp({ ability: round.goldMultiplier === 2 ? "goldenBlessing" : "goldenGrace" })}>
            <RoundGoldBonus multiplier={round.goldMultiplier} />
        </HelpButton></GoldBonusHelp>}
        {round.goldMultiplier === undefined && blessing && <HelpButton label="황금의 축복 도움말" description={ABILITIES.goldenBlessing.short} onClick={() => onHelp({ ability: "goldenBlessing" })}>
            황금의 축복 · 골드 2배
        </HelpButton>}
        {players.map(({ id, name }) => round.goldMultipliers?.[id] >= 3 && <HelpButton key={id} label="황금의 권능 도움말"
            description="이 게임에서는 능력을 사용한 플레이어가 이길 때 적용합니다." onClick={() => onHelp({ ability: "goldenGrace" })}>
            {name} · 골드 {round.goldMultipliers[id]}배
        </HelpButton>)}
    </RuleRow>;
};

export const GameProgress = ({ stage, turn, round, observedAt, blessing, players, onHelp }) => {
    const previous = useRef(null);
    const firstPage = previous.current === null && performance.getEntriesByType("navigation")[0]?.type !== "reload";
    const animate = stage === "betting" && (firstPage || (previous.current && previous.current !== round.id)) && observedAt - round.createdAt < 3500;
    useEffect(() => { previous.current = round.id; }, [round.id]);
    const current = steps.findIndex(([key]) => key === (stage === "wager" ? "player" : stage));
    return <Progress>
        <Steps role="list" aria-label="라운드 진행 단계">
            {steps.map(([key, label], index) => <Step key={key} aria-current={index === current ? "step" : undefined} $current={index === current} $complete={index < current}>
                {key === "player" && stage === "wager" ? "추가 베팅" : label}{index < current && <Complete> 완료</Complete>}</Step>)}
        </Steps>
        <RoundRules key={round.id} round={round} animateNewRound={animate} blessing={blessing} players={players} onHelp={onHelp} />
        <TurnStatus $mine={turn.mine} role="status" aria-atomic="true">{turn.label}</TurnStatus>
    </Progress>;
};

const Progress = styled.section`
    border: 1px solid ${({ theme }) => theme.border}; border-radius: 10px;
    padding: 8px clamp(8px, 2.4vw, 18px); background: ${({ theme }) => theme.surface};
    @media (max-width: calc(${breakpoint.tablet} - 1px)) { position: sticky; top: env(safe-area-inset-top, 0px); z-index: 2; }
`;
const Steps = styled.ol`
    display: grid; grid-template-columns: .75fr 1fr 1.35fr 1fr 1fr; gap: clamp(3px, 1vw, 10px);
    padding: 0; margin: 0; list-style: none;
`;
const Step = styled.li`
    min-width: 0; text-align: center; border-top: 3px solid;
    border-color: ${({ $current, $complete, theme }) => $current ? theme.primary : $complete ? "#2d6c57" : theme.border};
    color: ${({ $current, theme }) => $current ? theme.primary : theme.muted}; padding-top: 4px;
    font-size: clamp(.75rem, 3.53vw, .875rem); line-height: 1.3;
    font-weight: ${({ $current }) => $current ? 750 : 500};
    transition: color ${motion.ui}ms ${motion.ease}, border-color ${motion.ui}ms ${motion.ease};
`;
const Complete = styled.span`position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap;`;
const TargetPlate = styled.div`
    border-radius: 9px; background: radial-gradient(ellipse, #4d3e2b, #242624 82%);
    box-shadow: inset 0 0 0 1px #b28c505e, 0 3px 15px #0004;
    button { padding: 4px 10px; min-height: 48px; background: transparent; border: 0; }
`;
const GoldBonusHelp = styled.span`
    button { border-color: #d5a65580; background: linear-gradient(145deg, #473925, #2b2928); }
`;
const reveal = keyframes`from { opacity: .5; transform: translateY(4px); } to { opacity: 1; transform: none; }`;
const RuleRow = styled.div`
    display: flex; flex-wrap: wrap; gap: 6px; justify-content: center; align-items: center; margin-block: 7px 4px; min-width: 0;
    small { display: block; font-size: .74rem; color: ${({ theme }) => theme.muted}; }
    ${({ $animate }) => $animate && css`animation: ${reveal} ${motion.result}ms ${motion.ease} both;`}
`;
const TurnStatus = styled.p`
    color: ${({ theme, $mine }) => $mine ? theme.primary : theme.text};
    font-size: clamp(.8rem, 3.6vw, 1rem); font-weight: 750; line-height: 1.35;
    transition: color ${motion.ui}ms ${motion.ease};
`;
