import { useEffect, useState } from "react";
import styled from "styled-components";

import { api, errorText } from "@/apis/client";
import { GoldAmount } from "@/components/game/GoldAmount";
import { useRoom } from "@/contexts/RoomContext";
import { Button, Input, Muted, Notice, Panel, Select, Stack } from "@/styles/theme";

export const JoinPage = () => {
    const { join, busy, error } = useRoom();
    const [profiles, setProfiles] = useState([]);
    const [profileError, setProfileError] = useState("");
    const [playerId, setPlayerId] = useState("");
    const [password, setPassword] = useState("");
    const [attempt, setAttempt] = useState(0);
    const player = profiles.find(({ id }) => id === playerId);

    useEffect(() => {
        const controller = new AbortController();
        api("auth/profiles", { signal: controller.signal }).then(setProfiles).catch((failure) => {
            if (!controller.signal.aborted) setProfileError(errorText(failure));
        });
        return () => controller.abort();
    }, [attempt]);

    const handleJoin = async (event) => {
        event.preventDefault();
        await join(playerId, password);
        setPassword("");
    };

    return <FormCard><Stack as="form" onSubmit={handleJoin}>
        <h1>테이블 입장</h1><Muted>내 프로필을 선택하고 방 암호를 입력하세요.</Muted>
        <label>플레이어 프로필<Select required value={playerId} onChange={(event) => setPlayerId(event.target.value)}><option value="">프로필 선택</option>{profiles.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}</Select></label>
        {player?.gold != null && <GoldAmount value={player.gold} />}
        <label>방 암호<Input type="password" autoComplete="current-password" required value={password} onChange={(event) => setPassword(event.target.value)} maxLength={500} /></label>
        {(error || profileError) && <Notice role="alert">{profileError || error}</Notice>}
        {profileError && <Button type="button" onClick={() => { setProfileError(""); setAttempt(attempt + 1); }}>프로필 다시 불러오기</Button>}
        <Button $primary disabled={busy || !playerId || !password}>{busy ? "입장 중…" : "테이블 입장"}</Button>
    </Stack></FormCard>;
};

const FormCard = styled(Panel)`width: min(100%, 480px); margin: 24px auto; label { display: grid; gap: 6px; }`;
