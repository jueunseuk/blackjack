import { useId } from "react";
import { Info } from "lucide-react";
import styled from "styled-components";

import { actionDetails } from "@/components/game/actionDetails";
import { ACTIONS, CARD_ACTIONS } from "@/constants/app";
import { breakpoint, Button, motion } from "@/styles/theme";

const Action = ({ action, enabled, onAction, onHelp }) => {
    const captionId = useId();
    const [label] = ACTIONS[action];
    const handleHelp = (event) => {
        event.currentTarget.focus();
        onHelp({ action });
    };
    return <Choice>
        <ActionButton type="button" aria-label={label} aria-describedby={captionId} $primary={action === "hit" && enabled} disabled={!enabled} onClick={() => onAction(action)}>
            <strong>{label}</strong><Caption id={captionId}>{actionDetails[action].caption}</Caption>
        </ActionButton>
        <InfoButton type="button" aria-label={`${label} 도움말`} aria-haspopup="dialog" onClick={handleHelp}><Info size={17} aria-hidden="true" /></InfoButton>
    </Choice>;
};

export const GameActions = ({ actions, onAction, onHelp }) => <Grid role="group" aria-label="플레이어 행동">
    {CARD_ACTIONS.map((action) => <Action key={action} action={action} enabled={actions.includes(action)} onAction={onAction} onHelp={onHelp} />)}
</Grid>;

const Grid = styled.div`
    display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 6px;
    @media (min-width: ${breakpoint.tablet}) { grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px; }
`;
const Choice = styled.div`display: grid; grid-template-columns: minmax(0, 1fr) 44px; gap: 4px;`;
const ActionButton = styled(Button)`
    display: grid; place-content: center; text-align: center; gap: 2px; min-width: 0; min-height: 48px; padding: 4px;
    line-height: 1.15; font-size: .9rem;
    transition: background-color ${motion.button}ms, border-color ${motion.button}ms, filter ${motion.button}ms, transform ${motion.button}ms;
    &:active:not(:disabled) { transform: scale(.97); }
    &:disabled { opacity: 1; color: ${({ theme }) => theme.muted}; background: ${({ theme }) => theme.bg}; }
`;
const Caption = styled.span`font-weight: 500; font-size: .8125rem;`;
const InfoButton = styled(Button)`
    min-width: 44px; padding: 0; color: ${({ theme }) => theme.muted};
    background: ${({ theme }) => theme.surface};
    transition: color ${motion.button}ms, background-color ${motion.button}ms, border-color ${motion.button}ms;
    &:hover, &:focus-visible { color: ${({ theme }) => theme.text}; border-color: ${({ theme }) => theme.primary}; }
`;
