import { CircleDot } from "lucide-react";
import styled, { css, keyframes } from "styled-components";

import { formatChips, GOLD_HELP } from "@/constants/app";
import { motion } from "@/styles/theme";

export const GoldAmount = ({ value, onHelp }) => <Gold as={onHelp ? "button" : "span"} type={onHelp ? "button" : undefined}
    title={GOLD_HELP} aria-haspopup={onHelp ? "dialog" : undefined} onClick={onHelp}>
    <CircleDot size={15} aria-hidden="true" />골드 코인 <strong>{formatChips(value ?? 0)}개</strong>
</Gold>;

export const GoldAward = ({ amount, animate }) => <Award $animate={animate}><CircleDot size={15} aria-hidden="true" />골드 코인 +{amount}개</Award>;

const Gold = styled.span`
    display: inline-flex; align-items: center; gap: 4px; white-space: nowrap; font-size: .8125rem;
    font-variant-numeric: tabular-nums; color: ${({ theme }) => theme.warning};
    background: none; border: 0; padding: 0; font-family: inherit;
    &:is(button) { cursor: pointer; padding-block: 5px; }
`;
const rise = keyframes`from { opacity: .2; transform: translateY(6px); } to { opacity: 1; transform: none; }`;
const Award = styled(Gold)`
    align-self: start; font-weight: 750; padding: 2px 6px; border-radius: 5px; background: #3d3224;
    ${({ $animate }) => $animate && css`animation: ${rise} ${motion.chips}ms ${motion.ease} both;`}
`;
