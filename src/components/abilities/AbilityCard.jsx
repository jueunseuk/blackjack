import { useEffect, useId, useRef } from "react";
import { ArrowLeftRight, ArrowRight, Coins, Copy, Crosshair, Crown, Eraser, GitFork, Layers3, Magnet, RefreshCw, Repeat2, Scissors, Send, Shield, Undo2 } from "lucide-react";
import { CircleCheck, Merge, RotateCw, ShieldPlus, Workflow } from "lucide-react";
import styled, { css, keyframes } from "styled-components";

import { ABILITY_LABELS, ABILITY_RARITIES, abilityDefinition, CHAIN_SWAP, SPECIAL_ABILITY, SPECIAL_CHOICE } from "../../../shared/abilities.js";
import { HelpButton } from "@/components/game/HelpButton";
import { formatChips } from "@/constants/app";
import { motion } from "@/styles/theme";

const icons = { undo: Undo2, redraw: RefreshCw, choice: GitFork, reverse: Repeat2, swap: ArrowLeftRight, copy: Copy,
    erase: Eraser, goldenBlessing: Coins, precision: Crosshair, insurance: Shield,
    forcedDraw: Send, donate: ArrowRight, surgicalRemoval: Scissors, steal: Magnet, [SPECIAL_CHOICE]: Layers3,
    reroll: RotateCw, shield: ShieldPlus, reorder: ArrowLeftRight, goldenGrace: Crown, fusion: Merge, failSafe: CircleCheck, [CHAIN_SWAP]: Workflow };
const motifs = {
    reroll: "M29 18h18v29H29zM73 22h18v29H73zM31 12c14-13 43-13 57 2m-6-8 6 8-10 1M88 57c-14 13-43 13-57-2m6 8-6-8 10-1",
    shield: "M60 5l30 10v20c0 13-11 23-30 32-19-9-30-19-30-32V15zM44 20h32v33H44z",
    reorder: "M22 14h22v33H22zM49 12h22v33H49zM76 14h22v33H76zM24 57h71m-8-6 8 6-8 6",
    fusion: "M24 14h21v34H24zM75 14h21v34H75zM50 32h20v34H50zM34 51l11 8M86 51l-11 8",
    failSafe: "M44 8h32v51H44zM25 20v31m70-31v31m-67 6h64M51 33l6 6 13-13",
    undo: "M37 53a25 25 0 1 1 39 0M38 17l-7 12 13-1M58 4v7m23 7-4 5m7 25 6 2",
    redraw: "M43 11l-8 45 29 5m10-50 8 45-27 5M24 34l8 7-9 5m72-14-8-7 9-5",
    choice: "M62 54V42L38 19m23 23 22-23M34 11h16v23H34zM76 11h16v23H76z",
    [SPECIAL_CHOICE]: "M28 20l20-4 7 39-20 4zm52-4 20 4-7 39-20-4zM48 11h25v44H48zM55 31l5 5 8-11M61 1v6m0 51v8",
    reverse: "M16 34h31m26 0h31M34 23v22m19-35L43 62m33-51L65 62",
    swap: "M19 23h82l-11-9M100 45H19l11 9M32 17v36m54-36v36",
    [CHAIN_SWAP]: "M50 4h20v25H50zM14 38h20v25H14zM86 38h20v25H86zM77 13l18 17m-1-8 1 8-8-1M79 56H42m7-6-7 6 7 6M29 31l15-17m-8 1 8-1v8",
    copy: "M33 22h31v40H33zM45 12h31v40H45zM57 4h31v40H57z",
    erase: "M41 12h35v21l-11 8 9 11H41zM80 25h6m-4 14h12m-13 12h7m5-28h5",
    forcedDraw: "M15 45h23m-19 7h22m-28-18h20m16-20 32-7 10 42-32 7zm43 8h16l-6-6m6 6-6 6",
    donate: "M18 20h22v33H18zM82 20h22v33H82zM43 35h33l-7-7m7 7-7 7",
    goldenBlessing: "M60 1v10m0 47v10M13 35h24m46 0h24M32 9l13 11m29 29 13 11m0-51L74 20M45 49 32 60",
    precision: "M11 35h98M60 5v60M20 30v10m11-8v6m11-8v10m36-10v10m11-8v6m11-8v10",
    nullify: "M44 7h32v49H44zM23 45h17m40 0h17M35 54h6m38 0h6",
    insurance: "M60 7l27 8v19c0 13-13 24-27 30-14-6-27-17-27-30V15zM25 49h13m44 0h13M27 55h15m36 0h15",
    surgicalRemoval: "M37 13h21v43H37zM68 13h15v43H68M62 8v6m0 5v5m0 22v5m0 5v6",
    steal: "M73 13l22 7-10 33-22-7zM58 23H32l8-7m-8 7 8 7m12 18H19l8-7m-8 7 8 7"
};
const rarityColor = { rare: "#9abfff", epic: "#d3aaff", legendary: "#f8d992" };

