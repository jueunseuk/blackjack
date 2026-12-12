import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowUpRight, BookOpen, Circle, Clock3, Club, House, LogOut, Maximize, Minimize, Radio, Settings2, Sparkles } from "lucide-react";
import { Link } from "react-router-dom";
import styled from "styled-components";

import { ABILITY_CATALOG, abilityGuidePath, SPECIAL_CHOICE } from "../../shared/abilities.js";
import { EVENTS, eventTitle } from "../../shared/strategy.js";
import { api, errorText } from "@/apis/client";
import { AbilityGuideExcerpt } from "@/components/abilities/AbilityGuideExcerpt";
import { AbilitySpotlight, spotlightDuration } from "@/components/game/AbilitySpotlight";
import { RoundGoldBonus } from "@/components/game/RoundGoldBonus";
import { InfoDialog } from "@/components/InfoDialog";
import { TargetNumber } from "@/components/game/TargetNumber";
import { BoardSeat, BroadcastCallout, LiveFeed, MatchScore } from "@/components/spectate/BoardParts";
import { useBoardDisplay } from "@/hooks/useBoardDisplay";
import { useLiveCues } from "@/hooks/useLiveCues";
import { useSpectate } from "@/hooks/useSpectate";
import { Button, Input, Muted, Notice } from "@/styles/theme";

const defaults = { abilities: true, results: true, feed: true, achievements: true, wake: true };
const preferences = { abilities: "랜덤·스페셜 능력 대형 연출", results: "라운드 결과 연출", feed: "실시간 진행 내역",
    achievements: "업적 달성 연출", wake: "화면 절전 방지" };
const settingsKey = "blackjack:spectate:display";
const readPreferences = () => {
    try {
        const saved = JSON.parse(localStorage.getItem(settingsKey));
        return Object.fromEntries(Object.entries(defaults).map(([key, value]) => [key, typeof saved?.[key] === "boolean" ? saved[key] : value]));
    } catch {
        return defaults;
    }
};
const labels = { live: "LIVE", connected: "CONNECTED", reconnecting: "RECONNECTING", offline: "OFFLINE" };
const duration = (event) => event.type === "ABILITY_USED" ? spotlightDuration(event) : event.type === "ROUND_SETTLED" ? 1350 : 2100;
const noMoves = Object.freeze({});

const Elapsed = ({ startedAt, endedAt, observedAt, tick }) => {
    const [time, setTime] = useState(() => performance.now());
    useEffect(() => {
        if (endedAt) return;
        const timer = window.setInterval(() => { if (!document.hidden) setTime(performance.now()); }, 1000);
        return () => window.clearInterval(timer);
    }, [endedAt, startedAt]);
    const elapsed = Math.floor(Math.max(0, (endedAt ?? observedAt + Math.max(0, time - tick)) - startedAt) / 1000);
    const text = [Math.floor(elapsed / 3600), Math.floor(elapsed / 60) % 60, elapsed % 60]
        .map((part) => String(part).padStart(2, "0")).join(":");
    return <span aria-label="게임 경과 시간"><Clock3 size="1em" aria-hidden="true" /> {text}</span>;
};

const Invitation = ({ onSignedIn, message, guest }) => {
    const [password, setPassword] = useState("");
    const [pending, setPending] = useState(false);
    const [error, setError] = useState("");
    const handleSubmit = async (event) => {
        event.preventDefault();
        if (pending) return;
        setPending(true);
        setError("");
        try {
            await api("spectate/auth", { method: "POST", body: { password } });
            setPassword("");
            onSignedIn();
        } catch (failure) {
            setError(errorText(failure));
        } finally {
            setPending(false);
        }
    };
    return <Invite>
        <div><Club fill="currentColor" aria-hidden="true" /><h1>BLACKJACK<br /><span>LIVE BOARD</span></h1></div>
        <div>
            <h2>게임 진행 현황판</h2>
            <p>두 플레이어의 카드를 따라가고, 베팅과 라운드 결과를 실시간으로 확인하세요.</p>
            {guest ? <form onSubmit={handleSubmit}>
                <label htmlFor="spectator-password">관전 비밀번호</label>
                <Input id="spectator-password" type="password" autoComplete="current-password" maxLength={512} value={password}
                    onChange={(event) => setPassword(event.target.value)} required />
                {error && <Notice role="alert">{error}</Notice>}
                <Button type="submit" $primary disabled={pending}>{pending ? "확인 중…" : "실시간 관전하기"}<ArrowUpRight size={17} aria-hidden="true" /></Button>
            </form> : <p role="status">{message || "관전 세션을 확인하는 중…"}</p>}
            <nav aria-label="관전 안내"><Link to="/"><House size={17} aria-hidden="true" /> 홈</Link><Link to="/guide/spectate"><BookOpen size={17} aria-hidden="true" /> 관전 가이드</Link></nav>
        </div>
    </Invite>;
};

