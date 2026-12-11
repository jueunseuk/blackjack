import { memo, useLayoutEffect, useRef } from "react";
import { Coins, Crosshair, Spade } from "lucide-react";
import styled, { css, keyframes } from "styled-components";

import { ABILITY_CATALOG, TURN_RULES_VERSION } from "../../../shared/abilities.js";
import { cardStyleSlot } from "../../../shared/cosmetics.js";
import { cardLabel } from "../../../shared/scoring.js";
import { ChipAmount, signedChips } from "@/components/game/ChipAmount";
import { GoldAmount, GoldAward } from "@/components/game/GoldAmount";
import { HelpButton } from "@/components/game/HelpButton";
import { Cards, PlayingCard } from "@/components/game/PlayingCard";
import { BLACKJACK_TARGET, deckComposition, RESULTS, formatChips } from "@/constants/app";
import { cardExpression } from "@/game/cardExpression";
import { breakpoint, motion, Muted, Panel } from "@/styles/theme";

const scoreStatus = (hand, targetScore) => {
    if (hand.bust) return "BUST";
    if (hand.score > targetScore && !hand.done) return `OVER ${targetScore}`;
    if (hand.natural) return targetScore === BLACKJACK_TARGET ? "BLACKJACK" : "PERFECT HAND";
    if (hand.score === targetScore) return `PERFECT ${targetScore}`;
    return null;
};
const resultExplanation = (hand, opponentHands, targetScore) => {
    if (hand.result === "FOLD_WIN") return "상대방이 라운드를 포기했어요.";
    if (hand.result === "FOLD_LOSS") return "이번 라운드를 포기했어요.";
    if (hand.result === "BUST") return `최종 점수가 목표 ${targetScore}점을 넘었어요.`;
    if (hand.result === "BLACKJACK") return "처음 두 장으로 블랙잭을 달성했어요.";
    if (hand.result === "PERFECT_HAND") return `처음 두 장으로 목표 점수 ${targetScore}점을 달성했어요.`;
    if (hand.result === "PUSH") return hand.bust ? "양쪽이 버스트하여 베팅 칩을 돌려받아요." : "상대와 비겨 베팅 칩을 돌려받아요.";
    if (opponentHands.every(({ bust }) => bust)) return "상대방이 버스트했어요.";
    if (opponentHands.some(({ natural }) => natural)) return targetScore === BLACKJACK_TARGET ? "상대방이 블랙잭을 달성했어요." : "상대방이 처음 두 장으로 목표 점수를 달성했어요.";
    const opponent = opponentHands.length > 1 ? "상대방의 가장 강한 핸드" : "상대방";
    return `${opponent}보다 점수가 ${hand.result === "WIN" ? "높아요" : "낮아요"}.`;
};
const cardPositions = (frame) => Object.values(frame.hands).map((hands) => hands.map(({ cards }) => cards.map(({ id }) => id)));

const abilityDraws = ["ability-redraw", "ability-choice", "ability-specialChoice", "ability-copy", "ability-forcedDraw", "ability-reroll", "ability-fusion"];
const DealtCard = ({ card, move, targeting, ids, selected, preview, scheduled, onTarget, animal, expression, instant }) => {
    let movement = move?.cardId === card.id ? move.kind : undefined;
    if (move?.changedIds?.includes(card.id)) {
        if (abilityDraws.includes(move.kind)) movement = "ability-draw";
        if (["ability-reverse", "ability-nullify", "ability-shield"].includes(move.kind)) movement = move.kind;
    }
    if (move?.leavingIds?.includes(card.id)) movement = move.kind === "fusion-removing" && move.leavingIds.at(-1) === card.id ? "fusion-removing-last" : move.kind;
    const chosen = Array.isArray(selected) ? selected.includes(card.id) : selected === card.id;
    const target = targeting && ids.includes(card.id);
    const selection = targeting ? {
        as: "button", type: "button", disabled: !target, "aria-pressed": chosen,
        "aria-label": card.isHidden ? "비공개 카드 선택 불가" : `${cardLabel(card, " ")} 카드 선택`,
        onClick: () => onTarget(card.id)
    } : {};
    const candidate = preview?.includes(card.id) || (move?.kind === "erase-candidates" && move.targetIds?.includes(card.id));
    const randomTarget = move?.kind === "random-candidates" && move.targetIds?.includes(card.id);
    const resolved = (move?.kind === "random-selected" && move.selectedIds?.includes(card.id)) || movement === "erase-removing";
    const reservation = scheduled && `${ABILITY_CATALOG[scheduled.type].name} 예정 · 최종 정산에서 결정`;
    const animate = instant ? undefined : movement || resolved || move?.kind === "outcomes" || move?.changedIds?.includes(card.id)
        ? `${move.sequence}:${movement ?? move.kind}` : chosen ? "selected" : undefined;
    return <CardSlot {...selection} data-table-card={card.id} data-erase-target={candidate ? "true" : undefined}
        data-ability-candidate={randomTarget || undefined} data-ability-target={resolved || undefined} data-safe-target={scheduled?.type}
        $target={target}>
        <PlayingCard card={card} movement={movement} animal={animal} expression={expression} animate={animate} />
        {reservation && <TargetMark aria-label={reservation} title={reservation}><Crosshair size={12} aria-hidden="true" />예정</TargetMark>}
    </CardSlot>;
};

