import { useLayoutEffect, useRef, useState } from "react";
import styled, { keyframes } from "styled-components";

import { formatChips } from "@/constants/app";
import { motion } from "@/styles/theme";

export const signedChips = (amount) => `${amount > 0 ? "+" : amount < 0 ? "−" : ""}${formatChips(Math.abs(amount))}`;

export const ChipAmount = ({ value, instant, label = "보유 칩" }) => {
    const [shown, setShown] = useState(value);
    const [delta, setDelta] = useState(0);
    const shownValue = useRef(value);
    const target = useRef(value);

    useLayoutEffect(() => {
        const change = value - target.current;
        const from = shownValue.current;
        target.current = value;
        if (instant || !change) {
            shownValue.current = value;
            setShown(value);
            setDelta(0);
            return;
        }
        setDelta(change);
        const started = performance.now();
        let request;
        const tick = (now) => {
            const progress = Math.min(1, (now - started) / motion.chips);
            shownValue.current = Math.round(from + (value - from) * (1 - (1 - progress) ** 3));
            setShown(shownValue.current);
            if (progress < 1) request = requestAnimationFrame(tick);
        };
        request = requestAnimationFrame(tick);
        const timeout = setTimeout(() => setDelta(0), motion.chips * 4);
        return () => {
            cancelAnimationFrame(request);
            clearTimeout(timeout);
        };
    }, [value, instant]);

    return <Amount><Accessible>{label} {formatChips(value)}칩</Accessible><span aria-hidden="true">{formatChips(instant ? value : shown)}칩</span>
        {delta !== 0 && !instant && <Delta aria-hidden="true" $positive={delta > 0}>{signedChips(delta)}</Delta>}
    </Amount>;
};

const appear = keyframes`0% { opacity: 0; transform: translateY(4px); } 14%, 85% { opacity: 1; transform: none; } 100% { opacity: 0; }`;
const Amount = styled.span`display: inline-flex; flex-wrap: wrap; gap: 5px; align-items: baseline; font-variant-numeric: tabular-nums;`;
const Accessible = styled.span`position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap;`;
const Delta = styled.small`
    color: ${({ $positive, theme }) => $positive ? theme.primary : theme.danger}; font-weight: 750;
    animation: ${appear} ${motion.chips * 4}ms ${motion.ease} both;
`;