const statusText = (game, names, paused) => {
    if (paused) return "플레이어 재접속 대기";
    const { round } = game;
    if (round.phase === "ROUND_RESULT") return round.foldedBy ? `${names[round.foldedBy]} 폴드 · 다음 라운드 대기` : "정산 완료 · 다음 라운드 대기";
    if (round.choosingAbility === "reorder") return `${names[round.choosing]} 님이 다음 카드 세 장의 순서를 정하는 중`;
    if (round.choosing) return `${names[round.choosing]} 님이 ${round.choosingAbility === SPECIAL_CHOICE ? "카드 세 장 중 한 장을" : "후보 카드를"} 선택 중`;
    if (round.offer) return `${round.offer.amount.toLocaleString("ko-KR")}칩 제안 · ${names[round.offer.responderId]} 응답 대기`;
    if (round.phase === "BETTING") return `${names[round.starter]} 님의 초기 베팅 제안 차례`;
    return round.turn ? `${names[round.turn]} 님의 카드 조작 차례${round.passStreak >= 2 ? " · 연속 패스 제한" : ""}` : "카드 조작 진행 중";
};

const cardMovements = (events) => {
    const moves = {};
    let deals = 0;
    let reveals = 0;
    for (const event of events) {
        if (event.card) moves[event.card.id] = { type: event.type === "CARD_REVEALED" ? "flip-in" : event.type === "CHOICE_SELECTED" ? "ability-draw" : event.type,
            delay: event.type === "CARD_DEALT" ? Math.min(deals++, 5) * 58 : event.type === "CARD_REVEALED" ? Math.min(reveals++, 5) * 44 : 0 };
        for (const { card } of event.changed ?? []) moves[card.id] = { type: event.ability === "shield" ? "ability-shield" : card.reversed ? "ability-reverse" :
            card.nullified ? "ability-nullify" : "ability-draw" };
        if (event.effect?.status === "applied") moves[event.effect.cardId] = { type: event.effect.type === "steal" ? "ability-draw" : "ability-nullify" };
    }
    return moves;
};

