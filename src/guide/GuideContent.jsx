import { useEffect, useState } from "react";
import { ArrowDownRight, ArrowRight, CheckCircle2, CircleAlert, Flag, Play, RotateCcw } from "lucide-react";
import { Link, useLocation } from "react-router-dom";
import styled from "styled-components";

import { Cards, PlayingCard } from "@/components/game/PlayingCard";
import { breakpoint, Stack } from "@/styles/theme";

export const Section = ({ id, title, titleLabel, ability, children }) => <DocumentSection as="section" aria-labelledby={id} $ability={ability} data-ability-section={ability || undefined}>
    <h2 id={id} aria-label={titleLabel} tabIndex={id ? -1 : undefined}>{title}</h2>{children}
</DocumentSection>;

export const GuideContents = ({ groups, label = "이 문서의 목차" }) => {
    const { hash } = useLocation();
    const [current, setCurrent] = useState(null);
    const ids = groups.flatMap(({ entries }) => entries.map(([id]) => id)).join(" ");
    useEffect(() => {
        const headings = ids.split(" ").map((id) => document.getElementById(id)).filter(Boolean);
        let frame;
        const handleScroll = () => {
            if (frame) return;
            frame = requestAnimationFrame(() => {
                frame = undefined;
                const atEnd = window.scrollY > 0 && window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 2;
                const target = atEnd ? headings.at(-1) : headings.findLast((heading) => heading.getBoundingClientRect().top <= 140);
                setCurrent(target?.id ?? null);
            });
        };
        handleScroll();
        window.addEventListener("scroll", handleScroll, { passive: true });
        window.addEventListener("resize", handleScroll);
        return () => {
            cancelAnimationFrame(frame);
            window.removeEventListener("scroll", handleScroll);
            window.removeEventListener("resize", handleScroll);
        };
    }, [ids, hash]);
    return <Contents aria-label={label}>
        <strong>{label}</strong>
        {groups.filter(({ entries }) => entries.length).map(({ title, entries, features }) => <ContentsGroup key={title} $features={features}>
            <p>{title}</p>
            <ul>{entries.map(([id, name, icon]) => <li key={id}>
                <Link to={`#${id}`} aria-current={current === id ? "location" : undefined}>
                    {icon ?? <ArrowDownRight size={16} aria-hidden="true" />}<span>{name}</span>
                </Link>
            </li>)}</ul>
        </ContentsGroup>)}
    </Contents>;
};

const exampleCard = (card) => typeof card === "string" ? { rank: card.slice(0, -1), suit: card.at(-1) } : card;
export const GuideCards = ({ cards, label }) => <CardLine>
    {label && <small>{label}</small>}
    <Cards>{cards.map((card, index) => <PlayingCard key={index} card={exampleCard(card)} />)}</Cards>
</CardLine>;

const stages = [["situation", "상황", Flag], ["action", "행동", Play], ["result", "결과", ArrowRight]];
const outcomes = { positive: CheckCircle2, negative: CircleAlert, neutral: RotateCcw };

export const GuideExample = ({ title, situation, action, result, target, cards, changes, outcome, note }) => {
    const OutcomeIcon = outcome && outcomes[outcome.tone];
    const steps = { situation, action, result };
    return <Scenario>
        <ScenarioHeader>
            <div><small>실전 예시</small><h3>{title}</h3></div>
            {target != null && <span>목표 <strong>{target}점</strong></span>}
        </ScenarioHeader>
        <dl>
            {stages.map(([key, name, Icon]) => <Step key={key} $step={key}>
                <dt><Icon size={15} aria-hidden="true" />{name}</dt>
                <dd>
                    <p>{steps[key]}</p>
                    {cards?.[key]?.map((row, index) => <GuideCards key={index} {...row} />)}
                    {key === "result" && <>
                        {changes?.map(([label, before, after]) => <Change key={label}>
                            <span>{label}</span><span>{before}<ArrowRight size={15} aria-label="에서" /><strong>{after}</strong></span>
                        </Change>)}
                        {OutcomeIcon && <Outcome $tone={outcome.tone}><OutcomeIcon size={15} aria-hidden="true" />{outcome.label}</Outcome>}
                    </>}
                </dd>
            </Step>)}
        </dl>
        {note && <ScenarioNote><CircleAlert size={16} aria-hidden="true" /><p>{note}</p></ScenarioNote>}
    </Scenario>;
};

export const GuideNote = styled.aside`
    padding: 12px 14px; border-left: 3px solid ${({ theme }) => theme.primary}; border-radius: 6px;
    background: ${({ theme }) => theme.raised}; line-height: 1.7;
`;

export const GuideTable = ({ caption, headers, rows }) => <TableFrame role="region" aria-label={caption ?? headers.join(" · ")} tabIndex={0}><Table>
    {caption && <caption>{caption}</caption>}
    <thead><tr>{headers.map((header) => <th key={header} scope="col">{header}</th>)}</tr></thead>
    <tbody>{rows.map(([label, ...cells], index) => <tr key={index}><th scope="row">{label}</th>{cells.map((cell, column) => <td key={column}>{cell}</td>)}</tr>)}</tbody>
</Table></TableFrame>;

