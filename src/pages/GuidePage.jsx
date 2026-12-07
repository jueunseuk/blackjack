import { useEffect, useRef } from "react";
import { ArrowLeft, ArrowRight, BookOpen, ChevronRight } from "lucide-react";
import { Link, Navigate, NavLink, useLocation, useNavigate, useParams } from "react-router-dom";
import styled from "styled-components";

import { APP_NAME } from "@/constants/app";
import { guideDocuments, guideGroups, guidePath } from "@/guide/catalog";
import { breakpoint, Button, Muted, Panel, Row, Select } from "@/styles/theme";

export const GuidePage = () => {
    const { documentId } = useParams();
    const { hash, key: locationKey } = useLocation();
    const navigate = useNavigate();
    const lastDocument = useRef(null);
    const index = guideDocuments.findIndex(({ id }) => id === documentId);
    const selected = guideDocuments[index];
    const title = selected?.title;
    useEffect(() => {
        if (!title) return undefined;
        document.title = `${title} · 게임 가이드 · ${APP_NAME}`;
        return () => { document.title = APP_NAME; };
    }, [title]);
    useEffect(() => {
        if (!title) return;
        const withinDocument = lastDocument.current === documentId;
        lastDocument.current = documentId;
        const heading = hash && document.getElementById(hash.slice(1));
        if (heading) {
            heading.focus({ preventScroll: true });
            const smooth = withinDocument && !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
            heading.scrollIntoView({ block: "start", behavior: smooth ? "smooth" : "instant" });
        } else window.scrollTo(0, 0);
    }, [title, hash, locationKey, documentId]);

    if (!selected) return <Navigate to={guideDocuments[0].path} replace />;
    const { Body, group, related } = selected;
    const previous = guideDocuments[index - 1];
    const next = guideDocuments[index + 1];
    return <Reader>
        <MobileNav>
            <label>게임 가이드<Select aria-label="가이드 문서 선택" value={selected.id} onChange={(event) => navigate(guidePath(event.target.value))}>
                {guideGroups.map(({ group: label, entries }) => <optgroup key={label} label={label}>
                    {entries.map(({ id, title: name }) => <option value={id} key={id}>{name}</option>)}
                </optgroup>)}
            </Select></label>
        </MobileNav>
        <Sidebar as="nav" aria-label="가이드 문서">
            <Row><BookOpen size={18} aria-hidden="true" /><strong>게임 가이드</strong></Row>
            {guideGroups.map(({ group: label, entries }) => <div key={label}>
                <Muted as="strong">{label}</Muted>
                <ul>{entries.map(({ id, title: name }) => <li key={id}><NavLink end to={guidePath(id)}>{name}</NavLink></li>)}</ul>
            </div>)}
        </Sidebar>
        <DocumentPanel as="article">
            <Breadcrumb aria-label="문서 위치">
                <Link to="/guide">게임 가이드</Link><ChevronRight size={13} aria-hidden="true" />{group}<ChevronRight size={13} aria-hidden="true" />
                <span aria-current="page">{title}</span>
            </Breadcrumb>
            <h1>{title}</h1>
            <Body key={selected.id} />
            <Related><strong>관련 문서</strong>
                {related.map((id) => <Link key={id} to={guidePath(id)}>{guideDocuments.find((entry) => entry.id === id).title}</Link>)}
            </Related>
            <Pager aria-label="이전·다음 문서">
                {previous && <Button as={Link} to={previous.path}><ArrowLeft size={16} aria-hidden="true" /><span><small>이전 문서</small>{previous.title}</span></Button>}
                {next && <Button as={Link} to={next.path}><span><small>다음 문서</small>{next.title}</span><ArrowRight size={16} aria-hidden="true" /></Button>}
            </Pager>
        </DocumentPanel>
    </Reader>;
};

const Reader = styled.div`
    display: grid; gap: clamp(12px, 2vw, 22px); min-width: 0;
    @media (min-width: ${breakpoint.tablet}) { grid-template-columns: minmax(160px, 200px) minmax(0, 1fr); align-items: start; }
`;
const MobileNav = styled(Panel)`
    label { display: grid; gap: 8px; font-weight: 750; }
    @media (min-width: ${breakpoint.tablet}) { display: none; }
`;
const Sidebar = styled(Panel)`
    display: none; align-content: start; gap: 12px; padding: 15px 12px;
    @media (min-width: ${breakpoint.tablet}) { display: grid; }
    ul { display: grid; gap: 2px; margin: 3px 0 0; padding: 0; list-style: none; }
    a { display: block; border-left: 2px solid transparent; border-radius: 3px; padding: 6px 8px; font-size: .9rem; }
    a[aria-current="page"] { border-color: ${({ theme }) => theme.primary}; color: ${({ theme }) => theme.primary}; background: ${({ theme }) => theme.raised}; }
    div > strong { font-size: .88rem; }
`;
const DocumentPanel = styled(Panel)`
    display: grid; min-width: 0; gap: 18px; padding: clamp(15px, 4vw, 38px); word-break: keep-all; overflow-wrap: anywhere;
    > section { margin-top: 14px; }
    > section + section { margin-top: 14px; }
    > section + section[data-ability-section] { margin-top: 10px; }
    > h1 + p { max-width: 64ch; font-size: clamp(1rem, 1.7vw, 1.12rem); color: ${({ theme }) => theme.muted}; }
    p { line-height: 1.7; }
    > section a:not([class]) { color: ${({ theme }) => theme.primary}; }
    ol, section > ul { padding-inline-start: 1.2em; margin-block: 0; }
    section li + li { margin-top: 4px; }
    details { border: 1px solid ${({ theme }) => theme.border}; border-radius: 8px; padding: 9px 12px; }
    summary { cursor: pointer; font-weight: 700; }
    details[open] p { margin-top: 6px; }
    @media (min-width: ${breakpoint.tablet}) {
        gap: 22px;
        > section { margin-top: 26px; }
        > section + section[data-ability-section] { margin-top: 16px; }
    }
`;
const Breadcrumb = styled(Row).attrs({ as: "nav" })`gap: 5px; color: ${({ theme }) => theme.muted}; font-size: .8125rem;`;
const Related = styled(Row)`border-top: 1px solid ${({ theme }) => theme.border}; padding-top: 12px; font-size: .875rem; a { color: ${({ theme }) => theme.primary}; }`;
const Pager = styled(Row).attrs({ as: "nav" })`
    justify-content: space-between; align-items: stretch; flex-wrap: wrap;
    a { min-width: min(100%, 145px); justify-content: space-between; }
    small { display: block; color: ${({ theme }) => theme.muted}; font-size: .75rem; }
`;
