import { memo, useEffect, useRef } from "react";
import { Activity, Coins, Radio, Sparkles, Trophy } from "lucide-react";
import styled, { css, keyframes } from "styled-components";

import { PlayingCard } from "@/components/game/PlayingCard";
import { formatChips } from "@/constants/app";
import { describeEvent, importance } from "./feed";

const won = new Set(["WIN", "BLACKJACK", "PERFECT_HAND", "FOLD_WIN"]);
const labels = { WIN: "승리", LOSE: "패배", BLACKJACK: "내추럴 블랙잭", PERFECT_HAND: "내추럴 타겟",
    PUSH: "무승부", BUST: "버스트", FOLD_WIN: "폴드 승리", FOLD_LOSS: "폴드 패배" };
const signed = (amount) => `${amount > 0 ? "+" : amount < 0 ? "−" : ""}${formatChips(Math.abs(amount))}`;

const CardOnBoard = memo(({ card, move }) => <PlayingCard card={card} animal={card.animal} movement={move?.type} delay={move?.delay} />,
    (previous, next) => previous.move?.type === next.move?.type && previous.move?.delay === next.move?.delay && JSON.stringify(previous.card) === JSON.stringify(next.card));
const handCards = (data) => data.flatMap((hand) => hand.cards);

export const BoardSeat = ({ player, round, active, side, moves, removed, remaining }) => {
    const { name, id, connected, ready, chips, gold } = player;
    const hands = round?.hands[id] ?? [];
    const cards = handCards(hands);
    const hidden = cards.filter((card) => card.isHidden).length;
    const result = round?.result?.[id];
    const winner = result?.outcomes.some((label) => won.has(label));
    const status = winner ? "승리" : round?.foldedBy === id ? "폴드" : !connected ? "연결 끊김" : result ? "정산 완료" :
        active ? round?.offer ? "베팅 응답" : "진행 중" : hands.some(({ stood }) => stood) ? "스탠드" : ready && !round ? "준비 완료" : "대기";
    const rack = useRef(null);
    useEffect(() => {
        if (rack.current && cards.length > 12) rack.current.scrollTop = rack.current.scrollHeight;
    }, [cards.length]);
    return <Seat $side={side} $active={active} $winner={winner} aria-label={name}>
        <SeatHeader><div><small>PLAYER {side === 0 ? "01" : "02"}</small><h2>{name}</h2></div><Chip $active={active || winner}>{status}</Chip></SeatHeader>
        <SeatMeta>
            {round && <strong>확정 베팅 {formatChips(round.wagers[id])}칩</strong>}
            {chips != null && <span><Coins size="1em" aria-hidden="true" />{formatChips(chips)}칩 · {formatChips(gold)}골드</span>}
            {remaining != null && <span>랜덤 능력 {remaining}장</span>}
            {round?.goldMultipliers?.[id] > 1 && <span>승리 골드 ×{round.goldMultipliers[id]}</span>}
        </SeatMeta>
        <Rack ref={rack} $dense={cards.length > 6 || hands.length > 1} aria-label={`${name} 카드`}>
            {hands.length ? hands.map((hand, index) => <Hand key={index}>
                <div>{hand.cards.map((card) => <CardOnBoard key={card.id} card={card} move={moves[card.id]} />)}</div>
                {index === 0 && removed && <div className="removed-card" aria-hidden="true"><PlayingCard card={removed} movement="erase-removing" animal={removed.animal} /></div>}
                {result && <div className="hand-result"><strong>{hand.score}<small>점</small></strong>
                    <span>{labels[hand.result]}{!round.foldedBy && hand.natural && !["BLACKJACK", "PERFECT_HAND"].includes(hand.result) ?
                        round.target === 21 ? " · 내추럴 블랙잭" : " · 내추럴 타겟" :
                        !round.foldedBy && !hand.natural && hand.score === round.target ? " · 목표 점수 달성" : ""}</span></div>}
            </Hand>) : <EmptyCards><span>♠</span><p>{round ? "카드 배분 대기" : "테이블 대기 중"}</p></EmptyCards>}
        </Rack>
        <SeatFooter>{result ? <>
            <strong data-net={Math.sign(result.net)}>{signed(result.net)}칩{result.gold > 0 && ` · +${result.gold}골드`}</strong>
            {result.gold > 0 && <span>승리 골드 적용 배율 ×{result.gold}</span>}
            {result.winningProfit > 0 && <span>승리 배당 {formatChips(result.winningProfit)}칩
                {result.settlementFee > 0 && ` · 정산 수수료 ${signed(-result.settlementFee)}칩`} · 최종 지급액 {formatChips(result.paid)}칩</span>}
            {(result.lucky > 0 || result.insurance > 0) && <span>{result.lucky > 0 && `행운 배당 +${result.lucky}칩 `}{result.insurance > 0 && `보험 ${result.insurance}칩 반환`}</span>}
        </> : cards.length > 0 && <span>카드 {cards.length}장{hidden > 0 && ` · 비공개 ${hidden}장`}</span>}</SeatFooter>
    </Seat>;
};

