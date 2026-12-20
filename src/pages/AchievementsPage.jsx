import { useEffect, useRef, useState } from "react";
import { BookOpen, RotateCw, Trophy } from "lucide-react";
import { Link, useSearchParams } from "react-router-dom";
import styled from "styled-components";

import { ACHIEVEMENT_CATEGORIES, ACHIEVEMENT_SCOPES, ACHIEVEMENT_STATES } from "../../shared/achievements.js";
import { api, errorText, newRequestId } from "@/apis/client";
import { AchievementCard } from "@/components/achievements/AchievementCard";
import { completionCount, filterAchievements } from "@/components/achievements/listing";
import { useRoom } from "@/contexts/RoomContext";
import { breakpoint, Button, Muted, Notice, Panel, Row, Input, Select, Stack } from "@/styles/theme";

const summaryFields = { total: "전체 업적", completed: "달성", claimed: "수령 완료", unclaimed: "미수령 보상", percent: "전체 달성률" };
const pendingKey = (id) => `blackjack:pending-achievement:${id}`;
const getPending = (id) => {
    try {
        const pending = JSON.parse(sessionStorage.getItem(pendingKey(id)));
        return typeof pending?.id === "string" && typeof pending.requestId === "string" ? pending : null;
    } catch {
        return null;
    }
};
const savePending = (id, order) => {
    try {
        if (order) sessionStorage.setItem(pendingKey(id), JSON.stringify(order));
        else sessionStorage.removeItem(pendingKey(id));
    } catch {
        // The current tab can retry without session storage.
    }
};

