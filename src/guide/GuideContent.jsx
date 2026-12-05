import styled from "styled-components";

import { Stack } from "@/styles/theme";

export const Section = ({ title, children }) => <Stack as="section"><h2>{title}</h2>{children}</Stack>;

export const GuideNote = styled.aside`padding: 12px 14px; border-left: 3px solid ${({ theme }) => theme.primary}; border-radius: 6px; background: ${({ theme }) => theme.raised};`;

export const GuideTable = ({ headers, rows }) => <TableFrame><Table>
    <thead><tr>{headers.map((header) => <th key={header} scope="col">{header}</th>)}</tr></thead>
    <tbody>{rows.map(([key, ...cells]) => <tr key={key}><th scope="row">{key}</th>{cells.map((cell, index) => <td key={index}>{cell}</td>)}</tr>)}</tbody>
</Table></TableFrame>;

export const GuideList = styled.dl`
    display: grid; gap: 10px; margin: 0;
    div { padding: 8px 12px; border-left: 2px solid ${({ theme }) => theme.border}; }
    dt { font-weight: 700; }
    dd { margin: 4px 0 0; color: ${({ theme }) => theme.muted}; }
`;
const TableFrame = styled.div`max-width: 100%; overflow-x: auto;`;
const Table = styled.table`
    width: 100%; border-collapse: collapse; font-size: .9rem; text-align: left;
    th, td { padding: 9px; vertical-align: top; overflow-wrap: anywhere; border-bottom: 1px solid ${({ theme }) => theme.border}; }
    thead { background: ${({ theme }) => theme.raised}; }
`;