export const AbilityIcon = ({ type, size = 20 }) => {
    const Icon = icons[type];
    return Icon ? <Icon size={size} strokeWidth={1.65} aria-hidden="true" /> : <Zero aria-hidden="true">0</Zero>;
};

const DominionArt = () => {
    const id = useId();
    return <DominionArtwork aria-hidden="true"><svg viewBox="0 0 120 70" fill="none">
        <defs>
            <radialGradient id={`${id}-glow`}>
                <stop stopColor="#f9be59" stopOpacity=".46" />
                <stop offset="1" stopColor="#efae51" stopOpacity="0" />
            </radialGradient>
            <linearGradient id={`${id}-gold`} x2="0" y2="1">
                <stop stopColor="#fff2b1" />
                <stop offset=".48" stopColor="#ffcd66" />
                <stop offset="1" stopColor="#a86426" />
            </linearGradient>
        </defs>
        <ellipse cx="60" cy="34" rx="53" ry="33" fill={`url(#${id}-glow)`} />
        <path d="M10 35 27 24 36 12 60 3 84 12 93 24 110 35 93 46 84 58 60 67 36 58 27 46Z" stroke="#d69c4f" opacity=".55" />
        <path d="M60 5v9m0 42v9M20 18l16 9m48 16 16 9m0-34-16 9M36 43l-16 9M10 35h25m50 0h25" stroke="#ffd389" opacity=".48" />
        <circle cx="60" cy="35" r="26" stroke="#f6bd63" strokeDasharray="1 3" opacity=".85" />
        <path d="m29 28 2 4 4 2-4 2-2 4-2-4-4-2 4-2Zm62 0 2 4 4 2-4 2-2 4-2-4-4-2 4-2Z" fill="#ffe6a3" />
        <path d="m39 22 12 8 9-14 9 14 12-8-6 19H45Zm8 23h26v4H47Z" fill={`url(#${id}-gold)`} stroke="#fff0b1" strokeLinejoin="round" />
        <path d="M46 38h28m-17-5 3-4 3 4-3 4Z" stroke="#9b592a" strokeLinejoin="round" />
        <g fill={`url(#${id}-gold)`} stroke="#fff0b1"><ellipse cx="44" cy="55" rx="5" ry="4" /><ellipse cx="60" cy="57" rx="6" ry="4.5" /><ellipse cx="76" cy="55" rx="5" ry="4" /></g>
        <path d="M44 53v4m16-2v4m16-6v4" stroke="#9b592a" strokeLinecap="round" />
    </svg></DominionArtwork>;
};

const CardArt = ({ type }) => type === "goldenGrace" ? <DominionArt /> : <Artwork aria-hidden="true">
        <svg viewBox="0 0 120 70" fill="none">
            <path d="M8 35 60 3l52 32-52 32Z" fill="currentColor" opacity=".07" />
            <ellipse cx="60" cy="35" rx="39" ry="26" stroke="currentColor" strokeDasharray="2 4" opacity=".35" />
            <path d={motifs[type]} stroke="currentColor" strokeWidth="1.25" opacity=".56" />
        </svg>
        <AbilityIcon type={type} size={28} />
    </Artwork>;

export const AbilityCard = ({ type, count, reason, rulesVersion, selected = false, pending = false, consumed = false, revealDelay, onSelect, onInfo }) => {
    const ability = abilityDefinition(type, rulesVersion);
    const special = ability.category === SPECIAL_ABILITY;
    const label = ability.safe ? "안전 발동" : ability.random || ability.selection === "random" ? "RANDOM"
        : special && ability.selection !== "none" ? "직접 선택" : ABILITY_LABELS[ability.category];
    const hold = useRef(null);
    const opened = useRef(false);
    useEffect(() => () => window.clearTimeout(hold.current?.timer), []);
    const handleInfo = () => onInfo?.({ ability: type, reason });
    const clearHold = () => {
        window.clearTimeout(hold.current?.timer);
        hold.current = null;
    };
    const handlePressStart = (event) => {
        opened.current = false;
        if (event.pointerType !== "touch" || !onInfo) return;
        const { clientX, clientY } = event;
        hold.current = { clientX, clientY, timer: window.setTimeout(() => {
            hold.current = null;
            opened.current = true;
            handleInfo();
        }, 520) };
    };
    const handlePressMove = (event) => {
        if (hold.current && Math.hypot(hold.current.clientX - event.clientX, hold.current.clientY - event.clientY) > 10) clearHold();
    };
    const handleSelect = () => {
        if (!opened.current) onSelect();
        opened.current = false;
    };
    const action = onSelect ? {
        as: "button", type: "button", "aria-label": ability.name + (count > 1 ? ` ×${formatChips(count)}` : ""), "aria-pressed": selected,
        "aria-busy": pending || undefined, disabled: !!reason || pending || consumed, onClick: handleSelect,
        onPointerDown: handlePressStart, onPointerMove: handlePressMove, onPointerUp: clearHold, onPointerCancel: clearHold, onPointerLeave: clearHold,
        onContextMenu: (event) => { if (opened.current) event.preventDefault(); }
    } : {};
    return <Card $color={ability.color} $rim={rarityColor[ability.rarity] ?? ability.color} $special={special} $selected={selected} $consumed={consumed} $revealDelay={revealDelay}>
        <Face {...action} $interactive={!!onSelect}>
            <Meta><span>{label}</span>{count != null && <Count>×{formatChips(count)}</Count>}</Meta>
            <CardArt type={type} />
            <Name><strong>{ability.name}</strong><small>{ability.english}</small></Name>
            <Description>{ability.short}</Description>
        </Face>
        <Foot><small>{consumed ? "사용 완료" : ABILITY_RARITIES[ability.rarity]}</small>
            {onInfo && <HelpButton above label={`${ability.name} 도움말`} description={reason ?? ability.short} onClick={handleInfo} />}</Foot>
        {reason && !onInfo && <Unavailable>{reason}</Unavailable>}
    </Card>;
};

