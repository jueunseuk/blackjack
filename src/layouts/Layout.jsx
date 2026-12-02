import { Club, Wifi, WifiOff } from "lucide-react";
import { Link, Outlet } from "react-router-dom";
import styled from "styled-components";

import { APP_NAME } from "@/constants/app";
import { useRoom } from "@/contexts/RoomContext";
import { Notice } from "@/styles/theme";

export const Layout = () => {
    const { room, status, error } = useRoom();
    return <>
        <Header><Bar>
            <Brand to={room ? room.game ? "/game" : "/lobby" : "/"}><Club size={22} fill="currentColor" /><span>{APP_NAME}</span></Brand>
            <Nav aria-label="주 메뉴">
                {room && <Link to="/statistics">전적</Link>}
                <Link to="/guide">게임 방법</Link>
                {room && <Connection aria-live="polite">{status === "online" ? <Wifi size={17} /> : <WifiOff size={17} />}{status === "online" ? "연결됨" : "재연결 중"}</Connection>}
            </Nav>
        </Bar></Header>
        <Main>{room && error && <Notice role="alert">{error}</Notice>}<Outlet /></Main>
    </>;
};

const Header = styled.header`border-bottom: 1px solid ${({ theme }) => theme.border}; background: ${({ theme }) => theme.surface};`;
const Bar = styled.div`min-height: 62px; max-width: 1080px; margin: 0 auto; padding: 0 16px; display: flex; gap: 10px; align-items: center; justify-content: space-between;`;
const Brand = styled(Link)`display: flex; align-items: center; gap: 8px; min-height: 44px; font-size: 1.17rem; font-weight: 800; letter-spacing: -.03em; svg { color: ${({ theme }) => theme.primary}; }`;
const Nav = styled.nav`display: flex; align-items: center; gap: clamp(8px, 2.4vw, 24px); font-size: .875rem; color: ${({ theme }) => theme.muted}; a { display: grid; align-items: center; min-height: 44px; }`;
const Connection = styled.span`display: flex; align-items: center; gap: 4px; white-space: nowrap; svg { color: ${({ theme }) => theme.primary}; } @media (max-width: 365px) { svg { display: none; } }`;
const Main = styled.main`max-width: 1080px; margin: 0 auto; padding: clamp(20px, 4vw, 48px) 16px calc(24px + env(safe-area-inset-bottom)); display: grid; gap: 16px;`;
