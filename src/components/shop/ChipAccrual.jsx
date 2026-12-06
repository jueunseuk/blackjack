import { useEffect, useRef, useState } from "react";
import { Timer } from "lucide-react";
import styled from "styled-components";

import { FREE_CHIP_TIME_ZONE, MAX_FREE_CHIPS, MIN_FREE_CHIPS } from "../../../shared/economy.js";
import { formatChips } from "@/constants/app";
import { Muted, Row } from "@/styles/theme";

const seenTotals = new Map();
const seoulTime = new Intl.DateTimeFormat("ko-KR", { timeZone: FREE_CHIP_TIME_ZONE, hourCycle: "h23", hour: "2-digit", minute: "2-digit" });

const takeFeedback = (id, total, slots, recent, observedAt) => {
    const key = `blackjack:free-chips-seen:${id}`;
    let seen = seenTotals.get(id);
    try {
        const parsed = JSON.parse(localStorage.getItem(key));
        const saved = Number.isSafeInteger(parsed) ? { total: parsed } : parsed;
        if (saved?.total >= 0 && (!seen || saved.total > seen.total)) seen = saved;
        if (!seen || total > seen.total) localStorage.setItem(key, JSON.stringify({ total, slots }));
    } catch {
        // The current page still tracks feedback when browser storage is unavailable.
    }
    if (!seen || total > seen.total) seenTotals.set(id, { total, slots });
    if (!recent || (seen && total <= seen.total) || (!seen && observedAt - recent.processedAt > 60_000)) return null;
    const amount = seen ? total - seen.total : recent.total;
    const intervals = seen?.slots == null ? recent.count : slots - seen.slots;
    return { amount, intervals };
};

const durationLabel = (seconds) => [
    Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60
].map((part) => String(part).padStart(2, "0")).join(":");

export const ChipAccrual = ({ id, nextAccrualAt, observedAt, observedTick, freeChipsReceived, accruedChipSlots, recentChipAccrual, onRefresh }) => {
    const [seconds, setSeconds] = useState(null);
    const [grant, setGrant] = useState(null);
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
        const received = takeFeedback(id, freeChipsReceived, accruedChipSlots, recentChipAccrual, observedAt);
        if (received) setGrant(received);
    }, [id, freeChipsReceived, accruedChipSlots, recentChipAccrual, observedAt]);

    useEffect(() => {
        if (!grant) return;
        const timer = window.setTimeout(() => setGrant(null), 6000);
        return () => window.clearTimeout(timer);
    }, [grant]);

    return <Accrual>
        <Row><Timer size={16} aria-hidden="true" /><span>다음 무료 칩 · {MIN_FREE_CHIPS}~{MAX_FREE_CHIPS}칩</span>
            <strong role="timer" aria-label="다음 무료 칩까지 남은 시간">{seconds == null ? "—" : durationLabel(seconds)}</strong>
        </Row>
        {nextAccrualAt != null && <Muted as="small">다음 지급 시각 <time dateTime={new Date(nextAccrualAt).toISOString()}>{seoulTime.format(nextAccrualAt)} KST</time></Muted>}
        {recentChipAccrual && <Muted as="small">최근 지급 +{formatChips(recentChipAccrual.amount)}칩
            {recentChipAccrual.count > 1 && ` · ${recentChipAccrual.count}회 누적 +${formatChips(recentChipAccrual.total)}칩`}</Muted>}
        {grant && <Feedback role="status">{grant.intervals > 1 ? "미접속 시간 적립" : "무료 칩"} +{formatChips(grant.amount)}</Feedback>}
    </Accrual>;
};

const Accrual = styled.div`
    display: grid; gap: 3px;
    div { gap: 6px; }
    strong { color: ${({ theme }) => theme.primary}; font-variant-numeric: tabular-nums; }
`;
const Feedback = styled.small`color: ${({ theme }) => theme.primary}; font-weight: 700;`;