const LiveBoard = ({ data, status, onLogout }) => {
    const { game, ended, players, sequence, events, observedAt, baseline, recent } = data;
    const round = game?.round;
    const previousRound = useRef(round?.id);
    const newRound = previousRound.current !== round?.id;
    const [settings, setSettings] = useState(readPreferences);
    const [settingsOpen, setSettingsOpen] = useState(false);
    const [reference, setReference] = useState(null);
    const [error, setError] = useState("");
    const board = useRef(null);
    const options = useRef(null);
    const { fullscreen, wake } = useBoardDisplay(settings.wake);
    useEffect(() => { previousRound.current = round?.id; }, [round?.id]);

    const names = Object.fromEntries(players.map((player) => [player.id, player.name]));
    const hasLiveConnection = status === "live" || status === "connected";
    const visibleReference = reference?.roundId === round?.id ? reference : null;
    const paused = players.some((player) => !player.connected);
    const showAbility = settings.abilities && !settingsOpen && !visibleReference && !paused && round?.phase !== "ROUND_RESULT";
    const roundEvents = useMemo(() => events.filter((event) => event.roundId === round?.id), [events, round?.id]);
    const select = useCallback((event) => (event.type === "ABILITY_USED" && showAbility) ||
        (event.type === "ROUND_SETTLED" && settings.results) || (event.type === "ACHIEVEMENTS" && settings.achievements), [showAbility, settings.results, settings.achievements]);
    const { cue, dismiss } = useLiveCues({ key: round?.id, events: roundEvents, sequence, observedAt, enabled: hasLiveConnection, select, duration, baseline });
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const moves = baseline || !hasLiveConnection || reduced ? noMoves : cardMovements(settings.results ? roundEvents :
        roundEvents.filter((event) => event.type !== "CARD_REVEALED" && event.type !== "SAFE_EFFECT"));
    const removed = moves === noMoves ? null : roundEvents.findLast((event) => event.removedFrom);
    const active = paused || round?.result ? null : round?.choosing ?? round?.offer?.responderId ?? round?.turn ?? round?.starter;

    const handleSetting = (key, value) => {
        const next = { ...settings, [key]: value };
        setSettings(next);
        try { localStorage.setItem(settingsKey, JSON.stringify(next)); } catch { /* Settings remain usable in this tab. */ }
    };
    const handleFullscreen = async () => {
        setError("");
        try {
            if (fullscreen) await document.exitFullscreen();
            else if (board.current?.requestFullscreen) await board.current.requestFullscreen();
            else setError("이 브라우저는 전체 화면 전환을 지원하지 않습니다.");
        } catch {
            setError("전체 화면을 전환할 수 없습니다.");
        }
    };
    const handleLogout = async () => {
        try { await onLogout(); } catch (failure) { setError(errorText(failure)); }
    };
    const handleCueDetails = () => {
        dismiss();
        setReference({ ability: cue.ability, roundId: round.id });
    };
    const score = game?.score ?? ended?.score;
    const context = game ?? ended;
    return <Screen ref={board}>
        <BroadcastHeader><Identity><Club size="1.5em" fill="currentColor" aria-hidden="true" /><h1>BLACKJACK <span>LIVE BOARD</span></h1></Identity>
            <OnAir $live={status === "live"} role="status"><Circle size=".62em" fill="currentColor" aria-hidden="true" />{labels[status]}</OnAir>
            <Tools>
                {context && <Elapsed key={context.id} startedAt={context.startedAt} endedAt={context.endedAt} observedAt={observedAt} tick={data.tick} />}
                <Button type="button" onClick={handleFullscreen} aria-label={fullscreen ? "전체 화면 해제" : "전체 화면"} title={fullscreen ? "전체 화면 해제" : "전체 화면"}>
                    {fullscreen ? <Minimize size="1em" /> : <Maximize size="1em" />}</Button>
                <Button type="button" aria-label="관전 설정" title="관전 설정" onClick={() => { setSettingsOpen(true); options.current.showModal(); }}><Settings2 size="1em" /></Button>
                {!fullscreen && <Button as={Link} to="/" aria-label="홈으로" title="홈으로"><House size="1em" /></Button>}
                <Button type="button" aria-label="관전 로그아웃" title="관전 로그아웃" onClick={handleLogout}><LogOut size="1em" /></Button>
            </Tools>
        </BroadcastHeader>
        {[!hasLiveConnection && "마지막으로 확인한 상태를 표시합니다. 연결을 복구하는 중입니다.", error].filter(Boolean).map((note) => <Notice key={note} role="status">{note}</Notice>)}
        <Center aria-label={round ? "라운드 목표" : "중계 대기"}>
            {round ? <><Kicker>ROUND {String(round.number).padStart(2, "0")}</Kicker>
                <TargetNumber key={round.id} score={round.target} large animate={newRound && !baseline && hasLiveConnection} />
                {round.rule && <Rule><Sparkles size="1em" aria-hidden="true" /><strong>{eventTitle(round.rule)}</strong><span>{EVENTS[round.rule.type].short}</span></Rule>}
                {round.goldMultiplier > 1 && <GoldRule><RoundGoldBonus multiplier={round.goldMultiplier} /></GoldRule>}
            </> : <><Kicker>{ended ? "MATCH COMPLETE" : "BROADCAST STANDBY"}</Kicker>
                <h2>{ended ? "경기 종료" : "중계 대기 중"}</h2>
                <Muted>{ended?.cancelled ? "진행 중이던 라운드는 취소되었습니다. " : ""}{players.filter((player) => player.connected).length === 1 && !ended ?
                    "상대 플레이어를 기다리고 있습니다." : "새 게임이 시작되면 자동으로 연결됩니다."}</Muted></>}
        </Center>
        <Table aria-label="두 플레이어 카드 테이블">{players.map((player, index) => <BoardSeat key={player.id} player={player}
            round={round} active={active === player.id} side={index} moves={moves} removed={removed?.removedFrom === player.id ? removed.removed : null} remaining={game?.abilityRemaining?.[player.id]} />)}</Table>
        <Turn role="status"><Radio size="1em" aria-hidden="true" /> {game ? statusText(game, names, paused) : players.every((player) => player.ready) ? "두 플레이어 준비 완료" : "입장 및 준비 대기"}{round?.pending?.length > 0 && <small>{round.pending.map((effect) => `${ABILITY_CATALOG[effect.type].name} 예약`).join(" · ")}</small>}</Turn>
        <Lower $feed={settings.feed}>
            <div><Kicker>MATCH SCORE</Kicker><MatchScore score={score ?? { rounds: 0, draws: 0,
                wins: Object.fromEntries(players.map(({ id }) => [id, 0])), net: Object.fromEntries(players.map(({ id }) => [id, 0])) }} players={players} />
                {game?.previous && !round.result && <small>직전 라운드 {game.previous.number} · 목표 {game.previous.target}점</small>}</div>
            {settings.feed && <LiveFeed events={recent} names={names} roundId={round?.id} />}
        </Lower>
        {cue?.type === "ABILITY_USED" && showAbility && <AbilitySpotlight key={cue.id} large event={cue} name={names[cue.playerId]}
            rulesVersion={round?.rulesVersion} onDismiss={dismiss} onDetails={handleCueDetails} />}
        {visibleReference && <InfoDialog closeFirst title={`${ABILITY_CATALOG[visibleReference.ability].name} 도움말`} onDismiss={() => setReference(null)}>
            <AbilityGuideExcerpt type={visibleReference.ability} rulesVersion={round.rulesVersion} />
            <Button as={Link} to={abilityGuidePath(visibleReference.ability)}>게임 가이드에서 보기</Button>
        </InfoDialog>}
        {((cue?.type === "ROUND_SETTLED" && settings.results) || (cue?.type === "ACHIEVEMENTS" && settings.achievements)) && <BroadcastCallout event={cue} names={names} />}
        <Options ref={options} aria-labelledby="spectate-options" onClose={() => setSettingsOpen(false)}>
            <h2 id="spectate-options">관전 설정</h2>
            {Object.entries(preferences).map(([key, label]) => <label key={key}>
                <input type="checkbox" checked={settings[key]} onChange={(event) => handleSetting(key, event.target.checked)} /> {label}
            </label>)}
            {settings.wake && <small>{wake === "on" ? "화면 절전 방지 활성화됨" : wake === "unsupported" ?
                "이 브라우저에서 화면 절전 방지를 지원하지 않습니다." : "화면 절전 방지 활성화 대기"}</small>}
            <Button type="button" onClick={() => options.current.close()}>닫기</Button>
        </Options>
    </Screen>;
};

