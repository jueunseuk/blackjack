import { useId, useState } from "react";
import { Info } from "lucide-react";
import styled from "styled-components";

import { Button } from "@/styles/theme";

export const HelpButton = ({ label, description, onClick, children, align = "end", above = false }) => {
    const id = useId();
    const [dismissed, setDismissed] = useState(false);
    return <Anchor $text={!!children} onPointerLeave={() => setDismissed(false)}>
        <Trigger type="button" $text={!!children} aria-label={label} aria-describedby={id} aria-haspopup="dialog" onClick={onClick}
            onBlur={() => setDismissed(false)} onKeyDown={(event) => { if (event.key === "Escape") setDismissed(true); }}>
            {children}<Info size={15} aria-hidden="true" />
        </Trigger>
        <Tip id={id} role="tooltip" $align={align} $above={above} hidden={dismissed}>{description}</Tip>
    </Anchor>;
};

const Anchor = styled.span`
    display: inline-flex; min-width: 0; position: relative;
    ${({ $text }) => !$text && "width: 44px;"}
`;
const Trigger = styled(Button)`
    width: 100%; min-width: ${({ $text }) => $text ? "0" : "44px"}; padding: ${({ $text }) => $text ? "4px 7px" : "0"};
    gap: 4px; color: ${({ theme }) => theme.text}; font-size: .8125rem; line-height: 1.2;
    svg { flex: 0 0 auto; color: ${({ theme }) => theme.muted}; }
`;
const Tip = styled.span`
    position: absolute; ${({ $above }) => $above ? "bottom: calc(100% + 5px); width: 132px;" : "top: calc(100% + 5px); width: min(235px, 68vw);"} z-index: 5;
    inset-inline-${({ $align }) => $align}: 0;
    padding: 8px 10px; border-radius: 6px; border: 1px solid ${({ theme }) => theme.border};
    background: ${({ theme }) => theme.raised}; color: ${({ theme }) => theme.text};
    text-align: left; font-size: .8125rem; pointer-events: none; display: none;
    &[hidden] { display: none !important; }
    @media (min-width: 768px) {
        ${Trigger}:focus-visible + & { display: block; }
        @media (hover: hover) { ${Anchor}:hover & { display: block; } }
    }
`;
