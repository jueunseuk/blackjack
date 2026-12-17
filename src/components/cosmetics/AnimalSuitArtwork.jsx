import { memo, useId } from "react";
import styled, { keyframes } from "styled-components";

import { animalArtwork } from "./animalArtwork";

const suits = {
    HEART: { path: "M54 101C50 99 30 87 31 77C32 66 45 65 54 74C63 64 76 68 77 77C79 86 61 98 54 101Z",
        glint: "M36 77q1-6 7-6", seam: "M38 85q5 6 14 11", top: "#f3b7af", bottom: "#dc8b90", edge: "#ab6f73", tilt: -3, pawOffset: 0 },
    DIAMOND: { path: "M52 69Q54 66 57 69L75 83Q78 85 75 88L57 103Q54 105 51 102L33 88Q30 85 33 82Z",
        glint: "m38 82 14-11", seam: "m39 88 13 10", facets: "m36 85 12-2 6-12 7 12 12 2-12 3-7 12-6-12Z", top: "#f6c39c", bottom: "#e2a180", edge: "#b17d67", tilt: 3, pawOffset: 1 },
    SPADE: { path: "M54 68C59 74 75 79 75 87C75 96 65 98 58 92Q59 98 64 102Q54 105 45 102Q50 98 50 92C41 98 32 94 33 86C33 79 48 73 54 68Z",
        glint: "M38 85q2-4 8-7", seam: "M39 90q4 3 8 0", top: "#bdbae0", bottom: "#9792b8", edge: "#7a7396", tilt: 0, pawOffset: 1 },
    CLUB: { path: "M45 81C40 68 55 63 61 70Q66 74 63 81C73 75 81 85 75 92Q69 99 58 92Q59 98 64 102Q54 105 45 102Q50 97 50 92C39 99 29 92 33 84Q37 77 45 81Z",
        glint: "M47 76q0-5 5-6", seam: "M37 87q0 5 6 5", top: "#c2d9bd", bottom: "#91b6a4", edge: "#719886", tilt: -2, pawOffset: 0 },
    NEGATIVE: { path: "M32 78C37 75 47 75 55 75L69 75C77 75 80 80 79 87C78 95 73 98 65 98L41 98C32 98 28 94 28 87Q28 81 32 78Z",
        glint: "M33 83q2-5 8-5", seam: "M37 94q8 2 14 1", top: "#c2d9e7", bottom: "#9abdd2", edge: "#758fa4", tilt: 2, pawOffset: -2 }
};

// The negative card has an index at both ends. Crop the empty sky above each head.
const negativeTop = { RABBIT: 0, CHICK: 8, OTTER: 23, PUPPY: 21, HAMSTER: 19, KITTEN: 11 };

const PlushSuit = ({ shape, paint, negative }) => <g data-part="suit" transform={negative ? undefined : "translate(0 15) scale(1 .86)"} stroke={shape.edge} strokeWidth="1.65">
    <path d={shape.path} fill={paint} />
    {shape.facets && <path d={shape.facets} fill="none" opacity=".48" strokeWidth="1" />}
    <path d={shape.glint} fill="none" stroke="#fff5df" strokeWidth="1.7" opacity=".83" />
    <path d={shape.seam} fill="none" strokeWidth="1" strokeDasharray="1.3 2.4" />
    {negative && <path d="M46 86.5q9-1 17-.5" fill="none" stroke="#526d84" strokeWidth="3.5" />}
</g>;

const Body = ({ animal, art, fur }) => <>
    {animal === "KITTEN" && <g><path d="M72 97C82 102 94 97 94 86C94 79 89 78 87 81C85 84 91 91 80 91Z" fill={art.coat} />
        <path d="M88 85q2-2 5-1m-7 7q4-1 6 1" fill="none" stroke={art.shade} strokeWidth="2.1" /></g>}
    {animal === "OTTER" && <path d="M69 97C82 96 91 87 98 88C100 93 87 101 77 101Z" fill={art.shade} />}
    {animal === "RABBIT" && <path d="M74 94C73 86 79 82 82 84Q89 82 89 88C92 94 84 98 78 97Z" fill="#fbefdf" />}
    <path fill={fur} d="M36 66C31 70 27 80 27 87C23 92 23 98 28 100C34 103 42 101 46 100Q56 103 66 100C72 102 83 103 85 97C87 93 83 89 82 85C81 74 73 66 69 65Z" />
    {animal === "CHICK" ? <path d="M32 98q-7 4-3 6q6 2 13-3m24 0q6 5 12 3q4-3-4-7" fill="#ecbb80" stroke="#bc9063" />
        : <path d="M28 96q-1-4 3-6m-1 9 2-3m48-2q2 3 1 5m-3-3 1 3" fill="none" stroke={art.outline} opacity=".65" />}
