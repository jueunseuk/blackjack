import styled, { keyframes } from "styled-components";

import { ABILITY_CATALOG, ABILITY_LABELS, SPECIAL_ABILITY } from "../../../shared/abilities.js";
import { AbilityCard } from "@/components/abilities/AbilityCard";

export const isSpecialCue = (event) => ABILITY_CATALOG[event.ability]?.category === SPECIAL_ABILITY;

export const AbilitySpotlight = ({ event, name, mine, large, duration, rulesVersion }) => {
    if (!event || !Object.hasOwn(ABILITY_CATALOG, event.ability)) return null;
    const label = ABILITY_LABELS[ABILITY_CATALOG[event.ability].category];
    return <Spotlight key={event.sequence} $large={large} $duration={duration} role="status" aria-label={`${name} ${label} 사용`}>
        <div><b>{label}</b><strong>{name}{large ? "" : mine ? " · 내 능력" : " · 상대 능력"}</strong></div>
        <AbilityCard type={event.ability} rulesVersion={rulesVersion} />
        <p>{event.pending ? "대상 지정 · 정산 시 발동 판정" : event.ability === "choice" ? "능력 사용 · 후보 선택 중" : "능력 사용 확정"}</p>
    </Spotlight>;
};

const enter = keyframes`0% { opacity: 0; transform: scale(.88); } 16%, 82% { opacity: 1; transform: none; } 100% { opacity: 0; transform: scale(.98); }`;
const Spotlight = styled.aside`
    position: fixed; inset: 0; z-index: 8; display: grid; gap: .65rem; place-content: center; justify-items: center; pointer-events: none;
    background: radial-gradient(ellipse at 50% 50%, #071318b8, #03081062 60%, #03081023);
    text-align: center; animation: ${enter} ${({ $duration }) => $duration}ms ease-out both;
    > div { display: grid; gap: .2em; }
    b { color: #f5dca0; letter-spacing: .12em; }
    > div > strong { font-size: ${({ $large }) => $large ? "clamp(1.5rem, 2.4vw, 5rem)" : "1.2rem"}; }
    article { width: ${({ $large }) => $large ? "clamp(165px, 17vw, 650px)" : "min(55vw, 210px)"}; text-align: left; }
    article > div { gap: .42em; padding: .8em; }
    article > div > span:nth-child(2) { height: ${({ $large }) => $large ? "clamp(65px, 8vh, 165px)" : "65px"}; }
    article strong { font-size: ${({ $large }) => $large ? "clamp(1.2rem, 2.2vw, 4.5rem)" : "1.2rem"}; }
    article small, article span { font-size: ${({ $large }) => $large ? "clamp(.75rem, 1.05vw, 2.1rem)" : "inherit"}; }
`;
