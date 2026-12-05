import { useEffect, useRef, useState } from "react";
import { Archive, CircleDollarSign, Layers, Sparkles } from "lucide-react";
import { Link, Navigate, NavLink, useParams } from "react-router-dom";
import styled from "styled-components";

import { ABILITY_CATALOG } from "../../shared/abilities.js";
import { api, errorText, newRequestId } from "@/apis/client";
import { AbilityCard } from "@/components/abilities/AbilityCard";
import { ConfirmModal } from "@/components/ConfirmModal";
import { GoldAmount } from "@/components/game/GoldAmount";
import { HelpButton } from "@/components/game/HelpButton";
import { InfoDialog } from "@/components/InfoDialog";
import { formatChips, GOLD_HELP } from "@/constants/app";
import { useRoom } from "@/contexts/RoomContext";
import { Button, Input, motion, Muted, Notice, Panel, Row, Stack } from "@/styles/theme";

const storeCategories = {
    "special-abilities": { name: "스페셜 능력", icon: Sparkles },
    inventory: { name: "내 보관함", icon: Archive },
    cosmetics: { name: "꾸미기", icon: Layers },
    chips: { name: "칩 충전", icon: CircleDollarSign }
};
const salesPath = "/shop/special-abilities";
const pendingKey = (id) => `blackjack:pending-purchase:${id}`;
const getPending = (id) => {
    try {
        const saved = id && JSON.parse(sessionStorage.getItem(pendingKey(id)));
        return saved?.requestId ? saved : null;
    } catch {
        return null;
    }
};
const savePending = (id, order) => {
    try {
        if (order) sessionStorage.setItem(pendingKey(id), JSON.stringify(order));
        else sessionStorage.removeItem(pendingKey(id));
    } catch {
        // The active tab still retains the request while storage is unavailable.
    }
};

const Product = ({ product, wallet, onBuy, onInfo, waiting }) => {
    const [draft, setDraft] = useState("1");
    const count = wallet ? wallet.specialAbilities[product.id] ?? 0 : undefined;
    const max = wallet ? Math.min(Math.floor(wallet.gold / product.price), Number.MAX_SAFE_INTEGER - count) : 0;
    const quantity = /^\d+$/.test(draft) ? Number(draft) : NaN;
    const valid = Number.isSafeInteger(quantity) && quantity >= 1 && quantity <= max;
    return <ProductTile><AbilityCard type={product.id} count={count} onInfo={onInfo} />
        <strong>{formatChips(product.price)} 골드 / 개</strong>
        {wallet && <Quantity>{product.name} 구매 수량
            <Input type="number" inputMode="numeric" min={1} max={max || 1} step={1} value={draft}
                disabled={!max || waiting} onChange={(event) => setDraft(event.target.value)} />
        </Quantity>}
        {wallet && max < 1 && <Muted as="small">{wallet.gold < product.price ? "구매에 필요한 골드가 부족합니다." : "구매 가능한 수량을 확인해 주세요."}</Muted>}
        <Button $primary onClick={() => onBuy({ productId: product.id, unitPrice: product.price, quantity })} disabled={!wallet || !valid || waiting}>
            {product.name} 구매
        </Button>
    </ProductTile>;
};

const Inventory = ({ wallet, onInfo }) => {
    if (!wallet) return <Muted>입장하면 내 보관함을 확인할 수 있습니다.</Muted>;
    const items = Object.entries(wallet.specialAbilities).filter(([id, count]) => Object.hasOwn(ABILITY_CATALOG, id) && count > 0);
    return <>
        <Muted>내 카드 조작 차례에 라운드당 한 개를 사용합니다.</Muted>
        {items.length > 0 ? <CardGrid>{items.map(([id, count]) => <AbilityCard key={id} type={id} count={count} onInfo={onInfo} />)}</CardGrid>
            : <Muted role="status">보유한 스페셜 능력이 없습니다.</Muted>}
        <div><Button as={Link} to={salesPath}>스페셜 능력 상점</Button></div>
    </>;
};

const Placeholder = ({ category }) => <Stack>
    <h2>{storeCategories[category].name} 준비 중</h2>
    {category === "cosmetics" ? <Muted>카드 앞면·뒷면, 테이블, 프로필, 이펙트를 준비하고 있습니다.</Muted>
        : <Muted>게임 골드와 칩을 교환하는 기능을 준비하고 있습니다.</Muted>}
</Stack>;

