import { useCallback, useEffect, useRef, useState } from "react";
import styled from "styled-components";

import { abilityDefinition, PRECISION_VALUES, SPECIAL_ABILITY } from "../../shared/abilities.js";
import { cardStyleSlot } from "../../shared/cosmetics.js";
import { cardLabel } from "../../shared/scoring.js";
import { eventTitle } from "../../shared/strategy.js";
import { api, errorText, newRequestId } from "@/apis/client";
import { AbilityCard } from "@/components/abilities/AbilityCard";
import { InfoDialog } from "@/components/InfoDialog";
import { AbilitySpotlight, spotlightDuration } from "@/components/game/AbilitySpotlight";
import { ChainSwapResult, chainSwapDirection } from "@/components/game/ChainSwapResult";
import { Cards, PlayingCard } from "@/components/game/PlayingCard";
import { RoundGoldBonus } from "@/components/game/RoundGoldBonus";
import { Button, Input, Muted, Notice, Panel, Row, Select, Stack } from "@/styles/theme";

const buttonLabels = { propose: "베팅 제안", accept: "수락", cancel: "제안 취소", hit: "히트", pass: "패스", stand: "스탠드", fold: "폴드",
    bet: "추가 베팅", call: "콜", raise: "레이즈" };
const resultNames = { WIN: "승리", BLACKJACK: "블랙잭", PERFECT_HAND: "퍼펙트 핸드", PUSH: "무승부", LOSE: "패배", BUST: "버스트",
    FOLD_WIN: "폴드 승리", FOLD_LOSS: "폴드" };
const endNames = { BANKRUPTCY: "파산 모드 종료", ROUND_LIMIT: "지정 라운드 완료", NOT_ENOUGH_PLAYERS: "참가 인원 부족",
    HOST_ENDED: "방장이 게임을 종료했습니다", INITIAL_TIMEOUT: "초기 베팅 응답 시간 초과" };
const cardMove = { CARD_DRAWN: "CARD_DRAWN", CARD_DEALT: "CARD_DEALT", CARD_REVEALED: "flip-in" };
const pendingKey = (game, user) => `blackjack:pending-game-action:${game}:${user}`;
const restoreAction = (game, user) => {
    try { return JSON.parse(sessionStorage.getItem(pendingKey(game, user))); }
    catch { return null; }
};
const saveAction = (game, user, action) => {
    try {
        if (action) sessionStorage.setItem(pendingKey(game, user), JSON.stringify(action));
        else sessionStorage.removeItem(pendingKey(game, user));
    } catch { return; }
};

const RoundClock = ({ deadline, observedAt }) => {
    const [seconds, setSeconds] = useState(() => Math.max(0, Math.ceil((deadline - observedAt) / 1000)));
    useEffect(() => {
        if (deadline == null) return;
        const start = performance.now();
        const tick = () => setSeconds(Math.max(0, Math.ceil((deadline - observedAt - performance.now() + start) / 1000)));
        tick();
        const timer = setInterval(tick, 1000);
        return () => clearInterval(timer);
    }, [deadline, observedAt]);
    return deadline == null ? null : <Muted as="span" role="timer">남은 시간 {seconds}초</Muted>;
};

