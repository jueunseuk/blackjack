import { memo, useLayoutEffect, useRef } from "react";
import { Coins, Spade } from "lucide-react";
import styled, { css, keyframes } from "styled-components";

import { ChipAmount, signedChips } from "@/components/game/ChipAmount";
import { Cards, PlayingCard } from "@/components/game/PlayingCard";
import { RESULTS, formatChips } from "@/constants/app";
import { breakpoint, motion, Muted, Panel } from "@/styles/theme";

const notes = { HAND_STOOD: "스탠드", blackjack: "블랙잭", bust: "버스트", "twenty-one": "21점 · 행동 종료", double: "더블 다운 · 행동 종료", "split-ace": "스플릿 에이스 · 행동 종료" };
const resultExplanation = (hand, opponentHands) => {
    if (hand.result === "BUST") return "카드 합이 21점을 넘었어요.";
    if (hand.result === "BLACKJACK") return "처음 두 장으로 블랙잭을 달성했어요.";
    if (hand.result === "PUSH") return hand.score > 21 ? "양쪽 모든 핸드가 버스트하여 베팅 칩을 돌려받아요." : "상대방의 가장 강한 핸드와 비겨 베팅 칩을 돌려받아요.";
    if (opponentHands.every(({ score }) => score > 21)) return "상대방의 모든 핸드가 버스트했어요.";
    if (opponentHands.some(({ cards, score, split }) => !split && cards.length === 2 && score === 21)) return "상대방이 블랙잭을 달성했어요.";
    return hand.result === "WIN" ? "상대방의 가장 강한 핸드보다 점수가 높아요." : "상대방의 가장 강한 핸드보다 점수가 낮아요.";
};
const cardPositions = (frame) => Object.values(frame.hands).map((hands) => hands.map(({ cards }) => cards.map(({ id }) => id)));

const DealtCard = ({ card, move }) => {
    const movement = move?.cardId === card.id ? move.kind : undefined;
    return <CardSlot data-table-card={card.id}><PlayingCard card={card} movement={movement} /></CardSlot>;
};

const PlayerHands = ({ player, opponent, frame, mine, instant, paused }) => {
    const active = frame.stage === "player" && frame.turn?.id === player.id && !paused;
    const hands = frame.hands[player.id] ?? [];
    return <Seat $mine={mine} $active={active} $quiet={frame.stage === "player" && !active} aria-label={mine ? "내 자리" : "상대 자리"}>
        <SeatHead><h2>{player.name}{mine && <small>나</small>}</h2>{active && <Turn>{mine ? "내 차례" : "상대 차례"}</Turn>}</SeatHead>
        <SeatMeta><Coins size={15} aria-hidden="true" /><ChipAmount value={frame.balances[player.id]} instant={instant} /><span>{player.connected ? "접속 중" : "미접속"}</span></SeatMeta>
        {hands.length ? <Hands $split={hands.length > 1}>{hands.map((hand, index) => {
            const isActive = active && frame.turn.index === index && !hand.done;
            const label = `핸드 ${index + 1}`;
            const hiddenScore = !mine && frame.stage !== "result";
            const score = frame.stage === "reveal" ? "최종 점수 확인 대기" : hiddenScore ? "점수 비공개" : hand.score == null ? "점수 확인 중" : `${hand.score}점`;
            return <Hand key={index} role="group" aria-label={label} aria-current={isActive ? "true" : undefined} $active={isActive}>
                {hand.split && <strong>{label}</strong>}
                <HandCards>{hand.cards.map((card) => <DealtCard key={card.id} card={card} move={frame.move} />)}</HandCards>
                <HandScore><strong>{score}</strong>{hand.result && <Result $result={hand.result} $animate={!instant && frame.move?.kind === "outcomes"}>{RESULTS[hand.result]}</Result>}</HandScore>
                <small><ChipAmount value={hand.bet} instant={instant} label="베팅" /> 베팅</small>
                {hand.result && <small>{resultExplanation(hand, frame.hands[opponent.id])}</small>}
                {frame.showPayout && <small>{formatChips(hand.paid)}칩 지급 · 순손익 {signedChips(hand.paid - hand.bet)}칩</small>}
                {frame.stage === "player" && hand.done && <small>{(mine ? notes[hand.reason] : null) ?? "행동 완료"}</small>}
            </Hand>;
        })}</Hands> : <SeatWaiting $dealing={frame.stage === "dealing"}>{frame.bets[player.id] !== undefined ? `${formatChips(frame.bets[player.id])}칩 베팅 완료` : "카드 배분 대기"}</SeatWaiting>}
    </Seat>;
};