const Store = ({ category, room, status, syncRoom }) => {
    const id = room?.id;
    const [catalog, setCatalog] = useState(null);
    const [attempt, setAttempt] = useState(0);
    const [catalogError, setCatalogError] = useState("");
    const [freshWallet, setFreshWallet] = useState(null);
    const [info, setInfo] = useState(null);
    const [confirmation, setConfirmation] = useState(null);
    const [problem, setProblem] = useState("");
    const [toast, setToast] = useState("");
    const [busy, setBusy] = useState(false);
    const inFlight = useRef(false);
    const [pending, setPending] = useState(() => getPending(id));
    const me = room?.players.find((player) => player.id === id);
    const wallet = me && (freshWallet?.revision >= room.revision ? freshWallet
        : { id, name: me.name, gold: me.gold, specialAbilities: room.specialAbilities ?? {} });
    const recovering = pending && confirmation?.requestId === pending.requestId;
    const product = confirmation && ABILITY_CATALOG[confirmation.productId];

    useEffect(() => {
        const controller = new AbortController();
        api("shop/catalog", { signal: controller.signal }).then(({ products }) => setCatalog(products)).catch((error) => {
            if (!controller.signal.aborted) setCatalogError(errorText(error));
        });
        return () => controller.abort();
    }, [attempt]);

    const handleRefresh = () => {
        setCatalogError("");
        setAttempt((previous) => previous + 1);
    };
    const handleInfo = ({ ability }) => setInfo(ability);
    const handleOpen = (order) => {
        setProblem("");
        setToast("");
        setConfirmation(order);
    };
    const remember = (order) => { savePending(id, order); setPending(order); };
    const handlePurchase = async () => {
        if (!id || inFlight.current) return false;
        inFlight.current = true;
        setBusy(true);
        setProblem("");
        const order = pending ?? { ...confirmation, requestId: newRequestId() };
        if (!pending) remember(order);
        try {
            const { receipt, wallet: updated } = await api("shop/purchase", { method: "POST", body: order });
            remember(null);
            setFreshWallet(updated);
            setConfirmation(null);
            setToast(`${ABILITY_CATALOG[receipt.productId].name} ${formatChips(receipt.quantity)}개 구매 완료`);
            await syncRoom();
            return true;
        } catch (error) {
            const unsure = !error.code || error.status >= 500 || error.code === "UNAUTHORIZED";
            setProblem(unsure ? "결제 결과를 확인하지 못했습니다. 같은 요청의 결과를 다시 확인할 수 있습니다." : errorText(error));
            if (!unsure) remember(null);
            else setConfirmation(order);
            if (error.code === "PRICE_CHANGED") {
                setConfirmation(null);
                handleRefresh();
            }
            return false;
        } finally {
            inFlight.current = false;
            setBusy(false);
        }
    };

    const total = confirmation ? confirmation.quantity * confirmation.unitPrice : 0;
    const blocked = wallet && !pending && total > wallet.gold ? "구매에 필요한 골드가 부족합니다." : "";
    return <Stack>
        <ShopHead>
            <Stack><h1>상점</h1><Muted>골드 코인으로 스페셜 능력을 구매해 게임에 가져가세요.</Muted></Stack>
            <Stack aria-label="상점 지갑">
                {wallet ? <><strong>{wallet.name}</strong><GoldAmount value={wallet.gold} onHelp={() => setInfo("gold")} /></>
                    : status === "loading" ? <Muted>프로필을 확인하는 중…</Muted>
                        : <Button as={Link} to="/join" state={{ returnTo: `/shop/${category}` }}>입장 후 구매</Button>}
                {room?.game && <Link to="/game">게임으로 돌아가기</Link>}
            </Stack>
        </ShopHead>
        <CategoryNav aria-label="상점 카테고리">
            {Object.entries(storeCategories).map(([slug, { name, icon: Icon }]) =>
                <NavLink to={`/shop/${slug}`} end key={slug}><Icon size={17} aria-hidden="true" />{name}</NavLink>)}
        </CategoryNav>
        {pending && <Row><Notice role="status">확인할 구매가 있습니다.</Notice><Button disabled={busy} onClick={() => handleOpen(pending)}>구매 결과 확인</Button></Row>}
        {toast && <Notice role="status">{toast}</Notice>}
        {problem && !confirmation && <Notice role="alert">{problem}</Notice>}
        {category === "special-abilities" && <Stack>
            <Row><h2>스페셜 능력</h2><HelpButton label="구매 도움말" description="수량을 고르고 서버의 가격으로 결제합니다." onClick={() => setInfo("shop")} /></Row>
            {catalogError ? <Row><Notice role="alert">{catalogError}</Notice><Button onClick={handleRefresh}>다시 시도</Button></Row>
                : catalog ? <CardGrid>{catalog.map((entry) => <Product key={entry.id} product={entry} wallet={wallet} onBuy={handleOpen} onInfo={handleInfo} waiting={busy || !!pending} />)}</CardGrid>
                    : <Muted role="status">상품을 불러오는 중…</Muted>}
        </Stack>}
        {category === "inventory" && <Panel><Stack><h2>내 보관함</h2><Inventory wallet={wallet} onInfo={handleInfo} /></Stack></Panel>}
        {["cosmetics", "chips"].includes(category) && <Panel><Placeholder category={category} /></Panel>}
        {confirmation && product && wallet && <ConfirmModal title={recovering ? "구매 결과를 확인할까요?" : `${product.name} 구매`}
            confirmationLabel={recovering ? "결과 확인" : "구매 확정"} busy={busy} blocked={blocked} error={problem}
            onConfirm={handlePurchase} onDismiss={() => setConfirmation(null)}>
            <p>수량 {formatChips(confirmation.quantity)}개 · 개당 {formatChips(confirmation.unitPrice)} 골드</p>
            <p><strong>총 결제 {formatChips(total)} 골드</strong></p>
            {!recovering && <p>현재 {formatChips(wallet.gold)} 골드 · 구매 후 {formatChips(wallet.gold - total)} 골드 예상</p>}
        </ConfirmModal>}
        {info && <InfoDialog title={info === "gold" ? "골드 코인" : info === "shop" ? "구매 도움말" : `${ABILITY_CATALOG[info].name} 도움말`} onDismiss={() => setInfo(null)}>
            {info === "gold" ? <p>{GOLD_HELP}</p> : info === "shop"
                ? <p>원하는 상품과 수량을 선택한 뒤 개당 가격, 총 결제액과 남을 골드를 확인하세요. 구매한 카드는 내 보관함에 들어갑니다.</p>
                : <><p>{ABILITY_CATALOG[info].help}</p><p>{ABILITY_CATALOG[info].condition}</p><Muted>카드의 × 숫자는 보유 수량입니다. 희귀도는 카드 분류를 나타냅니다.</Muted></>}
            <div><Button as={Link} to={`/guide/${info === "gold" ? "gold" : info === "shop" ? "shop" : "special-abilities"}`}>게임 가이드에서 보기</Button></div>
        </InfoDialog>}
    </Stack>;
};