</>;

const Eyes = ({ art, expression, animal }) => {
    const [x1, y1, x2, y2] = art.eyes;
    const [rx, ry] = art.eyeSize;
    const happy = expression === "HAPPY";
    const sad = expression === "SAD";
    const surprised = expression === "SURPRISED";
    const confused = expression === "CONFUSED";
    return <g>
        {[[x1, y1], [x2, y2]].map(([x, y], index) => <g key={index} transform={`translate(${x} ${y + (confused && index ? -1.8 : 0)})`}>
            <g data-feature="blink">
                {happy || sad ? <path d={happy ? `M-${rx} 1q${rx} -7 ${2 * rx} -.8` : `M-${rx} -1q${rx} 4.7 ${2 * rx} 0`}
                    fill="none" stroke={art.eye} strokeWidth={happy ? 2.75 : 2.2} />
                    : <g stroke="none" transform="scale(1.08)">
                        <ellipse rx={confused && !index ? rx * .76 : rx} ry={surprised ? ry + 1.1 : ry} fill={art.eye} />
                        <path d={`M-${rx * .65} 1.5Q0 ${ry * .92} ${rx * .75} 1Q${rx * .4} ${ry + .5} -1 ${ry - .6}Z`} fill="#a88477" opacity=".68" />
                        <ellipse cx="-1.05" cy="-1.7" rx="1.45" ry="1.55" fill="#fff9e8" />
                        <circle cx="1.6" cy="2" r=".6" fill="#ffead6" />
                        {animal === "KITTEN" && <path d={index ? "M2-2q2-.4 3.5-1.7q-.8 2.8-3 3.3Z" : "M-2-2q-2-.4-3.5-1.7q.8 2.8 3 3.3Z"} fill={art.eye} />}
                    </g>}
            </g>
            {(sad || confused || surprised || animal === "PUPPY") && <path d={sad ? (index ? "M-3-8l5 2" : "M-2-6l5-2") : "M-2-8q2-1.6 4-.7"}
                stroke={art.outline} strokeWidth="1.3" opacity=".68" fill="none" />}
        </g>)}
    </g>;
};

const Muzzle = ({ animal, art, expression }) => {
    const open = expression === "SURPRISED";
    const sad = expression === "SAD";
    const happy = expression === "HAPPY";
    if (animal === "CHICK") return <g stroke="#b88253" strokeWidth="1.1">
        <path d={open || happy ? "M48 61Q54 58 60 61Q58 70 54 70T48 61Z" : "M48 61Q54 58 60 61Q57 67 54 66T48 61Z"} fill="#e4a16e" />
        <path d={sad ? "M47 61Q53 56 60 61L54 63Z" : "M47 60Q54 54 61 60Q56 64 54 63Q51 63 47 60Z"} fill="#f1b477" />
        <path d="m51 59 3-1" fill="none" stroke="#ffe4ab" />
    </g>;
    const noseY = animal === "PUPPY" ? 62 : animal === "HAMSTER" ? 59 : 60;
    const broad = animal === "OTTER" || animal === "PUPPY";
    return <g>
        {open ? <ellipse cx="54" cy={noseY + 8} rx="2.8" ry="3.5" stroke="none" fill={art.eye} /> : <>
            <path d={`M54 ${noseY + 2}v3`} stroke={art.eye} strokeWidth="1.3" />
            <path d={sad ? `M50 ${noseY + 8}q4-3.7 8 0` : expression === "CONFUSED" ? `M51 ${noseY + 6}q3 2 7-1` : art.mouth} fill="none" stroke={art.eye} strokeWidth="1.55" />
            {happy && <path d={`M51 ${noseY + 7}q3 7 6-1q-3 2-6 1Z`} stroke="none" fill="#cb8d91" />}
        </>}
        <g transform={`translate(54 ${noseY}) scale(${broad ? 1.15 : .85} 1)`} stroke="none">
            <path d="M-4.8-.3C-5-3.1 4.2-3.7 4.8-1C5.4 1.2 1.7 3.4.2 3.6C-1.5 3.5-4.7 1.7-4.8-.3Z" fill={art.nose} />
            <path d="M-2.7-1q1.3-1.2 3.2-.8" stroke="#fff1df" strokeWidth=".95" opacity=".8" />
        </g>
    </g>;
};

