import { Coins, Crown, LogOut } from "lucide-react";
import { Link } from "react-router-dom";
import styled from "styled-components";

import { CHIP_RESCUE_MIN } from "../../shared/economy.js";
import { GoldAmount } from "@/components/game/GoldAmount";
import { Settings } from "@/components/lobby/Settings";
import { ROOM_NAME, formatChips } from "@/constants/app";
import { useRoom } from "@/contexts/RoomContext";
import { breakpoint, Button, Muted, Panel, Row, Stack } from "@/styles/theme";

export const LobbyPage = () => {
    const { room, command, busy, status } = useRoom();
    const me = room.players.find((player) => player.id === room.id);
    const isHost = room.host === room.id;
    const disabled = busy || status !== "online" || !me.connected;
    return <Stack>
        <div><h1>{ROOM_NAME}</h1><Muted>두 플레이어가 준비되면 방장이 게임을 시작할 수 있습니다.</Muted></div>
        <Seats>{room.players.map((player) => <Panel key={player.id}><Stack>
            <Row><h2>{player.name}</h2>{room.host === player.id && <small><Crown size={15} /> 방장</small>}{player.id === room.id && <small>나</small>}</Row>
            <Muted>{player.connected ? "접속 중" : "미접속"} · {player.ready ? "준비 완료" : "준비 대기"}</Muted>
            <Row><Coins size={18} /><strong>{formatChips(player.chips)} 칩</strong><GoldAmount value={player.gold} />
                {player.id === room.id && player.chips < room.settings.min && <Button as={Link} to="/shop/chips">칩 충전</Button>}</Row>
            {player.chips >= CHIP_RESCUE_MIN && player.chips < room.settings.min && <Muted as="small">
                {isHost ? "현재 잔액으로 참여하려면 최소 베팅을 낮춰 주세요." : "현재 잔액으로 참가하려면 방장에게 최소 베팅을 낮춰 달라고 요청하세요."}
            </Muted>}
        </Stack></Panel>)}</Seats>
        <Panel><Settings key={JSON.stringify(room.settings)} settings={room.settings} editable={isHost} disabled={disabled} save={(settings) => command("room/settings", { settings }, "PATCH")} /></Panel>
        <Row><Button $primary disabled={disabled} onClick={() => command("room/ready", { ready: !me.ready })}>{me.ready ? "준비 취소" : "준비"}</Button>
            {isHost && <Button disabled={disabled || !room.canStart} onClick={() => command("room/start")}>게임 시작</Button>}
            <Button as={Link} to="/statistics">전적 조회</Button><Button disabled={busy} onClick={() => command("room/leave")}><LogOut size={16} />나가기</Button></Row>
    </Stack>;
};

const Seats = styled.div`display: grid; gap: 12px; @media (min-width: ${breakpoint.tablet}) { grid-template-columns: repeat(2, minmax(0, 1fr)); }`;
