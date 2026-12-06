import { useEffect, useState } from "react";
import styled, { css, keyframes } from "styled-components";

import { TARGET_SCORE_RANGE } from "../../../shared/settings.js";

export const TargetNumber = ({ score, animate, large }) => {
    const [step, setStep] = useState(0);
    useEffect(() => {
        if (!animate || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
        let count = 0;
        const timer = window.setInterval(() => {
            setStep(++count);
            if (count >= 9) window.clearInterval(timer);
        }, 74);
        return () => window.clearInterval(timer);
    }, [animate]);
    const { min, max } = TARGET_SCORE_RANGE;
    const display = step > 0 && step < 9 ? min + (score + step * 13) % (max - min + 1) : score;
    return <NumberLabel $large={large}>
        <Accessible>목표 점수 {score}점</Accessible>
        <span aria-hidden="true">TARGET NUMBER</span>
        <Number aria-hidden="true" $large={large} $landed={step === 9}>{display}</Number>
    </NumberLabel>;
};

const settle = keyframes`0%, 100% { transform: scale(1); } 45% { transform: scale(1.09); }`;
const Accessible = styled.span`position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap;`;
const NumberLabel = styled.span`
    display: grid; justify-items: center; gap: .15em; color: #f5dca0;
    > span { font-size: ${({ $large }) => $large ? "clamp(.75rem, 1.05vw, 3rem)" : ".62rem"}; font-weight: 800; letter-spacing: .19em; }
`;
const Number = styled.strong`
    display: block; color: #ffe9b3; font-variant-numeric: tabular-nums; line-height: .95;
    font-size: ${({ $large }) => $large ? "clamp(4rem, min(8vw, 15vh), 17rem)" : "clamp(2.15rem, 5.6vw, 3.65rem)"};
    text-shadow: 0 0 .44em #e9b45c42;
    ${({ $landed }) => $landed && css`@media (prefers-reduced-motion: no-preference) { animation: ${settle} 110ms ease-out; }`}
`;
