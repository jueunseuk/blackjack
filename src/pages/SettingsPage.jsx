import { useEffect, useState } from "react";
import { Check, Coins, TriangleAlert } from "lucide-react";
import { Link } from "react-router-dom";
import styled from "styled-components";

import { isChipAmount, MAX_CHIPS } from "../../shared/settings.js";
import { api, errorText } from "@/apis/client";
import { ConfirmModal } from "@/components/ConfirmModal";
import { GoldAmount } from "@/components/game/GoldAmount";
import { formatChips } from "@/constants/app";
import { useRoom } from "@/contexts/RoomContext";
import { breakpoint, Button, Input, Muted, Notice, Panel, Row, Stack } from "@/styles/theme";

const operations = {
    chips: { path: "settings/chips", method: "PATCH", title: "보유 칩을 변경하시겠습니까?", label: "변경", toast: "보유 칩을 변경했습니다." },
    statistics: { path: "settings/reset/statistics", method: "POST", title: "게임 기록을 초기화하시겠습니까?", label: "기록 초기화", toast: "게임 기록을 초기화했습니다." },
    all: { path: "settings/reset/all", method: "POST", title: "게임 기록과 보유 칩을 초기화하시겠습니까?", label: "전체 초기화", toast: "게임 기록과 보유 칩을 초기화했습니다." }
};

const toAmount = (value) => /^\d+$/.test(value) ? Number(value) : NaN;
const blockedByGame = "게임을 종료하고 대기실로 돌아온 뒤 데이터를 변경할 수 있습니다.";

