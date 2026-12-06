import { useEffect, useRef } from "react";
import { Club, Settings, ShoppingBag, Wifi, WifiOff } from "lucide-react";
import { Link, NavLink, Outlet, useLocation } from "react-router-dom";
import styled, { keyframes } from "styled-components";

import { AchievementToast } from "@/components/achievements/AchievementToast";
import { APP_NAME } from "@/constants/app";
import { useRoom } from "@/contexts/RoomContext";
import { motion, Notice } from "@/styles/theme";

export const Layout = () => {
    const { room, status, error } = useRoom();
    const { pathname } = useLocation();
    const lastError = useRef("");
    const activeError = room && error ? error : "";
    useEffect(() => {
        if (activeError) lastError.current = activeError;
    }, [activeError]);
    return <>
        <Header><Bar>
            <Brand to="/"><Club size={22} fill="currentColor" /><span>{APP_NAME}</span></Brand>
            <Nav aria-label="주 메뉴">
                {room && <Link to="/statistics">전적</Link>}
                <NavLink to="/guide">게임 방법</NavLink>
                <ShopLink to="/shop" aria-label="상점" title="상점"><ShoppingBag size={17} aria-hidden="true" /><span>상점</span></ShopLink>
                {room && pathname !== "/" && <Link to="/settings" aria-label="설정" title="설정" aria-current={pathname === "/settings" ? "page" : undefined}><Settings size={17} aria-hidden="true" /></Link>}
                {room && <Connection aria-live="polite">{status === "online" ? <Wifi size={17} /> : <WifiOff size={17} />}{status === "online" ? "연결됨" : "재연결 중"}</Connection>}
            </Nav>
        </Bar></Header>
        <Main>
            <AlertFrame $open={Boolean(activeError)} aria-hidden={!activeError}>
                <AlertClip>{(activeError || lastError.current) && <Notice role={activeError ? "alert" : undefined}>{activeError || lastError.current}</Notice>}</AlertClip>
            </AlertFrame>
            {room?.notice && <RoomNotice role="status">{room.notice}</RoomNotice>}
            <PageContent key={pathname}><Outlet /></PageContent>
        </Main>
        {room && <AchievementToast key={room.id} id={room.id} notices={room.achievementNotices} />}
    </>;
};

const Header = styled.header`border-bottom: 1px solid ${({ theme }) => theme.border}; background: ${({ theme }) => theme.surface};`;
const Bar = styled.div`min-height: 62px; max-width: 1080px; margin: 0 auto; padding: 0 clamp(10px, 4vw, 16px); display: flex; gap: 8px; align-items: center; justify-content: space-between;`;
const Brand = styled(Link)`display: flex; align-items: center; gap: 8px; min-height: 44px; font-size: 1.17rem; font-weight: 800; letter-spacing: -.03em; svg { color: ${({ theme }) => theme.primary}; }`;
const Nav = styled.nav`display: flex; align-items: center; gap: clamp(8px, 2.4vw, 24px); font-size: .875rem; color: ${({ theme }) => theme.muted}; a { display: grid; place-items: center; min-height: 44px; } a[aria-current="page"] { color: ${({ theme }) => theme.primary}; }`;
const ShopLink = styled(NavLink)`
    && { display: inline-flex; align-items: center; gap: 5px; }
    span { display: none; @media (min-width: 480px) { display: inline; } }
`;
const Connection = styled.span`display: flex; align-items: center; gap: 4px; white-space: nowrap; svg { color: ${({ theme }) => theme.primary}; } @media (max-width: 365px) { svg { display: none; } }`;
const Main = styled.main`max-width: 1080px; margin: 0 auto; padding: clamp(20px, 4vw, 48px) 16px calc(24px + env(safe-area-inset-bottom)); display: grid;`;
const arrive = keyframes`from { opacity: 0; } to { opacity: 1; }`;
const PageContent = styled.div`min-width: 0; animation: ${arrive} ${motion.ui}ms ${motion.ease};`;
const RoomNotice = styled(Notice)`margin-bottom: 12px;`;
const AlertFrame = styled.div`
    display: grid; grid-template-rows: ${({ $open }) => $open ? "1fr" : "0fr"}; min-width: 0;
    margin-bottom: ${({ $open }) => $open ? "10px" : "0"}; opacity: ${({ $open }) => Number($open)};
    transition: grid-template-rows ${motion.ui}ms ${motion.ease}, margin-bottom ${motion.ui}ms ${motion.ease}, opacity ${motion.ui}ms ${motion.ease};
`;
const AlertClip = styled.div`overflow: hidden; min-height: 0;`;