const AbilityControls = ({ state, me, busy, onAction }) => {
    const [pick, setPick] = useState(null);
    const [target, setTarget] = useState("");
    const [secondTarget, setSecondTarget] = useState("");
    const [selected, setSelected] = useState([]);
    const [adjustment, setAdjustment] = useState(PRECISION_VALUES[0]);
    const [choicePicks, setChoicePicks] = useState([]);
    const { abilities, round } = state;
    if (!abilities || state.ended || round.result) return null;
    const choice = abilities.choice;
    const candidates = choice?.options;
    const reordered = choice?.ability === "reorder";
    const items = [...abilities.items, ...abilities.special.items];
    const picked = items.find(({ id }) => id === pick);
    const targets = picked?.targets?.filter((item) => !item.reason) ?? [];
    const targetId = targets.length === 1 ? targets[0].id : target;
    const activeTarget = targets.find(({ id }) => id === targetId);
    const definition = picked ? abilityDefinition(picked.type, round.rulesVersion) : null;
    const ordered = definition?.opponentCount > 1;
    const names = Object.fromEntries(state.participants.map(({ id, name }) => [id, name]));
    const canUse = ordered ? activeTarget && secondTarget !== targetId && targets.some(({ id }) => id === secondTarget) :
        !targets.length || activeTarget;
    const source = activeTarget?.otherCardIds ? round.players.find(({ id }) => id === targetId)?.cards :
        picked?.cardIds ? round.players.find(({ id }) => id === me)?.cards : [];
    const available = activeTarget?.otherCardIds ?? picked?.cardIds ?? [];
    const needed = definition?.selection === "pair" ? 2 : available.length ? 1 : 0;

    const handlePick = (id) => {
        setPick(id);
        setTarget("");
        setSecondTarget("");
        setSelected([]);
    };
    const handleUse = async () => {
        const credential = definition.category === SPECIAL_ABILITY ? { specialId: picked.type } : { abilityId: picked.id };
        const input = { ...credential, ...(ordered ? { targetPlayerIds: [targetId, secondTarget] } : targetId && { targetId }),
            ...(definition.selection === "number" && { adjustment }) };
        if (needed === 2) input.cardIds = selected;
        if (needed === 1) input[activeTarget?.otherCardIds ? "otherCardId" : "cardId"] = selected[0];
        if (await onAction("ability", input)) handlePick(null);
    };
    const handleChoice = async () => {
        if (await onAction("choose", reordered ? { cardIds: choicePicks } : { cardId: choicePicks[0] })) setChoicePicks([]);
    };

    if (choice) return <Panel><Stack>
        <h3>{candidates ? reordered ? "덱 순서를 정하세요" : "가져갈 카드 한 장을 고르세요" : "상대의 능력 선택 대기 중"}</h3>
        {candidates && <>
            <Row>{candidates.map((card) => <CardOption key={card.id} type="button" aria-label={`${cardLabel(card, " ")}${card.previewScore === undefined ? "" : ` · 예상 ${card.previewScore}점`}`}
                aria-pressed={choicePicks.includes(card.id)} onClick={() => setChoicePicks((current) => reordered ?
                    current.includes(card.id) ? current.filter((id) => id !== card.id) : [...current, card.id] : [card.id])}>
                <PlayingCard card={card} animal={round.players.find(({ id }) => id === me)?.style?.[cardStyleSlot(card)]} />
                {reordered && choicePicks.includes(card.id) && <small>{choicePicks.indexOf(card.id) + 1}번째</small>}
                {card.previewScore !== undefined && <small>예상 {card.previewScore}점</small>}
            </CardOption>)}</Row>
            <Button $primary disabled={busy || choicePicks.length !== (reordered ? 3 : 1)} onClick={handleChoice}>{reordered ? "순서 확정" : "선택한 카드 받기"}</Button>
        </>}
    </Stack></Panel>;

    return <Panel><Stack>
        <h3>능력 카드</h3>
        {state.reroll?.remaining === 1 && !state.reroll.reason && <Button disabled={busy} onClick={() => onAction("reroll")}>랜덤 능력 전체 재추첨 · 50칩</Button>}
        {items.length ? <AbilityList>{items.map((item) => <AbilityCard key={item.id} type={item.type} count={item.count}
            rulesVersion={round.rulesVersion} reason={item.reason} pending={busy} selected={pick === item.id} onSelect={() => handlePick(item.id)} />)}</AbilityList> :
            <Muted>사용할 수 있는 능력 카드가 없습니다.</Muted>}
        {picked && !picked.reason && <>
            {ordered ? <Stack>
                <label>첫 번째 상대<Select value={activeTarget ? targetId : ""} onChange={(event) => {
                    setTarget(event.target.value);
                    if (event.target.value === secondTarget) setSecondTarget("");
                }}>
                    <option value="">상대 선택</option>
                    {targets.map(({ id }) => <option key={id} value={id}>{names[id]}</option>)}
                </Select></label>
                <label>두 번째 상대<Select value={targets.some(({ id }) => id === secondTarget) && secondTarget !== targetId ? secondTarget : ""}
                    disabled={!activeTarget} onChange={(event) => setSecondTarget(event.target.value)}>
                    <option value="">상대 선택</option>
                    {targets.filter(({ id }) => id !== targetId).map(({ id }) => <option key={id} value={id}>{names[id]}</option>)}
                </Select></label>
                <Muted>교환 방향 · {canUse ? chainSwapDirection({ playerId: me, targetPlayerIds: [targetId, secondTarget] }, names) : "나 → 첫 번째 상대 → 두 번째 상대 → 나"}</Muted>
            </Stack> : targets.length > 1 && <label>대상 플레이어<Select value={targetId} onChange={(event) => { setTarget(event.target.value); setSelected([]); }}>
                <option value="">상대 선택</option>
                {targets.map(({ id }) => <option key={id} value={id}>{names[id]}</option>)}
            </Select></label>}
            {available.length > 0 && <Row role="group" aria-label="능력 대상 카드">
                {source?.filter(({ id }) => available.includes(id)).map((card) => <CardOption key={card.id} type="button"
                    aria-label={cardLabel(card, " ")} aria-pressed={selected.includes(card.id)} onClick={() => setSelected((before) =>
                        before.includes(card.id) ? before.filter((id) => id !== card.id) : needed === 1 ? [card.id] : [...before.slice(-1), card.id])}>
                    <PlayingCard card={card} animal={round.players.find(({ id }) => id === (activeTarget ? targetId : me))?.style?.[cardStyleSlot(card)]} />
                </CardOption>)}</Row>}
            {definition.selection === "number" && <label>점수 보정<Select value={adjustment} onChange={(event) => setAdjustment(Number(event.target.value))}>
                {PRECISION_VALUES.map((value) => <option key={value}>{value}</option>)}</Select></label>}
            <Row><Button $primary disabled={busy || !canUse || selected.length !== needed} onClick={handleUse}>능력 사용</Button>
                <Button onClick={() => handlePick(null)}>선택 취소</Button></Row>
        </>}
    </Stack></Panel>;
};

