import { BrowserRouter, Link, Navigate, Route, Routes } from "react-router-dom";

import { RoomProvider, useRoom } from "@/contexts/RoomContext";
import { Layout } from "@/layouts/Layout";
import { GamePage } from "@/pages/GamePage";
import { GuidePage } from "@/pages/GuidePage";
import { HomePage } from "@/pages/HomePage";
import { JoinPage } from "@/pages/JoinPage";
import { LobbyPage } from "@/pages/LobbyPage";
import { StatisticsPage } from "@/pages/StatisticsPage";
import { Button, Notice, Stack } from "@/styles/theme";

const Gate = ({ page, children }) => {
    const { room, status } = useRoom();
    if (!room && status === "loading") return <p role="status">테이블을 확인하는 중…</p>;
    if (!room && page !== "join" && status === "offline") return <Notice role="status">서버에 다시 연결하는 중입니다.</Notice>;
    if (!room && page !== "join") return <Navigate replace to="/join" />;
    if (room && (page === "join" || (page !== "statistics" && page !== (room.game ? "game" : "lobby")))) return <Navigate replace to={room.game ? "/game" : "/lobby"} />;
    return children;
};

export const App = () => <BrowserRouter><RoomProvider><Routes>
    <Route element={<Layout />}>
        <Route index element={<HomePage />} />
        <Route path="guide" element={<GuidePage />} />
        <Route path="join" element={<Gate page="join"><JoinPage /></Gate>} />
        <Route path="lobby" element={<Gate page="lobby"><LobbyPage /></Gate>} />
        <Route path="game" element={<Gate page="game"><GamePage /></Gate>} />
        <Route path="statistics" element={<Gate page="statistics"><StatisticsPage /></Gate>} />
        <Route path="*" element={<Stack><h1>페이지를 찾을 수 없습니다</h1><div><Button as={Link} to="/">홈으로</Button></div></Stack>} />
    </Route>
</Routes></RoomProvider></BrowserRouter>;
