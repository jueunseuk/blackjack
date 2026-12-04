import styled from "styled-components";

import { breakpoint, motion } from "@/styles/theme";

const steps = [["betting", "베팅"], ["dealing", "카드 배분"], ["player", "플레이어 행동"], ["reveal", "카드 공개"], ["result", "결과 확인"]];

export const GameProgress = ({ stage, turn, targetScore }) => {
    const current = steps.findIndex(([key]) => key === (stage === "wager" ? "player" : stage));
    return <Progress>
        <Steps role="list" aria-label="라운드 진행 단계">
            {steps.map(([key, label], index) => <Step key={key} aria-current={index === current ? "step" : undefined} $current={index === current} $complete={index < current}>
                {key === "player" && stage === "wager" ? "추가 베팅" : label}{index < current && <Complete> 완료</Complete>}</Step>)}
        </Steps>
        <StatusRow><TurnStatus $mine={turn.mine} role="status" aria-atomic="true">{turn.label}</TurnStatus>
            <Target>목표 점수 {targetScore}점</Target></StatusRow>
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
const StatusRow = styled.div`display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 4px 10px; margin-top: 6px;`;
const Target = styled.span`
    padding: 2px 7px; border-radius: 5px; border: 1px solid ${({ theme }) => theme.border};
    color: ${({ theme }) => theme.text}; font-size: .78rem; font-weight: 700; white-space: nowrap;
`;
const TurnStatus = styled.p`
    color: ${({ theme, $mine }) => $mine ? theme.primary : theme.text};
    font-size: clamp(.8rem, 3.6vw, 1rem); font-weight: 750; line-height: 1.35;
    transition: color ${motion.ui}ms ${motion.ease};
`;
