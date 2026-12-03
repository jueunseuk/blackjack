import { useEffect, useMemo, useRef, useState } from "react";
import { CircleHelp, LogOut, Settings2, Square } from "lucide-react";
import styled, { keyframes } from "styled-components";

import { ConfirmModal } from "@/components/ConfirmModal";
import { Betting } from "@/components/game/Betting";
import { GameActions } from "@/components/game/GameActions";
import { GameHelp } from "@/components/game/GameHelp";
import { GameLog } from "@/components/game/GameLog";
import { GameProgress } from "@/components/game/GameProgress";
import { GameTable } from "@/components/game/GameTable";
import { whyActionIsDisabled } from "@/components/game/actionDetails";
import { APP_NAME } from "@/constants/app";
import { useRoom } from "@/contexts/RoomContext";
import { actionFeedback, guidanceFor, roundLog } from "@/game/roundMessages";
import { eventsFor } from "@/game/roundPresentation";
import { useRoundPresentation } from "@/hooks/useRoundPresentation";
import { breakpoint, Button, motion, Muted, Panel, Row, Stack } from "@/styles/theme";

export const GamePage = () => {
    const { room, status, busy, command } = useRoom();
    const { game } = room;
    const { round } = game;
    const me = room.players.find((player) => player.id === room.id);
    const other = room.players.find((player) => player.id !== room.id);
    const { frame, isPlaying, skipMotion } = useRoundPresentation(room, status);
    const [help, setHelp] = useState(null);
    const [endTarget, setEndTarget] = useState(null);
    const [endError, setEndError] = useState("");
    const dialog = useRef(null);
    const leave = useRef(null);
    const menuHelp = useRef(null);
    const canContinue = room.players.every((player) => player.chips >= game.settings.min);
    const disabled = busy || status !== "online" || game.paused || isPlaying;
    const isSettled = frame.stage === "result" && !frame.hold;
    const shownEvents = eventsFor(round).filter((event) => event.sequence <= frame.sequence && (!frame.hold || event.sequence !== frame.hold.event.sequence
        || !["CARD_DRAWN", "CARD_REVEALED", "ROUND_SETTLED"].includes(event.type)));
    const guidance = guidanceFor(frame, game, me, other, status, !canContinue);
    const lastAction = shownEvents.findLast((event) => event.playerId && (event.type.startsWith("HAND_") || event.type === "CARD_DRAWN"));
    const feedback = frame.stage === "player" ? actionFeedback(lastAction, me, other) : "";
    const activeHand = frame.turn?.id === me.id ? round.hands[me.id][frame.turn.index] : null;
    const disabledReason = game.paused ? "게임이 일시 정지되었어요." : status !== "online" ? "서버 연결을 확인하고 있어요."
        : busy ? "이전 요청을 처리하고 있어요." : isPlaying ? "카드 배분 또는 진행 전환을 표시하고 있어요."
        : frame.stage !== "player" ? "현재 단계에서는 플레이어가 행동할 수 없어요."
        : round.turn?.id !== me.id ? "현재 상대방의 차례입니다." : "";
    const availableActions = disabledReason ? [] : game.actions;
    const helpReason = help?.action && !availableActions.includes(help.action)
        ? whyActionIsDisabled({ action: help.action, disabledReason, hand: activeHand, chips: me.chips, settings: game.settings }) : null;
    const helpDetail = useMemo(() => help?.action ? { action: help.action, reason: helpReason } : help, [help, helpReason]);
    const canEnd = status === "online" && me.connected;

    useEffect(() => {
        document.title = `라운드 ${round.number} · ${APP_NAME}`;
        return () => { document.title = APP_NAME; };
    }, [round.number]);

    const handleHelp = (event, detail) => {
        event.currentTarget.focus();
        setHelp(detail);
    };

    const handleOpenEnd = (event) => {
        event.currentTarget.focus();
        setEndTarget({ gameId: game.id, roundId: round.id, version: room.version });
        setEndError("");
    };

    const handleEnd = async () => {
        setEndError("");
        const success = await command("game/end", { gameId: endTarget.gameId }, "POST", { expected: endTarget, onError: setEndError });
        if (success) setEndTarget(null);
        return success;
    };

    return <GameLayout>
        <Top>
            <h1>라운드 {round.number}</h1>
            <Menu>
                <MenuButton ref={menuHelp} aria-label="게임 도움말" aria-haspopup="dialog" onClick={(event) => handleHelp(event, "all")}><CircleHelp size={18} aria-hidden="true" /><span>도움말</span></MenuButton>
                <MenuButton aria-label="현재 게임 설정" aria-haspopup="dialog" onClick={(event) => handleHelp(event, "settings")}><Settings2 size={18} aria-hidden="true" /><span>설정</span></MenuButton>
                <MenuButton ref={leave} aria-label="게임 나가기" aria-haspopup="dialog" disabled={busy} onClick={() => dialog.current.showModal()}><LogOut size={18} aria-hidden="true" /><span>나가기</span></MenuButton>
            </Menu>
        </Top>
        <GameHelp settings={game.settings} detail={helpDetail} onClose={() => setHelp(null)} fallbackFocus={menuHelp} />
        <Dialog ref={dialog} onClose={() => leave.current?.focus()} aria-labelledby="leave-title"><Stack>
            <h2 id="leave-title">테이블에서 나갈까요?</h2><Muted>{round.phase === "ROUND_RESULT" ? "정산된 결과는 전적에서 볼 수 있어요." : "진행 중인 라운드는 일시 정지돼요. 재접속 유예 시간은 10분이에요."}</Muted>
            <Row><Button autoFocus onClick={() => dialog.current.close()}>계속 플레이</Button><Button $primary disabled={busy} onClick={async () => { if (await command("game/leave")) dialog.current?.close(); }}>나가기</Button></Row>
        </Stack></Dialog>
        {endTarget?.gameId === game.id && endTarget.roundId === round.id && <ConfirmModal title="게임을 종료하시겠어요?" confirmationLabel="게임 종료" danger busy={busy}
            blocked={canEnd ? "" : "서버에 다시 연결한 뒤 게임을 종료할 수 있습니다."} error={endError} onConfirm={handleEnd} onDismiss={() => setEndTarget(null)}>
            <p>현재 게임이 즉시 종료되며, 다시 이어서 진행할 수 없습니다. 진행 중인 라운드의 베팅 칩은 반환되고, 이전에 완료된 게임 기록은 유지됩니다.</p>
        </ConfirmModal>}
        <GameProgress stage={frame.stage} />
        {game.paused && <PausedTime>재접속 기한 {new Date(game.reconnectUntil).toLocaleTimeString("ko-KR", { hour: "2-digit", minute: "2-digit", second: "2-digit" })}</PausedTime>}
        <GameTable key={`table:${round.id}`} frame={frame} me={me} other={other} instant={skipMotion} paused={game.paused} guidance={guidance} starterId={round.starterId} />
        {frame.stage === "betting" && <Betting key={`bet:${round.id}`} settings={game.settings} chips={me.chips} confirmed={frame.bets[me.id]} opponentConfirmed={frame.bets[other.id] !== undefined} disabled={disabled} command={command} instant={skipMotion} />}
        {(frame.stage === "player" || frame.stage === "reveal") && <Controls>
            {feedback && <ControlMessage aria-live="polite">{feedback}</ControlMessage>}
            <GameActions actions={availableActions} onAction={(action) => command("game/action", { action })} onHelp={setHelp} />
        </Controls>}
        {isSettled && <Controls><Stack>
            <Row><Button $primary disabled={disabled || !canContinue || round.agreed[me.id]} onClick={() => command("game/next")}>{round.agreed[me.id] ? "상대 동의 대기" : "다음 라운드"}</Button>
                <Button disabled={busy || status !== "online"} onClick={() => command("game/lobby")}>대기실로 돌아가기</Button></Row>
        </Stack></Controls>}
        <GameLog key={`log:${round.id}`} entries={roundLog(shownEvents, me, other)} />
        <Row><Button $danger aria-haspopup="dialog" disabled={busy || !canEnd} onClick={handleOpenEnd}><Square size={16} aria-hidden="true" />게임 종료</Button></Row>
    </GameLayout>;
};

