import { useEffect, useId, useRef, useState } from "react";
import styled from "styled-components";

import { breakpoint, Button, Input, Notice, Row, Stack } from "@/styles/theme";

export const ConfirmModal = ({ title, children, confirmationLabel, requirePassword, danger, busy, blocked, error, onDismiss, onConfirm }) => {
    const dialog = useRef(null);
    const cancel = useRef(null);
    const passwordField = useRef(null);
    const [password, setPassword] = useState("");
    const titleId = useId();
    const detailId = useId();
    const blockedId = useId();

    useEffect(() => {
        const element = dialog.current;
        const trigger = document.activeElement;
        element.showModal();
        cancel.current.focus();
        return () => {
            element.close();
            if (trigger?.isConnected) trigger.focus();
        };
    }, []);

    const handleCancel = (event) => {
        event.preventDefault();
        if (!busy) onDismiss();
    };
    const handleSubmit = async (event) => {
        event.preventDefault();
        if (busy || blocked || (requirePassword && !password)) return;
        const success = await onConfirm(password);
        if (requirePassword && !success) {
            setPassword("");
            passwordField.current?.focus();
        }
    };

    return <Dialog ref={dialog} aria-labelledby={titleId} aria-describedby={blocked ? `${detailId} ${blockedId}` : detailId} onCancel={handleCancel}>
        <Stack as="form" onSubmit={handleSubmit}>
            <h2 id={titleId}>{title}</h2>
            <Details id={detailId}>{children}</Details>
            {requirePassword && <Password>입장 암호 다시 입력<Input ref={passwordField} type="password" autoComplete="current-password" required maxLength={500} value={password} onChange={(event) => setPassword(event.target.value)} /></Password>}
            {blocked && <Notice id={blockedId}>{blocked}</Notice>}
            {error && <Notice role="alert">{error}</Notice>}
            <Controls>
                <Button type="button" ref={cancel} disabled={busy} onClick={onDismiss}>취소</Button>
                <Button $primary={!danger} $danger={danger} disabled={busy || Boolean(blocked) || (requirePassword && !password)}>{busy ? "처리 중…" : confirmationLabel}</Button>
            </Controls>
        </Stack>
    </Dialog>;
};

const Dialog = styled.dialog`
    width: min(calc(100% - 32px), 480px); max-height: calc(100dvh - 32px); overflow: auto;
    border: 1px solid ${({ theme }) => theme.border}; border-radius: 14px; padding: clamp(16px, 4vw, 24px);
    color: ${({ theme }) => theme.text}; background: ${({ theme }) => theme.surface};
    &::backdrop { background: #000a; }
`;
const Details = styled.div`display: grid; gap: 8px; overflow-wrap: anywhere;`;
const Password = styled.label`display: grid; gap: 6px;`;
const Controls = styled(Row)`justify-content: flex-end; > button { flex: 1; } @media (min-width: ${breakpoint.mobile}) { > button { flex: 0 1 auto; } }`;
