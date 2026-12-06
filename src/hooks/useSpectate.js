import { useEffect, useState } from "react";

import { api, errorText } from "@/apis/client";

export const useSpectate = (active) => {
    const [view, setView] = useState({ status: "loading", data: null });
    useEffect(() => {
        if (!active) return;
        const controller = new AbortController();
        let timer;
        let running = false;
        let failures = 0;
        let cursor = null;
        let current = null;
        const poll = async () => {
            if (controller.signal.aborted || running) return;
            window.clearTimeout(timer);
            running = true;
            try {
                const path = cursor ? `spectate/state?cursor=${encodeURIComponent(cursor)}` : "spectate/state";
                const next = await api(path, { signal: controller.signal });
                if (controller.signal.aborted) return;
                const gap = next.reset || failures > 0 || document.hidden;
                if (!next.reset && current && next.sequence < current.sequence) return;
                const round = next.game?.round.id;
                const recent = next.recent ?? [...(current?.recent ?? []), ...next.events]
                    .filter((event) => round ? event.roundId === round : event.gameId === (next.ended?.id ?? null));
                const data = { ...next, recent: recent.slice(-192), baseline: gap, tick: performance.now() };
                current = data;
                cursor = data.cursor;
                failures = 0;
                setView({ status: data.game ? "live" : "connected", data });
            } catch (error) {
                if (controller.signal.aborted) return;
                if (error.code === "UNAUTHORIZED") {
                    controller.abort();
                    setView({ status: "guest", data: null });
                    return;
                }
                failures++;
                setView({ status: failures >= 4 ? "offline" : "reconnecting", data: current, error: errorText(error) });
            } finally {
                running = false;
                if (!controller.signal.aborted) {
                    const delay = failures ? Math.min(30_000, 1200 * 2 ** (failures - 1)) : current?.game ? 1000 : 3000;
                    timer = window.setTimeout(poll, document.hidden ? Math.max(delay, 8000) : delay);
                }
            }
        };
        const handleVisibility = () => { if (!document.hidden) poll(); };
        document.addEventListener("visibilitychange", handleVisibility);
        window.addEventListener("online", poll);
        poll();
        return () => {
            controller.abort();
            window.clearTimeout(timer);
            document.removeEventListener("visibilitychange", handleVisibility);
            window.removeEventListener("online", poll);
        };
    }, [active]);
    return view;
};
