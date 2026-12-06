import { memo, useId } from "react";
import styled, { keyframes } from "styled-components";

import { animalArtwork } from "./animalArtwork";

const shapes = {
    HEART: { path: "M54 95C46 89 12 70 11 49 9 28 35 20 54 38 73 20 99 28 97 49 96 70 62 89 54 95Z", rim: "#ae4c6b", light: "#f1a0b4" },
    DIAMOND: { path: "M49 24Q54 19 59 24L94 53Q100 58 94 64L59 96Q54 101 49 96L14 64Q8 58 14 53Z", rim: "#b45f53", light: "#efaa92" },
    SPADE: { path: "M54 22C68 37 94 46 95 63 96 78 79 86 62 77Q63 89 74 96H34Q45 88 46 77C29 86 12 78 13 63 14 46 40 37 54 22Z", rim: "#5b567a", light: "#aaa0cc" },
    CLUB: { path: "M54 23C70 23 81 35 77 48 91 46 101 58 97 71 94 83 78 87 62 79Q64 91 73 96H35Q44 91 46 79C30 87 14 83 11 71 7 58 17 46 31 48 27 35 38 23 54 23Z", rim: "#49766e", light: "#92bfb1" },
    NEGATIVE: { path: "M14 56C14 34 32 25 54 25S94 34 94 56 76 87 54 87 14 78 14 56Z", rim: "#536e96", light: "#9cc2e1" }
};

export const AnimalSuitArtwork = memo(({ animal, slot = "HEART", expression = "DEFAULT", animate = false, className }) => {
    const gradient = useId();
    const art = animalArtwork[animal];
    const shape = shapes[slot];
    if (!art || !shape) return null;
    const { coat, shade, blush, ink, Ears, Details, Nose, Paws } = art;
    const happy = expression === "HAPPY";
    const sad = expression === "SAD";
    const surprised = expression === "SURPRISED";
    const confused = expression === "CONFUSED";
    const mouth = happy ? "M48 65Q54 75 60 65" : expression === "SAD" ? "M50 69Q54 64 58 69" : "M48 66Q51 70 54 66Q57 70 60 66";
    return <Artwork className={className} viewBox="0 0 108 110" aria-hidden="true" focusable="false"
        data-animal={animal} data-style-slot={slot} data-expression={expression} data-animate={animate || undefined}>
        <defs><linearGradient id={gradient} x1="0" y1="0" x2=".75" y2="1">
            <stop stopColor={coat} /><stop offset=".64" stopColor={coat} /><stop offset="1" stopColor={shade} />
        </linearGradient></defs>
        <ellipse cx="54" cy="100" rx="34" ry="4" fill={shape.rim} opacity=".15" />
        <g stroke={ink} strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
            {Ears && <g data-feature="motion"><Ears /></g>}
            <path d={shape.path} fill={`url(#${gradient})`} stroke={shape.rim} strokeWidth="2.6" />
            <path d={shape.path} fill="none" stroke={shape.light} opacity=".55" strokeWidth=".85" transform="translate(3 3) scale(.945)" />
            <Details />
            <g fill={blush} stroke="none" opacity=".76" data-feature={animal === "HAMSTER" ? "motion" : undefined}>
                <ellipse cx="33" cy="64" rx="6.8" ry="3.5" /><ellipse cx="75" cy="64" rx="6.8" ry="3.5" />
            </g>
            {happy || sad ? <path d={happy ? "M37 56q4-6 8 0m18 0q4-6 8 0" : "M37 54q4 5 8 0m18 0q4 5 8 0"} fill="none" strokeWidth="2.7" /> : <g fill={ink} stroke="none" data-feature={animal === "PUPPY" && expression === "DEFAULT" ? "blink" : undefined}>
                <ellipse cx="41" cy="55" rx={confused ? "2" : "2.7"} ry={surprised ? "4.2" : "3.2"} />
                <ellipse cx="67" cy={confused ? "53" : "55"} rx="2.7" ry={surprised ? "4.2" : "3.2"} />
            </g>}
            <Nose />
            {animal !== "CHICK" && (surprised ? <ellipse cx="54" cy="67" rx="3" ry="3.8" fill={ink} /> : <path d={mouth} fill="none" />)}
            {slot === "NEGATIVE" && <g><rect x="32" y="76" width="44" height="15" rx="7.5" fill="#beddf5" stroke={shape.rim} /><path d="M47 83.5h14" stroke={shape.rim} strokeWidth="3" /></g>}
            <g data-feature="motion"><Paws negative={slot === "NEGATIVE"} /></g>
        </g>
        {happy && <path d="M91 33v12m-6-6h12M19 76v8m-4-4h8" fill="none" stroke="#d08b44" strokeWidth="2.3" strokeLinecap="round" />}
    </Artwork>;
});
AnimalSuitArtwork.displayName = "AnimalSuitArtwork";

const perk = keyframes`0%, 100% { transform: none; } 42% { transform: translateY(-2px) rotate(-4deg) scale(1.04); } 68% { transform: rotate(2deg); }`;
const blink = keyframes`0%, 46%, 50%, 100% { transform: none; } 48% { transform: scaleY(.12); }`;
const Artwork = styled.svg`
    display: block; width: 100%; height: auto; overflow: visible; pointer-events: none;
    [data-feature="motion"] { transform-box: fill-box; transform-origin: center; }
    &[data-animate] [data-feature="motion"] { animation: ${perk} 420ms ease-out both; }
    @media (prefers-reduced-motion: no-preference) {
        [data-feature="blink"] { transform-box: fill-box; transform-origin: center; animation: ${blink} 6s ease-in-out infinite; }
    }
`;
