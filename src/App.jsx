import { lazy, Suspense } from "react";
import { BrowserRouter, Link, Navigate, Route, Routes, useLocation } from "react-router-dom";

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

export const App = () => <BrowserRouter><Routes>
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
