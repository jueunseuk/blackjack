import { useEffect, useRef } from "react";
import { Coins, LogOut, Spade } from "lucide-react";
import styled from "styled-components";

import { Betting } from "@/components/game/Betting";
import { Cards, PlayingCard } from "@/components/game/PlayingCard";
import { ACTIONS, APP_NAME, RESULTS, formatChips } from "@/constants/app";
import { useRoom } from "@/contexts/RoomContext";
import { breakpoint, Button, Muted, Notice, Panel, Row, Stack } from "@/styles/theme";

const PlayerHands = ({ player, round, mine, previousCards }) => (
    <Seat><Row><h2>{player.name}</h2>{mine && <small>나</small>}</Row>
        <Muted>{player.connected ? "접속 중" : "미접속"} · {formatChips(player.chips)} 칩{round.bets[player.id] && ` · 베팅 ${formatChips(round.bets[player.id])}칩`}</Muted>
        <Hands>{round.hands[player.id].map((hand, index) => (
            <Hand key={index} $active={round.turn?.id === player.id && round.turn.index === index}>
                {hand.split && <small>핸드 {index + 1}</small>}
                <Cards>{hand.cards.map((card) => <PlayingCard key={card.id} card={card} animate={!!previousCards && !previousCards.has(card.id)} />)}</Cards>
                <strong>{hand.score}점 {hand.result && `· ${RESULTS[hand.result]}`}</strong>
                <small>{formatChips(hand.bet)}칩 베팅{hand.result ? ` · ${formatChips(hand.paid)}칩 지급 · 순손익 ${formatChips(hand.paid - hand.bet)}칩` : hand.done ? " · 행동 완료" : ""}</small>
            </Hand>
        ))}</Hands>
    </Seat>
);

export const GamePage = () => {
    const { room, status, busy, command } = useRoom();
    const { game } = room;
    const { round } = game;
    const me = room.players.find((player) => player.id === room.id);
    const other = room.players.find((player) => player.id !== room.id);
    const dialog = useRef(null);
    const leave = useRef(null);
    const previous = useRef(null);
    const previousCards = previous.current?.id === round.id ? previous.current.cards : null;
    const disabled = busy || status !== "online" || game.paused;
    const isBetting = round.phase === "BETTING";
    const isResult = round.phase === "ROUND_RESULT";
    const myTurn = round.turn?.id === room.id;
    const canContinue = room.players.every((player) => player.chips >= game.settings.min);
    useEffect(() => {
        document.title = `라운드 ${round.number} · ${APP_NAME}`;
        return () => { document.title = APP_NAME; };
    }, [round.number]);
    useEffect(() => {
        const hands = Object.values(round.hands).flat();
        previous.current = { id: round.id, cards: new Set([...round.dealer, ...hands.flatMap((hand) => hand.cards)].map((card) => card.id)) };
    }, [round]);

    return <Stack>
        <Top><div><h1>라운드 {round.number}</h1><Muted>{isBetting ? "베팅 단계" : isResult ? "라운드 결과" : "플레이 중"}</Muted></div>
            <Button ref={leave} disabled={busy} onClick={() => dialog.current.showModal()}><LogOut size={17} />나가기</Button>
        </Top>
        <Dialog ref={dialog} onClose={() => leave.current?.focus()} aria-labelledby="leave-title"><Stack>
            <h2 id="leave-title">테이블에서 나갈까요?</h2><Muted>{isResult ? "정산된 결과는 전적에서 볼 수 있습니다." : "진행 중인 라운드는 일시 정지됩니다. 재접속 유예 시간은 10분입니다."}</Muted>
            <Row><Button autoFocus onClick={() => dialog.current.close()}>계속 플레이</Button><Button $primary disabled={busy} onClick={async () => { if (await command("game/leave")) dialog.current?.close(); }}>나가기</Button></Row>
        </Stack></Dialog>
        {game.paused && <Notice role="status">상대 플레이어의 재접속을 기다리고 있습니다. 재접속 기한 {new Date(game.reconnectUntil).toLocaleTimeString("ko-KR", { hour: "2-digit", minute: "2-digit", second: "2-digit" })}</Notice>}
        <Table><Stack>
            <Dealer><h2><Spade size={16} /> 딜러</h2><Cards>{round.dealer.map((card) => <PlayingCard key={card.id} card={card} animate={!!previousCards && !previousCards.has(card.id)} />)}{round.dealerHidden && <PlayingCard hidden />}</Cards>
                <Muted>{round.dealer.length ? `${round.dealerScore}점` : "카드 배분 대기"}</Muted>
            </Dealer>
            <Seats><PlayerHands player={other} round={round} previousCards={previousCards} /><PlayerHands player={me} round={round} previousCards={previousCards} mine /></Seats>
        </Stack></Table>
        <Rules><summary>현재 게임 설정</summary><Muted>{game.settings.decks}덱 · {game.settings.min}–{game.settings.max}칩 · 배당 {game.settings.payout} · 소프트 17 {game.settings.soft17} · 더블 다운 {game.settings.double ? "켜짐" : "꺼짐"} · 스플릿 {game.settings.split ? "켜짐" : "꺼짐"}</Muted></Rules>
        {isBetting && <Betting key={round.id} settings={game.settings} chips={me.chips} confirmed={round.bets[me.id]} opponentConfirmed={round.bets[other.id] !== undefined} disabled={disabled} command={command} />}
        {!isBetting && <Controls><Stack>
            <Row><Coins size={17} /><strong>{formatChips(me.chips)} 칩</strong><Muted aria-live="polite">{isResult ? "정산 완료" : game.paused ? "일시 정지" : myTurn ? "내 차례" : `${other.name}의 차례`}</Muted></Row>
            {isResult ? <>
                {!canContinue && <Muted>최소 베팅에 필요한 칩이 부족합니다. 대기실에서 충전할 수 있습니다.</Muted>}
                <Row><Button $primary disabled={disabled || !canContinue || round.agreed[me.id]} onClick={() => command("game/next")}>{round.agreed[me.id] ? "상대 동의 대기" : "다음 라운드"}</Button>
                    <Button disabled={busy || status !== "online"} onClick={() => command("game/lobby")}>대기실로 돌아가기</Button></Row>
            </> : <ActionGrid>{Object.entries(ACTIONS).map(([action, [label]]) => <Button key={action} $primary={action === "hit"} disabled={disabled || !game.actions.includes(action)} onClick={() => command("game/action", { action })}>{label}</Button>)}</ActionGrid>}
        </Stack></Controls>}
    </Stack>;
};

