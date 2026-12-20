import { lazy, Suspense, useEffect, useState } from "react";
import { BrowserRouter, Link, Navigate, Route, Routes, useLocation } from "react-router-dom";

import { api, errorText } from "@/apis/client";
import { RoomProvider, useRoom } from "@/contexts/RoomContext";
import { Layout } from "@/layouts/Layout";
import { GamePage } from "@/pages/GamePage";
import { HomePage } from "@/pages/HomePage";
import { JoinPage } from "@/pages/JoinPage";
import { LobbyPage } from "@/pages/LobbyPage";
import { SettingsPage } from "@/pages/SettingsPage";
import { ShopPage } from "@/pages/ShopPage";
import { StatisticsPage } from "@/pages/StatisticsPage";
import { Button, Notice, Stack } from "@/styles/theme";

const GuidePage = lazy(() => import("@/pages/GuidePage").then(({ GuidePage }) => ({ default: GuidePage })));
const SpectatePage = lazy(() => import("@/pages/SpectatePage").then(({ SpectatePage }) => ({ default: SpectatePage })));
const AchievementsPage = lazy(() => import("@/pages/AchievementsPage").then(({ AchievementsPage }) => ({ default: AchievementsPage })));
const MemberApp = lazy(() => import("@/multiplayer/MemberApp").then(({ MemberApp }) => ({ default: MemberApp })));
const MemberWatch = lazy(() => import("@/multiplayer/MemberWatch").then(({ MemberWatch }) => ({ default: MemberWatch })));

const Gate = ({ page, children }) => {
    const { room, status } = useRoom();
    const { state, search } = useLocation();
    if (!room && status === "loading") return <p role="status">테이블을 확인하는 중…</p>;
    if (!room && page !== "join" && status === "offline") return <Notice role="status">서버에 다시 연결하는 중입니다.</Notice>;
    if (!room && page !== "join") return <Navigate replace to="/join"
        state={page === "settings" || page === "achievements" ? { returnTo: `/${page}${search}` } : undefined} />;
    if (room) {
        const table = room.game ? "game" : "lobby";
        const returnTo = state?.returnTo;
        if (page === "join") return <Navigate replace to={/^\/(settings|achievements)(\?[^#]*)?$/.test(returnTo) || /^\/shop\/(special-abilities|inventory|cosmetics|chips)$/.test(returnTo)
            ? returnTo : `/${table}`} />;
        if (!["settings", "statistics", "achievements", table].includes(page)) return <Navigate replace to={`/${table}`} />;
    }
    return children;
};

const LegacyApp = () => <BrowserRouter><Routes>
    <Route path="spectate" element={<Suspense fallback={<p role="status">현황판을 여는 중…</p>}><SpectatePage /></Suspense>} />
    <Route element={<RoomProvider><Layout /></RoomProvider>}>
        <Route index element={<HomePage />} />
        <Route path="guide/:documentId?" element={<Suspense fallback={<p role="status">가이드를 여는 중…</p>}><GuidePage /></Suspense>} />
        <Route path="shop/:category?" element={<ShopPage />} />
        <Route path="join" element={<Gate page="join"><JoinPage /></Gate>} />
        <Route path="lobby" element={<Gate page="lobby"><LobbyPage /></Gate>} />
        <Route path="game" element={<Gate page="game"><GamePage /></Gate>} />
        <Route path="statistics" element={<Gate page="statistics"><StatisticsPage /></Gate>} />
        <Route path="achievements" element={<Gate page="achievements">
            <Suspense fallback={<p role="status">업적을 확인하는 중입니다.</p>}><AchievementsPage /></Suspense>
        </Gate>} />
        <Route path="settings" element={<Gate page="settings"><SettingsPage /></Gate>} />
        <Route path="*" element={<Stack><h1>페이지를 찾을 수 없습니다</h1><div><Button as={Link} to="/">홈으로</Button></div></Stack>} />
    </Route>
</Routes></BrowserRouter>;

export const App = () => {
    const [mode, setMode] = useState(null);
    const [problem, setProblem] = useState("");
    const [retry, setRetry] = useState(0);
    useEffect(() => {
        const controller = new AbortController();
        api("service", { signal: controller.signal }).then(({ multiplayer }) => setMode(multiplayer ? "member" : "legacy")).catch((failure) => {
            if (!controller.signal.aborted) setProblem(errorText(failure));
        });
        return () => controller.abort();
    }, [retry]);
    if (mode === "legacy") return <LegacyApp />;
    if (mode === "member") return <Suspense fallback={<p role="status">블랙잭을 여는 중입니다.</p>}><BrowserRouter><Routes>
        <Route path="spectate" element={<MemberWatch />} />
        <Route path="*" element={<MemberApp />} />
    </Routes></BrowserRouter></Suspense>;
    if (problem) return <Stack><Notice role="alert">{problem}</Notice><Button onClick={() => { setProblem(""); setRetry((value) => value + 1); }}>다시 연결</Button></Stack>;
    return <p role="status">블랙잭을 여는 중입니다.</p>;
};