export const SpectatePage = () => {
    const [session, setSession] = useState(0);
    const [enabled, setEnabled] = useState(true);
    const view = useSpectate(enabled ? session + 1 : 0);
    const handleLogout = async () => {
        await api("spectate/logout", { method: "POST", body: {} });
        if (document.fullscreenElement) await document.exitFullscreen().catch(() => {});
        setEnabled(false);
    };
    useEffect(() => {
        const title = document.title;
        document.title = "BLACKJACK LIVE BOARD";
        return () => { document.title = title; };
    }, []);
    return enabled && view.data ? <LiveBoard data={view.data} status={view.status} onLogout={handleLogout} /> :
        <Invitation message={view.error} guest={!enabled || view.status === "guest"} onSignedIn={() => { setEnabled(true); setSession((value) => value + 1); }} />;
};

const Screen = styled.main`
    --unit: clamp(16px, min(1.28vw, 2.25vh), 48px);
    display: grid; align-content: center; gap: .55em; min-height: 100dvh; min-width: 0;
    padding: clamp(13px, 2vh, 52px) clamp(14px, 3.4vw, 136px);
    font-size: var(--unit); line-height: 1.28; color: #f2f2ef;
    background: radial-gradient(ellipse at 50% 28%, #293234, #131d29 48%, #0b111b 88%);
    &:fullscreen { overflow: auto; }
    @media (max-width: 680px) { align-content: start; }
    @media (prefers-reduced-motion: reduce) { & *, & *::before, & *::after { animation-duration: 0s !important; } }
`;
const BroadcastHeader = styled.header`
    display: grid; grid-template-columns: minmax(0, 1fr) auto auto; align-items: center; gap: .65em; min-width: 0;
    border-bottom: 1px solid #65748466; padding-bottom: .54em;
    @media (max-width: 680px) { grid-template-columns: minmax(0, 1fr) auto; }
`;
const Identity = styled.div`
    display: flex; align-items: center; gap: .52em; min-width: 0;
    svg { color: #e5bc76; flex: 0 0 auto; }
    h1 { font-size: clamp(.9rem, 1.72vw, 4rem); font-weight: 850; line-height: 1.06; letter-spacing: .055em; }
    span { color: #e5bc76; }
`;
const OnAir = styled.span`
    display: flex; align-items: center; gap: .46em; color: ${({ $live }) => $live ? "#9eedc7" : "#efd29d"};
    font-size: .62em; font-weight: 800; letter-spacing: .09em; white-space: nowrap;
`;
const Tools = styled.div`
    display: flex; align-items: center; justify-content: flex-end; gap: .32em; font-variant-numeric: tabular-nums;
    > span { display: flex; gap: .32em; align-items: center; margin-inline-end: .35em; color: #c0d0df; font-size: .73em; }
    button, a { background: #222f3e; border-color: #556574; min-height: max(42px, 1.85em); min-width: max(42px, 1.85em); padding: .28em; font-size: inherit; }
    @media (max-width: 680px) { grid-column: 1 / -1; }
`;
const Kicker = styled.p`color: #ddb97c; font-size: .62em; font-weight: 850; letter-spacing: .17em;`;
const Center = styled.section`
    display: grid; gap: .25em; justify-items: center; align-content: center; text-align: center; padding: .32em;
    h2 { font-size: clamp(2rem, 5vw, 8rem); line-height: 1.05; letter-spacing: -.035em; }
    p { overflow-wrap: anywhere; }
`;
const Rule = styled.div`display: flex; justify-content: center; flex-wrap: wrap; gap: .38em; align-items: center; color: #ffe1a3; font-size: .74em; span { color: #d4d9dc; }`;
const GoldRule = styled.div`
    padding: .26em .72em; border: 1px solid #c899545e; border-radius: .38em;
    background: linear-gradient(145deg, #4a3b29, #2b2b31); font-size: .75em;
`;
const Table = styled.section`
    display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: .62em;
    @media (max-width: 680px) { grid-template-columns: minmax(0, 1fr); }
`;
const Turn = styled.p`
    display: flex; justify-content: center; align-items: center; gap: .5em; text-align: center; padding: .36em .5em;
    background: #24343fb0; color: #d5ffe9; font-weight: 750; border-block: 1px solid #5067756b; font-size: .81em;
`;
const Lower = styled.div`
    display: grid; grid-template-columns: ${({ $feed }) => $feed ? "minmax(12em, .75fr) minmax(0, 1.25fr)" : "1fr"}; gap: .7em 1.25em;
    padding: .24em .5em; align-items: start; min-width: 0;
    > div { display: grid; gap: .26em; text-align: center; }
    > div > small { font-size: .57em; color: #9fb0c3; }
    @media (max-width: 680px) { grid-template-columns: minmax(0, 1fr); }
`;
const Invite = styled.main`
    min-height: 100dvh; display: grid; align-content: center; justify-content: center; gap: 2rem; padding: clamp(19px, 6vw, 114px);
    background: radial-gradient(ellipse at 20% 32%, #2b3a3d, #182432 46%, #0a121d 85%);
    > div { min-width: 0; display: grid; align-content: center; gap: .7rem; }
    > div:first-child { color: #f4ce91; }
    > div:first-child svg { width: clamp(3rem, 7vw, 8rem); height: auto; }
    h1 { color: #f9f4e7; font-size: clamp(2.5rem, 6vw, 7.2rem); font-weight: 850; line-height: .92; letter-spacing: -.045em; }
    h1 span { color: #efcc92; } h2 { font-size: clamp(1.35rem, 2vw, 3rem); }
    p { color: #c1cfdb; }
    form { display: grid; gap: .55rem; }
    form button { justify-content: space-between; }
    nav { display: flex; flex-wrap: wrap; gap: .8rem; }
    nav a { display: inline-flex; align-items: center; gap: .3rem; min-height: 44px; }
    @media (min-width: 800px) { grid-template-columns: minmax(0, 1.1fr) minmax(260px, .65fr); gap: 5vw; }
`;
const Options = styled.dialog`
    width: min(390px, 90vw); border: 1px solid #758398; color: #f2f3f4; background: #172333; border-radius: 12px; padding: 1rem;
    &[open] { display: grid; gap: .52rem; } &::backdrop { background: #02060ac9; }
    label { min-height: 36px; display: flex; align-items: center; gap: .58em; }
    input { accent-color: #a3e5cd; width: 1em; height: 1em; }
`;
