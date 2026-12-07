import { useCallback, useEffect, useRef, useState } from "react";

// Follow confirmed events once. The confirmed state renders independently of these cues.
export const useLiveCues = ({ key, events, sequence, observedAt, enabled, select, duration, baseline = false }) => {
    const seen = useRef({ key, sequence, enabled });
    const [queue, setQueue] = useState([]);
    const head = enabled && queue[0]?.key === key ? queue[0] : null;

    useEffect(() => {
        const last = seen.current;
        seen.current = { key, sequence, enabled };
        if (!enabled || !last.enabled || baseline || document.hidden || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
            setQueue((current) => current.length ? [] : current);
            return;
        }
        const fresh = events.filter((event) => event.sequence > (last.key === key ? last.sequence : 0) &&
            observedAt - event.at <= 4500 && select(event)).slice(-5).map((event) => ({ key, event, expires: performance.now() + 4500 - (observedAt - event.at) }));
        setQueue((current) => {
            const valid = current.filter((entry) => entry.key === key && select(entry.event));
            const result = fresh.findLast(({ event }) => event.type === "ROUND_SETTLED");
            if (result) return [result, ...fresh.filter(({ event }) => event.type === "ACHIEVEMENTS")];
            if (!fresh.length && current.length === valid.length) return current;
            return [...valid, ...fresh].slice(0, 3);
        });
    }, [key, events, sequence, observedAt, enabled, select, baseline]);

    const dismiss = useCallback(() => {
        setQueue((current) => current[0] === head ? current.slice(1).filter((entry) => entry.expires > performance.now()) : current);
    }, [head]);

    useEffect(() => {
        if (!head) return;
        const timer = window.setTimeout(dismiss, duration(head.event));
        return () => window.clearTimeout(timer);
    }, [head, duration, dismiss]);
    return { cue: head?.event ?? null, dismiss };
};