export const MatchScore = ({ score, players }) => score && <Score aria-label="현재 게임 스코어">
    <div><span>{players[0].name}</span><strong>{score.wins[players[0].id]}</strong><em>:</em><strong>{score.wins[players[1].id]}</strong><span>{players[1].name}</span></div>
    <p>무승부 {score.draws} · 정산 {score.rounds}라운드{score.partial ? " · 확인 가능한 전적" : ""}</p>
    <small>누적 칩 손익 {signed(score.net[players[0].id])} / {signed(score.net[players[1].id])}</small>
</Score>;

export const LiveFeed = ({ events, names, roundId }) => {
    const entries = events.map((event) => ({ event, text: describeEvent(event, names) })).filter(({ text }) => text).reverse();
    const render = ({ event, text }) => <Line key={event.id} $importance={importance(event)}>
        <time>{new Date(event.at).toLocaleTimeString("ko-KR", { hour12: false, timeZone: "Asia/Seoul" })}</time><span>{text}</span>
    </Line>;
    return <Feed aria-label="실시간 진행 내역">
        <div><h2><Radio size="1em" aria-hidden="true" /> LIVE FEED <small>실시간 진행 내역</small></h2>
            <details key={roundId}><summary>전체 내역</summary><History aria-label="현재 라운드 전체 진행 내역">
                {entries.length ? <ol>{entries.map(render)}</ol> : <p>표시할 내역이 없습니다.</p>}</History></details></div>
        {entries.length ? <ol>{entries.slice(0, 5).map(render)}</ol> : <p>공개된 이벤트를 기다리는 중</p>}
    </Feed>;
};

export const BroadcastCallout = ({ event, names }) => {
    if (event?.type === "ROUND_SETTLED") return <Callout key={event.id} $result role="status">
        <Activity size="1.2em" aria-hidden="true" /><strong>{event.foldedBy ? "폴드 정산" : "라운드 정산"}</strong>
        <span>{describeEvent(event, names)}</span>
    </Callout>;
    if (event?.type !== "ACHIEVEMENTS") return null;
    const { awards } = event;
    return <Callout key={event.id} role="status"><Trophy size="1.3em" aria-hidden="true" />
        <strong>{awards.length === 1 ? names[awards[0].playerId] ?? "함께 업적" : `업적 ${awards.length}개 달성`}</strong>
        <span>{awards.slice(0, 3).map((award) => award.name).join(" · ")}{awards.length > 3 && " 외"}</span><Sparkles size="1em" aria-hidden="true" />
    </Callout>;
};

