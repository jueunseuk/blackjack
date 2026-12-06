import { useEffect, useState } from "react";
import { Check, Coins, TriangleAlert } from "lucide-react";
import { Link } from "react-router-dom";
import styled from "styled-components";

import { ConfirmModal } from "@/components/ConfirmModal";
import { GoldAmount } from "@/components/game/GoldAmount";
import { formatChips } from "@/constants/app";
import { useRoom } from "@/contexts/RoomContext";
import { breakpoint, Button, Muted, Notice, Panel, Row, Stack } from "@/styles/theme";

const operations = {
    statistics: { path: "settings/reset/statistics", title: "게임 기록을 초기화하시겠습니까?", label: "기록 초기화", toast: "게임 기록을 초기화했습니다." },
    all: { path: "settings/reset/all", title: "게임 기록과 게임방 설정을 초기화하시겠습니까?", label: "전체 초기화", toast: "게임 기록과 게임방 설정을 초기화했습니다." }
};

const blockedByGame = "게임을 종료하고 대기실로 돌아온 뒤 데이터를 변경할 수 있습니다.";

export const SettingsPage = () => {
    const { room, status, busy, command } = useRoom();
    const [confirmation, setConfirmation] = useState(null);
    const [mutationError, setMutationError] = useState("");
    const [toast, setToast] = useState("");

    useEffect(() => {
        if (!toast) return;
        const timer = setTimeout(() => setToast(""), 5000);
        return () => clearTimeout(timer);
    }, [toast]);

    const blocked = room.game ? blockedByGame : status !== "online" ? "서버에 다시 연결한 뒤 변경할 수 있습니다." : "";
    const disabled = busy || Boolean(blocked);

    const handleOpen = (type) => {
        if (disabled) return;
        setMutationError("");
        setToast("");
        setConfirmation({ type, expected: { version: room.version, roundId: null } });
    };
    const handleConfirm = async (password) => {
        const operation = operations[confirmation.type];
        setMutationError("");
        const success = await command(operation.path, { password }, "POST", {
            expected: confirmation.expected,
            onError: (message, code) => setMutationError(code === "STALE_STATE" || code === "STALE_ROUND" ? "상태가 바뀌었습니다. 확인 창을 닫고 최신 값을 확인해 주세요." : message)
        });
        if (success) {
            setConfirmation(null);
            setToast(operation.toast);
        }
        return success;
    };

    return <Stack>
        <PageHeader><h1>설정</h1><Button as={Link} to={room.game ? "/game" : "/lobby"}>테이블로 돌아가기</Button></PageHeader>
        {blocked && <Notice role="status">{blocked}</Notice>}
        <Panel aria-labelledby="chip-settings-title"><Stack>
            <Row><Coins size={19} aria-hidden="true" /><h2 id="chip-settings-title">보유 재화</h2></Row>
            <PlayerGrid>{room.players.map(({ id, name, chips, gold }) => <Player key={id}>
                <strong>{name}</strong>
                <Muted>보유 칩 <strong>{formatChips(chips)}</strong></Muted>
                <GoldAmount value={gold} />
            </Player>)}</PlayerGrid>
            <div><Button as={Link} to="/shop/chips">칩 충전</Button></div>
        </Stack></Panel>
        <DangerPanel aria-labelledby="data-settings-title"><Stack>
            <Row><TriangleAlert size={19} aria-hidden="true" /><h2 id="data-settings-title">데이터 초기화</h2></Row>
            <Muted>기록 초기화는 두 플레이어의 전적과 통계를 삭제합니다. 전체 초기화는 게임방 설정도 기본값으로 되돌립니다.</Muted>
            <Row><DangerButton disabled={disabled} onClick={() => handleOpen("statistics")}>기록 초기화</DangerButton><DangerButton disabled={disabled} onClick={() => handleOpen("all")}>전체 초기화</DangerButton></Row>
        </Stack></DangerPanel>
        {confirmation && <ConfirmModal title={operations[confirmation.type].title} confirmationLabel={operations[confirmation.type].label}
            requirePassword danger busy={busy} blocked={blocked} error={mutationError} onConfirm={handleConfirm} onDismiss={() => setConfirmation(null)}>
            <p>두 플레이어의 게임 기록과 통계가 삭제됩니다. {confirmation.type === "all" && "게임방 설정이 기본값으로 돌아갑니다."}</p>
            <Muted>보유 칩, 골드 코인, 구매한 스페셜 능력과 무료 칩 적립 시간은 보존됩니다.</Muted>
            <Muted>소장한 동물과 문양별 카드 장착 설정도 보존됩니다.</Muted>
            <Muted>개인·함께 업적의 진행도, 달성 상태, 미수령 보상과 수령 기록도 유지됩니다.</Muted>
        </ConfirmModal>}
        {toast && <Toast role="status"><Check size={18} aria-hidden="true" />{toast}</Toast>}
    </Stack>;
};

const PageHeader = styled(Row)`justify-content: space-between; align-items: baseline;`;
const PlayerGrid = styled.div`display: grid; gap: 14px; @media (min-width: ${breakpoint.tablet}) { grid-template-columns: repeat(2, minmax(0, 1fr)); }`;
const Player = styled.div`
    display: grid; gap: 5px; min-width: 0; padding: 12px; border: 1px solid ${({ theme }) => theme.border}; border-radius: 8px;
    > strong { overflow-wrap: anywhere; }
`;
const DangerPanel = styled(Panel)`border-left: 3px solid ${({ theme }) => theme.danger}; svg { color: ${({ theme }) => theme.danger}; }`;
const DangerButton = styled(Button)`color: ${({ theme }) => theme.danger};`;
const Toast = styled.div`
    position: fixed; z-index: 2; bottom: calc(16px + env(safe-area-inset-bottom)); right: 16px;
    display: flex; align-items: center; gap: 8px; max-width: calc(100% - 32px); padding: 10px 14px; border-radius: 8px;
    border: 1px solid ${({ theme }) => theme.primary}; background: ${({ theme }) => theme.surface};
    svg { color: ${({ theme }) => theme.primary}; flex: 0 0 auto; }
`;
