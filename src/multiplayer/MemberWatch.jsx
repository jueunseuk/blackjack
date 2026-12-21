import { useCallback, useEffect, useRef, useState } from "react";
import { Club, Maximize, Minimize, Settings2, X } from "lucide-react";
import { Link } from "react-router-dom";
import styled from "styled-components";

import { abilityDefinition, abilityGuidePath } from "../../shared/abilities.js";
import { cardStyleSlot } from "../../shared/cosmetics.js";
import { eventTitle } from "../../shared/strategy.js";
import { api, errorText } from "@/apis/client";
import { InfoDialog } from "@/components/InfoDialog";
import { AbilityGuideExcerpt } from "@/components/abilities/AbilityGuideExcerpt";
import { AbilitySpotlight, spotlightDuration } from "@/components/game/AbilitySpotlight";
import { chainSwapDirection } from "@/components/game/ChainSwapResult";
import { PlayingCard } from "@/components/game/PlayingCard";
import { RoundGoldBonus } from "@/components/game/RoundGoldBonus";
import { BroadcastCallout } from "@/components/spectate/BoardParts";
import { boardPreferences, readBoardPreferences, saveBoardPreferences } from "@/components/spectate/displayPreferences";
import { useBoardDisplay } from "@/hooks/useBoardDisplay";
import { useLiveCues } from "@/hooks/useLiveCues";
import { Button, Input, Muted, Notice, Panel, Row, Stack } from "@/styles/theme";

const labels = { ROUND_STARTED: "라운드 시작", INITIAL_BET_OFFERED: "초기 베팅 제안", INITIAL_BET_AGREED: "베팅 수락",
    WAGER_OFFERED: "추가 베팅 제안", WAGER_CALLED: "콜", WAGER_RAISED: "레이즈", TURN_CHANGED: "행동 차례", TURN_PASSED: "패스", HAND_STOOD: "스탠드",
    CARD_DRAWN: "카드 획득", ROUND_FOLDED: "폴드", ROUND_SETTLED: "라운드 정산", HIT_GUARDED: "안전장치 발동", CHOICE_SELECTED: "카드 선택 확정" };
const descriptions = { BANKRUPTCY: "파산 모드 종료", ROUND_LIMIT: "지정 라운드 완료", NOT_ENOUGH_PLAYERS: "참가 인원 부족",
    HOST_ENDED: "방장이 게임을 종료했습니다", INITIAL_TIMEOUT: "초기 베팅 응답 시간 초과" };
const cueDuration = (event) => event.type === "ABILITY_USED" ? spotlightDuration(event) : event.type === "ROUND_SETTLED" ? 1350 : 2100;
const emptyEvents = [];

