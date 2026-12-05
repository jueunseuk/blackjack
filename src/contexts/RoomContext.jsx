import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";

import { api, errorText, newRequestId } from "@/apis/client";
import { POLL } from "@/constants/app";

const RoomContext = createContext(null);
export const useRoom = () => useContext(RoomContext);

export const RoomProvider = ({ children }) => {
    const [room, setRoom] = useState(null);
    const [status, setStatus] = useState("loading");
    const [error, setError] = useState("");
    const [busy, setBusy] = useState(false);
    const current = useRef(null);
    const inFlight = useRef(false);
    const epoch = useRef(0);
    const retry = useRef(null);
    const wake = useRef(null);

    const accept = useCallback((data) => {
        const previous = current.current;
        if (data?.unchanged || (data && previous && (data.revision < previous.revision || (data.revision === previous.revision && data.observedAt < previous.observedAt)))) return;
        current.current = data;
        if (data && previous && data.version === previous.version && data.id === previous.id
            && data.game?.reconnectUntil === previous.game?.reconnectUntil
            && JSON.stringify(data.specialAbilities) === JSON.stringify(previous.specialAbilities)
            && data.players.every((player, index) => player.connected === previous.players[index].connected
                && player.name === previous.players[index].name && player.gold === previous.players[index].gold)) return;
        setRoom(data);
    }, []);

    useEffect(() => {
        let timer;
        let running = false;
        let failures = 0;
        let heartbeatAt = 0;
        let refreshPending = false;
        let stopped = false;
        const controller = new AbortController();
        const poll = async (force = false) => {
            if (stopped || running) return;
            clearTimeout(timer);
            running = true;
            const generation = epoch.current;
            try {
                const snapshot = current.current;
                const heartbeat = force || !snapshot || Date.now() >= heartbeatAt;
                const query = snapshot ? `?revision=${snapshot.revision}&presence=${snapshot.players.map((p) => Number(p.connected)).join("")}` : "";
                const data = await (heartbeat ? api("room/heartbeat", { method: "POST", body: {}, signal: controller.signal }) : api(`${snapshot.game ? "game/state" : "room"}${query}`, { signal: controller.signal }));
                if (stopped || generation !== epoch.current || refreshPending) return;
                if (heartbeat) heartbeatAt = Date.now() + POLL.heartbeat;
                accept(data);
                failures = 0;
                setStatus("online");
            } catch (failure) {
                if (stopped || generation !== epoch.current || refreshPending) return;
                if (failure.code === "UNAUTHORIZED") {
                    accept(null);
                    setStatus("guest");
                } else {
                    failures++;
                    setStatus("offline");
                }
            } finally {
                running = false;
                if (!stopped && refreshPending) {
                    refreshPending = false;
                    poll(true);
                } else if (!stopped && (current.current || failures)) {
                    const delay = current.current?.game?.paused ? POLL.paused : current.current?.game ? POLL.game : POLL.lobby;
                    timer = setTimeout(poll, document.hidden ? POLL.background : Math.min(delay * 2 ** failures, POLL.maximum));
                }
            }
        };
        const onVisibility = () => {
            if (document.hidden) return;
            if (current.current) setStatus("syncing");
            if (running) refreshPending = true;
            else poll(true);
        };
        wake.current = () => poll(true);
        document.addEventListener("visibilitychange", onVisibility);
        window.addEventListener("online", onVisibility);
        poll(true);
        return () => {
            stopped = true;
            controller.abort();
            clearTimeout(timer);
            document.removeEventListener("visibilitychange", onVisibility);
            window.removeEventListener("online", onVisibility);
        };
    }, [accept]);

    const run = async (operation, onError) => {
        if (inFlight.current) return false;
        inFlight.current = true;
        setBusy(true);
        setError("");
        try {
            await operation();
            return true;
        } catch (failure) {
            if (onError) onError(errorText(failure), failure.code);
            else setError(errorText(failure));
            if (!failure.code || failure.status >= 500) setStatus("offline");
            if (failure.code === "UNAUTHORIZED") {
                epoch.current++;
                accept(null);
                setStatus("guest");
            }
            wake.current?.();
            return false;
        } finally {
            inFlight.current = false;
            setBusy(false);
        }
    };

    const join = (playerId, password) => run(async () => {
        const data = await api("auth/join", { method: "POST", body: { playerId, password } });
        epoch.current++;
        retry.current = null;
        accept(null);
        accept(data);
        setStatus("online");
        wake.current?.();
    });

    const command = (path, values = {}, method = "POST", { expected, onError } = {}) => run(async () => {
        const snapshot = current.current;
        const expectedVersion = expected?.version ?? snapshot.version;
        const roundId = expected ? expected.roundId : snapshot.game?.round.id ?? null;
        const { password, ...parameters } = values;
        const key = JSON.stringify([path, parameters, roundId, expectedVersion]);
        if (retry.current?.key !== key) retry.current = { key, id: newRequestId() };
        const data = await api(path, { method, body: { ...parameters, ...(password === undefined ? {} : { password }), requestId: retry.current.id, expectedVersion, roundId } });
        retry.current = null;
        if (path.endsWith("/leave")) epoch.current++;
        accept(path.endsWith("/leave") ? null : data);
        setStatus(path.endsWith("/leave") ? "guest" : "online");
    }, onError);

    const syncRoom = async () => {
        const generation = epoch.current;
        try {
            const data = await api("room");
            if (generation === epoch.current) accept(data);
        } catch {
            if (generation === epoch.current) wake.current?.();
        }
    };

    return <RoomContext.Provider value={{ room, status, error, busy, join, command, syncRoom, setError }}>{children}</RoomContext.Provider>;
};
