import { useEffect, useMemo, useRef, useState } from "react";
import { CircleHelp, LogOut, Settings2, Square } from "lucide-react";
import { Link } from "react-router-dom";
import styled, { keyframes } from "styled-components";

import { AbilitySpotlight, spotlightDuration } from "@/components/game/AbilitySpotlight";
import { ConfirmModal } from "@/components/ConfirmModal";
import { Betting, Wagering } from "@/components/game/Betting";
import { GameAbilities } from "@/components/game/GameAbilities";
import { GameActions } from "@/components/game/GameActions";
import { GameHelp } from "@/components/game/GameHelp";
import { GameLog } from "@/components/game/GameLog";
import { GameProgress } from "@/components/game/GameProgress";
import { GameTable } from "@/components/game/GameTable";
import { HelpButton } from "@/components/game/HelpButton";
import { whyActionIsDisabled } from "@/components/game/actionDetails";
import { ABILITY_CATALOG, ABILITY_LABELS, PASS_LIMIT, SPECIAL_ABILITY, TURN_RULES_VERSION } from "../../shared/abilities.js";
import { cardLabel } from "../../shared/scoring.js";
import { ABILITY_REROLL_COST, CHIP_RESCUE_MIN, CHIP_SINK_RULES_VERSION } from "../../shared/economy.js";
import { APP_NAME, CARD_ACTIONS, formatChips } from "@/constants/app";
import { useRoom } from "@/contexts/RoomContext";
import { actionFeedback, guidanceFor, roundLog, safeEffectText, turnStatusFor } from "@/game/roundMessages";
import { eventsFor } from "@/game/roundPresentation";
import { useLiveCues } from "@/hooks/useLiveCues";
import { useRoundPresentation } from "@/hooks/useRoundPresentation";
import { breakpoint, Button, motion, Muted, Panel, Row, Stack } from "@/styles/theme";

const isAbilityUsed = (event) => event.type === "ABILITY_USED" && Object.hasOwn(ABILITY_CATALOG, event.ability);