const PlayerHands = ({ player, opponent, frame, mine, instant, activeId, targetScore, hasNegativeCards, targeting, onTarget, goldReward, onHelp, insured, preview, pending, cardStyles }) => {
    const active = activeId === player.id;
    const hands = frame.hands[player.id] ?? [];
    const multipleHands = hands.length > 1;
    return <Seat $mine={mine} $active={active} $quiet={Boolean(activeId) && !active} aria-label={mine ? "내 자리" : "상대 자리"}>
        <SeatHead><h2>{player.name}{mine && <small>나</small>}</h2>{active && <Turn>TURN{frame.stage === "player" ? "" : " · 베팅"}</Turn>}</SeatHead>
        <SeatMeta><Coins size={15} aria-hidden="true" /><ChipAmount value={frame.balances[player.id]} instant={instant} />
            <GoldAmount value={frame.gold[player.id]} onHelp={() => onHelp({ rule: "gold" })} /><span>{player.connected ? "접속 중" : "미접속"}</span></SeatMeta>
        {goldReward?.playerId === player.id && frame.showPayout && (!frame.hold || frame.move?.kind === "balances") &&
            <><GoldAward amount={goldReward.amount} animate={!instant && frame.move?.kind === "balances"} />
                {goldReward.amount >= 3 && <Muted as="small">기본 1골드{goldReward.amount === 6 && " · 황금의 축복 ×2"} · 황금의 가호 ×3</Muted>}</>}
        {hands.length ? <Hands $multiple={multipleHands}>{hands.map((hand, index) => {
            const isActive = frame.stage === "player" && active && (frame.turn?.index ?? 0) === index && !hand.done;
            const label = multipleHands ? `핸드 ${index + 1}` : "핸드";
            const hiddenScore = !mine && frame.stage !== "result";
            const flag = frame.stage !== "reveal" && !hiddenScore ? scoreStatus(hand, targetScore) : null;
            const over = flag?.startsWith("OVER ");
            const score = frame.stage === "reveal" ? "최종 점수 확인 대기" : hiddenScore ? "점수 비공개" : hand.score == null ? "점수 확인 중" : `${hand.score}점`;
            return <Hand key={index} role="group" aria-label={label} aria-current={isActive ? "true" : undefined} $active={isActive}>
                {multipleHands && <strong>{label}{isActive && " · 진행 중"}</strong>}
                <HandCards>{hand.cards.map((card) => <DealtCard key={card.id} card={card} move={frame.move} targeting={!!targeting}
                    ids={targeting?.ids} selected={targeting?.selected} preview={preview}
                    animal={cardStyles?.[cardStyleSlot(card)]} expression={cardExpression(card, hand, { mine, stage: frame.stage, targetScore })} instant={instant}
                    scheduled={pending?.find(({ cardId }) => cardId === card.id)} onTarget={(cardId) => onTarget(mine, cardId)} />)}</HandCards>
                <HandScore $adjusting={mine && frame.move?.kind === "ability-precision"}><strong>{score}</strong>{flag && <ScoreFlag $flag={flag}>{flag}</ScoreFlag>}
                    {hand.result && <Result $result={hand.result} $animate={!instant && frame.move?.kind === "outcomes"}>{RESULTS[hand.result]}</Result>}</HandScore>
                {hand.precision && !hiddenScore && frame.stage !== "reveal" && <HelpButton label="보정 점수 도움말" description="카드 합계와 라운드 보정값을 확인합니다."
                    onClick={() => onHelp({ ability: "precision" })}>카드 점수 {hand.score - hand.precision}점 · 정밀 보정 {signedChips(hand.precision)}점</HelpButton>}
                {insured && frame.stage !== "result" && <HelpButton label="보험 활성화 도움말" description="점수 비교로 패배할 때 확정 베팅의 절반을 돌려받습니다."
                    onClick={() => onHelp({ ability: "insurance" })}>패배 보험 활성화</HelpButton>}
                {hand.cards.some(({ nullified }) => nullified) && <HelpButton label="무효화된 카드 도움말" description="무효화된 카드는 이번 라운드에 0점입니다."
                    onClick={() => onHelp({ ability: "nullify" })}>무효화 카드</HelpButton>}
                {over && hasNegativeCards && <Muted as="small">현재 {hand.score}점입니다. 마이너스 카드를 획득하면 목표 점수인 {targetScore}점 이하로 점수를 낮출 수 있습니다.</Muted>}
                <small><ChipAmount value={hand.bet} instant={instant} label="베팅" /> 베팅</small>
                {hand.result && <small>{resultExplanation(hand, frame.hands[opponent.id], targetScore)}</small>}
                {frame.showPayout && hand.settlement?.returnedPrincipal > 0 && <small>반환 원금 {formatChips(hand.settlement.returnedPrincipal)}칩</small>}
                {frame.showPayout && hand.settlement?.winningProfit > 0 && <small>승리 배당 {formatChips(hand.settlement.winningProfit)}칩
                    {hand.luckyBonus > 0 && ` · 그중 행운의 숫자 ${formatChips(hand.luckyBonus)}칩`}</small>}
                {frame.showPayout && !hand.settlement && Boolean(hand.luckyBonus) && <small>기본 수익 {signedChips(hand.paid - hand.bet - hand.luckyBonus)}칩 · 행운의 숫자 +{formatChips(hand.luckyBonus)}칩</small>}
                {frame.showPayout && hand.settlement?.fee > 0 && <small>정산 수수료 {signedChips(-hand.settlement.fee)}칩</small>}
                {frame.showPayout && Boolean(hand.insuranceRefund) && <small>확정 베팅 {formatChips(hand.bet)}칩 · 기본 손실 {signedChips(-hand.bet)}칩 · 보험 반환 +{formatChips(hand.insuranceRefund)}칩</small>}
                {frame.showPayout && <small>{hand.settlement ? `최종 지급액 ${formatChips(hand.paid)}칩` : `${formatChips(hand.paid)}칩 지급`}
                    {" · 순손익 "}{signedChips(hand.paid - hand.bet)}칩</small>}
                {["player", "wager"].includes(frame.stage) && hand.done && <small>
                    {frame.rulesVersion >= TURN_RULES_VERSION || (mine && hand.reason === "stand") ? "스탠드" : "행동 완료"}</small>}
            </Hand>;
        })}</Hands> : <SeatWaiting $dealing={frame.stage === "dealing"}>{frame.bets[player.id] !== undefined ? `${formatChips(frame.bets[player.id])}칩 베팅 완료` : "카드 배분 대기"}</SeatWaiting>}
    </Seat>;
};