const Paw = ({ art, animal }) => <g data-part="paw">
    <path d={art.paw} fill={animal === "OTTER" ? "#bc9076" : art.coat} strokeWidth="1.5" />
    <path d={animal === "CHICK" ? "M27 79q2 3 5 4" : animal === "HAMSTER" ? "m35 85 1.4 2m1-3 1.4 2" : "m32 85 1 2m2-3 1.2 2.2"}
        fill="none" strokeWidth="1" opacity=".7" />
</g>;

const idleTiming = (id) => {
    const hash = [...id].reduce((value, character) => Math.imul(value, 31) + character.charCodeAt(0), 0);
    const seed = Math.imul(hash ^ (hash >>> 16), 0x9e3779b1) >>> 0;
    const blinkCycle = 3800 + seed % 1701;
    const bodyCycle = 3400 + (seed >>> 16) % 1401;
    return {
        "--blink-cycle": `${blinkCycle}ms`, "--blink-delay": `-${(seed >>> 8) % blinkCycle}ms`,
        "--body-cycle": `${bodyCycle}ms`, "--body-delay": `-${(seed >>> 3) % bodyCycle}ms`
    };
};

export const AnimalSuitArtwork = memo(({ animal, slot = "HEART", expression = "DEFAULT", animate, className }) => {
    const id = useId();
    const art = animalArtwork[animal];
    const shape = suits[slot];
    if (!art || !shape) return null;
    const { Head, cheek: [x, y, rx, ry] } = art;
    const paint = (name) => `url(#${id}-${name})`;
    const top = slot === "NEGATIVE" ? negativeTop[animal] : 0;
    const reaction = animate ? String(animate) : undefined;
    const chick = animal === "CHICK";
    return <Artwork className={className} viewBox={`0 ${top} 108 ${110 - top}`} aria-hidden="true" focusable="false" style={idleTiming(id)}
        data-animal={animal} data-style-slot={slot} data-expression={expression} data-animate={reaction}>
        <defs>
            <radialGradient id={`${id}-fur`} cx="37%" cy="23%" r="85%">
                <stop stopColor={art.light} /><stop offset=".58" stopColor={art.coat} /><stop offset="1" stopColor={art.shade} />
            </radialGradient>
            <radialGradient id={`${id}-blush`}><stop stopColor={art.blush} /><stop offset=".6" stopColor={art.blush} stopOpacity=".78" />
                <stop offset="1" stopColor={art.blush} stopOpacity="0" /></radialGradient>
            <linearGradient id={`${id}-suit`} x2="38%" y2="100%"><stop stopColor={shape.top} /><stop offset="1" stopColor={shape.bottom} /></linearGradient>
        </defs>
        <ellipse cx="55" cy="103.5" rx="34" ry="2.8" fill={art.outline} opacity=".16" />
        <g stroke={art.outline} strokeWidth="1.55" strokeLinecap="round" strokeLinejoin="round">
            <g data-idle="body">
                <g data-idle={animal === "HAMSTER" ? "breath" : undefined}><Body animal={animal} art={art} fur={paint("fur")} /></g>
                <g transform={`translate(0 ${animal === "RABBIT" ? -1 : -2}) rotate(${shape.tilt} 54 76)`}>
                    <g data-idle={animal === "KITTEN" ? "head" : undefined}>
                        <Head fur={paint("fur")} reaction={reaction} />
                        <g key={animal === "HAMSTER" ? reaction : undefined} data-part={animal === "HAMSTER" ? "pouches" : undefined}
                            stroke="none" fill={paint("blush")} opacity=".83"><ellipse cx={x} cy={y} rx={rx} ry={ry} /><ellipse cx={108 - x} cy={y} rx={rx} ry={ry} /></g>
                        <path d={`M${x - 2} ${y - 1}l-.8 1.5m3.3-1.6-.6 1.2M${107 - x} ${y - 1.2}l-.7 1.4`} fill="none" stroke="#fff1dd" opacity=".82" strokeWidth="1" />
                        <Eyes art={art} animal={animal} expression={expression} />
                        <Muzzle animal={animal} art={art} expression={expression} />
                    </g>
                </g>
            </g>
            <PlushSuit shape={shape} paint={paint("suit")} negative={slot === "NEGATIVE"} />
            <g data-idle="body">
                <g transform={`translate(${shape.pawOffset})`}><g data-idle={chick ? "wing" : undefined}><Paw key={reaction} art={art} animal={animal} /></g></g>
                <g transform={`translate(${108 - shape.pawOffset} 0) scale(-1 1)`}><g data-idle={chick ? "wing" : undefined}><Paw key={reaction} art={art} animal={animal} /></g></g>
            </g>
        </g>
        {expression === "HAPPY" && <path d="M91 25q0 4-3.6 5q3.6.2 3.6 5q.7-4.6 4-5q-3.5-.8-4-5Z" fill="#eabe80" />}
    </Artwork>;
});
AnimalSuitArtwork.displayName = "AnimalSuitArtwork";

