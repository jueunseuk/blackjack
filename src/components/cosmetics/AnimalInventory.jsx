import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import styled from "styled-components";

import { ANIMALS, CARD_STYLE_SLOTS, DEFAULT_CARD_STYLE, DEFAULT_CARD_STYLES, STYLE_SLOTS } from "../../../shared/cosmetics.js";
import { api, errorText, newRequestId } from "@/apis/client";
import { animalStylesPath } from "@/components/cosmetics/AnimalShop";
import { AnimalSuitArtwork } from "@/components/cosmetics/AnimalSuitArtwork";
import { CardStylePreview } from "@/components/cosmetics/CardStylePreview";
import { PlayingCard } from "@/components/game/PlayingCard";
import { HelpButton } from "@/components/game/HelpButton";
import { breakpoint, Button, Muted, Notice, Row, Stack } from "@/styles/theme";

const draftKey = (id) => `blackjack:card-style-draft:${id}`;
const loadDraft = (id) => {
    try { return JSON.parse(sessionStorage.getItem(draftKey(id))); } catch { return null; }
};
const saveDraft = (id, draft) => {
    try {
        if (draft) sessionStorage.setItem(draftKey(id), JSON.stringify(draft));
        else sessionStorage.removeItem(draftKey(id));
    } catch { /* The editor can still save the current draft. */ }
};

const StyleEditor = ({ wallet, status, onSync, onHelp }) => {
    const { id, cosmetics } = wallet;
    const [fresh, setFresh] = useState(null);
    const [draft, setDraft] = useState(() => loadDraft(id));
    const [slot, setSlot] = useState("HEART");
    const [busy, setBusy] = useState(false);
    const [notice, setNotice] = useState("");
    const [error, setError] = useState("");
    const inFlight = useRef(false);
    const saved = fresh?.styleVersion > cosmetics.styleVersion ? fresh : cosmetics;
    const styles = draft?.styles ?? saved.equippedCardStyles;
    const changed = STYLE_SLOTS.some((key) => styles[key] !== saved.equippedCardStyles[key]);
    const recovering = !!draft?.requestId;
    const stale = draft && draft.expectedStyleVersion !== saved.styleVersion && !recovering;
    const dirty = changed || recovering;
    const owned = Object.values(ANIMALS).filter(({ id: animal }) => saved.ownedAnimals.includes(animal));
    const active = CARD_STYLE_SLOTS[slot];

    useEffect(() => {
        if (!dirty) return;
        const warn = (event) => { event.preventDefault(); event.returnValue = ""; };
        window.addEventListener("beforeunload", warn);
        return () => window.removeEventListener("beforeunload", warn);
    }, [dirty]);

    const remember = (value) => { setDraft(value); saveDraft(id, value); };
    const handleEdit = (value) => {
        setNotice("");
        setError("");
        remember({ styles: value, expectedStyleVersion: draft?.expectedStyleVersion ?? saved.styleVersion });
    };
    const handleSave = async () => {
        if (inFlight.current || !draft || !dirty || stale) return;
        const order = { ...draft, requestId: draft.requestId ?? newRequestId() };
        inFlight.current = true;
        setBusy(true);
        setError("");
        remember(order);
        try {
            const { wallet: updated } = await api("shop/equip", { method: "POST", body: order });
            setFresh(updated.cosmetics);
            remember(null);
            setNotice("카드 스타일을 저장했습니다.");
            await onSync();
        } catch (failure) {
            setError(errorText(failure));
            if (failure.code && failure.status < 500 && failure.code !== "UNAUTHORIZED") {
                remember({ styles: order.styles, expectedStyleVersion: order.expectedStyleVersion });
                await onSync();
            }
        } finally {
            inFlight.current = false;
            setBusy(false);
        }
    };

    if (!owned.length) return <Stack><Muted>아직 소장한 동물이 없습니다.</Muted>
        <div><Button as={Link} to={animalStylesPath}>꾸미기 상점</Button></div></Stack>;

    return <Stack>
        <div><Row><h3>소장한 동물</h3><HelpButton label="장착 도움말" description="다섯 문양에 소장한 동물을 자유롭게 장착합니다." onClick={onHelp} /></Row>
            <Collection>{owned.map((item) => {
                const equipped = STYLE_SLOTS.filter((key) => saved.equippedCardStyles[key] === item.id).map((key) => CARD_STYLE_SLOTS[key].label);
                return <CollectionItem key={item.id} $accent={item.accent}><AnimalSuitArtwork animal={item.id} />
                    <div><strong>{item.name}</strong><Muted as="small">{equipped.length ? `장착 ${equipped.length} · ${equipped.join(", ")}` : "영구 소장"}</Muted></div>
                </CollectionItem>;
            })}</Collection></div>
        <Editor>
            <Stack><div><h3>카드 스타일 설정</h3><Muted as="small">저장하면 다음 라운드부터 두 사람에게 표시됩니다.</Muted></div>
                <SlotRow role="group" aria-label="장착 문양">{STYLE_SLOTS.map((key) =>
                    <Slot key={key} aria-pressed={key === slot} onClick={() => setSlot(key)}>
                        <strong>{CARD_STYLE_SLOTS[key].label}</strong><small>{ANIMALS[styles[key]]?.name ?? "기본 스타일"}</small>
                    </Slot>)}</SlotRow>
                <Options role="group" aria-label={`${active.label} 스타일`}>
                    {[{ id: DEFAULT_CARD_STYLE, name: "기본 스타일" }, ...owned].map((item) => <Option key={item.id}
                        aria-label={item.name} aria-pressed={styles[slot] === item.id} disabled={busy} onClick={() => handleEdit({ ...styles, [slot]: item.id })}>
                        <PlayingCard card={{ rank: active.rank, suit: active.suit }} animal={item.id} /><span>{item.name}</span>
                    </Option>)}
                </Options>
            </Stack>
            <Preview as="section" aria-label="내 카드 미리보기"><h3>내 카드 미리보기</h3>
                <Muted as="small">{dirty ? "편집 중 · 저장 전까지 편집 내용은 이 브라우저 탭에 보관됩니다." : "저장된 스타일"}</Muted>
                <CardStylePreview styles={styles} />
            </Preview>
        </Editor>
        {stale && <Row><Notice role="status">다른 화면에서 장착을 변경했습니다.</Notice>
            <Button onClick={() => remember({ styles, expectedStyleVersion: saved.styleVersion })}>최신 설정 기준으로 편집 계속</Button></Row>}
        {error && <Notice role="alert">{error}</Notice>}
        {notice && <Notice role="status">{notice}</Notice>}
        <Row>
            <Button disabled={busy || STYLE_SLOTS.every((key) => styles[key] === DEFAULT_CARD_STYLE)} onClick={() => handleEdit(DEFAULT_CARD_STYLES)}>기본 스타일 복원</Button>
            <Button disabled={busy || !draft} onClick={() => { remember(null); setError(""); setNotice(""); }}>변경 사항 취소</Button>
            <Button $primary disabled={busy || !dirty || stale || status !== "online"} onClick={handleSave}>
                {busy ? "저장 중…" : recovering ? "저장 결과 확인" : "카드 스타일 저장"}
            </Button>
        </Row>
    </Stack>;
};

