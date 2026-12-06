import { BookOpen, Play, Settings, Trophy, Tv } from "lucide-react";
import { Link } from "react-router-dom";
import styled from "styled-components";

import { Cards, PlayingCard } from "@/components/game/PlayingCard";
import { GoldAmount } from "@/components/game/GoldAmount";
import { ChipAccrual } from "@/components/shop/ChipAccrual";
import { APP_NAME, formatChips } from "@/constants/app";
import { useRoom } from "@/contexts/RoomContext";
import { breakpoint, Button, Muted, Row, Stack } from "@/styles/theme";

export const HomePage = () => {
    const { room, syncRoom } = useRoom();
    const player = room?.players.find(({ id }) => id === room.id);
    return <Hero>
        <Stack>
            <Label>2인용 온라인 블랙잭</Label>
            <Title>{APP_NAME}</Title>
            <Muted>둘만의 테이블에서 가상 칩을 걸고 상대 플레이어와 승부하세요.</Muted>
            {player && <Row><strong>{player.name}</strong><span>{formatChips(player.chips)}칩</span><GoldAmount value={player.gold} /></Row>}
            {player && <ChipAccrual key={room.id} id={room.id} {...room.economy}
                observedAt={room.observedAt} observedTick={room.observedTick} onRefresh={syncRoom} />}
            <Row><Button as={Link} to={room?.game ? "/game" : "/join"} $primary><Play size={17} />{room?.game ? "게임 이어하기" : "게임 접속"}</Button>
                <Button as={Link} to="/spectate"><Tv size={17} aria-hidden="true" />실시간 관전하기</Button>
                <Button as={Link} to="/guide"><BookOpen size={17} />게임 방법</Button><Button as={Link} to="/achievements"><Trophy size={17} aria-hidden="true" />업적</Button>
                <Button as={Link} to="/settings"><Settings size={17} />설정</Button></Row>
        </Stack>
        <Art aria-hidden="true"><Cards><PlayingCard card={{ rank: "A", suit: "♠" }} /><PlayingCard card={{ rank: "K", suit: "♥" }} /></Cards></Art>
    </Hero>;
};

const Hero = styled.section`
    min-height: min(550px, 72dvh); display: grid; align-items: center; gap: 32px; padding: clamp(16px, 5vw, 64px) 0;
    @media (min-width: ${breakpoint.tablet}) { grid-template-columns: 1.2fr 1fr; }
`;
const Title = styled.h1`font-size: clamp(2.8rem, 8vw, 4.3rem); letter-spacing: -.07em;`;
const Label = styled.p`color: ${({ theme }) => theme.primary}; font-weight: 700; font-size: .875rem;`;
const Art = styled.div`
    display: grid; place-items: center; min-height: 200px; --card-width: clamp(92px, 20vw, 142px);
    > div { padding: 28px; isolation: isolate; }
    [role="img"]:first-child { transform: translateX(12px) rotate(-12deg); }
    [role="img"]:last-child { transform: translate(-9px, 12px) rotate(12deg); }
`;