const Unavailable = styled.small`
    display: block;
    padding: 0 10px 10px;
    color: ${({ theme }) => theme.muted};
    line-height: 1.5;
`;

const resolved = keyframes`from { box-shadow: 0 0 0 2px var(--ability); } to { box-shadow: 0 4px 12px #0004; }`;
const revealed = keyframes`from { opacity: 0; transform: translateY(6px) rotateY(24deg); } to { opacity: 1; transform: none; }`;
const Card = styled.article`
    --ability: ${({ $color }) => $color}; --rim: ${({ $rim }) => $rim};
    isolation: isolate; display: grid; grid-template-rows: 1fr auto; min-width: 0; height: 100%;
    border: 1px solid ${({ $special, $selected, theme }) => $selected ? "var(--ability)" : $special ? "color-mix(in srgb,var(--rim) 65%,transparent)" : theme.border};
    border-radius: 12px; overflow: visible; background: ${({ theme }) => theme.raised};
    background-image: radial-gradient(ellipse at 50% 32%, color-mix(in srgb,var(--ability) 20%,transparent), transparent 72%);
    box-shadow: 0 4px 12px #0004; transition: transform ${motion.button}ms ${motion.ease};
    ${({ $special }) => $special && css`outline: 1px solid color-mix(in srgb,var(--rim) 27%,transparent); outline-offset: -4px;`}
    ${({ $selected }) => $selected && css`box-shadow: 0 0 0 2px color-mix(in srgb,var(--ability) 40%,transparent);`}
    ${({ $consumed }) => $consumed && css`animation: ${resolved} ${motion.card}ms ${motion.ease} both;`}
    ${({ $revealDelay }) => $revealDelay != null && css`animation: ${revealed} ${motion.card}ms ${motion.ease} ${$revealDelay}ms both;`}
    @media (hover: hover) { &:has(button:not(:disabled):hover) { transform: translateY(-3px); } }
`;
const Face = styled.div`
    display: grid; align-content: start; min-width: 0; gap: 3px; padding: 9px 10px 1px;
    text-align: left; color: inherit; background: none; border: 0; border-radius: 12px; line-height: 1.25;
    ${({ $interactive }) => $interactive && css`user-select: none; -webkit-touch-callout: none; touch-action: pan-x pan-y; &:disabled { opacity: .6; }`}
`;
const Meta = styled.span`display: flex; justify-content: space-between; align-items: center; gap: 4px; color: var(--rim); font-size: .62rem; font-weight: 750; letter-spacing: .08em;`;
const Count = styled.span`letter-spacing: 0; color: ${({ theme }) => theme.text}; font-variant-numeric: tabular-nums; overflow-wrap: anywhere;`;
const Artwork = styled.span`
    position: relative; display: grid; place-items: center; height: 50px; color: var(--ability);
    svg:first-child { width: 100%; max-width: 124px; height: 100%; }
    > :nth-child(2) { position: absolute; inset: 50% auto auto 50%; transform: translate(-50%, -50%); filter: drop-shadow(0 1px 4px #151821); }
`;
const DominionArtwork = styled(Artwork)`
    svg:first-child { max-width: 146px; filter: drop-shadow(0 1px 4px #f6ae542b); }
`;
const Zero = styled.b`font: 750 1.6rem/1 system-ui;`;
const Name = styled.span`
    display: grid; gap: 2px;
    strong { font-size: var(--ability-name-size, .94rem); }
    small { color: var(--ability); font-size: var(--ability-english-size, .6875rem); }
`;
const Description = styled.span`color: ${({ theme }) => theme.muted}; font-size: .73rem; overflow-wrap: anywhere;`;
const Foot = styled.footer`
    display: flex; align-items: center; justify-content: space-between; min-height: 30px; padding-inline: 10px 3px;
    color: var(--rim); small { font-size: var(--ability-rarity-size, .68rem); font-weight: 700; }
    button { background: transparent; border: 0; }
`;