export const SettingsPage = () => {
    const { room, status, busy, command } = useRoom();
    const [settings, setSettings] = useState(null);
    const [fetchError, setFetchError] = useState("");
    const [attempt, setAttempt] = useState(0);
    const [draft, setDraft] = useState({});
    const [confirmation, setConfirmation] = useState(null);
    const [mutationError, setMutationError] = useState("");
    const [toast, setToast] = useState("");

    useEffect(() => {
        const controller = new AbortController();
        api("settings", { signal: controller.signal }).then((data) => {
            if (!controller.signal.aborted) setSettings(data);
        }).catch((failure) => {
            if (!controller.signal.aborted) setFetchError(errorText(failure));
        });
        return () => controller.abort();
    }, [attempt]);

    useEffect(() => {
        if (!toast) return;
        const timer = setTimeout(() => setToast(""), 5000);
        return () => clearTimeout(timer);
    }, [toast]);

    const handleRefresh = () => {
        setFetchError("");
        setAttempt((previous) => previous + 1);
    };

    const snapshot = settings && (room.revision >= settings.revision ? {
        version: room.version, roundId: room.game?.round.id ?? null, canModify: !room.game, players: room.players
    } : settings);
    const players = snapshot?.players ?? [];
    const values = Object.fromEntries(players.map(({ id, chips }) => [id, draft[id] ?? String(chips)]));
    const chips = Object.fromEntries(players.map(({ id }) => [id, toAmount(values[id])]));
    const valid = players.every(({ id }) => isChipAmount(chips[id]));
    const changed = players.some(({ id, chips: current }) => chips[id] !== current);
    const blocked = snapshot && !snapshot.canModify ? blockedByGame : status !== "online" ? "서버에 다시 연결한 뒤 변경할 수 있습니다." : "";
    const disabled = busy || Boolean(blocked);

    const handleOpen = (type) => {
        if (disabled) return;
        setMutationError("");
        setToast("");
        const { version, roundId } = snapshot;
        setConfirmation({ type, expected: { version, roundId }, players, chips });
    };
    const handleSave = (event) => {
        event.preventDefault();
        if (valid && changed) handleOpen("chips");
    };
    const handleConfirm = async (password) => {
        const operation = operations[confirmation.type];
        const values = confirmation.type === "chips" ? { chips: confirmation.chips } : { password };
        setMutationError("");
        const success = await command(operation.path, values, operation.method, {
            expected: confirmation.expected,
            onError: (message, code) => setMutationError(code === "STALE_STATE" || code === "STALE_ROUND" ? "상태가 바뀌었습니다. 확인 창을 닫고 최신 값을 확인해 주세요." : message)
        });
        if (success) {
            setConfirmation(null);
            if (confirmation.type !== "statistics") setDraft({});
            setToast(operation.toast);
            handleRefresh();
        }
        return success;
    };

    return <Stack>
        <PageHeader><h1>설정</h1><Button as={Link} to={room.game ? "/game" : "/lobby"}>테이블로 돌아가기</Button></PageHeader>
        {fetchError && <Row><Notice role="alert">{fetchError}</Notice><Button onClick={handleRefresh}>다시 시도</Button></Row>}
        {!snapshot && !fetchError && <Muted role="status">설정을 불러오는 중…</Muted>}
        {snapshot && <>
            {blocked && <Notice role="status">{blocked}</Notice>}
            <Panel aria-labelledby="chip-settings-title">
                <Stack as="form" onSubmit={handleSave} noValidate>
                    <Row><Coins size={19} aria-hidden="true" /><h2 id="chip-settings-title">보유 칩 관리</h2></Row>
                    <PlayerGrid>{players.map(({ id, name, chips: current, gold }) => <Player key={id}>
                        <legend>{name}</legend>
                        <Muted>현재 보유 칩 <strong>{formatChips(current)}</strong></Muted>
                        <GoldAmount value={gold} />
                        <label>변경할 보유 칩
                            <Input type="text" inputMode="numeric" value={values[id]} aria-label={`${name} 변경할 보유 칩`}
                                aria-describedby="chip-range" aria-invalid={values[id] !== "" && !isChipAmount(chips[id])}
                                disabled={disabled} onChange={(event) => setDraft({ ...draft, [id]: event.target.value })} />
                        </label>
                    </Player>)}</PlayerGrid>
                    <Muted as="small" id="chip-range">0에서 {formatChips(MAX_CHIPS)} 사이의 정수를 입력해 주세요.</Muted>
                    <Row>
                        <Button type="button" disabled={disabled} onClick={() => setDraft(Object.fromEntries(players.map(({ id }) => [id, String(settings.initialChips)])))}>기본값으로 설정</Button>
                        <Button $primary disabled={disabled || !valid || !changed}>저장</Button>
                    </Row>
                </Stack>
            </Panel>
            <DangerPanel aria-labelledby="data-settings-title"><Stack>
                <Row><TriangleAlert size={19} aria-hidden="true" /><h2 id="data-settings-title">데이터 초기화</h2></Row>
                <Muted>기록 초기화는 두 플레이어의 전적과 게임 결과를 삭제합니다. 전체 초기화는 보유 칩도 {formatChips(settings.initialChips)}칩으로 되돌립니다.</Muted>
                <Row><DangerButton disabled={disabled} onClick={() => handleOpen("statistics")}>기록 초기화</DangerButton><DangerButton disabled={disabled} onClick={() => handleOpen("all")}>전체 초기화</DangerButton></Row>
            </Stack></DangerPanel>
        </>}
        {confirmation && <ConfirmModal title={operations[confirmation.type].title} confirmationLabel={operations[confirmation.type].label}
            requirePassword={confirmation.type !== "chips"} busy={busy} blocked={blocked} error={mutationError} onConfirm={handleConfirm} onDismiss={() => setConfirmation(null)}>
            {confirmation.type === "chips" ? <>
                {confirmation.players.map(({ id, name, chips: current }) => <p key={id}><strong>{name}</strong> {formatChips(current)} → {formatChips(confirmation.chips[id])}칩</p>)}
                <Muted>기존 게임 전적은 유지됩니다.</Muted>
            </> : <>
                <p>두 플레이어의 모든 전적과 게임 결과가 삭제됩니다. 삭제된 기록은 복구할 수 없습니다.</p>
                <Muted>{confirmation.type === "all" ? `두 플레이어의 보유 칩이 ${formatChips(settings.initialChips)}칩으로 돌아가며 게임방 설정은 유지됩니다.` : "현재 보유 칩과 게임방 설정은 유지됩니다."}</Muted>
                <Muted>{confirmation.type === "all" ? "게임 기록과 보유 칩은 초기화되지만, 골드 코인과 구매한 스페셜 능력은 유지됩니다." : "골드 코인과 구매한 스페셜 능력은 유지됩니다."}</Muted>
            </>}
        </ConfirmModal>}
        {toast && <Toast role="status"><Check size={18} aria-hidden="true" />{toast}</Toast>}
    </Stack>;
};

const PageHeader = styled(Row)`justify-content: space-between; align-items: baseline;`;
const PlayerGrid = styled.div`display: grid; gap: 14px; @media (min-width: ${breakpoint.tablet}) { grid-template-columns: repeat(2, minmax(0, 1fr)); }`;
const Player = styled.fieldset`
    min-width: 0; margin: 0; padding: 12px; border: 1px solid ${({ theme }) => theme.border}; border-radius: 8px;
    legend { padding: 0 6px; font-weight: 700; overflow-wrap: anywhere; }
    label { display: grid; gap: 6px; margin-top: 8px; }
`;
const DangerPanel = styled(Panel)`border-left: 3px solid ${({ theme }) => theme.danger}; svg { color: ${({ theme }) => theme.danger}; }`;
const DangerButton = styled(Button)`color: ${({ theme }) => theme.danger};`;
const Toast = styled.div`
    position: fixed; z-index: 2; bottom: calc(16px + env(safe-area-inset-bottom)); right: 16px;
    display: flex; align-items: center; gap: 8px; max-width: calc(100% - 32px); padding: 10px 14px; border-radius: 8px;
    border: 1px solid ${({ theme }) => theme.primary}; background: ${({ theme }) => theme.surface};
    svg { color: ${({ theme }) => theme.primary}; flex: 0 0 auto; }
`;
