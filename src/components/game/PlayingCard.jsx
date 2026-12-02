import styled, { css, keyframes } from "styled-components";

export const PlayingCard = ({ card, hidden = false, animate = false }) => (
    <Card role="img" aria-label={hidden ? "비공개 카드" : `${card.rank} ${card.suit}`} $animate={animate} $hidden={hidden} $red={!hidden && ["♥", "♦"].includes(card.suit)}>
        {!hidden && <Corner aria-hidden="true">{card.rank}<br />{card.suit}</Corner>}
        <Mark aria-hidden="true">{hidden ? "♠" : card.suit}</Mark>
    </Card>
);

export const Cards = styled.div`display: flex; justify-content: center; flex-wrap: wrap; gap: 5px; min-width: 0;`;
const arrive = keyframes`from { opacity: 0; transform: translateY(-5px); } to { opacity: 1; transform: translateY(0); }`;
const Card = styled.span`
    flex: 0 0 auto; width: var(--card-width, clamp(42px, 13vw, 68px)); aspect-ratio: 5/7; position: relative;
    border-radius: 6px; display: grid; place-items: center;
    color: ${({ $red, $hidden }) => $hidden ? "#76c3a9" : $red ? "#be3548" : "#17191e"};
    background: ${({ $hidden }) => $hidden ? "repeating-linear-gradient(135deg, #1b3834 0 3px, #214540 3px 5px)" : "#f5f5f5"};
    border: 1px solid ${({ $hidden }) => $hidden ? "#458479" : "#d7d7d7"};
    box-shadow: 0 2px 4px #0003;
    ${({ $animate }) => $animate && css`animation: ${arrive} 180ms ease-out;`}
`;
const Corner = styled.span`position: absolute; left: 10%; top: 8%; font: 700 .76rem/.9 system-ui;`;
const Mark = styled.span`font-size: clamp(1.35rem, 4vw, 2.25rem); line-height: 1;`;
