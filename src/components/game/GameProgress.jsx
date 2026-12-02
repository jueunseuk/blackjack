import styled from "styled-components";

import { breakpoint, motion } from "@/styles/theme";

const steps = [["betting", "베팅"], ["dealing", "카드 배분"], ["player", "플레이어 행동"], ["dealer", "딜러 행동"], ["result", "결과 확인"]];

export const GameProgress = ({ stage, message }) => {
    const current = steps.findIndex(([key]) => key === stage);
    return <Progress>
        <Steps role="list" aria-label="라운드 진행 단계">
            {steps.map(([key, label], index) => <Step key={key} aria-current={index === current ? "step" : undefined} $current={index === current} $complete={index < current}>{label}{index < current && <Complete> 완료</Complete>}</Step>)}
        </Steps>
        <Message role="status" aria-atomic="true">{message}</Message>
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
const Message = styled.p`
    margin: 7px 0 0; min-height: 2.6em; display: flex; align-items: center;
    font-size: .875rem; font-weight: 600; line-height: 1.3;
`;