export const GameTable = memo(({ frame, me, other, instant, paused, guidance, starterId }) => {
    const table = useRef(null);
    const deck = useRef(null);
    const positions = useRef(new Map());
    const layout = JSON.stringify(cardPositions(frame));
    useLayoutEffect(() => {
        const origin = table.current.getBoundingClientRect();
        const source = deck.current.getBoundingClientRect();
        const nodes = [...table.current.querySelectorAll("[data-table-card]")];
        const next = new Map(nodes.map((node) => {
            const { left, top, width, height } = node.getBoundingClientRect();
            if (!instant && node.dataset.tableCard === frame.move?.cardId && ["CARD_DEALT", "CARD_DRAWN"].includes(frame.move.kind)) {
                node.style.setProperty("--deal-x", `${source.left + source.width / 2 - left - width / 2}px`);
                node.style.setProperty("--deal-y", `${source.top + source.height / 2 - top - height / 2}px`);
            }
            return [node.dataset.tableCard, { x: left - origin.left, y: top - origin.top }];
        }));
        const movements = instant || frame.move?.kind !== "HAND_SPLIT" ? [] : nodes.flatMap((node) => {
            const key = node.dataset.tableCard;
            const before = positions.current.get(key);
            const after = next.get(key);
            if (!before || Math.abs(before.x - after.x) + Math.abs(before.y - after.y) < 1 || !node.animate) return [];
            return [node.animate([
                { transform: `translate(${before.x - after.x}px, ${before.y - after.y}px)` }, { transform: "none" }
            ], { duration: motion.card, easing: motion.travel })];
        });
        positions.current = next;
        return () => movements.forEach((animation) => animation.cancel());
    }, [layout, instant, frame.move]);

    return <Table ref={table} aria-label="블랙잭 테이블">
        <PlayerHands player={other} opponent={me} frame={frame} instant={instant} paused={paused} />
        <DeckArea aria-label="카드 덱">
            <DeckIcon ref={deck} aria-hidden="true"><Spade size={18} /></DeckIcon>
            <DeckDetails>
                <DeckMessage role="status" aria-atomic="true">{guidance}</DeckMessage>
                {(frame.stage === "betting" || frame.stage === "dealing") && starterId && <small>먼저 행동 · {starterId === me.id ? me.name : other.name}</small>}
            </DeckDetails>
        </DeckArea>
        <PlayerHands player={me} opponent={other} frame={frame} mine instant={instant} paused={paused} />
    </Table>;
});
GameTable.displayName = "GameTable";

const highlight = css`
    border: 1px solid ${({ $active, theme }) => $active ? theme.primary : "#355148"};
    background: ${({ $active, $quiet }) => $active ? "#1f3630" : $quiet ? "#182824" : "#1a2926"};
    transition: background-color ${motion.ui}ms ${motion.ease}, border-color ${motion.ui}ms ${motion.ease};
    min-width: 0; border-radius: 9px;
`;
const Table = styled(Panel)`
    display: grid; grid-template-areas: "other" "deck" "mine"; gap: 8px; padding: clamp(8px, 2.5vw, 20px); background: #15211e;
    @media (min-width: ${breakpoint.tablet}) { grid-template-areas: "other deck mine"; grid-template-columns: minmax(0, 1fr) minmax(110px, 150px) minmax(0, 1fr); }
`;
const DeckArea = styled.section`
    grid-area: deck; display: flex; align-items: center; justify-content: center; gap: 10px; padding: 5px 8px; min-width: 0;
    @media (min-width: ${breakpoint.tablet}) { flex-direction: column; text-align: center; align-self: center; }
`;
const DeckIcon = styled.span`
    flex: 0 0 auto; width: 32px; aspect-ratio: 5/7; display: grid; place-items: center;
    color: #76c3a9; background: repeating-linear-gradient(135deg, #1b3834 0 3px, #214540 3px 5px);
    border: 1px solid #458479; border-radius: 4px; box-shadow: 2px 2px #1b3834, 3px 3px #458479, 4px 4px #1b3834;
`;
const DeckDetails = styled.div`min-width: 0; small { font-size: .78rem; color: ${({ theme }) => theme.muted}; }`;
const DeckMessage = styled.p`font-size: .875rem; font-weight: 650; line-height: 1.35;`;
const CardSlot = styled.span`display: inline-flex; width: var(--card-width); flex: 0 0 auto;`;
const Seat = styled.section`${highlight} grid-area: ${({ $mine }) => $mine ? "mine" : "other"}; padding: 6px 8px;`;
const SeatHead = styled.div`
    display: flex; justify-content: space-between; align-items: center; gap: 4px; min-height: 27px;
    h2 { min-width: 0; font-size: .98rem; }
    small { color: ${({ theme }) => theme.muted}; margin-left: 6px; }
`;
const SeatMeta = styled.div`display: flex; align-items: center; gap: 6px; flex-wrap: wrap; font-size: .875rem; color: ${({ theme }) => theme.muted};`;
const SeatWaiting = styled(Muted)`display: grid; place-items: center; min-height: ${({ $dealing }) => $dealing ? "102px" : "34px"}; font-size: .875rem;`;
const Turn = styled.span`flex: 0 0 auto; font-size: .875rem; font-weight: 750; color: ${({ theme }) => theme.primary};`;
const Hands = styled.div`display: grid; grid-template-columns: repeat(${({ $split }) => $split ? 2 : 1}, minmax(0, 1fr)); gap: 5px; margin-top: 5px;`;
const HandCards = styled(Cards)`min-height: calc(var(--card-width) * 1.4); align-items: center;`;
const HandScore = styled.div`display: flex; flex-wrap: wrap; gap: 6px; justify-content: center; align-items: baseline; font-variant-numeric: tabular-nums;`;
const Hand = styled.div`
    display: grid; justify-items: center; align-content: start; gap: 2px; text-align: center; padding: 4px; min-width: 0;
    border-radius: 6px; border: 1px solid ${({ theme, $active }) => $active ? theme.primary : "#355148"};
    transition: border-color ${motion.ui}ms ${motion.ease}; --card-width: clamp(34px, 9vw, 52px);
    small { overflow-wrap: anywhere; }
`;
const flash = keyframes`from { opacity: 0; transform: translateY(3px); } to { opacity: 1; transform: none; }`;
const Result = styled.strong`
    color: ${({ $result, theme }) => $result === "PUSH" ? theme.warning : ["WIN", "BLACKJACK"].includes($result) ? theme.primary : theme.danger};
    ${({ $animate }) => $animate && css`animation: ${flash} ${motion.result}ms ${motion.ease} both;`}
`;
