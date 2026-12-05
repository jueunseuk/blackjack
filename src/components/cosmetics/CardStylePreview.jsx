import styled from "styled-components";

import { CARD_STYLE_SLOTS, STYLE_SLOTS } from "../../../shared/cosmetics.js";
import { Cards, PlayingCard } from "@/components/game/PlayingCard";

export const CardStylePreview = ({ animal, styles, expression, animate, compact = false }) => <Preview role="group" aria-label="카드 스타일 미리보기" $compact={compact}>
    {STYLE_SLOTS.map((slot) => {
        const { rank, suit, label } = CARD_STYLE_SLOTS[slot];
        return <Sample key={slot}><PlayingCard card={{ rank, suit }} animal={animal ?? styles?.[slot]} expression={expression} animate={animate} />
            <small>{label}</small></Sample>;
    })}
</Preview>;

const Preview = styled(Cards)`
    --card-width: ${({ $compact }) => $compact ? "42px" : "clamp(42px, 12vw, 68px)"};
    gap: 7px; justify-content: start;
`;
const Sample = styled.div`
    display: grid; justify-items: center; gap: 3px;
    small { font-size: .69rem; color: ${({ theme }) => theme.muted}; }
`;
