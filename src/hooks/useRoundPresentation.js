import { useEffect, useLayoutEffect, useRef, useState } from "react";

import { advancePresentation, eventsFor, snapshotPresentation } from "@/game/roundPresentation";

const readReducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export const useRoundPresentation = (room, status) => {
    const [frame, setFrame] = useState(() => snapshotPresentation(room));
    const [isHidden, setHidden] = useState(() => document.hidden);
    const [isReduced, setReduced] = useState(readReducedMotion);
    const latest = useRef(room);
    const { round, paused } = room.game;
    const events = eventsFor(round);
    const lastSequence = events.at(-1)?.sequence ?? 0;
    const suspended = isHidden || isReduced || paused || status !== "online";
    const wasSuspended = useRef(suspended);
    const needsSnapshot = suspended || wasSuspended.current || frame.id !== round.id || frame.sequence > lastSequence
        || (events.length > 0 && frame.sequence < events[0].sequence - 1);
    const showSnapshot = needsSnapshot || (!frame.hold && frame.sequence === lastSequence);

    useEffect(() => {
        const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
        const handlePreference = () => setReduced(preference.matches);
        const handleVisibility = () => setHidden(document.hidden);
        preference.addEventListener("change", handlePreference);
        document.addEventListener("visibilitychange", handleVisibility);
        return () => {
            preference.removeEventListener("change", handlePreference);
            document.removeEventListener("visibilitychange", handleVisibility);
        };
    }, []);

    useLayoutEffect(() => {
        latest.current = room;
        wasSuspended.current = suspended;
        if (showSnapshot) setFrame(snapshotPresentation(room));
    }, [room, showSnapshot, suspended]);

    useEffect(() => {
        if (needsSnapshot || (!frame.hold && frame.sequence === lastSequence)) return;
        if (!frame.hold) {
            setFrame((current) => advancePresentation(current, latest.current, performance.now()));
            return;
        }
        const timer = window.setTimeout(() => {
            setFrame((current) => advancePresentation(current, latest.current, Math.max(frame.hold.deadline, performance.now())));
        }, Math.max(1, Math.ceil(frame.hold.deadline - performance.now())));
        return () => window.clearTimeout(timer);
    }, [frame, lastSequence, needsSnapshot]);

    const displayed = showSnapshot ? snapshotPresentation(room) : frame;
    return { frame: displayed, isPlaying: !needsSnapshot && (Boolean(frame.hold) || frame.sequence !== lastSequence), skipMotion: needsSnapshot };
};
