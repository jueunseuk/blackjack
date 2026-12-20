import { useCallback, useEffect, useState } from "react";
import { Club } from "lucide-react";
import { Link, NavLink, Route, Routes, useLocation } from "react-router-dom";
import styled from "styled-components";

import { DEFAULT_CARD_STYLES } from "../../shared/cosmetics.js";
import { api, errorText, newRequestId } from "@/apis/client";
import { InfoDialog } from "@/components/InfoDialog";
import { ChipAmount } from "@/components/game/ChipAmount";
import { GoldAmount } from "@/components/game/GoldAmount";
import { RoomLobby } from "@/multiplayer/RoomLobby";
import { MemberGuide } from "@/multiplayer/MemberGuide";
import { RoomContext } from "@/contexts/RoomContext";
import { AchievementsPage } from "@/pages/AchievementsPage";
import { ShopPage } from "@/pages/ShopPage";
import { StatisticsPage } from "@/pages/StatisticsPage";
import { Button, Input, Muted, Notice, Panel, Row, Stack } from "@/styles/theme";

export const MemberApp = () => {
    const [account, setAccount] = useState(null);
    const [loading, setLoading] = useState(true);
    const [mode, setMode] = useState("login");
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const [portfolio, setPortfolio] = useState(null);
    const [statistics, setStatistics] = useState(null);
    const location = useLocation();
    const signup = mode === "register";
    const handleWallet = useCallback((wallet) => setAccount((previous) => previous &&
        (previous.wallet.chips !== wallet.chips || previous.wallet.gold !== wallet.gold) ? { ...previous, wallet } : previous), []);
    const syncRoom = useCallback(async () => {
        const wallet = await api("shop/inventory");
        setPortfolio({ ...wallet, observedTick: performance.now() });
        handleWallet({ chips: wallet.chips, gold: wallet.gold });
    }, [handleWallet]);

    useEffect(() => {
        const controller = new AbortController();
        api("auth/session", { signal: controller.signal }).then(setAccount).catch((failure) => {
            if (!controller.signal.aborted && failure.status !== 401) setError(errorText(failure));
        }).finally(() => {
            if (!controller.signal.aborted) setLoading(false);
        });
        return () => controller.abort();
    }, []);

    const accountId = account?.profile.id;
    useEffect(() => {
        if (!accountId || !["/statistics", "/achievements", "/shop"].some((path) => location.pathname.startsWith(path))) return;
        const controller = new AbortController();
        const request = async () => {
            try {
                if (location.pathname === "/statistics") {
                    const data = await api("statistics", { signal: controller.signal });
                    if (!controller.signal.aborted) setStatistics(data);
                } else {
                    const wallet = await api("shop/inventory", { signal: controller.signal });
                    if (!controller.signal.aborted) {
                        setPortfolio({ ...wallet, observedTick: performance.now() });
                        handleWallet({ chips: wallet.chips, gold: wallet.gold });
                    }
                }
            } catch (failure) {
                if (!controller.signal.aborted) setError(errorText(failure));
            }
        };
        request();
        return () => controller.abort();
    }, [accountId, location.pathname, handleWallet]);

    const handleSubmit = async (event) => {
        event.preventDefault();
        const form = event.currentTarget;
        const body = Object.fromEntries(new FormData(form));
        if (signup && body.password !== body.confirmation) {
            setError("비밀번호 확인이 일치하지 않습니다.");
            return;
        }
        setError("");
        setBusy(true);
        try {
            setAccount(await api(`auth/${mode}`, { method: "POST", body }));
            form.reset();
        } catch (failure) {
            setError(errorText(failure));
        } finally {
            setBusy(false);
        }
    };

    const handleLogout = async () => {
        setBusy(true);
        setError("");
        try {
            await api("auth/logout", { method: "POST", body: {} });
            setAccount(null);
            setPortfolio(null);
            setStatistics(null);
            setMode("login");
        } catch (failure) {
            setError(errorText(failure));
        } finally {
            setBusy(false);
        }
    };

    const handleMode = () => {
        setMode(signup ? "login" : "register");
        setError("");
    };

    const room = account && {
        multiplayer: true, id: account.profile.id, specialAbilities: portfolio?.specialAbilities ?? {},
        cosmetics: portfolio?.cosmetics ?? { ownedAnimals: [], equippedCardStyles: DEFAULT_CARD_STYLES }, economy: portfolio?.economy,
        observedAt: portfolio?.observedAt, observedTick: portfolio?.observedTick, revision: portfolio?.revision ?? 0,
        players: [{ ...statistics?.player, ...account.profile, ...account.wallet }],
        historyGeneration: statistics?.historyGeneration ?? 0, historyCount: statistics?.historyCount ?? 0,
        gameHistoryCount: statistics?.gameHistoryCount ?? 0
    };

    return <>
        <Header><Brand to="/"><Club fill="currentColor" size={23} aria-hidden="true" />BLACKJACK</Brand>
            <Navigation aria-label="주 메뉴">
                {account && <><NavLink to="/">게임방</NavLink><NavLink to="/shop">상점</NavLink><NavLink to="/achievements">업적</NavLink>
                    <NavLink to="/statistics">전적</NavLink><NavLink to="/settings">계정 설정</NavLink></>}
                <NavLink to="/guide">가이드</NavLink><NavLink to="/spectate">관전</NavLink>
            </Navigation>
            {account && <Button onClick={handleLogout} disabled={busy}>로그아웃</Button>}</Header>
        <Main>
            {location.pathname.startsWith("/guide") ? <Routes><Route path="/guide/*" element={<MemberGuide />} /></Routes> :
                loading ? <p role="status">계정을 확인하는 중입니다.</p> : account ? <RoomContext.Provider value={{ room, status: "online", syncRoom }}>
                    {error && <Notice role="alert">{error}</Notice>}
                    <Routes>
                        <Route path="shop/:category?" element={<ShopPage />} />
                        <Route path="achievements" element={<AchievementsPage />} />
                        <Route path="statistics" element={<StatisticsPage />} />
                        <Route path="settings" element={<ProfileSettings key={account.profile.id} account={account} onAccount={setAccount} />} />
                        <Route path="*" element={<Stack>
                            <h1>{account.profile.name}님의 블랙잭</h1>
                            <Panel><h2>내 지갑</h2><Row><ChipAmount value={account.wallet.chips} /><GoldAmount value={account.wallet.gold} /></Row></Panel>
                            <RoomLobby key={account.profile.id} onWallet={handleWallet} />
                        </Stack>} />
                    </Routes>
                </RoomContext.Provider> : <FormCard>
                <Stack as="form" key={mode} onSubmit={handleSubmit}>
                    <h1>{signup ? "회원가입" : "로그인"}</h1>
                    <label>아이디<Input name="login" required autoComplete="username" pattern="[A-Za-z0-9_]{4,24}" minLength={4} maxLength={24} autoCapitalize="none" /></label>
                    {signup && <label>닉네임<Input name="nickname" required autoComplete="nickname" minLength={2} maxLength={16} /></label>}
                    <label>비밀번호<Input name="password" type="password" required autoComplete={signup ? "new-password" : "current-password"}
                        minLength={signup ? 12 : undefined} maxLength={128} /></label>
                    {signup && <label>비밀번호 확인<Input name="confirmation" type="password" required autoComplete="new-password" minLength={12} maxLength={128} /></label>}
                    {signup && <Muted>아이디는 영문·숫자·밑줄 4~24자, 비밀번호는 12자 이상입니다.</Muted>}
                    {error && <Notice role="alert">{error}</Notice>}
                    <Button $primary disabled={busy}>{busy ? "확인 중…" : signup ? "계정 만들기" : "로그인"}</Button>
                    <Button type="button" onClick={handleMode} disabled={busy}>{signup ? "로그인으로 돌아가기" : "회원가입"}</Button>
                </Stack>
            </FormCard>}
        </Main>
    </>;
};

