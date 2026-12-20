import { useState } from "react";
import { BookOpen, Club, History, House, LogOut, Menu, Radio, Settings, Store, Trophy, UsersRound, X } from "lucide-react";
import { Link, NavLink, useLocation } from "react-router-dom";
import styled from "styled-components";

const roomLinks = [[UsersRound, "게임방", "/lobby"], [Store, "상점", "/shop"], [Trophy, "업적", "/achievements"], [History, "전적", "/statistics"]];
const publicLinks = [[BookOpen, "가이드", "/guide"], [Radio, "관전", "/spectate"]];

export const MemberHeader = ({ account, busy, loading, onLogout }) => {
    const { pathname, key } = useLocation();
    const [openAt, setOpenAt] = useState(null);
    const open = openAt === key;
    const destinations = [[House, "홈", "/"], ...(account ? roomLinks : []), ...publicLinks];
    const current = destinations.find(([, , path]) => pathname === path || path !== "/" && pathname.startsWith(path + "/"))?.[1];
    return <Header>
        <Bar>
            <Brand to="/" aria-label="BLACKJACK 홈"><Club fill="currentColor" size={22} aria-hidden="true" />BLACKJACK</Brand>
            <MenuButton type="button" aria-expanded={open} aria-controls="member-navigation" onClick={() => setOpenAt(open ? null : key)}
                onKeyDown={(event) => { if (event.key === "Escape") setOpenAt(null); }}>
                {open ? <X size={19} aria-hidden="true" /> : <Menu size={19} aria-hidden="true" />}<span>{current ?? "메뉴"}</span>
            </MenuButton>
            <Navigation id="member-navigation" aria-label="주 메뉴" $open={open} onKeyDown={(event) => {
                if (event.key === "Escape" && open) {
                    setOpenAt(null);
                    event.currentTarget.parentElement.querySelector("[aria-controls='member-navigation']")?.focus();
                }
            }}>
                {destinations.map(([Icon, name, path]) => <NavItem key={path} to={path} end={path === "/"} onClick={() => setOpenAt(null)}>
                    <Icon size={16} aria-hidden="true" />{name}
                </NavItem>)}
            </Navigation>
            <Account>
                {account ? <>
                    <NavItem to="/settings" aria-label="계정 설정" title={account.profile.name}><Settings size={17} aria-hidden="true" /><ProfileName>{account.profile.name}</ProfileName></NavItem>
                    <IconButton disabled={busy} onClick={onLogout} type="button" aria-label="로그아웃" title="로그아웃"><LogOut size={17} aria-hidden="true" /></IconButton>
                </> : !loading && <NavItem to="/login">로그인</NavItem>}
            </Account>
        </Bar>
    </Header>;
};

const Header = styled.header`border-bottom: 1px solid ${({ theme }) => theme.border}; background: ${({ theme }) => theme.surface};`;
const Bar = styled.div`
    width: min(100%, 1280px); margin-inline: auto; padding: 9px clamp(12px, 3vw, 28px); min-height: 64px;
    display: grid; align-items: center; gap: 6px 10px; grid-template-columns: minmax(0, 1fr) auto auto;
    grid-template-areas: "brand menu account" "nav nav nav";
    @media (min-width: 960px) { grid-template-areas: "brand nav account"; grid-template-columns: auto minmax(0, 1fr) auto; min-height: 72px; gap: 18px; }
`;
const Brand = styled(Link)`
    grid-area: brand; display: flex; align-items: center; justify-self: start; gap: 7px; min-height: 44px;
    font-size: clamp(.94rem, 2.1vw, 1.19rem); font-weight: 850; letter-spacing: -.035em; svg { color: ${({ theme }) => theme.primary}; flex: none; }
`;
const Navigation = styled.nav`
    grid-area: nav; min-width: 0; display: ${({ $open }) => $open ? "grid" : "none"}; grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 5px; padding: 7px 0 3px;
    @media (min-width: 540px) { grid-template-columns: repeat(4, minmax(0, 1fr)); }
    @media (min-width: 960px) { display: flex; justify-content: center; align-items: center; gap: clamp(4px, 1vw, 14px); padding: 0; }
`;
const Account = styled.div`grid-area: account; display: flex; align-items: center; gap: 3px; min-width: 0;`;
const navControl = `
    display: inline-flex; align-items: center; justify-content: center; gap: 6px; border-radius: 8px;
    min-height: 44px; font-size: .85rem; font-weight: 650; white-space: nowrap;
`;
const NavItem = styled(NavLink)`
    ${navControl} padding: 0 clamp(7px, 1vw, 12px); border: 1px solid transparent; color: ${({ theme }) => theme.muted};
    &:hover { background: ${({ theme }) => theme.raised}; color: ${({ theme }) => theme.text}; }
    &:active { opacity: .78; }
    &[aria-current="page"] { border-color: #3fbf9450; background: #3fbf9418; color: #9de6cb; }
`;
const IconButton = styled.button`
    ${navControl} color: ${({ theme }) => theme.text}; border: 1px solid ${({ theme }) => theme.border}; background: ${({ theme }) => theme.raised}; min-width: 44px;
    &:hover { border-color: ${({ theme }) => theme.primary}; }
    &:active { opacity: .78; }
`;
const MenuButton = styled(IconButton)`
    grid-area: menu; padding: 0 8px;
    &[aria-expanded="true"] { border-color: ${({ theme }) => theme.primary}; }
    @media (min-width: 960px) { display: none; }
`;
const ProfileName = styled.span`
    display: none; @media (min-width: 550px) { display: block; max-width: 92px; overflow: hidden; text-overflow: ellipsis; }
`;
