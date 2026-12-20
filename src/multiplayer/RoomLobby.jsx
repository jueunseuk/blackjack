import { useEffect, useState } from "react";
import styled from "styled-components";

import { MAX_PLAYERS, MAX_ROUNDS, MIN_PLAYERS, MODE_LABELS } from "../../shared/multiplayer.js";
import { GAME_DEFAULTS } from "../../shared/settings.js";
import { api, errorText, newRequestId } from "@/apis/client";
import { Settings } from "@/components/lobby/Settings";
import { MemberGame } from "@/multiplayer/MemberGame";
import { Button, Input, Muted, Notice, Panel, Row, Select, Stack } from "@/styles/theme";

const defaults = { maxPlayers: MAX_PLAYERS, mode: "fixed", rounds: 5, fixedTarget: null, specialAbilities: true, rules: GAME_DEFAULTS };
const numberOptions = (min, max) => Array.from({ length: max - min + 1 }, (_, index) => <option key={min + index}>{min + index}</option>);

const RoomSetup = ({ room, busy, onSave }) => {
    const [name, setName] = useState(room?.name ?? "");
    const [options, setOptions] = useState(room?.settings ?? defaults);
    const handleChange = (field, value) => setOptions((current) => ({ ...current, [field]: value }));
    return <Stack>
        <Fields disabled={busy}>
            <label>방 이름<Input value={name} onChange={(event) => setName(event.target.value)} minLength={2} maxLength={30} /></label>
            <label>최대 참가 인원<Select value={options.maxPlayers} onChange={(event) => handleChange("maxPlayers", Number(event.target.value))}>
                {numberOptions(MIN_PLAYERS, MAX_PLAYERS)}
            </Select></label>
            <label>게임 종료 모드<Select value={options.mode} onChange={(event) => handleChange("mode", event.target.value)}>
                {Object.entries(MODE_LABELS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
            </Select></label>
            {options.mode === "fixed" && <label>지정 라운드 수<Input type="number" min={1} max={MAX_ROUNDS} value={options.rounds ?? 5}
                onChange={(event) => handleChange("rounds", Number(event.target.value))} /></label>}
            <label>타겟 넘버<Select value={options.fixedTarget ?? ""} onChange={(event) => handleChange("fixedTarget", event.target.value ? Number(event.target.value) : null)}>
                <option value="">라운드마다 무작위</option>{numberOptions(15, 35)}
            </Select></label>
            <label>스페셜 능력<Select value={String(options.specialAbilities)} onChange={(event) => handleChange("specialAbilities", event.target.value === "true")}>
                <option value="true">사용</option><option value="false">미사용</option>
            </Select></label>
        </Fields>
        <Settings settings={options.rules} editable disabled={busy || name.trim().length < 2}
            submitLabel={room ? "설정 저장" : "방 만들기"} save={(rules) => onSave({ ...options, name, rules })} />
    </Stack>;
};

export const RoomLobby = ({ onWallet }) => {
    const [room, setRoom] = useState(undefined);
    const [busy, setBusy] = useState(false);
    const [notice, setNotice] = useState("");
    const [error, setError] = useState("");
    const [editing, setEditing] = useState(false);
    const [code, setCode] = useState(() => new URLSearchParams(window.location.hash.slice(1)).get("join") ?? "");
    const roomId = room?.id;
    const host = room?.memberId === room?.hostId;
    const me = room?.members.find((member) => member.id === room.memberId);

    useEffect(() => {
        const controller = new AbortController();
        const read = async () => {
            try {
                const next = await api("rooms/current", { signal: controller.signal });
                if (!controller.signal.aborted) setRoom((previous) => previous === undefined ? next : previous);
            } catch (failure) {
                if (!controller.signal.aborted) { setRoom(null); setError(errorText(failure)); }
            }
        };
        read();
        return () => controller.abort();
    }, []);

    useEffect(() => {
        if (!roomId) return;
        const controller = new AbortController();
        const ping = async () => {
            if (document.hidden) return;
            try {
                const current = await api("rooms/heartbeat", { method: "POST", body: { roomId }, signal: controller.signal });
                if (!controller.signal.aborted) setRoom((before) => before?.id === roomId && current.version >= before.version ? current : before);
            } catch (failure) {
                if (controller.signal.aborted) return;
                if (failure.code === "ROOM_NOT_FOUND") setRoom((before) => before?.id === roomId ? null : before);
                setError(errorText(failure));
            }
        };
        const ticker = setInterval(ping, 4000);
        document.addEventListener("visibilitychange", ping);
        return () => { controller.abort(); clearInterval(ticker); document.removeEventListener("visibilitychange", ping); };
    }, [roomId]);

    const run = async (command, body = {}) => {
        setError("");
        setNotice("");
        setBusy(true);
        try {
            const next = await api(`rooms/${command}`, { method: "POST", body: {
                actionId: newRequestId(), ...(room && { roomId: room.id, expectedVersion: room.version }), ...body
            } });
            setRoom((before) => before?.id && before.id === next?.id && before.version > next.version ? before : next);
            setEditing(false);
            if (command === "join" && window.location.hash.startsWith("#join=")) window.history.replaceState(null, "", window.location.pathname + window.location.search);
        } catch (failure) {
            setError(errorText(failure));
        } finally {
            setBusy(false);
        }
    };

    const handleJoin = (event) => {
        event.preventDefault();
        run("join", { code });
    };

    const handleCopy = async (invite) => {
        try {
            await navigator.clipboard.writeText(invite ? `${window.location.origin}/#join=${room.code}` : room.code);
            setNotice(invite ? "초대 링크를 복사했습니다." : "방 코드를 복사했습니다.");
        } catch {
            setError("복사 권한을 확인해 주세요.");
        }
    };

    return <Stack>
        {error && <Notice role="alert">{error}</Notice>}
        {notice && <p role="status">{notice}</p>}
        {room === undefined ? <p role="status">참가 중인 방을 확인합니다.</p> : !room ? <>
            <Panel><Stack as="form" onSubmit={handleJoin}>
                <h2>방 코드로 입장</h2>
                <label>방 코드<Input value={code} onChange={(event) => setCode(event.target.value)} maxLength={24} required spellCheck={false} /></label>
                <Button $primary disabled={busy}>입장</Button>
            </Stack></Panel>
            <Panel><Stack><h2>새 방 만들기</h2><RoomSetup busy={busy} onSave={(body) => run("create", body)} /></Stack></Panel>
        </> : <Stack>
            {room.status === "PLAYING" && <Panel><Stack>
                <h2>{room.name}</h2>
                <details><summary>참가 상태와 초대 코드</summary>
                    <Row><strong>{room.code}</strong><Button onClick={() => handleCopy(false)}>코드 복사</Button><Button onClick={() => handleCopy(true)}>초대 링크 복사</Button></Row>
                    <Members aria-label="방 참가자">{room.members.map((member) => <li key={member.id}>
                        <strong>{member.name}{member.id === me?.id && " · 나"}</strong><Muted>{member.connected ? "연결됨" : "연결 끊김"}</Muted>
                    </li>)}</Members>
                </details>
            </Stack></Panel>}
            {(room.gameId || room.lastGameId) && <MemberGame key={room.gameId ?? room.lastGameId} room={room} onExit={() => setRoom(null)} onWallet={onWallet} />}
            {room.status === "OPEN" && <Panel><Stack>
            <h2>{room.name}</h2>
            <Row><strong>{room.code}</strong><Button onClick={() => handleCopy(false)}>코드 복사</Button><Button onClick={() => handleCopy(true)}>초대 링크 복사</Button></Row>
            <Muted>{room.members.length}/{room.settings.maxPlayers}명 · {MODE_LABELS[room.settings.mode]}{room.settings.rounds && ` · ${room.settings.rounds}라운드`}</Muted>
            <Members aria-label="방 참가자">{room.members.map((member) => <li key={member.id}>
                <div><strong>{member.name}</strong>{member.id === room.hostId && " · 방장"}{member.id === me?.id && " · 나"}</div>
                <Muted>{member.connected ? "연결됨" : "연결 끊김"} · {member.ready ? "준비 완료" : "준비 전"}</Muted>
                {host && member.id !== me?.id && <Row>
                    <Button disabled={busy} onClick={() => run("cede", { targetId: member.id })}>방장 위임</Button>
                    <Button disabled={busy} onClick={() => run("remove", { targetId: member.id })}>퇴장시키기</Button>
                </Row>}
            </li>)}</Members>
            <Row>
                    <Button $primary disabled={busy} onClick={() => run("ready", { ready: !me?.ready })}>{me?.ready ? "준비 취소" : "준비"}</Button>
                    {host && <Button $primary disabled={busy || !room.canStart} onClick={() => run("start")}>게임 시작</Button>}
                    <Button disabled={busy} onClick={() => run("leave")}>방 나가기</Button>
                    {host && <Button disabled={busy} onClick={() => setEditing((value) => !value)}>{editing ? "설정 닫기" : "방 설정"}</Button>}
                    {host && <Button $danger disabled={busy} onClick={() => run("close")}>방 종료</Button>}
            </Row>
            {editing && host && <RoomSetup key={room.version} room={room} busy={busy} onSave={(body) => run("settings", body)} />}
            {!host && <Settings settings={room.settings.rules} editable={false} />}
            </Stack></Panel>}
        </Stack>}
    </Stack>;
};

const Fields = styled.fieldset`
    display: grid; grid-template-columns: repeat(auto-fit, minmax(145px, 1fr)); gap: 10px 14px;
    border: 0; padding: 0; margin: 0; min-width: 0;
    label { display: grid; align-content: start; gap: 6px; }
`;
const Members = styled.ul`
    display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); list-style: none; padding: 0; margin: 0; gap: 8px;
    li { display: grid; gap: 4px; padding: 10px; border: 1px solid ${({ theme }) => theme.border}; border-radius: 8px; }
`;