const AchievementList = ({ id, syncRoom, personalOnly }) => {
    const [search, setSearch] = useSearchParams();
    const scope = !personalOnly && search.get("scope") === "COOPERATIVE" ? "COOPERATIVE" : "PERSONAL";
    const filter = (key, options) => Object.hasOwn(options, search.get(key)) ? search.get(key) : "";
    const query = search.get("q") ?? "";
    const sort = search.get("sort") ?? "";
    const category = filter("category", ACHIEVEMENT_CATEGORIES);
    const status = filter("status", ACHIEVEMENT_STATES);
    const [listing, setListing] = useState(null);
    const [pending, setPending] = useState(() => getPending(id));
    const [busy, setBusy] = useState(false);
    const [attempt, setAttempt] = useState(0);
    const [loadError, setLoadError] = useState("");
    const [claimError, setClaimError] = useState("");
    const [feedback, setFeedback] = useState("");
    const inFlight = useRef(false);

    useEffect(() => {
        if (busy) return;
        const controller = new AbortController();
        let next;
        const load = async () => {
            try {
                const data = await api("achievements", { signal: controller.signal });
                if (controller.signal.aborted) return;
                setListing(data);
                setLoadError("");
                if (data.backfillPending) next = setTimeout(load, 350);
            } catch (error) {
                if (!controller.signal.aborted) setLoadError(errorText(error));
            }
        };
        load();
        return () => { clearTimeout(next); controller.abort(); };
    }, [attempt, busy, id]);

    const handleFilter = (key, value) => {
        // Browser history updates before a deferred list render finishes.
        const next = new URLSearchParams(window.location.search);
        if (value) next.set(key, value);
        else next.delete(key);
        setSearch(next, { replace: true });
    };
    const handleClaim = async (achievementId) => {
        if (inFlight.current) return;
        inFlight.current = true;
        const order = pending ?? { id: achievementId, requestId: newRequestId() };
        setPending(order);
        savePending(id, order);
        setBusy(true);
        setClaimError("");
        setFeedback("");
        let uncertain = true;
        try {
            const all = order.id === "*";
            const data = await api(all ? "achievements/claim-all" : "achievements/claim", {
                method: "POST", body: all ? { requestId: order.requestId } : order
            });
            setListing(data);
            setFeedback(all ? `${data.receipt.awards.length}개 업적 보상으로 ${data.receipt.chips.toLocaleString("ko-KR")}칩을 받았습니다.` : `업적 보상 +${data.receipt.chips.toLocaleString("ko-KR")}칩을 받았습니다.`);
            uncertain = false;
            await syncRoom();
        } catch (error) {
            uncertain = !error.code || error.status >= 500 || error.code === "UNAUTHORIZED";
            setClaimError(uncertain ? "보상 수령 결과를 확인하지 못했습니다. 같은 요청을 다시 확인할 수 있습니다." : errorText(error));
        } finally {
            if (!uncertain) {
                savePending(id, null);
                setPending(null);
            }
            inFlight.current = false;
            setBusy(false);
        }
    };
    const items = listing && filterAchievements(listing.items, { scope, category, status, query, sort });
    const scoped = (listing?.items ?? []).filter((item) => item.scope === scope);
    const scopePath = (name) => {
        const query = new URLSearchParams(search);
        if (name === "PERSONAL") query.delete("scope");
        else query.set("scope", name);
        return { search: query.toString() };
    };

    return <Stack>
        <Header>
            <div><Row><Trophy size={26} aria-hidden="true" /><h1>업적</h1></Row><Muted>진행도를 확인하고 달성한 업적의 보상을 받으세요.</Muted></div>
            <Button as={Link} to="/guide/achievements"><BookOpen size={16} aria-hidden="true" />업적 가이드</Button>
        </Header>
        {listing && <Summary aria-label="내 업적 현황">
            {Object.entries(summaryFields).map(([key, label]) => <div key={key}>
                <dt>{label}</dt><dd>{listing.summary[key]}{key === "percent" ? "%" : ""}</dd>
            </div>)}
        </Summary>}
        {listing && <RewardBar>
            <div><strong>수령 가능한 보상</strong><Muted>{listing.summary.unclaimed}개 업적 · 총 {listing.summary.unclaimedChips.toLocaleString("ko-KR")}칩</Muted></div>
            <Button $primary disabled={!listing.summary.unclaimed || busy || Boolean(pending)} onClick={() => handleClaim("*")}>모두 받기</Button>
        </RewardBar>}
        {!personalOnly && <Tabs aria-label="업적 유형">
            {Object.entries(ACHIEVEMENT_SCOPES).map(([key, label]) =>
                <Button as={Link} key={key} to={scopePath(key)} aria-current={scope === key ? "page" : undefined}>{label}{listing && <small>{completionCount(listing.items.filter((item) => item.scope === key))}</small>}</Button>)}
        </Tabs>}
        <Filters aria-label="업적 필터">
            <label>업적 검색<Input type="search" value={query} placeholder="이름 또는 조건 검색" onChange={(event) => handleFilter("q", event.target.value)} /></label>
            <label>카테고리<Select aria-label="카테고리" value={category} onChange={(event) => handleFilter("category", event.target.value)}>
                <option value="">전체 카테고리</option>
                {Object.entries(ACHIEVEMENT_CATEGORIES).map(([key, label]) => <option key={key} value={key}>{label} {completionCount(scoped.filter((item) => item.category === key))}</option>)}
            </Select></label>
            <label>상태<Select aria-label="상태" value={status} onChange={(event) => handleFilter("status", event.target.value)}>
                <option value="">전체 상태</option>
                {Object.entries(ACHIEVEMENT_STATES).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
            </Select></label>
            <label>정렬<Select aria-label="정렬" value={sort} onChange={(event) => handleFilter("sort", event.target.value)}>
                <option value="">기본순</option><option value="available">달성 가능순</option><option value="progress">진행률 높은 순</option>
            </Select></label>
            <Button type="button" onClick={() => setAttempt((value) => value + 1)} disabled={busy} aria-label="업적 새로고침">
                <RotateCw size={17} aria-hidden="true" />
            </Button>
        </Filters>
        {loadError && <Notice role="alert">{loadError}</Notice>}
        {claimError && <Notice role="alert">{claimError}</Notice>}
        {pending && <Row><Button disabled={busy} onClick={() => handleClaim(pending.id)}>{busy ? "결과 확인 중…" : "보상 수령 결과 확인"}</Button></Row>}
        {feedback && <Notice role="status">{feedback}</Notice>}
        {(!listing && !loadError) && <Muted role="status">업적을 확인하는 중입니다.</Muted>}
        {listing?.backfillPending && <Muted role="status">이전 플레이 기록을 반영하고 있습니다. 일부 업적의 진행도가 변경될 수 있습니다.</Muted>}
        {items?.length === 0 && <Empty>
            <Trophy size={24} aria-hidden="true" />
            <h2>{listing.summary.total === 0 ? "아직 등록된 업적이 없습니다." : "조건에 맞는 업적이 없습니다."}</h2>
            {listing.summary.total === 0 && <Muted>업적 목록을 준비 중입니다.</Muted>}
        </Empty>}
        {items?.length > 0 && <Cards>
            {items.map((item) => <AchievementCard key={item.id} item={item} owner={id} onClaim={handleClaim}
                disabled={busy || Boolean(pending)} claiming={busy && pending?.id === item.id} />)}
        </Cards>}
    </Stack>;
};

export const AchievementsPage = () => {
    const { room, syncRoom } = useRoom();
    return <AchievementList key={room.id} id={room.id} syncRoom={syncRoom} personalOnly={room.multiplayer} />;
};

const Header = styled(Row)`justify-content: space-between; align-items: flex-start; > div { display: grid; gap: 7px; } svg { color: ${({ theme }) => theme.primary}; }`;
const Summary = styled.dl`
    display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 1px; margin: 0; overflow: hidden;
    border: 1px solid ${({ theme }) => theme.border}; border-radius: 12px; background: ${({ theme }) => theme.border};
    div { display: grid; gap: 2px; padding: 9px 13px; background: ${({ theme }) => theme.surface}; }
    div:last-child { grid-column: 1 / -1; }
    dt { color: ${({ theme }) => theme.muted}; font-size: .875rem; }
    dd { margin: 0; font-size: 1.22rem; font-weight: 750; font-variant-numeric: tabular-nums; }
    @media (min-width: ${breakpoint.tablet}) {
        grid-template-columns: repeat(5, minmax(0, 1fr));
        div:last-child { grid-column: auto; }
    }
`;
const RewardBar = styled(Panel)`display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap;`;
const Tabs = styled.nav`
    display: flex; gap: 8px; a { flex: 1; flex-wrap: wrap; } small { white-space: nowrap; } a[aria-current] { color: ${({ theme }) => theme.primary}; border-color: ${({ theme }) => theme.primary}; }
    @media (min-width: ${breakpoint.tablet}) { a { flex: initial; min-width: 135px; } }
`;
const Filters = styled.div`
    display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 9px; align-items: end;
    input, select, label { min-width: 0; } label { display: grid; gap: 4px; color: ${({ theme }) => theme.muted}; font-size: .875rem; }
    @media (min-width: ${breakpoint.tablet}) { grid-template-columns: minmax(140px, 2fr) repeat(3, minmax(105px, 1fr)) auto; }
`;
const Empty = styled(Panel)`display: grid; justify-items: center; text-align: center; gap: 8px; padding-block: clamp(24px, 5vw, 54px); svg { color: ${({ theme }) => theme.muted}; }`;
const Cards = styled.div`display: grid; gap: 12px; @media (min-width: ${breakpoint.tablet}) { grid-template-columns: repeat(2, minmax(0, 1fr)); }`;