export const AnimalInventory = ({ wallet, ...props }) => wallet ? <StyleEditor key={wallet.id} wallet={wallet} {...props} />
    : <Muted>입장하면 소장한 동물과 카드 장착 설정을 확인할 수 있습니다.</Muted>;

const Collection = styled.ul`
    list-style: none; margin: 8px 0 0; padding: 0; display: flex; flex-wrap: wrap; gap: 8px;
    small { display: block; }
`;
const CollectionItem = styled.li`
    display: flex; align-items: center; gap: 8px; padding: 5px 12px 5px 6px; border: 1px solid ${({ theme }) => theme.border}; border-radius: 11px;
    background: linear-gradient(108deg, ${({ $accent, theme }) => `color-mix(in srgb, ${$accent} 16%, ${theme.surface})`}, ${({ theme }) => theme.surface} 72%);
    svg { width: 49px; flex-shrink: 0; }
`;
const Editor = styled.div`
    display: grid; gap: 12px;
    @media (min-width: ${breakpoint.desktop}) { grid-template-columns: minmax(0, 1.1fr) minmax(0, 1fr); }
`;
const SlotRow = styled(Row)`gap: 6px;`;
const Slot = styled(Button)`
    display: grid; gap: 1px; justify-items: start; padding: 5px 9px; font-size: .84rem;
    small { color: ${({ theme }) => theme.muted}; font-size: .69rem; }
    &[aria-pressed="true"] { border-color: ${({ theme }) => theme.primary}; }
`;
const Options = styled(Row)`gap: 6px;`;
const Option = styled(Button)`
    --card-width: 44px; display: grid; justify-items: center; gap: 4px; padding: 5px 7px;
    > span:last-child { font-size: .7rem; }
    &[aria-pressed="true"] { border-color: ${({ theme }) => theme.primary}; color: ${({ theme }) => theme.primary}; }
`;
const Preview = styled(Stack)`gap: 8px; align-content: start; background: ${({ theme }) => theme.bg}; border-radius: 9px; padding: 10px;`;