export const GamePage = () => {
    const { room, status, busy, command } = useRoom();
    const { game } = room;
    const { round } = game;
    const { targetScore } = round;
    const me = room.players.find((player) => player.id === room.id);
    const other = room.players.find((player) => player.id !== room.id);
    const { frame, isPlaying, skipMotion } = useRoundPresentation(room, status);
    const events = eventsFor(round);
    const [help, setHelp] = useState(null);
    const [confirmation, setConfirmation] = useState(null);
    const [leaving, setLeaving] = useState(false);
    const [confirmError, setConfirmError] = useState("");
    const [rerolledGame, setRerolledGame] = useState(null);
    const [selection, setSelection] = useState(null);
    const dialog = useRef(null);
    const leave = useRef(null);
    const menuHelp = useRef(null);
    const { cue, dismiss } = useLiveCues({ key: round.id, events, sequence: events.at(-1)?.sequence ?? 0, observedAt: room.observedAt,
        enabled: status === "online" && !game.paused && round.phase === "PLAYER_TURN" && !help && !confirmation && !leaving,
        select: isAbilityUsed, duration: spotlightDuration });
    const canContinue = game.canContinue;
    const disabled = busy || status !== "online" || game.paused || isPlaying;
    const { abilities, abilityReroll } = game;
    const selected = selection?.roundId === round.id ? selection : null;
    const item = selected && [...(abilities?.items ?? []), ...(abilities?.special.items ?? [])].find((entry) => entry.id === selected.abilityId);
    const selecting = Boolean(item);
    const targeting = item && !item.reason && !disabled ? {
        ...(item.cardIds && { mine: { ids: item.cardIds, selected: selected.cardIds ?? selected.cardId } }),
        ...(item.otherCardIds && { theirs: { ids: item.otherCardIds, selected: selected.otherCardId } })
    } : null;
    const targetCards = item ? {
        mine: frame.hands[me.id]?.flatMap(({ cards }) => cards).find(({ id }) => id === selected.cardId),
        pair: selected.cardIds,
        theirs: frame.hands[other.id]?.flatMap(({ cards }) => cards).find(({ id }) => id === selected.otherCardId)
    } : {};
    const isSettled = frame.stage === "result" && !frame.hold;
    const pending = isSettled ? [] : abilities?.pending ?? round.safeEffects ?? [];
    const needsChips = room.players.some(({ chips }) => chips < game.settings.min);
    const lowerMinimum = needsChips && room.players.every(({ chips }) => chips >= CHIP_RESCUE_MIN);
    const usedAbilities = [...Object.entries(abilities?.used ?? {}), ...Object.entries(abilities?.special.used ?? {})];
    const shownEvents = eventsFor(round).filter((event) => event.sequence <= frame.sequence && (!frame.hold || event.sequence !== frame.hold.event.sequence
        || !["CARD_DRAWN", "CARD_REVEALED", "ROUND_SETTLED"].includes(event.type)));
    const guidance = !canContinue && !needsChips && status === "online" && !game.paused && (isSettled || frame.stage === "betting")
        ? "현재 잔액에서 배당을 정산할 수 있는 베팅 금액이 없어요." : guidanceFor(frame, game, me, other, status, needsChips);
    const lastAction = shownEvents.findLast((event) => event.playerId && (event.type.startsWith("HAND_") ||
        ["CARD_DRAWN", "TURN_PASSED", "HIT_GUARDED", "DECK_REORDERED", "WAGER_CALLED", "ABILITY_USED", "CHOICE_SELECTED"].includes(event.type)));
    const feedback = frame.stage === "player" ? actionFeedback(lastAction, me, other, targetScore) : "";
    const activeHand = round.turn?.id === me.id ? round.hands[me.id][round.turn.index ?? 0] : null;
    const disabledReason = game.paused ? "게임이 일시 정지되었어요." : status !== "online" ? "서버 연결을 확인하고 있어요."
        : busy ? "이전 요청을 처리하고 있어요." : isPlaying ? "카드 배분 또는 진행 전환을 표시하고 있어요."
        : abilities?.choice ? "선택 능력의 카드 선택을 먼저 완료해 주세요."
        : selecting ? "선택한 능력을 사용하거나 카드 선택을 취소해 주세요."
        : frame.stage === "wager" ? "베팅 협의가 끝나면 카드 조작을 재개할 수 있어요."
        : frame.stage !== "player" ? "현재 단계에서는 플레이어가 행동할 수 없어요."
        : round.turn?.id !== me.id ? "현재 상대방의 차례입니다." : "";
    const availableActions = disabledReason ? [] : game.actions;
    const withPass = round.rulesVersion >= TURN_RULES_VERSION;
    const passReason = round.hands[other.id]?.[0]?.done ? "상대가 스탠드하여 턴을 넘길 수 없어요."
        : round.passStreak >= PASS_LIMIT ? "연속 패스 2회에 도달했어요. 카드를 획득하거나 능력 효과를 적용하면 다시 넘길 수 있어요." : "";
    const helpReason = CARD_ACTIONS.includes(help?.action) && !availableActions.includes(help.action)
        ? whyActionIsDisabled({ action: help.action, disabledReason, hand: activeHand, deckRemaining: round.deckRemaining, event: round.event, passReason }) : help?.reason;
    const helpDetail = useMemo(() => help?.action ? { action: help.action, reason: helpReason } : help, [help, helpReason]);
    const canEnd = status === "online" && me.connected;
    const folding = confirmation?.action === "fold";
    const rerolling = confirmation?.action === "abilityReroll";
    const afterReroll = me.chips - ABILITY_REROLL_COST;
    const blocked = folding ? (game.paused || status !== "online" || !game.actions.includes("fold") ? "현재 차례와 연결 상태를 확인해 주세요." : "")
        : rerolling ? abilityReroll?.reason || (status !== "online" ? "서버 연결을 확인하고 있어요." : "")
        : canEnd ? "" : "서버에 다시 연결한 뒤 게임을 종료할 수 있습니다.";

    useEffect(() => {
        document.title = `라운드 ${round.number} · ${APP_NAME}`;
        return () => { document.title = APP_NAME; };
    }, [round.number]);

    const handleHelp = (event, detail) => {
        event.currentTarget.focus();
        setHelp(detail);
    };

    const handleOpenConfirmation = (event, action) => {
        event.currentTarget.focus();
        setConfirmation({ action, gameId: game.id, roundId: round.id, version: room.version });
        setConfirmError("");
    };

    const handleConfirm = async () => {
        setConfirmError("");
        const path = folding ? "game/action" : rerolling ? "game/ability/reroll" : "game/end";
        const values = folding ? { action: "fold" } : { gameId: confirmation.gameId };
        const success = await command(path, values, "POST", { expected: rerolling ? undefined : confirmation, onError: setConfirmError });
        if (success) {
            if (rerolling) setRerolledGame(confirmation.gameId);
            setConfirmation(null);
        }
        return success;
    };

    const handleAction = (action, amount) => command("game/action", { action, amount });
    const handleSelectAbility = (abilityId) => setSelection({ roundId: round.id, abilityId });
    const handleTarget = (mine, cardId) => setSelection((previous) => {
        if (mine && item?.type === "fusion") {
            const ids = previous.cardIds ?? [];
            return { ...previous, cardIds: ids.includes(cardId) ? ids.filter((id) => id !== cardId) : [...ids.slice(-1), cardId] };
        }
        const field = mine ? "cardId" : "otherCardId";
        return { ...previous, [field]: previous[field] === cardId ? undefined : cardId };
    });
    const handleUseAbility = async ({ abilityId, cardId, cardIds, otherCardId, adjustment }, ability) => {
        const key = ability.category === SPECIAL_ABILITY ? { specialId: ability.id } : { abilityId };
        if (await command("game/ability/use", { gameId: game.id, ...key, cardId, cardIds, otherCardId, adjustment })) setSelection(null);
    };
    const handleChoose = (selection, onError) => command("game/ability/choose", {
        gameId: game.id, ...(Array.isArray(selection) ? { cardIds: selection } : { cardId: selection })
    }, "POST", { onError });
    const handleCueDetails = () => {
        dismiss();
        setHelp({ ability: cue.ability, guide: true });
    };

    return <GameLayout>
        {cue && <AbilitySpotlight key={cue.sequence} event={cue} name={cue.playerId === me.id ? me.name : other.name} mine={cue.playerId === me.id}
            rulesVersion={round.rulesVersion} onDismiss={dismiss} onDetails={handleCueDetails} />}
        <Top>
            <h1>라운드 {round.number}</h1>
            <Menu>
                <MenuButton ref={menuHelp} aria-label="게임 도움말" aria-haspopup="dialog" onClick={(event) => handleHelp(event, "all")}><CircleHelp size={18} aria-hidden="true" /><span>도움말</span></MenuButton>
                <MenuButton aria-label="현재 게임 설정" aria-haspopup="dialog" onClick={(event) => handleHelp(event, "settings")}><Settings2 size={18} aria-hidden="true" /><span>설정</span></MenuButton>
                <MenuButton ref={leave} aria-label="게임 나가기" aria-haspopup="dialog" disabled={busy} onClick={() => { setLeaving(true); dialog.current.showModal(); }}><LogOut size={18} aria-hidden="true" /><span>나가기</span></MenuButton>
            </Menu>
        </Top>
        <GameHelp settings={game.settings} round={round} detail={helpDetail} onClose={() => setHelp(null)} fallbackFocus={menuHelp} />
        <Dialog ref={dialog} onClose={() => { setLeaving(false); leave.current?.focus(); }} aria-labelledby="leave-title"><Stack>
            <h2 id="leave-title">테이블에서 나갈까요?</h2><Muted>{round.phase === "ROUND_RESULT" ? "정산된 결과는 전적에서 볼 수 있어요." : "진행 중인 라운드는 일시 정지돼요. 재접속 유예 시간은 10분이에요."}</Muted>
            <Row><Button autoFocus onClick={() => dialog.current.close()}>계속 플레이</Button><Button $primary disabled={busy} onClick={async () => { if (await command("game/leave")) dialog.current?.close(); }}>나가기</Button></Row>
        </Stack></Dialog>
        {confirmation?.gameId === game.id && confirmation.roundId === round.id && <ConfirmModal
            title={folding ? "이번 라운드를 포기하시겠어요?" : rerolling ? "랜덤 능력을 모두 다시 추첨할까요?" : "게임을 종료하시겠어요?"}
            confirmationLabel={folding ? "폴드" : rerolling ? "전체 재추첨 확정" : "게임 종료"}
            danger={!rerolling} busy={busy} blocked={blocked} error={confirmError} onConfirm={handleConfirm} onDismiss={() => setConfirmation(null)}>
            {rerolling ? <>
                <p>현재 랜덤 능력을 모두 교체하고 같은 수량을 새로 받습니다. 기존과 같은 능력이 다시 나올 수 있습니다.</p>
                <p>확정한 재추첨은 취소할 수 없으며 사용한 {ABILITY_REROLL_COST}칩은 영구 소멸합니다.</p>
                <RerollQuote>
                    <dt>현재 보유 칩</dt><dd>{formatChips(me.chips)}칩</dd>
                    <dt>재추첨 비용</dt><dd>{ABILITY_REROLL_COST}칩</dd>
                    <dt>재추첨 후 예상 잔액</dt><dd>{afterReroll >= 0 ? `${formatChips(afterReroll)}칩` : "잔액 부족"}</dd>
                    <dt>남은 이용 횟수</dt><dd>{abilityReroll?.remaining ?? 0}/1</dd>
                </RerollQuote>
                {afterReroll >= 0 && afterReroll < game.settings.min && <Muted>재추첨 후 보유 칩이 방의 최소 베팅 금액인 {formatChips(game.settings.min)}칩보다 적습니다.</Muted>}
            </> : <p>{folding ? "폴드하면 현재 라운드에서 패배하고 확정된 베팅 칩을 잃게 됩니다."
                : "현재 게임이 즉시 종료되며, 다시 이어서 진행할 수 없습니다. 진행 중인 라운드의 베팅 칩은 반환되고, 이전에 완료된 게임 기록은 유지됩니다."}</p>}
        </ConfirmModal>}
        <GameProgress stage={frame.stage} turn={turnStatusFor(frame, game, me.id, status)} round={round} observedAt={room.observedAt}
            blessing={abilities?.goldenBlessing} players={room.players} onHelp={setHelp} />
        {game.paused && <PausedTime>재접속 기한 {new Date(game.reconnectUntil).toLocaleTimeString("ko-KR", { hour: "2-digit", minute: "2-digit", second: "2-digit" })}</PausedTime>}
        <GameTable key={`table:${round.id}`} frame={frame} me={me} other={other} instant={skipMotion} paused={game.paused || status !== "online"} guidance={guidance}
            starterId={round.starterId} settings={game.settings} targetScore={targetScore} goldReward={round.goldReward}
            targeting={targeting} onTarget={handleTarget} onHelp={setHelp} insurance={abilities?.special.used} previewTargets={item?.targetIds} pending={pending} cardStyles={round.cardStyles} />
        {pending.length > 0 && <PendingEffects role="status">{pending.map(({ type, playerId }) => `${playerId === me.id ? me.name : other.name} · ${ABILITY_CATALOG[type].name} 예정`).join(" / ")} · 최종 정산에서 결정</PendingEffects>}
        {frame.stage === "betting" && <Betting key={`bet:${round.id}`} settings={game.settings} me={me} other={other} starterId={round.starterId}
            offer={frame.offer} limits={game.betting} actions={game.actions} disabled={disabled} command={command} withSettlementFee={round.rulesVersion >= CHIP_SINK_RULES_VERSION} />}
        {frame.stage === "betting" && needsChips && <Row><Button as={Link} to="/shop/chips">칩 충전</Button>
            {lowerMinimum && <Muted as="small">대기실에서 최소 베팅 금액을 낮춘 뒤 다시 시작할 수 있어요.</Muted>}</Row>}
        {["player", "wager", "reveal"].includes(frame.stage) && <Controls>
            {feedback && <ControlMessage aria-live="polite">{feedback}</ControlMessage>}
            {frame.stage !== "wager" && <GameActions actions={availableActions} pass={withPass} onAction={handleAction} onHelp={setHelp} />}
            {withPass && !disabledReason && passReason && <Muted as="small">{passReason}</Muted>}
            {round.failSafe && frame.stage === "player" && <Muted as="small">안전장치 대기 · 다음 일반 히트에 적용</Muted>}
            {frame.stage !== "reveal" && <Wagering key={`${round.id}:${frame.stage}:${frame.offer?.amount}`} frame={frame} me={me} other={other} limits={game.betting}
                actions={game.actions} disabled={disabled || selecting} onAction={handleAction} onFold={(event) => handleOpenConfirmation(event, "fold")} onHelp={setHelp} />}
        </Controls>}
        {abilities && frame.stage !== "result" && <GameAbilities key={round.id} view={abilities} me={me} other={other} selected={selected} item={item}
            targetCards={targetCards} hand={activeHand} round={round} settings={game.settings} disabled={disabled} busy={busy} instant={skipMotion}
            choiceObscured={Boolean(cue || help || confirmation || leaving)}
            reroll={round.number === 1 || abilityReroll?.remaining === 0 ? abilityReroll : null} rerolled={round.number === 1 && round.phase === "BETTING" && rerolledGame === game.id}
            onReroll={(event) => handleOpenConfirmation(event, "abilityReroll")}
            onSelect={handleSelectAbility} onAdjust={(adjustment) => setSelection((previous) => ({ ...previous, adjustment }))}
            onCancel={() => setSelection(null)} onUse={handleUseAbility} onChoose={handleChoose} onHelp={setHelp} />}
        {isSettled && <Controls><Stack>
            {usedAbilities.length > 0 && <Muted as="small">
                {usedAbilities.map(([id, type]) => {
                    const { name, category } = ABILITY_CATALOG[type];
                    return `${id === me.id ? me.name : other.name} · ${ABILITY_LABELS[category]} ${name}`;
                }).join(" / ")}
            </Muted>}
            {round.erased && <Muted as="small">소거 {Object.values(round.erased).map((card) => cardLabel(card)).join(" · ")}</Muted>}
            {round.nullified && !round.safeEffects && <Muted as="small">무효화 {Object.values(round.nullified).map(({ rank, suit }) => rank + suit).join(" · ")}</Muted>}
            {round.safeEffects?.length > 0 && <SafeResults role="status" aria-label="안전 발동 결과">
                {round.safeEffects.map((effect) => <p key={effect.playerId}>{effect.playerId === me.id ? me.name : other.name} · {safeEffectText(effect)}</p>)}
            </SafeResults>}
            {lowerMinimum && <Muted as="small">대기실에서 최소 베팅 금액을 낮춰 주세요.</Muted>}
            <Row><Button $primary disabled={disabled || !canContinue || round.agreed[me.id]} onClick={() => command("game/next")}>{round.agreed[me.id] ? "상대 동의 대기" : "다음 라운드"}</Button>
                {me.chips < game.settings.min && <Button as={Link} to="/shop/chips">칩 충전</Button>}
                <Button disabled={busy || status !== "online"} onClick={() => command("game/lobby")}>대기실로 돌아가기</Button>
                <HelpButton label="특별 배당과 보상 도움말" description="특별 배당과 행운의 숫자 추가 보상을 확인합니다." onClick={() => setHelp({ rule: "payout" })} /></Row>
        </Stack></Controls>}
        <GameLog key={`log:${round.id}`} entries={roundLog(shownEvents, me, other, targetScore, Object.values(round.hands).some((hands) => hands.length > 1))} />
        <Row><Button $danger aria-haspopup="dialog" disabled={busy || !canEnd} onClick={(event) => handleOpenConfirmation(event, "end")}><Square size={16} aria-hidden="true" />게임 종료</Button></Row>
    </GameLayout>;
};

const RerollQuote = styled.dl`
    display: grid; grid-template-columns: 1fr auto; gap: 5px 12px; margin: 4px 0;
    dd { margin: 0; text-align: right; font-variant-numeric: tabular-nums; font-weight: 700; }
`;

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
const PendingEffects = styled(Muted)`padding-inline: 6px; color: ${({ theme }) => theme.warning}; font-size: .8125rem;`;
const SafeResults = styled.div`
    display: grid; gap: 3px; padding: 6px 9px; border-left: 2px solid ${({ theme }) => theme.primary};
    font-size: .875rem; animation: ${enter} ${motion.ui}ms ${motion.ease} both;
`;