export const MemberWatch = () => {
    const [data, setData] = useState(undefined);
    const [code, setCode] = useState("");
    const [error, setError] = useState("");
    const [busy, setBusy] = useState(false);
    const [entry, setEntry] = useState(0);
    const [settings, setSettings] = useState(readBoardPreferences);
    const [settingsOpen, setSettingsOpen] = useState(false);
    const [reference, setReference] = useState(null);
    const [connected, setConnected] = useState(false);
    const cursor = useRef(null);
    const board = useRef(null);
    const options = useRef(null);
    const { fullscreen, wake } = useBoardDisplay(!!data && settings.wake);

    useEffect(() => {
        const controller = new AbortController();
        let timeout;
        let running = false;
        let active = true;
        let interval = 4000;
        const read = async () => {
            if (running || !active) return;
            clearTimeout(timeout);
            if (document.hidden) { timeout = setTimeout(read, 4000); return; }
            running = true;
            try {
                const previous = cursor.current;
                const query = new URLSearchParams(previous ? { cursor: previous.cursor ?? "", revision: previous.revisions } : {});
                const next = await api(`spectate/state?${query}`, { signal: controller.signal });
                if (controller.signal.aborted) return;
                if (!next.unchanged) {
                    const match = next.game;
                    interval = match && !match.ended ? 1500 : 4000;
                    const events = next.reset ? next.events : [...(previous?.events ?? []), ...next.events].slice(-32);
                    const merged = { ...next, events };
                    cursor.current = merged;
                    setData(merged);
                }
                setConnected(true);
            } catch (failure) {
                if (controller.signal.aborted) return;
                setConnected(false);
                if ([401, 410].includes(failure.status)) {
                    active = false;
                    setData(null);
                    cursor.current = null;
                    if (failure.status !== 401) setError(errorText(failure));
                } else if (!cursor.current) setError(errorText(failure));
            } finally {
                running = false;
                if (active && !controller.signal.aborted) timeout = setTimeout(read, interval);
            }
        };
        read();
        document.addEventListener("visibilitychange", read);
        return () => {
            active = false;
            controller.abort();
            clearTimeout(timeout);
            document.removeEventListener("visibilitychange", read);
        };
    }, [entry]);

    useEffect(() => {
        const title = document.title;
        document.title = "BLACKJACK LIVE BOARD";
        return () => { document.title = title; };
    }, []);

    const handleJoin = async (event) => {
        event.preventDefault();
        setBusy(true);
        setError("");
        try {
            await api("spectate/auth", { method: "POST", body: { code } });
            cursor.current = null;
            setData(undefined);
            setEntry((value) => value + 1);
        } catch (failure) {
            setError(errorText(failure));
        } finally {
            setBusy(false);
        }
    };

    const handleExit = async () => {
        setBusy(true);
        try {
            await api("spectate/logout", { method: "POST", body: {} });
            if (document.fullscreenElement) await document.exitFullscreen().catch(() => {});
            cursor.current = null;
            setReference(null);
            setError("");
            setData(undefined);
            setEntry((value) => value + 1);
        } catch (failure) {
            setError(errorText(failure));
        } finally {
            setBusy(false);
        }
    };

    const handleFullScreen = async () => {
        setError("");
        try {
            if (fullscreen) await document.exitFullscreen();
            else await board.current.requestFullscreen();
        } catch {
            setError("이 브라우저에서 전체 화면을 열 수 없습니다.");
        }
    };

    const game = data?.game;
    const round = game?.round;
    const visibleReference = reference?.roundId === round?.id ? reference : null;
    const canShowAbility = settings.abilities && !settingsOpen && !visibleReference && !round?.result;
    const select = useCallback((event) => (event.type === "ABILITY_USED" && canShowAbility) ||
        (event.type === "ROUND_SETTLED" && settings.results) || (event.type === "ACHIEVEMENTS" && settings.achievements),
    [canShowAbility, settings.results, settings.achievements]);
    const events = data?.events ?? emptyEvents;
    const { cue, dismiss } = useLiveCues({ key: round?.id, events, sequence: events.at(-1)?.sequence ?? 0,
        observedAt: game?.observedAt, enabled: connected && !!round, select, duration: cueDuration, baseline: data?.reset });
    const count = round?.players.length ?? 0;
    const columns = count === 3 ? 3 : count <= 4 ? 2 : count <= 6 ? 3 : 4;
    const names = Object.fromEntries((game?.participants ?? []).map(({ id, name }) => [id, name]));

    const handleSetting = (key, value) => {
        const next = { ...settings, [key]: value };
        setSettings(next);
        saveBoardPreferences(next);
    };

    return <Board ref={board}>
        <Top><h1><Club size={22} fill="currentColor" aria-hidden="true" /> BLACKJACK LIVE BOARD</h1>
            <Row>{data && <><Button onClick={handleFullScreen} aria-label={fullscreen ? "전체 화면 해제" : "전체 화면"}>
                {fullscreen ? <Minimize size={18} /> : <Maximize size={18} />}</Button>
                <Button aria-label="관전 설정" onClick={() => { setSettingsOpen(true); options.current.showModal(); }}><Settings2 size={18} /></Button>
                <Button onClick={handleExit} disabled={busy} aria-label="관전 종료"><X size={18} /></Button></>}<Button as="a" href="/">홈</Button></Row>
        </Top>
        {error && <Notice role="alert">{error}</Notice>}
        {data === undefined && !error && <p role="status">현황판을 불러옵니다.</p>}
        {data === null && <WatchForm><Stack as="form" onSubmit={handleJoin}>
            <h2>방 코드로 관전</h2>
            <label>방 코드<Input value={code} onChange={(event) => setCode(event.target.value)} required maxLength={24} /></label>
            <Button $primary disabled={busy}>관전 입장</Button>
            <Link to="/guide/spectate">관전 가이드</Link>
        </Stack></WatchForm>}
        {data && !connected && <Notice role="status">마지막으로 확인한 화면을 표시합니다. 연결을 복구하는 중입니다.</Notice>}
        {data && <Row><h2>{data.roomName}</h2>{game?.ended && <Notice role="status">{descriptions[game.ended.reason] ?? "경기 종료"} · {game.completedRounds}라운드</Notice>}</Row>}
        {data && !game && <Panel><h2>대기실</h2><p>{data.members.map(({ name }) => name).join(" · ")}</p></Panel>}
        {game && <>
            <Target><Muted>라운드 {round.number} · 타겟 넘버</Muted><strong>{round.targetScore}</strong>
                <Row>{round.event && <span>{eventTitle(round.event, { includeLegacyGoldenScore: true })}</span>}<RoundGoldBonus multiplier={round.goldMultiplier} /></Row></Target>
            <Table aria-label="참가자 카드 테이블" $columns={columns}>
                {round.players.map((player) => {
                    const row = round.result?.rows.find(({ id }) => id === player.id);
                    return <Seat key={player.id} aria-label={`${names[player.id]} 카드`} $active={round.turn?.id === player.id}>
                        <h2>{names[player.id]}</h2>
                        <Muted>{player.folded ? "폴드" : player.stood ? "스탠드" : player.id === round.turn?.id ? "행동 중" : "대기"} · {player.bet}칩</Muted>
                        <CardRow>{player.cards.map((card) => <PlayingCard key={card.id} card={card} animal={player.style?.[cardStyleSlot(card)]}
                            expression={row ? row.gold ? "HAPPY" : row.result === "PUSH" ? "CONFUSED" : "SAD" : "DEFAULT"} animate={row ? round.id : undefined} />)}</CardRow>
                        {player.score !== undefined && <span>{player.score}점{row ? ` · ${row.paid}칩 지급${row.fee ? ` · 수수료 ${row.fee}칩` : ""}` : ""}</span>}
                    </Seat>;
                })}
            </Table>
            <Row><strong>현재 팟 {round.players.reduce((sum, player) => sum + player.bet, 0)}칩</strong>
                {round.offer && <Muted>{names[round.offer.playerId]} 제안 · {round.offer.amount}칩 · {round.offer.accepted.length}명 수락</Muted>}
                {round.result && <Muted>{round.result.winners.length > 1 ? "공동 승리" : round.result.winners.length ? "정산 완료" : "무승부"} · 수수료 {round.result.fee}칩</Muted>}</Row>
            <Bottom $feed={settings.feed}>
                <Panel><h2>경기 누적</h2><ScoreRows>{game.participants.map(({ id, name, stats }) =>
                    <p key={id}>{name} · {stats?.wins ?? 0}승 {stats?.losses ?? 0}패 · 골드 {stats?.goldEarned ?? 0}</p>)}</ScoreRows></Panel>
                {settings.feed && <Panel><h2>LIVE FEED</h2><ScoreRows>{events.filter((event) => labels[event.type] || event.ability || event.awards).slice(-8).reverse().map((event) =>
                    <p key={event.sequence}>{names[event.playerId] ?? ""} {event.ability ? abilityDefinition(event.ability, round.rulesVersion)?.name :
                        event.awards ? `업적 ${event.awards.length}개 달성` : labels[event.type]}{event.targetPlayerId && ` · 대상 ${names[event.targetPlayerId]}`}
                        {event.chainSwap && ` · ${chainSwapDirection(event.chainSwap, names)}`}
                        {event.blockedCard && " · 보호막 차단"}{event.pending && " · 예약"}</p>)}</ScoreRows></Panel>}
            </Bottom>
            {round.safeEffects?.map((effect, index) => <Muted key={index}>{names[effect.playerId]} · {abilityDefinition(effect.type, round.rulesVersion).name} ·
                {effect.status === "applied" ? "발동" : effect.blocked ? "보호막 차단 · 능력 반환" : effect.status === "returned" ? "미발동 · 능력 반환" : "폴드로 발동 생략"}</Muted>)}
            {cue?.type === "ABILITY_USED" && canShowAbility && <AbilitySpotlight key={cue.sequence} event={{ ...cue, blocked: cue.blockedCard,
                targetCard: round.players.find(({ id }) => id === cue.targetPlayerId)?.cards.find(({ id }) => id === (cue.sourceId ?? cue.selectedIds?.[0])) }}
                name={names[cue.playerId]} targetName={names[cue.targetPlayerId]} names={names} large rulesVersion={round.rulesVersion} onDismiss={dismiss}
                onDetails={() => { setReference({ ability: cue.ability, roundId: round.id }); dismiss(); }} />}
            {visibleReference && <InfoDialog closeFirst title={`${abilityDefinition(visibleReference.ability, round.rulesVersion).name} 도움말`} onDismiss={() => setReference(null)}>
                <AbilityGuideExcerpt type={visibleReference.ability} rulesVersion={round.rulesVersion} />
                <Button as={Link} to={abilityGuidePath(visibleReference.ability)}>게임 가이드에서 보기</Button>
            </InfoDialog>}
            {cue?.type === "ROUND_SETTLED" && settings.results && <BroadcastCallout names={names} event={{ ...cue,
                result: Object.fromEntries(round.result.rows.map((row) => [row.id, { net: row.paid - row.bet, settlementFee: row.fee, gold: row.gold }])) }} />}
            {cue?.type === "ACHIEVEMENTS" && settings.achievements && <BroadcastCallout event={cue} names={names} />}
        </>}
        {data && <Options ref={options} aria-labelledby="member-spectate-options" onClose={() => setSettingsOpen(false)}>
            <h2 id="member-spectate-options">관전 설정</h2>
            {Object.entries(boardPreferences).map(([key, label]) => <label key={key}>
                <input type="checkbox" checked={settings[key]} onChange={(event) => handleSetting(key, event.target.checked)} /> {label}
            </label>)}
            {settings.wake && <small>{wake === "on" ? "화면 절전 방지 활성화됨" : wake === "unsupported" ?
                "이 브라우저에서 화면 절전 방지를 지원하지 않습니다." : "화면 절전 방지 활성화 대기"}</small>}
            <Button type="button" onClick={() => options.current.close()}>닫기</Button>
        </Options>}
    </Board>;
};

