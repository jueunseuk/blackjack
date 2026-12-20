import { useId, useRef, useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import styled from "styled-components";

import { PASSWORD_POLICY_MESSAGE, validMemberPassword } from "../../shared/passwordPolicy.js";
import { api, errorText } from "@/apis/client";
import { Button, Input, Muted, Notice, Stack } from "@/styles/theme";

const PasswordField = ({ label, name, autoComplete, hint, busy }) => {
    const id = useId();
    const [visible, setVisible] = useState(false);
    return <Field>
        <label htmlFor={id}>{label}</label>
        <InputRow>
            <Input id={id} name={name} required type={visible ? "text" : "password"} autoComplete={autoComplete}
                autoCapitalize="none" spellCheck={false} aria-describedby={hint} disabled={busy} />
            <Toggle type="button" aria-controls={id} aria-label={`${label} ${visible ? "숨기기" : "표시"}`}
                onClick={() => setVisible(!visible)} disabled={busy}>
                {visible ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
            </Toggle>
        </InputRow>
    </Field>;
};

export const MemberPasswordForm = ({ onChanged }) => {
    const title = useId();
    const hint = useId();
    const submitting = useRef(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const handleSubmit = async (event) => {
        event.preventDefault();
        if (submitting.current) return;

        const form = event.currentTarget;
        const body = Object.fromEntries(new FormData(form));
        if (!body.currentPassword || !body.newPassword || !body.confirmation) {
            setError("현재 비밀번호, 새 비밀번호, 새 비밀번호 확인을 모두 입력해 주세요.");
            return;
        }
        if (body.newPassword !== body.confirmation) {
            setError("새 비밀번호 확인이 일치하지 않습니다.");
            return;
        }
        if (body.currentPassword === body.newPassword) {
            setError("새 비밀번호는 현재 비밀번호와 달라야 합니다.");
            return;
        }
        if (!validMemberPassword(body.newPassword)) {
            setError(PASSWORD_POLICY_MESSAGE);
            return;
        }

        submitting.current = true;
        setBusy(true);
        setError("");
        try {
            await api("auth/password", { method: "POST", body });
            form.reset();
            onChanged();
        } catch (failure) {
            setError(errorText(failure));
        } finally {
            submitting.current = false;
            setBusy(false);
        }
    };

    return <PasswordForm as="form" aria-labelledby={title} aria-busy={busy} noValidate onSubmit={handleSubmit}>
        <h2 id={title}>비밀번호 변경</h2>
        <PasswordField label="현재 비밀번호" name="currentPassword" autoComplete="current-password" busy={busy} />
        <PasswordField label="새 비밀번호" name="newPassword" autoComplete="new-password" hint={hint} busy={busy} />
        <PasswordField label="새 비밀번호 확인" name="confirmation" autoComplete="new-password" busy={busy} />
        <Muted as="small" id={hint}>{PASSWORD_POLICY_MESSAGE} 변경 후에는 다시 로그인해야 합니다.</Muted>
        {error && <Notice role="alert">{error}</Notice>}
        <Button $primary disabled={busy}>{busy ? "변경 중…" : "비밀번호 변경"}</Button>
    </PasswordForm>;
};

const PasswordForm = styled(Stack)`
    padding-block: 20px;
    border-block: 1px solid ${({ theme }) => theme.border};
`;
const Field = styled.div`display: grid; gap: 6px;`;
const InputRow = styled.div`display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 8px;`;
const Toggle = styled(Button)`width: 44px; padding: 0;`;