const DocumentSection = styled(Stack)`
    gap: 10px; min-width: 0;
    > h2 { font-size: clamp(1.15rem, 2vw, 1.45rem); line-height: 1.25; letter-spacing: -.025em; }
    > h2[id] { scroll-margin-top: 24px; overflow-wrap: anywhere; outline-offset: 5px; }
    > h3:not(:first-child) { margin-top: 10px; }
    > aside:first-of-type { margin-top: 6px; }
    ${({ $ability, theme }) => $ability && `border-top: 1px solid ${theme.border}; padding-top: 22px;`}
    @media (min-width: ${breakpoint.tablet}) {
        gap: 12px;
        > aside:first-of-type { margin-top: 8px; }
        ${({ $ability }) => $ability && "padding-top: 28px;"}
    }
`;
const Contents = styled.nav`
    display: grid; gap: 12px; padding: 16px; border: 1px solid ${({ theme }) => theme.border}; border-radius: 12px;
    background: ${({ theme }) => theme.bg};
    > strong { font-size: 1.06rem; letter-spacing: -.02em; }
    @media (min-width: ${breakpoint.tablet}) { padding: 20px; gap: 15px; }
`;
const ContentsGroup = styled.div`
    min-width: 0; display: grid; gap: 5px;
    & + & { border-top: 1px solid ${({ theme }) => theme.border}; padding-top: 11px; }
    > p { color: ${({ theme }) => theme.muted}; font-size: .8125rem; font-weight: 700; }
    ul { display: grid; grid-template-columns: ${({ $features }) => $features ? "repeat(2, minmax(0, 1fr))" : "repeat(auto-fit, minmax(min(100%, 175px), 1fr))"};
        gap: 6px; margin: 0; padding: 0; list-style: none; }
    a { display: flex; align-items: center; gap: 7px; min-height: 44px; min-width: 0; padding: 6px 8px; border: 1px solid transparent;
        border-radius: 7px; color: ${({ theme }) => theme.text}; font-size: .875rem; font-weight: 650; }
    a svg { flex: 0 0 auto; }
    a:not([aria-current]) svg { opacity: .76; }
    a:hover { background: ${({ theme }) => theme.raised}; }
    a[aria-current] { color: ${({ theme }) => theme.primary}; border-color: currentColor; background: ${({ theme }) => theme.raised}; }
    ${({ $features, theme }) => $features && `
        a { border-color: ${theme.border}; background: ${theme.surface}; }
        @media (min-width: 640px) { ul { grid-template-columns: repeat(3, minmax(0, 1fr)); } }
    `}
`;
const Scenario = styled.aside`
    min-width: 0; padding: clamp(12px, 2.6vw, 22px); margin: 0; border: 1px solid ${({ theme }) => theme.border};
    border-radius: 12px; background: ${({ theme }) => theme.bg};
    & + & { margin-top: 2px; }
    dl { margin: 0; }
    @media (min-width: ${breakpoint.tablet}) { & + & { margin-top: 4px; } }
`;
const ScenarioHeader = styled.div`
    display: flex; justify-content: space-between; align-items: flex-start; flex-wrap: wrap; gap: 6px 12px; padding-bottom: 11px;
    small { display: block; font-size: .75rem; color: ${({ theme }) => theme.muted}; font-weight: 700; }
    h3 { margin-top: 3px; font-size: clamp(1rem, 2vw, 1.125rem); line-height: 1.45; }
    > span { padding: 4px 8px; border: 1px solid ${({ theme }) => theme.border}; border-radius: 6px; font-size: .8125rem; white-space: nowrap; }
    strong { font-variant-numeric: tabular-nums; }
`;
const Step = styled.div`
    display: grid; gap: 5px; padding-block: 10px; border-top: 1px solid ${({ theme }) => theme.border};
    &:last-child { padding-bottom: 0; }
    dt { display: flex; align-items: center; gap: 6px; color: ${({ theme, $step }) => $step === "action" ? theme.primary : $step === "situation" ? theme.muted : theme.text};
        font-weight: 750; font-size: .8125rem; }
    dd { display: grid; gap: 8px; min-width: 0; margin: 0; }
    p { line-height: 1.7; }
    @media (min-width: 580px) { grid-template-columns: 5.25rem minmax(0, 1fr); align-items: start; padding-block: 12px; dt { padding-top: 3px; } }
`;
const CardLine = styled.div`
    display: grid; justify-items: start; gap: 4px; min-width: 0;
    --card-width: clamp(39px, 10vw, 49px); --card-mark: 1.45rem;
    small { color: ${({ theme }) => theme.muted}; font-size: .75rem; }
    > div { justify-content: flex-start; }
`;
const Change = styled.div`
    justify-self: start; display: flex; flex-wrap: wrap; align-items: center; gap: 3px 12px; padding: 6px 9px;
    border-radius: 6px; background: ${({ theme }) => theme.raised}; color: ${({ theme }) => theme.muted}; font-size: .875rem;
    > span:last-child { display: inline-flex; align-items: center; gap: 7px; font-variant-numeric: tabular-nums; }
    svg { flex: 0 0 auto; }
    strong { color: ${({ theme }) => theme.text}; font-size: 1.03rem; }
`;
const Outcome = styled.span`
    justify-self: start; display: inline-flex; align-items: center; gap: 5px; font-size: .8125rem; font-weight: 750;
    color: ${({ theme, $tone }) => theme[{ positive: "primary", negative: "danger", neutral: "muted" }[$tone]]};
`;
const ScenarioNote = styled.div`
    display: flex; align-items: flex-start; gap: 7px; margin-top: 12px; padding-top: 10px; border-top: 1px solid ${({ theme }) => theme.border};
    color: ${({ theme }) => theme.muted}; font-size: .875rem;
    svg { flex: 0 0 auto; margin-top: 3px; color: ${({ theme }) => theme.warning}; }
`;
const TableFrame = styled.div`min-width: 0; max-width: 100%; overflow-x: auto;`;
const Table = styled.table`
    width: 100%; border-collapse: collapse; font-size: .9rem; text-align: left;
    caption { padding: 6px 0; text-align: left; font-weight: 750; }
    th, td { padding: 9px; vertical-align: top; overflow-wrap: anywhere; border-bottom: 1px solid ${({ theme }) => theme.border}; }
    thead { background: ${({ theme }) => theme.raised}; }
`;
