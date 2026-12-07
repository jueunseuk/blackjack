import { useEffect, useId, useRef } from "react";
import styled from "styled-components";

import { breakpoint, Button, Row, Stack } from "@/styles/theme";

export const InfoDialog = ({ title, children, onDismiss, closeFirst = false }) => {
    const dialog = useRef(null);
    const titleId = useId();
    const outside = useRef(false);
    useEffect(() => {
        const element = dialog.current;
        const trigger = document.activeElement;
        element.showModal();
        return () => {
            element.close();
            if (trigger?.isConnected) trigger.focus();
        };
    }, []);

    const close = <Row><Button autoFocus onClick={() => dialog.current.close()}>닫기</Button></Row>;
    return <Dialog ref={dialog} aria-labelledby={titleId} onClose={onDismiss}
        onPointerDown={(event) => { outside.current = event.target === event.currentTarget; }}
        onClick={(event) => { if (outside.current && event.target === event.currentTarget) dialog.current.close(); }}>
        <Stack><h2 id={titleId}>{title}</h2>{closeFirst && close}{children}{!closeFirst && close}</Stack>
    </Dialog>;
};

const Dialog = styled.dialog`
    position: fixed; inset: auto 0 0; width: min(100%, 34rem); max-width: none; max-height: 85dvh; margin: auto;
    overflow: auto; padding: clamp(16px, 4vw, 26px); border: 1px solid ${({ theme }) => theme.border}; border-radius: 14px 14px 0 0;
    color: ${({ theme }) => theme.text}; background: ${({ theme }) => theme.surface};
    &::backdrop { background: #000a; }
    @media (min-width: ${breakpoint.tablet}) { inset: 0; border-radius: 14px; }
`;