const enter = keyframes`from { opacity: 0; transform: translateY(5px); } to { opacity: 1; transform: none; }`;
const GameLayout = styled(Stack)`gap: 10px;`;
const Top = styled.div`display: flex; align-items: center; justify-content: space-between; gap: 8px; h1 { font-size: clamp(1.4rem, 4vw, 2.1rem); }`;
const Menu = styled.div`display: flex; gap: 4px;`;
const MenuButton = styled(Button)`
    min-width: 44px; padding: 6px;
    span { display: none; }
    @media (min-width: ${breakpoint.mobile}) { padding: 6px 10px; span { display: inline; } }
`;
const Dialog = styled.dialog`
    width: min(94vw, 470px); border-radius: 12px; padding: 24px; color: inherit; background: ${({ theme }) => theme.surface}; border: 1px solid ${({ theme }) => theme.border};
    &[open] { animation: ${enter} ${motion.sheet}ms ${motion.ease} both; }
    &::backdrop { background: #000a; }
`;
const PausedTime = styled(Muted)`font-size: .875rem; padding-inline: 6px;`;
const Controls = styled(Panel)`
    position: sticky; bottom: env(safe-area-inset-bottom, 0px); z-index: 1; padding: clamp(7px, 2vw, 14px);
    display: grid; gap: 5px; animation: ${enter} ${motion.ui}ms ${motion.ease} both;
`;
const ControlMessage = styled(Muted)`min-height: 22px; font-size: .875rem; padding-inline: 3px;`;