export const MemberGame = ({ room, onExit, onWallet }) => {
    const [state, setState] = useState(null);
    const [error, setError] = useState("");
    const [busy, setBusy] = useState(false);
    const [bet, setBet] = useState(0);
    const [cue, setCue] = useState(null);
    const [detail, setDetail] = useState(null);
    const latest = useRef(null);
    const id = room.gameId ?? room.lastGameId;
    const me = room.memberId;
    const [pending, setPending] = useState(() => restoreAction(id, me));

    const receive = useCallback((next) => {
        const previous = latest.current;
        if (previous?.id === next.id && previous.version > next.version) return;
        const events = next.round.events;
        if (previous?.round.id === next.round.id && next.version > previous.version) {
            const prior = previous.round.events.at(-1)?.sequence ?? 0;
            const ability = events.findLast((event) => event.type === "ABILITY_USED" && event.sequence > prior);
            if (ability) setCue((open) => open ?? ability);
        }
        latest.current = next;
        setState(next);
        if (next.wallet) onWallet(next.wallet);
    }, [onWallet]);

    useEffect(() => {
        const controller = new AbortController();
        let running = false;
        const read = async () => {
            if (document.hidden || running) return;
            running = true;
            try {
                const data = await api(`games/current?roomId=${room.id}&gameId=${id}`, { signal: controller.signal });
                if (!controller.signal.aborted) receive(data);
            } catch (failure) {
                if (!controller.signal.aborted) setError(errorText(failure));
            } finally {
                running = false;
            }
        };
        read();
        const ticker = setInterval(read, 1500);
        document.addEventListener("visibilitychange", read);
        return () => {
            controller.abort();
            clearInterval(ticker);
            document.removeEventListener("visibilitychange", read);
        };
    }, [id, room.id, receive]);

    useEffect(() => {
        if (!cue) return;
        const timer = setTimeout(() => setCue(null), spotlightDuration(cue));
        return () => clearTimeout(timer);
    }, [cue]);

    const handleAction = async (action, fields = {}) => {
        setBusy(true);
        setError("");
        const current = latest.current;
        const body = pending ?? { action, actionId: newRequestId(), roomId: room.id, gameId: current.id,
            roundId: current.round.id, expectedVersion: current.version, offerVersion: current.round.offerVersion, ...fields };
        setPending(body);
        saveAction(id, me, body);
        try {
            const next = await api("games/action", { method: "POST", body });
            setPending(null);
            saveAction(id, me, null);
            receive(next);
            if (body.action === "leave") onExit();
            return true;
        } catch (failure) {
            const uncertain = !failure.code || failure.status >= 500;
            if (!uncertain) {
                setPending(null);
                saveAction(id, me, null);
            }
            setError(uncertain ? "처리 결과를 확인하지 못했습니다. 같은 요청으로 결과를 확인하세요." : errorText(failure));
            return false;
        } finally {
            setBusy(false);
        }
    };

    if (!state) return error ? <Notice role="alert">{error}</Notice> : <p role="status">게임을 불러오는 중입니다.</p>;
    const { round } = state;
    const { offer, result } = round;
    const own = round.players.find(({ id: playerId }) => playerId === me);
    const min = round.phase === "BETTING" ? state.settings.rules.min : offer ? offer.amount + 10 : (own?.bet ?? 0) + 10;
    const changed = new Map(round.events.filter((event) => cardMove[event.type] && event.card).map((event) => [event.card.id, cardMove[event.type]]));
    const canNext = !state.ended && !!result && !state.agreed.includes(me);
    const names = Object.fromEntries(state.participants.map((player) => [player.id, player.name]));
    const chainSwap = round.events.findLast((event) => event.chainSwap)?.chainSwap;
    const locked = busy || !!pending;

    return <Stack>
        <Panel><Stack>
            <Row><h2>라운드 {round.number}</h2><strong>목표 {round.targetScore}점</strong><RoundGoldBonus multiplier={round.goldMultiplier} />
                <RoundClock deadline={round.deadline} observedAt={state.observedAt} /></Row>
            {!result && <Row><Muted>현재 팟 {round.players.reduce((sum, player) => sum + player.bet, 0)}칩</Muted>
                {round.phase === "PLAYER_TURN" && <Muted>덱 {round.deckRemaining}장 · {round.turn?.id && `${names[round.turn.id]} 차례`}</Muted>}</Row>}
            {round.event && <Muted>{eventTitle(round.event, { includeLegacyGoldenScore: true })}</Muted>}
            {state.ended && <><Notice role="status">{endNames[state.ended.reason] ?? "게임 종료"} · 완료 {state.completedRounds}라운드</Notice>
                <Panel><h3>경기 결과</h3>{state.ended.bankruptcy.length > 0 && <p>파산 {state.ended.bankruptcy.map((id) => names[id]).join(" · ")}</p>}
                    {state.participants.map(({ id, name, stats }) => <p key={id}>{name} · {stats?.wins ?? 0}승 {stats?.losses ?? 0}패 {stats?.pushes ?? 0}무
                        {` · 공동 승리 ${stats?.sharedWins ?? 0} · 폴드 ${stats?.foldLosses ?? 0} · 순손익 ${stats?.profit ?? 0}칩 · 골드 ${stats?.goldEarned ?? 0}`}</p>)}</Panel></>}
            <Seats>{round.players.map((player) => {
                const row = result?.rows.find(({ id: key }) => key === player.id);
                const expression = row ? result.winners.includes(player.id) ? "HAPPY" : row.result === "PUSH" ? "CONFUSED" : "SAD" : "DEFAULT";
                return <Seat key={player.id} aria-label={player.id === me ? "내 카드" : `${names[player.id]} 카드`} $active={round.turn?.id === player.id}>
                    <strong>{names[player.id]}{player.id === me ? " · 나" : ""}</strong>
                    <Muted>{player.folded ? "폴드" : player.stood ? "스탠드" : round.turn?.id === player.id ? "행동 중" : "대기"} · 확정 {player.bet}칩</Muted>
                    <Cards>{player.cards.map((card) => <PlayingCard key={card.id} card={card} movement={changed.get(card.id)}
                        animal={player.style?.[cardStyleSlot(card)]} expression={expression} animate={row ? round.id : undefined} />)}</Cards>
                    {player.score !== undefined && <strong>{player.score}점{player.natural ? " · Natural" : ""}</strong>}
                    {row && <p>{resultNames[row.result]} · {row.paid}칩 지급{row.fee ? ` · 수수료 ${row.fee}칩` : ""}{row.gold ? ` · 골드 +${row.gold}` : ""}</p>}
                </Seat>;
            })}</Seats>
            {offer && <Notice role="status">{names[offer.playerId]} 제안 · {offer.amount}칩 · {offer.accepted.length}/{round.players.filter((player) => !player.folded).length}명 수락</Notice>}
            {result && <Notice role="status">{result.winners.length > 1 ? "공동 승리" : result.winners.length ? "라운드 승리" : "무승부"} · 팟 {result.pot}칩 · 수수료 {result.fee}칩</Notice>}
            {error && <Notice role="alert">{error}</Notice>}
            {pending && <Button disabled={busy} onClick={() => handleAction(pending.action)}>요청 결과 다시 확인</Button>}
            {state.actions.some((action) => ["propose", "bet", "raise"].includes(action)) &&
                <label>베팅 목표 금액<Input type="number" value={Math.max(bet, min)} min={min} max={state.settings.rules.max} step={10} onChange={(event) => setBet(Number(event.target.value))} /></label>}
            <Row>{state.actions.map((action) => <Button key={action} $primary={["hit", "stand", "accept", "call"].includes(action)}
                $danger={action === "fold"} disabled={locked} onClick={() => handleAction(action, ["bet", "raise", "propose"].includes(action) ? { amount: Math.max(bet, min) } : {})}>
                {buttonLabels[action]}</Button>)}
            {canNext && <Button $primary disabled={locked} onClick={() => handleAction("next")}>다음 라운드 준비</Button>}
            {!state.ended && result && room.hostId === me && <Button disabled={locked} onClick={() => handleAction("end")}>게임 종료</Button>}
            {!state.ended && <Button $danger disabled={locked} onClick={() => handleAction("leave")}>게임에서 나가기</Button>}</Row>
        </Stack></Panel>
        <AbilityControls key={round.id} state={state} me={me} busy={locked} onAction={handleAction} />
        {chainSwap && <Panel><h3>연쇄 교환 결과</h3><ChainSwapResult result={chainSwap} names={names} /></Panel>}
        {round.safeEffects?.map((effect, index) => <Muted key={index}>{names[effect.playerId]} · {abilityDefinition(effect.type, round.rulesVersion).name} ·
            {effect.status === "applied" ? "발동" : effect.blocked ? "보호막 차단 · 능력 반환" : effect.status === "returned" ? "미발동 · 능력 반환" : "폴드로 발동 생략"}</Muted>)}
        {cue && <AbilitySpotlight key={`${round.id}:${cue.sequence}`} event={{ ...cue, blocked: cue.blockedCard,
            targetCard: round.players.find(({ id: key }) => key === cue.targetPlayerId)?.cards.find(({ id: key }) => key === (cue.sourceId ?? cue.selectedIds?.[0])) }}
            name={names[cue.playerId]} targetName={names[cue.targetPlayerId]} names={names}
            mine={cue.playerId === me} rulesVersion={round.rulesVersion} onDismiss={() => setCue(null)}
            onDetails={() => { setDetail(abilityDefinition(cue.ability, round.rulesVersion)); setCue(null); }} />}
        {detail && <InfoDialog title={detail.name} onDismiss={() => setDetail(null)}><p>{detail.help}</p></InfoDialog>}
    </Stack>;
};

const Seats = styled.div`
    display: grid; gap: 8px; grid-template-columns: repeat(auto-fit, minmax(min(100%, 208px), 1fr));
`;
const Seat = styled.section`
    display: grid; align-content: start; gap: 4px; min-width: 0; text-align: center; padding: 8px;
    border: 1px solid ${({ theme, $active }) => $active ? theme.primary : theme.border}; border-radius: 9px;
    --card-width: clamp(38px, 8vw, 68px);
`;
const AbilityList = styled.div`
    display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 143px), 1fr)); gap: 8px;
`;
const CardOption = styled(Button)`
    padding: 5px; display: grid; justify-items: center; min-width: 48px;
    &[aria-pressed="true"] { border-color: ${({ theme }) => theme.primary}; }
`;