export const ShopPage = () => {
    const { category } = useParams();
    const { room, status, syncRoom } = useRoom();
    if (!Object.hasOwn(storeCategories, category)) return <Navigate replace to={salesPath} />;
    return <Store key={room?.id ?? "guest"} category={category} room={room} status={status} syncRoom={syncRoom} />;
};

const ShopHead = styled(Panel)`
    display: flex; align-items: center; justify-content: space-between; gap: 16px; flex-wrap: wrap;
    background: radial-gradient(ellipse at 80% 0%, #25343b, transparent 75%), ${({ theme }) => theme.surface};
    > div { gap: 6px; }
    a:not(:only-child) { color: ${({ theme }) => theme.primary}; }
`;
const CategoryNav = styled.nav`
    display: flex; gap: 6px; flex-wrap: wrap;
    a { display: inline-flex; align-items: center; gap: 5px; min-height: 44px; padding: 6px 10px; border-radius: 8px;
        border: 1px solid ${({ theme }) => theme.border}; color: ${({ theme }) => theme.muted}; }
    a[aria-current="page"] { background: ${({ theme }) => theme.raised}; border-color: ${({ theme }) => theme.primary}; color: ${({ theme }) => theme.text}; }
`;
const CardGrid = styled.div`
    display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 225px), 1fr)); gap: 14px; align-items: stretch;
    > article { max-width: 360px; }
`;
const ProductTile = styled.section`
    display: grid; gap: 9px; align-content: start; padding: 12px; min-width: 0;
    border: 1px solid ${({ theme }) => theme.border}; border-radius: 12px; background: ${({ theme }) => theme.surface};
    > strong { color: ${({ theme }) => theme.warning}; }
    > button { transition: filter ${motion.button}ms ${motion.ease}; }
`;
const Quantity = styled.label`display: grid; grid-template-columns: minmax(0, 1fr) 6rem; align-items: center; gap: 8px; font-size: .875rem;`;
