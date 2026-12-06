import { useEffect, useState } from "react";

export const useBoardDisplay = (keepAwake) => {
    const [fullscreen, setFullscreen] = useState(Boolean(document.fullscreenElement));
    const [wake, setWake] = useState("off");
    useEffect(() => {
        const update = () => setFullscreen(Boolean(document.fullscreenElement));
        document.addEventListener("fullscreenchange", update);
        return () => document.removeEventListener("fullscreenchange", update);
    }, []);
    useEffect(() => {
        if (!keepAwake) {
            setWake("off");
            return;
        }
        if (!window.isSecureContext || !navigator.wakeLock) {
            setWake("unsupported");
            return;
        }
        let lock;
        let retry;
        let requesting = false;
        let disposed = false;
        const acquire = async () => {
            if (document.hidden || requesting || (lock && !lock.released)) return;
            window.clearTimeout(retry);
            requesting = true;
            try {
                lock = await navigator.wakeLock.request("screen");
                if (disposed) {
                    await lock.release();
                    return;
                }
                setWake("on");
                lock.addEventListener("release", () => {
                    if (disposed) return;
                    setWake("waiting");
                    if (!document.hidden) retry = window.setTimeout(acquire, 3000);
                }, { once: true });
            } catch {
                if (!disposed) setWake("waiting");
            } finally {
                requesting = false;
            }
        };
        document.addEventListener("visibilitychange", acquire);
        document.addEventListener("pointerdown", acquire);
        acquire();
        return () => {
            disposed = true;
            window.clearTimeout(retry);
            document.removeEventListener("visibilitychange", acquire);
            document.removeEventListener("pointerdown", acquire);
            lock?.release().catch(() => {});
        };
    }, [keepAwake]);
    return { fullscreen, wake };
};