const Seat = styled.section`
    --edge: ${({ $side }) => $side ? "#d99489" : "#8edcc3"}; min-width: 0; display: grid; grid-template-rows: auto auto 1fr auto; gap: .52em;
    background: linear-gradient(145deg, #1c2733ee, #101822); padding: .85em 1em; border: 1px solid #344455; border-top: 2px solid var(--edge);
    border-radius: .6em; min-height: 0;
    ${({ $active, $winner }) => ($active || $winner) && css`border-color: var(--edge); box-shadow: inset 0 0 2.5em color-mix(in srgb, var(--edge) 13%, transparent);`}
`;
const SeatHeader = styled.div`
    min-width: 0; display: flex; gap: .45em; align-items: center; justify-content: space-between;
    small { color: var(--edge); font-size: .61em; letter-spacing: .18em; font-weight: 820; }
    h2 { font-size: clamp(1.3rem, 2.14vw, 5rem); line-height: 1.12; overflow-wrap: anywhere; }
`;
const Chip = styled.span`
    flex: 0 0 auto; border: 1px solid #66809170; border-radius: 2em; padding: .32em .65em; font-size: .74em; font-weight: 750;
    color: ${({ $active }) => $active ? "var(--edge)" : "#becbd4"};
`;
const SeatMeta = styled.div`
    display: flex; align-items: center; flex-wrap: wrap; gap: .24em .8em; color: #bac7d2; font-size: .75em;
    strong { color: #f5dfaa; font-weight: 750; }
    span { display: flex; align-items: center; gap: .34em; }
`;
const Rack = styled.div`
    --card-width: ${({ $dense }) => $dense ? "clamp(42px, min(4.8vw, 9vh), 230px)" : "clamp(55px, min(6.4vw, 13vh), 300px)"};
    --card-rank: calc(var(--card-width) * .26); --card-mark: calc(var(--card-width) * .56); --card-effect: calc(var(--card-width) * .145);
    display: flex; flex-wrap: wrap; justify-content: center; align-items: center; min-height: min(24vh, calc(var(--card-width) * 1.45));
    max-height: 29vh; overflow: auto; scrollbar-width: thin; padding: .2em;
    @media (max-width: 680px) { --card-width: ${({ $dense }) => $dense ? "clamp(35px, 11vw, 65px)" : "clamp(52px, 14vw, 85px)"}; max-height: 260px; }
`;
const Hand = styled.div`
    flex: 1 1 38%; min-width: 0; position: relative; display: grid; gap: .3em; justify-items: center;
    > div:first-child { display: flex; flex-wrap: wrap; justify-content: center; gap: .28em; }
    .removed-card { position: absolute; top: 0; right: 1em; pointer-events: none; }
    .hand-result { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: center; gap: .42em; }
    .hand-result strong { font-size: 1.68em; color: #f6d797; line-height: 1; }
    .hand-result span, .hand-result small { font-size: .72em; }
`;
const EmptyCards = styled.div`
    display: grid; text-align: center; gap: .25em; color: #94a7bc; font-size: .75em;
    span { font-size: 2em; color: #60788a; }
`;
const SeatFooter = styled.div`
    min-height: 1.28em; display: flex; flex-wrap: wrap; justify-content: space-between; align-items: baseline; gap: .2em .6em;
    color: #abbace; font-size: .76em; strong { font-size: 1.18em; color: #efe5cb; }
    [data-net="1"] { color: #a1efd4; } [data-net="-1"] { color: #f1b0a6; }
`;
const Score = styled.section`
    align-self: center; text-align: center; color: #bcc8d1; font-size: .74em;
    > div { display: flex; gap: .55em; justify-content: center; align-items: baseline; }
    strong { font-size: 2.35em; color: #fff2ce; line-height: 1; font-variant-numeric: tabular-nums; }
    span { max-width: 28%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    em { color: #8c9ba6; font-style: normal; } small { font-size: .87em; color: #9caebd; }
`;
const Feed = styled.section`
    color: #c5d0dc; position: relative; min-width: 0; font-size: .69em;
    > div { display: flex; align-items: center; justify-content: space-between; gap: .5em; margin-bottom: .35em; }
    h2 { display: flex; align-items: center; gap: .5em; font-size: 1em; letter-spacing: .11em; color: #f5e2b9; }
    h2 small { font-size: .88em; letter-spacing: 0; color: #a7b7c8; }
    ol { list-style: none; margin: 0; padding: 0; display: grid; gap: .15em; }
    summary { cursor: pointer; white-space: nowrap; }
`;
const History = styled.div`
    position: absolute; z-index: 5; right: 0; bottom: 110%; width: min(40em, 100%); max-height: 48dvh; overflow: auto;
    padding: .9em 1em; background: #172131; border: 1px solid #607284; border-radius: .5em; box-shadow: 0 .5em 2em #0008;
`;
const Line = styled.li`
    display: flex; align-items: baseline; gap: .65em; min-width: 0;
    border-left: 2px solid ${({ $importance }) => ["", "#46627b", "#79c4b0", "#ecc680"][$importance]};
    padding: .12em .52em; background: #1e2b385e;
    time { color: #9eafbf; font-variant-numeric: tabular-nums; flex: none; }
    span { overflow-wrap: anywhere; }
`;
const appear = keyframes`from { transform: translateY(.65rem); opacity: 0; } to { transform: none; opacity: 1; }`;
const Callout = styled.aside`
    width: max-content; max-width: 92vw; display: flex; align-items: center; justify-content: center; flex-wrap: wrap; gap: .45em .65em;
    z-index: 7; position: fixed; left: 50%; translate: -50% 0; top: ${({ $result }) => $result ? "14%" : "8%"};
    pointer-events: none; background: #142436f5; padding: .6em 1em; border: 1px solid #dfba75; border-radius: .45em;
    box-shadow: 0 .25em 1.2em #0008; color: #f9e0a8; animation: ${appear} 240ms ease-out both;
    span { color: #f3eddf; overflow-wrap: anywhere; text-align: center; }
`;