const Board = styled.main`
    min-height: 100dvh; display: grid; align-content: start; gap: clamp(8px, 1.1vw, 20px);
    padding: clamp(12px, 1.4vw, 28px) clamp(12px, 3vw, 56px); background: radial-gradient(ellipse at 50% 18%, #263135, #141a25 62%, #0d121b);
    &:fullscreen { overflow: auto; }
`;
const Top = styled.header`
    display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 8px;
    border-bottom: 1px solid ${({ theme }) => theme.border}; padding-bottom: 10px;
    h1 { font-size: clamp(1.1rem, 2.4vw, 2rem); letter-spacing: .025em; }
`;
const WatchForm = styled(Panel)`width: min(100%, 430px); margin: 6vh auto; label { display: grid; gap: 6px; }`;
const Target = styled.div`
    display: grid; justify-items: center; text-align: center;
    > strong { color: #ffe5a3; font-size: clamp(3.5rem, 5vw, 7rem); font-weight: 850; line-height: 1; }
`;
const Table = styled.section`
    display: grid; gap: 8px; grid-template-columns: repeat(2, minmax(0, 1fr));
    @media (min-width: 760px) { grid-template-columns: repeat(${({ $columns }) => $columns}, minmax(0, 1fr)); }
`;
const Seat = styled(Panel)`
    display: grid; align-content: start; gap: 5px; text-align: center; padding: clamp(7px, 1vw, 16px);
    border-color: ${({ $active, theme }) => $active ? theme.primary : theme.border};
    --card-width: clamp(34px, 5vw, 86px);
`;
const CardRow = styled.div`display: flex; flex-wrap: wrap; gap: 4px; justify-content: center; padding: 5px 0;`;
const Bottom = styled.div`display: grid; gap: 8px; @media (min-width: 750px) { grid-template-columns: ${({ $feed }) => $feed ? "1fr 2fr" : "1fr"}; }`;
const ScoreRows = styled.div`display: grid; gap: 1px 10px; @media (min-width: 1100px) { grid-template-columns: 1fr 1fr; }`;
const Options = styled.dialog`
    color: ${({ theme }) => theme.text}; background: ${({ theme }) => theme.surface}; border: 1px solid ${({ theme }) => theme.border};
    border-radius: 12px; padding: 20px; max-width: calc(100% - 24px); margin: auto;
    &[open] { display: grid; gap: 10px; }
    &::backdrop { background: #090c12b8; }
`;