const Top = styled.div`display: flex; justify-content: space-between; gap: 12px; align-items: center;`;
const Dialog = styled.dialog`width: min(94vw, 470px); border-radius: 12px; padding: 24px; color: inherit; background: ${({ theme }) => theme.surface}; border: 1px solid ${({ theme }) => theme.border}; &::backdrop { background: #000a; }`;
const Table = styled(Panel)`background: #172321;`;
const Dealer = styled.div`display: grid; place-items: center; gap: 8px; padding: 6px 0 14px; h2 { display: flex; gap: 6px; align-items: center; }`;
const Seats = styled.div`display: grid; gap: 12px; @media (min-width: ${breakpoint.tablet}) { grid-template-columns: repeat(2, minmax(0, 1fr)); }`;
const Seat = styled.section`border-top: 1px solid #355148; padding: 10px 0 0; min-width: 0;`;
const Hands = styled.div`display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 125px), 1fr)); gap: 6px; margin-top: 4px;`;
const Hand = styled.div`
    display: grid; justify-items: center; align-content: start; gap: 4px; text-align: center; padding: 7px 3px;
    border-radius: 6px; border: 1px solid ${({ theme, $active }) => $active ? theme.primary : "transparent"};
    --card-width: clamp(36px, 10vw, 60px);
`;
const Rules = styled.details`color: ${({ theme }) => theme.muted}; summary { cursor: pointer; min-height: 44px; padding: 9px 0; }`;
const Controls = styled(Panel)`position: sticky; bottom: env(safe-area-inset-bottom); z-index: 1;`;
const ActionGrid = styled.div`display: grid; gap: 8px; grid-template-columns: repeat(2, minmax(0, 1fr)); @media (min-width: ${breakpoint.tablet}) { grid-template-columns: repeat(4, minmax(0, 1fr)); }`;
