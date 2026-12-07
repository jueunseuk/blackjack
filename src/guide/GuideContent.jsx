import { Link } from "react-router-dom";
import styled from "styled-components";

import { Stack } from "@/styles/theme";

export const Section = ({ id, title, children }) => <Stack as="section" aria-labelledby={id}>
    <h2 id={id} tabIndex={id ? -1 : undefined}>{title}</h2>{children}
</Stack>;

export const GuideContents = ({ entries, label = "이 문서의 목차" }) => <Contents aria-label={label}>
    <strong>{label}</strong>
    <ul>{entries.map(([id, title]) => <li key={id}><Link to={`#${id}`}>{title}</Link></li>)}</ul>
</Contents>;

export const GuideExample = ({ title, situation, action, result }) => <Scenario>
    <h3>예시 · {title}</h3>
    <dl>
        <div><dt>상황</dt><dd>{situation}</dd></div>
        <div><dt>행동</dt><dd>{action}</dd></div>
        <div><dt>결과</dt><dd>{result}</dd></div>
    </dl>
</Scenario>;

export const GuideNote = styled.aside`padding: 12px 14px; border-left: 3px solid ${({ theme }) => theme.primary}; border-radius: 6px; background: ${({ theme }) => theme.raised};`;

export const GuideTable = ({ caption, headers, rows }) => <TableFrame role="region" aria-label={caption ?? headers.join(" · ")} tabIndex={0}><Table>
    {caption && <caption>{caption}</caption>}
    <thead><tr>{headers.map((header) => <th key={header} scope="col">{header}</th>)}</tr></thead>
    <tbody>{rows.map(([label, ...cells], index) => <tr key={index}><th scope="row">{label}</th>{cells.map((cell, column) => <td key={column}>{cell}</td>)}</tr>)}</tbody>
</Table></TableFrame>;

const Contents = styled.nav`
    display: grid; gap: 8px; padding: 12px 14px; border: 1px solid ${({ theme }) => theme.border}; border-radius: 8px;
    background: ${({ theme }) => theme.raised};
    ul { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 3px 12px; margin: 0; padding: 0; list-style: none; }
    li { margin: 0; }
    a { display: flex; align-items: center; min-height: 44px; color: ${({ theme }) => theme.primary}; text-decoration: underline; text-underline-offset: 3px; }
    @media (min-width: 640px) { ul { grid-template-columns: repeat(auto-fit, minmax(145px, 1fr)); } }
`;
const Scenario = styled.aside`
    padding: 12px 14px; border: 1px solid ${({ theme }) => theme.border}; border-radius: 8px; background: ${({ theme }) => theme.bg};
    h3 { font-size: 1rem; margin-bottom: 7px; }
    dl { display: grid; gap: 5px; margin: 0; }
    dl > div { display: grid; grid-template-columns: 2.5rem minmax(0, 1fr); gap: 5px; line-height: 1.6; }
    dt { font-weight: 750; color: ${({ theme }) => theme.primary}; }
    dd { margin: 0; }
`;
const TableFrame = styled.div`min-width: 0; max-width: 100%; overflow-x: auto;`;
const Table = styled.table`
    width: 100%; border-collapse: collapse; font-size: .9rem; text-align: left;
    caption { padding: 6px 0; text-align: left; font-weight: 750; }
    th, td { padding: 9px; vertical-align: top; overflow-wrap: anywhere; border-bottom: 1px solid ${({ theme }) => theme.border}; }
    thead { background: ${({ theme }) => theme.raised}; }
`;
