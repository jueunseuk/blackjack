import { memo } from "react";
import { ChevronDown, List } from "lucide-react";
import styled from "styled-components";

import { Muted, motion } from "@/styles/theme";

export const GameLog = memo(({ entries }) => <Log>
    <Summary><List size={16} aria-hidden="true" />진행 기록<ChevronDown size={16} aria-hidden="true" /></Summary>
    {entries.length ? <Entries role="list" aria-label="현재 라운드 활동">
        {Array.from(entries).reverse().map(({ id, text }) => <li key={id}>{text}</li>)}
    </Entries> : <Empty>아직 기록된 행동이 없어요.</Empty>}
</Log>);

const Log = styled.details`
    min-width: 0; border: 1px solid ${({ theme }) => theme.border}; border-radius: 10px; background: ${({ theme }) => theme.surface};
    &[open] summary svg:last-child { transform: rotate(180deg); }
`;
const Summary = styled.summary`
    display: flex; align-items: center; gap: 8px; min-height: 44px; padding: 8px 12px;
    border-radius: inherit; color: ${({ theme }) => theme.muted}; cursor: pointer;
    list-style: none; font-size: .875rem;
    &::-webkit-details-marker { display: none; }
    svg:last-child { margin-left: auto; transition: transform ${motion.ui}ms ${motion.ease}; }
`;
const Entries = styled.ol`
    display: grid; margin: 0 12px; padding: 0; max-height: 14rem; overflow-y: auto; list-style: none;
    color: ${({ theme }) => theme.muted}; font-size: .875rem; overscroll-behavior: contain;
    li { border-top: 1px solid ${({ theme }) => theme.border}; padding: 7px 0; overflow-wrap: anywhere; }
`;
const Empty = styled(Muted)`padding: 0 12px 10px; font-size: .875rem;`;