const BetTotals = ({ frame, me, other, instant }) => {
    const matched = Math.min(frame.bets[me.id], frame.bets[other.id]);
    const wagers = [me, other].map(({ id }) => {
        const confirmed = frame.individualBets ? frame.hands[id].reduce((sum, hand) => sum + hand.bet, 0) : matched;
        return { id, confirmed, total: confirmed + frame.bets[id] - matched };
    });
    return <Totals aria-label="베팅 현황">
        {wagers.map(({ id, confirmed, total }, index) => <span key={id}><strong>{index === 0 ? "내 베팅" : "상대 베팅"}</strong> <ChipAmount value={total} instant={instant} label="전체 베팅" />
            <small>확정 {formatChips(confirmed)}칩</small></span>)}
        <span><strong>양쪽 합계</strong> <ChipAmount value={wagers[0].total + wagers[1].total} instant={instant} label="양쪽 베팅 합계" />
            <small>초기 각 {formatChips(frame.initialBet)}칩 · 확정 추가 각 {formatChips(matched - frame.initialBet)}칩</small>
            {frame.stage === "wager" && frame.offer && <small>확정 공통 각 {formatChips(matched)}칩 · 미수락 {formatChips(frame.offer.amount - matched)}칩</small>}
            {frame.individualBets && <small>개별 베팅은 핸드에 포함</small>}</span>
    </Totals>;
};

