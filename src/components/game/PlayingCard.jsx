import { Merge, Shield } from "lucide-react";
import styled, { css, keyframes } from "styled-components";

import { cardStyleSlot } from "../../../shared/cosmetics.js";
import { cardLabel } from "../../../shared/scoring.js";
import { AnimalSuitArtwork } from "@/components/cosmetics/AnimalSuitArtwork";
import { animalArtwork } from "@/components/cosmetics/animalArtwork";
import { motion } from "@/styles/theme";

export const PlayingCard = ({ card, movement, animal, expression, animate, delay }) => {
    const hidden = card.isHidden === true;
    const fused = !hidden && card.fusionValue != null;
    const negative = !hidden && card.rank?.startsWith("-");
    const slot = cardStyleSlot(card);
    const decorated = !!slot && Object.hasOwn(animalArtwork, animal);
    const effect = !hidden && [card.copy && "복제", card.reversed && "반전", card.nullified && "무효화", !fused && card.points != null && `${card.points}점`, card.shielded && "보호막"].filter(Boolean).join(" · ");
    return <Card role="img" aria-label={hidden ? "비공개 카드" : `${cardLabel(card, " ")}${effect ? ` · ${effect}` : ""}`}
        title={effect || undefined} $movement={movement} $delay={delay} $hidden={hidden} $negative={negative} $decorated={decorated} $fused={fused}
        $shielded={!hidden && card.shielded} $red={!hidden && ["♥", "♦"].includes(card.suit)}>
        {!hidden && !fused && <Corner aria-hidden="true" $decorated={decorated}>{card.rank}<br />{card.suit}</Corner>}
        {!hidden && card.shielded && <ShieldMark size={13} aria-hidden="true" />}
        {fused ? <FusionFace aria-hidden="true"><Merge size={15} /><strong>{card.points ?? card.fusionValue}</strong><small>융합</small></FusionFace>
            : decorated ? <AnimalMark $effect={card.copy || card.points != null} $negative={negative} $tallEars={animal === "RABBIT" || animal === "KITTEN"}><AnimalSuitArtwork key={animate || "still"} animal={animal} slot={slot} expression={expression} animate={!!animate} /></AnimalMark>
            : <Mark aria-hidden="true">{hidden ? "♠" : card.suit}</Mark>}
        {!hidden && !fused && (card.points != null || card.copy) ? <Effect aria-hidden="true" $nullified={card.nullified}>{card.points != null ? `${card.points}점` : "복제"}</Effect>
            : negative && <OppositeCorner aria-hidden="true" $decorated={decorated}>{card.rank}</OppositeCorner>}
    </Card>;
};

