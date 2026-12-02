import { useState } from "react";

import { formatChips } from "@/constants/app";
import { Button, Muted, Panel, Row, Stack } from "@/styles/theme";

export const Betting = ({ settings, chips, confirmed, opponentConfirmed, disabled, command }) => {
    const [amount, setAmount] = useState(0);
    const cap = Math.min(chips, settings.max);
    return <Panel><Stack>
        <h2>베팅</h2><Muted>최소 {formatChips(settings.min)}칩 · 최대 {formatChips(settings.max)}칩</Muted>
        <strong aria-live="polite">{formatChips(confirmed ?? amount)} 칩</strong>
        <Row>
            {[10, 50, 100, 500].map((step) => <Button key={step} disabled={disabled || confirmed !== undefined || amount + step > cap} onClick={() => setAmount(amount + step)}>+{step}</Button>)}
            <Button aria-label="10칩 빼기" disabled={disabled || confirmed !== undefined || !amount} onClick={() => setAmount(amount - 10)}>−10</Button>
            <Button disabled={disabled || confirmed !== undefined || !amount} onClick={() => setAmount(0)}>초기화</Button>
        </Row>
        <Row>{confirmed === undefined ? <Button $primary disabled={disabled || amount < settings.min || amount > cap} onClick={() => command("game/bet/confirm", { amount })}>베팅 확정</Button>
            : <Button disabled={disabled} onClick={() => command("game/bet/cancel")}>베팅 취소</Button>}
        <Muted>{opponentConfirmed ? "상대 베팅 완료" : "상대 베팅 대기"}</Muted></Row>
    </Stack></Panel>;
};
