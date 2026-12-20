import { ArrowRight, BookOpen, Radio, Spade, Store, Trophy, UsersRound, Zap } from "lucide-react";
import { Link } from "react-router-dom";
import styled from "styled-components";

import { PlayingCard } from "@/components/game/PlayingCard";
import { Button, Muted } from "@/styles/theme";

const shortcuts = [
    [BookOpen, "게임 가이드", "첫 베팅부터 능력까지", "/guide"],
    [Store, "상점", "스페셜 능력과 카드 스타일", "/shop"],
    [Trophy, "업적", "내 플레이 기록과 보상", "/achievements"],
    [Radio, "실시간 관전", "방 코드로 LIVE BOARD 입장", "/spectate"]
];

export const MemberHome = ({ account, loading }) => <Home>
    <Hero aria-labelledby="member-home-title">
        <HeroCopy>
            <GameType><UsersRound size={17} aria-hidden="true" /> 온라인 멀티플레이 · 2–8인</GameType>
            <Title id="member-home-title">BLACKJACK</Title>
            <Intro>방을 만들거나 코드로 입장해 친구들과 블랙잭을 즐기세요. 능력과 랜덤 이벤트에 맞춰 매 라운드의 전략을 바꿔 보세요.</Intro>
            <Actions>
                {loading ? <Muted role="status">계정을 확인하는 중입니다.</Muted> : account ? <>
                    <Button as={Link} to="/lobby" $primary>게임방으로 <ArrowRight size={17} aria-hidden="true" /></Button>
                    <Button as={Link} to="/settings">내 계정</Button>
                </> : <>
                    <Button as={Link} to="/login" $primary>로그인 <ArrowRight size={17} aria-hidden="true" /></Button>
                    <Button as={Link} to="/register">회원가입</Button>
                </>}
            </Actions>
        </HeroCopy>
        <Table aria-hidden="true">
            <TableMark><Spade size={114} strokeWidth={1} /></TableMark>
            <Fan>
                <PlayingCard card={{ rank: "K", suit: "♥" }} />
                <PlayingCard card={{ rank: "A", suit: "♠" }} />
            </Fan>
        </Table>
    </Hero>
    <Shortcuts aria-labelledby="member-shortcuts">
        <ShortcutTitle id="member-shortcuts"><Zap size={17} aria-hidden="true" /> 바로가기</ShortcutTitle>
        <ShortcutGrid>{shortcuts.map(([Icon, name, description, path]) => <Shortcut key={path} to={path}>
            <Icon size={20} aria-hidden="true" />
            <span><strong>{name}</strong><small>{description}</small></span>
            <ArrowRight size={16} aria-hidden="true" />
        </Shortcut>)}</ShortcutGrid>
    </Shortcuts>
</Home>;

const Home = styled.div`display: grid; gap: clamp(28px, 5vw, 52px);`;
const Hero = styled.section`
    isolation: isolate; position: relative; display: grid; overflow: hidden; align-items: center;
    gap: 12px; padding: clamp(24px, 5vw, 64px); border: 1px solid #355148; border-radius: 24px;
    background: radial-gradient(ellipse at 85% 50%, #20473d, transparent 70%), #192723;
    @media (min-width: 720px) { grid-template-columns: 1.18fr 1fr; min-height: 400px; }
`;
const HeroCopy = styled.div`display: grid; align-content: center; gap: 18px; z-index: 1; min-width: 0;`;
const GameType = styled.p`display: flex; gap: 8px; align-items: center; color: #88d9bc; font-size: .83rem; font-weight: 750;`;
const Title = styled.h1`font-size: clamp(2.45rem, 7vw, 5.5rem); line-height: .98; letter-spacing: -.075em; overflow-wrap: normal;`;
const Intro = styled.p`max-width: 37ch; color: #bdcdc7; font-size: clamp(.94rem, 1.5vw, 1.07rem); line-height: 1.7; word-break: keep-all;`;
const Actions = styled.div`display: flex; flex-wrap: wrap; align-items: center; gap: 10px; margin-top: 4px;`;
const Table = styled.div`
    position: relative; display: grid; place-items: center; min-height: 160px;
    @media (min-width: 720px) { min-height: 280px; }
    &::before { content: ""; position: absolute; inset: 3% -8%; border: 1px solid #84c1ac32; border-radius: 50%; box-shadow: inset 0 0 0 10px #83b9a30c; transform: rotate(-14deg); }
`;
const TableMark = styled.span`position: absolute; right: 1%; color: #8ed8bd35; transform: rotate(13deg);`;
const Fan = styled.div`
    display: flex; align-items: center; padding: 17px 24px; --card-width: clamp(75px, 17vw, 122px); position: relative;
    [role="img"] { box-shadow: 0 15px 28px #0b1714a0; }
    [role="img"]:first-child { transform: rotate(-15deg); margin-right: -18px; }
    [role="img"]:last-child { transform: translateY(-4px) rotate(13deg); }
`;
const Shortcuts = styled.nav`display: grid; gap: 12px;`;
const ShortcutTitle = styled.h2`display: flex; gap: 8px; align-items: center; svg { color: ${({ theme }) => theme.primary}; }`;
const ShortcutGrid = styled.div`
    display: grid; gap: 10px;
    @media (min-width: 420px) { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    @media (min-width: 1000px) { grid-template-columns: repeat(4, minmax(0, 1fr)); }
`;
const Shortcut = styled(Link)`
    display: grid; grid-template-columns: auto minmax(0, 1fr) auto; align-items: center; gap: 10px;
    padding: 16px; border: 1px solid ${({ theme }) => theme.border}; border-radius: 12px; background: ${({ theme }) => theme.surface};
    > svg { color: ${({ theme }) => theme.primary}; }
    strong, small { display: block; } small { color: ${({ theme }) => theme.muted}; font-size: .79rem; }
    &:hover { border-color: ${({ theme }) => theme.primary}; background: ${({ theme }) => theme.raised}; }
`;
