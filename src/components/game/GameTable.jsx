import { memo, useLayoutEffect, useRef } from "react";
import { Coins, Spade } from "lucide-react";
import styled, { css, keyframes } from "styled-components";

import { ChipAmount, signedChips } from "@/components/game/ChipAmount";
import { Cards, PlayingCard } from "@/components/game/PlayingCard";
import { RESULTS, formatChips } from "@/constants/app";
import { breakpoint, motion, Muted, Panel } from "@/styles/theme";

const notes = { HAND_STOOD: "스탠드", HAND_BLACKJACK: "블랙잭", HAND_BUSTED: "버스트", "twenty-one": "21점 · 행동 종료", double: "더블 다운 · 행동 종료", "split-ace": "스플릿 에이스 · 행동 종료" };
const resultExplanation = (hand, dealerScore, dealerLength) => {
    if (hand.result === "BUST") return "카드 합이 21점을 넘었어요.";
    if (hand.result === "BLACKJACK") return "처음 두 장으로 블랙잭을 달성했어요.";
    if (hand.result === "PUSH") return "딜러와 비겨 베팅 칩을 돌려받아요.";
    if (dealerLength === 2 && dealerScore === 21) return "딜러가 블랙잭을 달성했어요.";
    if (dealerScore > 21) return "딜러의 카드 합이 21점을 넘었어요.";
    return hand.result === "WIN" ? "딜러보다 점수가 높아요." : "딜러보다 점수가 낮아요.";
};
const hiddenSlot = "dealer-hole";
const cardPositions = (frame) => [
    frame.dealer.map(({ id }) => id), frame.dealerHidden, Object.values(frame.hands).map((hands) => hands.map(({ cards }) => cards.map(({ id }) => id)))
];

const DealtCard = ({ card, hidden, move, dealerIndex }) => {
    const isHole = dealerIndex === 1;
    const movement = isHole && move?.kind.startsWith("flip-") ? move.kind
        : move && (hidden ? move.kind === "CARD_DEALT" && !move.cardId : move.cardId === card.id) ? move.kind : undefined;
    return <CardSlot data-table-card={isHole ? hiddenSlot : card.id}><PlayingCard card={card} hidden={hidden} movement={movement} /></CardSlot>;
};

const PlayerHands = ({ player, frame, mine, instant, paused }) => {
    const active = frame.stage === "player" && frame.turn?.id === player.id && !paused;
    const hands = frame.hands[player.id] ?? [];
    return <Seat $active={active} $quiet={frame.stage === "player" && !active} aria-label={mine ? "내 자리" : "상대 자리"}>
        <SeatHead><h2>{player.name}{mine && <small>나</small>}</h2>{active && <Turn>{mine ? "내 차례" : "상대 차례"}</Turn>}</SeatHead>
        <SeatMeta><Coins size={15} aria-hidden="true" /><ChipAmount value={frame.balances[player.id]} instant={instant} /><span>{player.connected ? "접속 중" : "미접속"}</span></SeatMeta>
        {hands.length ? <Hands $split={hands.length > 1}>{hands.map((hand, index) => {
            const isActive = active && frame.turn.index === index && !hand.done;
            const label = `핸드 ${index + 1}`;
            return <Hand key={index} role="group" aria-label={label} aria-current={isActive ? "true" : undefined} $active={isActive} $result={hand.result}>
                {hand.split && <strong>{label}</strong>}
                <HandCards>{hand.cards.map((card) => <DealtCard key={card.id} card={card} move={frame.move} />)}</HandCards>
                <HandScore><strong>{hand.score == null ? "—" : `${hand.score}점`}</strong>{hand.result && <Result $result={hand.result} $animate={!instant && frame.hold?.event.type === "ROUND_SETTLED"}>{RESULTS[hand.result]}</Result>}</HandScore>
                <small><ChipAmount value={hand.bet} instant={instant} label="베팅" /> 베팅</small>
                {hand.result ? <><small>{resultExplanation(hand, frame.dealerScore, frame.dealer.length)}</small><small>{formatChips(hand.paid)}칩 지급 · 순손익 {signedChips(hand.paid - hand.bet)}칩</small></>
                    : hand.done && <small>{notes[hand.note] ?? "행동 완료"}</small>}
            </Hand>;
        })}</Hands> : <SeatWaiting $dealing={frame.stage === "dealing"}>{frame.bets[player.id] !== undefined ? `${formatChips(frame.bets[player.id])}칩 베팅 완료` : "카드 배분 대기"}</SeatWaiting>}
    </Seat>;
};