const ProfileSettings = ({ account, onAccount }) => {
    const [name, setName] = useState(account.profile.name);
    const [feedback, setFeedback] = useState("");
    const [error, setError] = useState("");
    const [busy, setBusy] = useState(false);
    const handleSave = async (event) => {
        event.preventDefault();
        setBusy(true);
        setFeedback("");
        setError("");
        try {
            const next = await api("auth/profile", { method: "POST", body: { nickname: name } });
            onAccount(next);
            setName(next.profile.name);
            setFeedback("닉네임을 저장했습니다.");
        } catch (failure) {
            setError(errorText(failure));
        } finally {
            setBusy(false);
        }
    };
    return <FormCard><Stack as="form" onSubmit={handleSave}>
        <h1>계정 설정</h1>
        <label>닉네임<Input required minLength={2} maxLength={16} value={name} onChange={(event) => setName(event.target.value)} /></label>
        {error && <Notice role="alert">{error}</Notice>}{feedback && <Notice role="status">{feedback}</Notice>}
        <Button $primary disabled={busy}>닉네임 저장</Button>
    </Stack><MemberStatisticsReset /></FormCard>;
};

const MemberStatisticsReset = () => {
    const [requestId, setRequestId] = useState(null);
    const [open, setOpen] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const [done, setDone] = useState(false);
    const handleReset = async (event) => {
        event.preventDefault();
        const id = requestId ?? newRequestId();
        const password = new FormData(event.currentTarget).get("password");
        setRequestId(id);
        setBusy(true);
        setError("");
        try {
            await api("settings/reset/statistics", { method: "POST", body: { requestId: id, password } });
            setRequestId(null);
            setDone(true);
            setOpen(false);
        } catch (failure) {
            setError(errorText(failure));
            if (failure.status < 500) setRequestId(null);
        } finally {
            setBusy(false);
        }
    };
    return <Stack>
        <Button $danger onClick={() => { setDone(false); setError(""); setOpen(true); }}>내 게임 전적 초기화</Button>
        {done && <Notice role="status">내 누적 통계와 전적 보기를 초기화했습니다.</Notice>}
        {open && <InfoDialog title="내 게임 전적 초기화" onDismiss={() => setOpen(false)}>
            <Stack as="form" onSubmit={handleReset}>
                <p>내 전적과 누적 통계를 지금부터 새로 기록합니다. 칩, 골드, 업적과 상점 보관함은 그대로 유지됩니다.</p>
                <label>현재 비밀번호<Input name="password" type="password" autoComplete="current-password" required maxLength={128} /></label>
                {error && <Notice role="alert">{error}</Notice>}
                <Button $danger disabled={busy}>{requestId && !busy ? "같은 초기화 요청 확인" : "내 전적 초기화"}</Button>
            </Stack>
        </InfoDialog>}
    </Stack>;
};

const Header = styled.header`
    min-height: 64px; display: flex; flex-wrap: wrap; align-items: center; gap: 10px; padding: 8px max(16px, (100vw - 1080px) / 2);
    border-bottom: 1px solid ${({ theme }) => theme.border}; background: ${({ theme }) => theme.surface};
    > svg { color: ${({ theme }) => theme.primary}; } > button { margin-left: auto; white-space: nowrap; }
`;
const Brand = styled(Link)`display: flex; align-items: center; gap: 7px; font-weight: 850; svg { color: ${({ theme }) => theme.primary}; }`;
const Navigation = styled.nav`
    display: flex; gap: 3px 12px; flex-wrap: wrap; color: ${({ theme }) => theme.muted}; font-size: .9rem;
    a { display: inline-flex; align-items: center; min-height: 40px; }
    [aria-current="page"] { color: ${({ theme }) => theme.primary}; }
`;
const Main = styled.main`width: min(100%, 1080px); margin: 0 auto; padding: clamp(20px, 5vw, 52px) 16px;`;
const FormCard = styled(Panel)`width: min(100%, 460px); margin: 0 auto; label { display: grid; gap: 6px; }`;