export const Cards = styled.div`display: flex; justify-content: center; flex-wrap: wrap; gap: 5px; min-width: 0;`;
const arrive = keyframes`from { opacity: 0; transform: translate(var(--deal-x, 18px), var(--deal-y, -20px)) rotate(-5deg); } to { opacity: 1; transform: none; }`;
const flipAway = keyframes`from { transform: perspective(350px) rotateY(0); } to { transform: perspective(350px) rotateY(90deg); }`;
const flipIn = keyframes`from { transform: perspective(350px) rotateY(-90deg); } to { transform: perspective(350px) rotateY(0); }`;
const pulse = keyframes`from { box-shadow: 0 0 0 3px #e9b85caa; } to { box-shadow: 0 2px 4px #0003; }`;
const erase = keyframes`from { opacity: 1; } 60% { opacity: .45; filter: saturate(.1); } to { opacity: 0; transform: translateY(-8px) scale(.72); }`;
const zero = keyframes`from { box-shadow: 0 0 0 4px #b597fccc; filter: saturate(.3); } to { box-shadow: 0 2px 4px #0003; }`;
const merge = keyframes`to { opacity: 0; transform: translateX(var(--fusion-shift, 12px)) scale(.66); }`;
const movementStyles = {
    CARD_DEALT: css`animation: ${arrive} ${motion.deal}ms ${motion.travel} both;`,
    CARD_DRAWN: css`animation: ${arrive} ${motion.card}ms ${motion.travel} both;`,
    "ability-draw": css`animation: ${arrive} ${motion.card}ms ${motion.travel} both;`,
    "ability-reverse": css`animation: ${pulse} ${motion.card}ms ${motion.ease} both;`,
    "ability-nullify": css`animation: ${zero} ${motion.card}ms ${motion.ease} both;`,
    "fusion-removing": css`animation: ${merge} ${motion.card}ms ${motion.ease} both;`,
    "fusion-removing-last": css`--fusion-shift: -12px; animation: ${merge} ${motion.card}ms ${motion.ease} both;`,
    "reroll-removing": css`animation: ${erase} ${motion.card}ms ${motion.ease} both;`,
    "ability-shield": css`animation: ${pulse} ${motion.card}ms ${motion.ease} both;`,
    "erase-removing": css`animation: ${erase} ${motion.card}ms ${motion.ease} both;`,
    "flip-away": css`animation: ${flipAway} ${motion.flip / 2}ms ease-in both;`,
    "flip-in": css`animation: ${flipIn} ${motion.flip / 2}ms ${motion.ease} both;`
};
const Card = styled.span`
    flex: 0 0 auto; width: var(--card-width, clamp(42px, 13vw, 68px)); aspect-ratio: 5/7; position: relative;
    border-radius: 6px; display: grid; place-items: center;
    color: ${({ $red, $hidden }) => $hidden ? "#76c3a9" : $red ? "#be3548" : "#17191e"};
    background: ${({ $hidden }) => $hidden ? "repeating-linear-gradient(135deg, #1b3834 0 3px, #214540 3px 5px)" : "#f5f5f5"};
    ${({ $decorated }) => $decorated && css`
        background: linear-gradient(155deg, #fffdf7, #fbf4e9); container-type: inline-size;
        --animal-rank: clamp(9px, 23cqw, var(--card-rank, .82rem));
        --animal-negative-rank: clamp(9px, 20cqw, var(--card-rank, .82rem));
    `}
    border: 1px solid ${({ $hidden, $negative }) => $hidden ? "#458479" : $negative ? "#7798b4" : "#d7d7d7"};
    box-shadow: 0 2px 4px #0003;
    ${({ $fused }) => $fused && css`background: #33254b; color: #f2e8ff; border-color: #b995ed;`}
    ${({ $shielded }) => $shielded && css`outline: 2px solid #6bb9ec; outline-offset: -2px;`}
    ${({ $movement }) => movementStyles[$movement]}
    ${({ $delay }) => $delay > 0 && css`animation-delay: ${$delay}ms;`}
`;
const ShieldMark = styled(Shield)`position: absolute; inset: 5px 4px auto auto; z-index: 2; color: #174d73; fill: #e2f5ff; border-radius: 3px; background: #e2f5ff;`;
const FusionFace = styled.span`display: grid; justify-items: center; gap: 2px; font-variant-numeric: tabular-nums; strong { font-size: var(--card-mark, 1.4rem); line-height: 1; } small { font-size: .6rem; }`;
const Corner = styled.span`
    position: absolute; z-index: 1; left: 10%; top: 8%; font: 700 var(--card-rank, .76rem)/.9 system-ui;
    ${({ $decorated }) => $decorated && css`left: 8%; top: 6%; font-size: var(--animal-rank); line-height: .87;`}
`;
const OppositeCorner = styled.span`
    position: absolute; z-index: 1; right: 10%; bottom: 8%; color: #285476; font: 700 .76rem/.9 system-ui;
    ${({ $decorated }) => $decorated && css`right: 6%; bottom: 3%; font-size: var(--animal-negative-rank);`}
`;
const Effect = styled.span`
    position: absolute; z-index: 1; bottom: 2px; inset-inline: 1px; padding: 1px; border-radius: 3px;
    background: ${({ $nullified }) => $nullified ? "#d8c4f8" : "#f6dda4"}; color: ${({ $nullified }) => $nullified ? "#412571" : "#542e00"};
    font: 750 var(--card-effect, .62rem)/1.1 system-ui; text-align: center;
`;
const Mark = styled.span`font-size: var(--card-mark, clamp(1.35rem, 4vw, 2.25rem)); line-height: 1;`;
const AnimalMark = styled.span`
    position: absolute; inset: 23% 1% 4%;
    ${({ $tallEars, $negative }) => ($tallEars || $negative) && css`top: max(25%, calc(6% + 1.85 * var(--animal-rank)));`}
    ${({ $negative }) => $negative && css`bottom: max(13%, calc(4% + var(--animal-negative-rank)));`}
    ${({ $effect }) => $effect && css`bottom: max(13%, calc(5px + 1.1 * var(--card-effect, .62rem)));`}
    display: grid; place-items: center;
    > svg { width: 100%; height: 100%; }
`;