export const GameTable = memo(({ frame, me, other, instant, paused }) => {
    const table = useRef(null);
    const positions = useRef(new Map());
    const layout = JSON.stringify(cardPositions(frame));
    useLayoutEffect(() => {
        const origin = table.current.getBoundingClientRect();
        const nodes = [...table.current.querySelectorAll("[data-table-card]")];
        const next = new Map(nodes.map((node) => {
            const { left, top } = node.getBoundingClientRect();
            return [node.dataset.tableCard, { x: left - origin.left, y: top - origin.top }];
        }));
        const movements = instant ? [] : nodes.flatMap((node) => {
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
    }, [layout, instant]);

    return <Table ref={table} aria-label="블랙잭 테이블">
        <Dealer aria-label="딜러" $active={frame.stage === "dealer" && !paused}>
            <DealerHead><h2><Spade size={16} aria-hidden="true" /> 딜러</h2>{frame.stage === "dealer" && !paused && <Turn>딜러 차례</Turn>}</DealerHead>
            <DealerCards>
                {frame.dealer.map((card, index) => <DealtCard key={index === 1 ? hiddenSlot : card.id} card={card} dealerIndex={index} move={frame.move} />)}
                {frame.dealerHidden && <DealtCard key={hiddenSlot} dealerIndex={1} hidden move={frame.move} />}
            </DealerCards>
            <Muted>{frame.dealerScore ? `${frame.dealerScore}점` : frame.dealer.length ? "점수 계산 중" : "카드 배분 대기"}</Muted>
        </Dealer>
        <Seats><PlayerHands player={other} frame={frame} instant={instant} paused={paused} /><PlayerHands player={me} frame={frame} mine instant={instant} paused={paused} /></Seats>
    </Table>;
});
GameTable.displayName = "GameTable";

const highlight = css`
    border: 1px solid ${({ $active, theme }) => $active ? theme.primary : "#355148"};
    background: ${({ $active, $quiet }) => $active ? "#1f3630" : $quiet ? "#182824" : "#1a2926"};
    transition: background-color ${motion.ui}ms ${motion.ease}, border-color ${motion.ui}ms ${motion.ease};
    min-width: 0; border-radius: 9px;
`;
const Table = styled(Panel)`display: grid; gap: 8px; padding: clamp(8px, 2.5vw, 20px); background: #15211e;`;
const Dealer = styled.section`${highlight} display: grid; place-items: center; gap: 4px; padding: 6px; --deal-x: 12px; --deal-y: -13px;`;
const DealerHead = styled.div`display: flex; flex-wrap: wrap; justify-content: center; align-items: center; gap: 8px; h2 { display: flex; align-items: center; gap: 6px; }`;
const CardSlot = styled.span`display: inline-flex; width: var(--card-width); flex: 0 0 auto;`;
const DealerCards = styled(Cards)`--card-width: clamp(38px, 9vw, 56px); min-height: calc(var(--card-width) * 1.4); align-items: center;`;
const Seats = styled.div`display: grid; gap: 8px; @media (min-width: ${breakpoint.tablet}) { grid-template-columns: repeat(2, minmax(0, 1fr)); }`;
const Seat = styled.section`${highlight} padding: 6px 8px; --deal-x: 20px; --deal-y: -19px;`;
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
