import { useEffect, useRef, useState } from "react";
import { Timer } from "lucide-react";
import styled from "styled-components";

import { CHIP_ACCRUAL_INTERVAL, CHIPS_PER_INTERVAL } from "../../../shared/economy.js";
import { formatChips } from "@/constants/app";
import { Muted, Row } from "@/styles/theme";

const seenTotals = new Map();

const takeFeedback = (id, total) => {
    const key = `blackjack:free-chips-seen:${id}`;
    const local = seenTotals.get(id) ?? 0;
    let seen = local;
    try {
        const saved = Number(localStorage.getItem(key));
        if (Number.isSafeInteger(saved) && saved >= 0) seen = Math.max(local, saved);
        if (total > seen) localStorage.setItem(key, String(total));
    } catch {
        // The current page still tracks feedback when browser storage is unavailable.
    }
    seenTotals.set(id, Math.max(seen, total));
    return Math.max(0, total - seen);
};

const durationLabel = (seconds) => [
    Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60
].map((part) => String(part).padStart(2, "0")).join(":");

export const ChipAccrual = ({ id, nextAccrualAt, observedAt, observedTick, freeChipsReceived, onRefresh }) => {
    const [seconds, setSeconds] = useState(null);
    const [grant, setGrant] = useState(0);
    const requested = useRef(null);

    useEffect(() => {
        if (nextAccrualAt == null) return;
        const tick = () => {
            const remaining = Math.max(0, Math.ceil((nextAccrualAt - observedAt - (performance.now() - observedTick)) / 1000));
            setSeconds(remaining);
            if (remaining === 0 && requested.current !== nextAccrualAt) {
                requested.current = nextAccrualAt;
                onRefresh();
            }
        };
        tick();
        const timer = window.setInterval(tick, 1000);
        return () => window.clearInterval(timer);
    }, [nextAccrualAt, observedAt, observedTick, onRefresh]);

    useEffect(() => {
        if (freeChipsReceived > 0) {
            const received = takeFeedback(id, freeChipsReceived);
            if (received > 0) setGrant(received);
        }
    }, [id, freeChipsReceived]);

    useEffect(() => {
        if (!grant) return;
        const timer = window.setTimeout(() => setGrant(0), 6000);
        return () => window.clearTimeout(timer);
    }, [grant]);

    return <Accrual>
        <Row><Timer size={16} aria-hidden="true" /><span>다음 무료 지급</span>
            <strong role="timer" aria-label="다음 무료 칩까지 남은 시간">{seconds == null ? "—" : durationLabel(seconds)}</strong>
        </Row>
        <Muted as="small">{CHIP_ACCRUAL_INTERVAL / 3_600_000}시간마다 +{CHIPS_PER_INTERVAL}칩</Muted>
        {grant > 0 && <Feedback role="status">{grant > CHIPS_PER_INTERVAL ? "누적 무료 칩" : "무료 칩"} +{formatChips(grant)}</Feedback>}
    </Accrual>;
};

const Accrual = styled.div`
    display: grid; gap: 3px;
    div { gap: 6px; }
    strong { color: ${({ theme }) => theme.primary}; font-variant-numeric: tabular-nums; }
`;
const Feedback = styled.small`color: ${({ theme }) => theme.primary}; font-weight: 700;`;