const perk = keyframes`0%, 100% { transform: none; } 40% { transform: translateY(-1px) rotate(-4deg); } 72% { transform: rotate(1.8deg); }`;
const cuddle = keyframes`0%, 100% { transform: none; } 45% { transform: translate(1.6px, -1px) rotate(-5deg); }`;
const puff = keyframes`0%, 100% { transform: none; } 48% { transform: scale(1.045, .97); }`;
const blink = keyframes`0%, 47.8%, 51.2%, 100% { transform: scaleY(1); } 49.2% { transform: scaleY(.16); }`;
const sway = keyframes`
    0%, 100% { transform: translate(0, 0) rotate(0deg) scale(1); }
    25% { transform: translate(-.9px, -.6px) rotate(calc(-1 * var(--body-tilt))) scale(1.006, 1.009); }
    50% { transform: translateY(var(--body-rise)) rotate(0deg) scale(1.01, 1.015); }
    75% { transform: translate(.9px, -.6px) rotate(var(--body-tilt)) scale(1.006, 1.009); }
`;
const follow = keyframes`
    0%, 50%, 100% { transform: rotate(0deg); }
    25% { transform: rotate(calc(-1 * var(--part-tilt))); }
    75% { transform: rotate(var(--part-tilt)); }
`;
const breathe = keyframes`0%, 100% { transform: scale(1); } 50% { transform: scale(1.018, 1.01); }`;
const Artwork = styled.svg`
    display: block; width: 100%; height: auto; pointer-events: none;
    @media (prefers-reduced-motion: no-preference) {
        overflow: visible;
        --body-tilt: 1.05deg; --body-rise: -1.2px;
        &[data-animal="OTTER"] { --body-tilt: 1.65deg; }
        &[data-animal="CHICK"] { --body-rise: -1.65px; }
        [data-part], [data-feature="blink"], [data-idle] { transform-box: fill-box; transform-origin: center; }
        [data-feature="blink"] { animation: ${blink} var(--blink-cycle) ease-in-out var(--blink-delay) infinite; }
        [data-idle="body"] {
            transform-box: view-box; transform-origin: 50% 78%;
            animation: ${sway} var(--body-cycle) ease-in-out var(--body-delay) infinite;
        }
        :is([data-idle="ears"], [data-idle="wing"], [data-idle="head"]) {
            --part-tilt: 1deg; transform-origin: center bottom;
            animation: ${follow} var(--body-cycle) ease-in-out calc(var(--body-delay) + 180ms) infinite;
        }
        &[data-animal="PUPPY"] [data-idle="ears"], [data-idle="wing"] { --part-tilt: 1.4deg; transform-origin: center top; }
        [data-idle="head"] { --part-tilt: .85deg; transform-origin: center 78%; }
        [data-idle="breath"] { transform-origin: center 82%; animation: ${breathe} var(--body-cycle) ease-in-out var(--body-delay) infinite; }
        &[data-animate] :is([data-part="ears"], [data-part="whiskers"], [data-part="crest"], [data-part="floppy-ear"]) {
            transform-origin: center bottom; animation: ${perk} 420ms ease-out both;
        }
        &[data-animate] [data-part="paw"] { animation: ${cuddle} 420ms ease-out both; }
        &[data-animate] [data-part="pouches"] { animation: ${puff} 420ms ease-out both; }
        html[data-animal-motion-paused] & :is([data-idle], [data-feature="blink"], [data-part]) { animation-play-state: paused; }
    }
`;