export const GameTable = memo(({ frame, me, other, instant, paused, guidance, starterId, settings, targetScore, goldReward, targeting, onTarget, onHelp, insurance, previewTargets, pending, cardStyles }) => {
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
            const movingId = node.dataset.tableCard;
            const dealt = movingId === frame.move?.cardId && ["CARD_DEALT", "CARD_DRAWN"].includes(frame.move.kind);
            const abilityDraw = frame.move?.changedIds?.includes(movingId) && abilityDraws.includes(frame.move.kind);
            if (!instant && (dealt || abilityDraw)) {
                const original = positions.current.get(frame.move.sourceId);
                const x = original ? origin.left + original.x : source.left + (source.width - width) / 2;
                const y = original ? origin.top + original.y : source.top + (source.height - height) / 2;
                node.style.setProperty("--deal-x", `${x - left}px`);
                node.style.setProperty("--deal-y", `${y - top}px`);
            }
            return [node.dataset.tableCard, { x: left - origin.left, y: top - origin.top }];
        }));
        const rearranged = ["ability-swap", "ability-donate", "ability-undo", "ability-erase", "ability-surgicalRemoval"].includes(frame.move?.kind);
        const movements = instant || !rearranged ? [] : nodes.flatMap((node) => {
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

    const activeId = paused ? null : frame.stage === "player" ? frame.turn?.id : frame.stage === "betting" || frame.stage === "wager"
        ? frame.offer?.responderId ?? starterId : null;
    const hasNegativeCards = deckComposition(settings).negative > 0;
    return <Table ref={table} aria-label="블랙잭 테이블">
        <PlayerHands player={other} opponent={me} frame={frame} instant={instant} activeId={activeId} targetScore={targetScore} hasNegativeCards={hasNegativeCards}
            targeting={targeting?.theirs} onTarget={onTarget} goldReward={goldReward} onHelp={onHelp}
            insured={insurance?.[other.id] === "insurance"} preview={previewTargets} pending={pending} cardStyles={cardStyles?.[other.id]} />
        <DeckArea aria-label="카드 덱">
            <DeckIcon ref={deck} aria-hidden="true"><Spade size={18} /></DeckIcon>
            <DeckDetails>
                <DeckMessage role="status" aria-atomic="true">{guidance}</DeckMessage>
                {(frame.stage === "betting" || frame.stage === "dealing") && starterId && <small>먼저 행동 · {starterId === me.id ? me.name : other.name}</small>}
            </DeckDetails>
        </DeckArea>
        <PlayerHands player={me} opponent={other} frame={frame} mine instant={instant} activeId={activeId} targetScore={targetScore} hasNegativeCards={hasNegativeCards}
            targeting={targeting?.mine} onTarget={onTarget} goldReward={goldReward} onHelp={onHelp}
            insured={insurance?.[me.id] === "insurance"} preview={previewTargets} pending={pending} cardStyles={cardStyles?.[me.id]} />
        {frame.initialBet != null && !["betting", "dealing"].includes(frame.stage) && <BetTotals frame={frame} me={me} other={other} instant={instant} />}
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
const Totals = styled.section`
    grid-column: 1 / -1; display: flex; flex-wrap: wrap; gap: 5px 16px;
    padding: 6px 8px; font-size: .8125rem; color: ${({ theme }) => theme.muted};
    strong { color: ${({ theme }) => theme.text}; } small { display: block; font-size: inherit; }
`;
const CardSlot = styled.span`
    position: relative; display: inline-flex; width: var(--card-width); flex: 0 0 auto;
    &:is(button) { padding: 0; border: 0; background: none; border-radius: 6px; }
    &:is(button):disabled { opacity: .5; }
    &[data-erase-target="true"] { border-radius: 6px; outline: 2px solid #ff8fba; }
    &[data-ability-candidate="true"], &[data-safe-target] { border-radius: 6px; outline: 2px dashed ${({ theme }) => theme.warning}; }
    &[data-ability-target="true"] { border-radius: 6px; outline: 3px solid ${({ theme }) => theme.primary}; }
    ${({ $target }) => $target && css`
        cursor: pointer; outline: 2px solid ${({ theme }) => theme.primary}; outline-offset: 1px;
        &[aria-pressed="true"] { outline: 3px solid ${({ theme }) => theme.warning}; }
    `}
`;
const TargetMark = styled.small`
    position: absolute; inset: auto 0 0; z-index: 1; display: flex; align-items: center; justify-content: center; gap: 1px;
    padding: 0 2px; border-radius: 0 0 5px 5px; background: #32271a; color: #f8d992; font-size: .64rem; font-weight: 700;
`;
const Seat = styled.section`${highlight} grid-area: ${({ $mine }) => $mine ? "mine" : "other"}; padding: 6px 8px;`;
const SeatHead = styled.div`
    display: flex; justify-content: space-between; align-items: center; gap: 4px; min-height: 27px;
    h2 { min-width: 0; font-size: .98rem; }
    small { color: ${({ theme }) => theme.muted}; margin-left: 6px; }
`;
const SeatMeta = styled.div`display: flex; align-items: center; gap: 6px; flex-wrap: wrap; font-size: .875rem; color: ${({ theme }) => theme.muted};`;
const SeatWaiting = styled(Muted)`display: grid; place-items: center; min-height: ${({ $dealing }) => $dealing ? "102px" : "34px"}; font-size: .875rem;`;
const Turn = styled.span`flex: 0 0 auto; font-size: .875rem; font-weight: 750; color: ${({ theme }) => theme.primary};`;
const Hands = styled.div`display: grid; grid-template-columns: repeat(${({ $multiple }) => $multiple ? 2 : 1}, minmax(0, 1fr)); gap: 5px; margin-top: 5px;`;
const HandCards = styled(Cards)`min-height: calc(var(--card-width) * 1.4); align-items: center;`;
const adjust = keyframes`from { color: #93baff; transform: scale(1.1); } to { color: inherit; transform: none; }`;
const HandScore = styled.div`
    display: flex; flex-wrap: wrap; gap: 6px; justify-content: center; align-items: baseline; font-variant-numeric: tabular-nums;
    ${({ $adjusting }) => $adjusting && css`> strong:first-child { animation: ${adjust} ${motion.card}ms ${motion.ease}; }`}
`;
const ScoreFlag = styled.strong`
    color: ${({ $flag, theme }) => $flag === "BUST" ? theme.danger : $flag.startsWith("OVER ") ? theme.warning : theme.primary};
    font-size: .76rem;
`;
const Hand = styled.div`
    display: grid; justify-items: center; align-content: start; gap: 2px; text-align: center; padding: 4px; min-width: 0;
    border-radius: 6px; border: 1px solid ${({ theme, $active }) => $active ? theme.primary : "#355148"};
    transition: border-color ${motion.ui}ms ${motion.ease}; --card-width: clamp(34px, 9vw, 52px);
    small { overflow-wrap: anywhere; }
`;
const flash = keyframes`from { opacity: 0; transform: translateY(3px); } to { opacity: 1; transform: none; }`;
const Result = styled.strong`
    color: ${({ $result, theme }) => $result === "PUSH" ? theme.warning : ["WIN", "BLACKJACK", "PERFECT_HAND", "FOLD_WIN"].includes($result) ? theme.primary : theme.danger};
    ${({ $animate }) => $animate && css`animation: ${flash} ${motion.result}ms ${motion.ease} both;`}
`;
