import { useEffect, useRef, useState } from "react";
import { Archive, CircleDollarSign, Layers, Sparkles } from "lucide-react";
import { Link, Navigate, NavLink, useParams, useSearchParams } from "react-router-dom";
import styled from "styled-components";

import { ABILITY_CATALOG, ABILITY_RARITIES, abilityGuidePath } from "../../shared/abilities.js";
import { ANIMALS } from "../../shared/cosmetics.js";
import { CHIP_RESCUE_TARGET, exchangeQuote } from "../../shared/economy.js";
import { api, errorText, newRequestId } from "@/apis/client";
import { AbilityCard } from "@/components/abilities/AbilityCard";
import { ConfirmModal } from "@/components/ConfirmModal";
import { AnimalInventory } from "@/components/cosmetics/AnimalInventory";
import { animalInventoryPath, AnimalShop } from "@/components/cosmetics/AnimalShop";
import { CardStylePreview } from "@/components/cosmetics/CardStylePreview";
import { GoldAmount } from "@/components/game/GoldAmount";
import { HelpButton } from "@/components/game/HelpButton";
import { InfoDialog } from "@/components/InfoDialog";
import { ChipShop, ExchangeDetails } from "@/components/shop/ChipShop";
import { formatChips, GOLD_HELP } from "@/constants/app";
import { useRoom } from "@/contexts/RoomContext";
import { Button, Input, motion, Muted, Notice, Panel, Row, Stack } from "@/styles/theme";

const storeCategories = {
    "special-abilities": { name: "스페셜 능력", icon: Sparkles },
    cosmetics: { name: "꾸미기", icon: Layers },
    chips: { name: "칩 충전", icon: CircleDollarSign },
    inventory: { name: "내 보관함", icon: Archive }
};
const salesTabs = Object.entries(storeCategories).filter(([slug]) => slug !== "inventory");
const salesPath = "/shop/special-abilities";
const inventoryTotal = (wallet) => Object.values(wallet.specialAbilities)
    .reduce((total, count) => total + BigInt(count), 0n).toLocaleString("ko-KR");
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
        <Muted>내 카드 차례에 라운드당 한 개를 사용합니다.</Muted>
        {items.length > 0 ? <CardGrid>{items.map(([id, count]) => <AbilityCard key={id} type={id} count={count} onInfo={onInfo} />)}</CardGrid>
            : <Muted role="status">보유한 스페셜 능력이 없습니다.</Muted>}
        <div><Button as={Link} to={salesPath}>스페셜 능력 상점</Button></div>
    </>;
};

const Store = ({ category, room, status, syncRoom }) => {
    const [search] = useSearchParams();
    const showAnimals = search.get("tab") === "cosmetics";
    const id = room?.id;
    const [catalog, setCatalog] = useState(null);
    const [animals, setAnimals] = useState(null);
    const [attempt, setAttempt] = useState(0);
    const [catalogError, setCatalogError] = useState("");
    const [animalError, setAnimalError] = useState("");
    const [freshWallet, setFreshWallet] = useState(null);
    const [info, setInfo] = useState(null);
    const [confirmation, setConfirmation] = useState(null);
    const [problem, setProblem] = useState("");
    const [toast, setToast] = useState("");
    const [animalPurchased, setAnimalPurchased] = useState(false);
    const [busy, setBusy] = useState(false);
    const inFlight = useRef(false);
    const [pending, setPending] = useState(() => getPending(id));
    const me = room?.players.find((player) => player.id === id);
    const wallet = me && (freshWallet?.revision > room.revision ? freshWallet
        : { id, name: me.name, gold: me.gold, chips: me.chips, specialAbilities: room.specialAbilities ?? {}, cosmetics: room.cosmetics,
            economy: room.economy, observedAt: room.observedAt, observedTick: room.observedTick });
    const recovering = pending && confirmation?.requestId === pending.requestId;
    const kind = confirmation?.kind ?? "purchase";
    const animal = kind === "animal" ? ANIMALS[confirmation.productId] : null;
    const product = confirmation && (animal ?? ABILITY_CATALOG[confirmation.productId]);
    const quote = kind === "exchange" ? exchangeQuote(confirmation.quantity) : null;

    useEffect(() => {
        const controller = new AbortController();
        api("shop/catalog", { signal: controller.signal }).then(({ products }) => setCatalog(products)).catch((error) => {
            if (!controller.signal.aborted) setCatalogError(errorText(error));
        });
        api("shop/cosmetics", { signal: controller.signal }).then(({ products }) => setAnimals(products)).catch((error) => {
            if (!controller.signal.aborted) setAnimalError(errorText(error));
        });
        return () => controller.abort();
    }, [attempt]);

    const handleRefresh = () => {
        setCatalogError("");
        setAnimalError("");
        setAttempt((previous) => previous + 1);
    };
    const handleInfo = ({ ability }) => setInfo(ability);
    const handleOpen = (order) => {
        setProblem("");
        setToast("");
        setAnimalPurchased(false);
        setConfirmation(order);
    };
    const remember = (order) => { savePending(id, order); setPending(order); };
    const handleTransaction = async () => {
        if (!id || inFlight.current) return false;
        inFlight.current = true;
        setBusy(true);
        setProblem("");
        const order = pending ?? { ...confirmation, requestId: newRequestId() };
        if (!pending) remember(order);
        const { kind: endpoint = "purchase", ...body } = order;
        try {
            const { receipt, wallet: updated } = await api(`shop/${endpoint}`, { method: "POST", body });
            remember(null);
            setFreshWallet({ ...updated, observedTick: performance.now() });
            setConfirmation(null);
            setAnimalPurchased(endpoint === "animal");
            setToast(endpoint === "animal" ? `${ANIMALS[receipt.productId].name} 구매 완료`
                : endpoint === "purchase" ? `${ABILITY_CATALOG[receipt.productId].name} ${formatChips(receipt.quantity)}개 구매 완료`
                : `${endpoint === "exchange" ? "교환 완료" : "파산 구제 완료"} · +${formatChips(receipt.chips)}칩`);
            await syncRoom();
            return true;
        } catch (error) {
            const unsure = !error.code || error.status >= 500 || error.code === "UNAUTHORIZED";
            setProblem(unsure ? "거래 결과를 확인하지 못했습니다. 같은 요청의 결과를 다시 확인할 수 있습니다." : errorText(error));
            if (!unsure) remember(null);
            else setConfirmation(order);
            if (error.code === "PRICE_CHANGED") {
                setConfirmation(null);
                handleRefresh();
            }
            if (!unsure) await syncRoom();
            return false;
        } finally {
            inFlight.current = false;
            setBusy(false);
        }
    };

    const total = product ? (confirmation.quantity ?? 1) * confirmation.unitPrice : quote?.quantity ?? 0;
    const blocked = wallet && !recovering && total > wallet.gold ? "필요한 골드가 부족합니다."
        : wallet && !recovering && kind === "rescue" && !wallet.economy?.rescueEligible ? "현재 파산 구제 조건을 충족하지 않습니다." : "";
    const transactionTitle = product ? `${product.name} 구매` : quote ? `골드 ${formatChips(quote.quantity)}개 교환` : "파산 구제 신청";
    const transactionLabel = product ? "구매 확정" : quote ? "교환하기" : "신청 확정";
    return <Stack>
        <ShopHead>
            <h1>상점</h1>
            <Stack aria-label="상점 지갑">
                {wallet ? <><strong>{wallet.name}</strong><GoldAmount value={wallet.gold} onHelp={() => setInfo("gold")} /></>
                    : status === "loading" ? <Muted>프로필을 확인하는 중…</Muted>
                        : <Button as={Link} to="/join" state={{ returnTo: `/shop/${category}` }}>입장 후 구매</Button>}
                {room?.game && <Link to="/game">게임으로 돌아가기</Link>}
            </Stack>
        </ShopHead>
        <CategoryNav aria-label="상점 카테고리">
            <SalesTabs>{salesTabs.map(([slug, { name, icon: Icon }]) =>
                <NavLink to={`/shop/${slug}`} end key={slug}><Icon size={17} aria-hidden="true" />{name}</NavLink>)}</SalesTabs>
            <InventoryTab to="/shop/inventory" end aria-label="내 보관함" aria-describedby={wallet ? "inventory-total" : undefined}>
                <Archive size={17} aria-hidden="true" />내 보관함
                {wallet && <InventoryCount id="inventory-total">{inventoryTotal(wallet)}개</InventoryCount>}
            </InventoryTab>
        </CategoryNav>
        {pending && <Row><Notice role="status">확인할 거래가 있습니다.</Notice><Button disabled={busy} onClick={() => handleOpen(pending)}>{["purchase", "animal"].includes(pending.kind ?? "purchase") ? "구매 결과 확인" : "거래 결과 확인"}</Button></Row>}
        {toast && <Row><Notice role="status">{toast}</Notice>{animalPurchased && <Button as={Link} to={animalInventoryPath}>내 보관함에서 장착</Button>}</Row>}
        {problem && !confirmation && <Notice role="alert">{problem}</Notice>}
        {category === "special-abilities" && <Stack>
            <Row><h2>스페셜 능력</h2><HelpButton label="구매 도움말" description="수량을 고르고 서버의 가격으로 결제합니다." onClick={() => setInfo("shop")} /></Row>
            {catalogError ? <Row><Notice role="alert">{catalogError}</Notice><Button onClick={handleRefresh}>다시 시도</Button></Row>
                : catalog ? <CardGrid>{catalog.map((entry) => <Product key={entry.id} product={entry} wallet={wallet} onBuy={handleOpen} onInfo={handleInfo} waiting={busy || !!pending} />)}</CardGrid>
                    : <Muted role="status">상품을 불러오는 중…</Muted>}
        </Stack>}
        {category === "inventory" && <Panel><Stack><h2>내 보관함</h2>
            <CategoryNav aria-label="보관함 카테고리"><SalesTabs>
                <Link to="/shop/inventory" aria-current={showAnimals ? undefined : "page"}>스페셜 능력</Link>
                <Link to={animalInventoryPath} aria-current={showAnimals ? "page" : undefined}>꾸미기</Link>
            </SalesTabs></CategoryNav>
            {showAnimals ? <AnimalInventory wallet={wallet} status={status} onSync={syncRoom} onHelp={() => setInfo("animal")} />
                : <Inventory wallet={wallet} onInfo={handleInfo} />}
        </Stack></Panel>}
        {category === "cosmetics" && (animalError ? <Row><Notice role="alert">{animalError}</Notice><Button onClick={handleRefresh}>다시 시도</Button></Row>
            : animals ? <AnimalShop products={animals} wallet={wallet} waiting={busy || !!pending || status !== "online"} onBuy={handleOpen}
                onHelp={() => setInfo("animal")} /> : <Muted role="status">동물 컬렉션을 불러오는 중…</Muted>)}
        {category === "chips" && <ChipShop wallet={wallet} disabled={busy || !!pending || status !== "online"} onOpen={handleOpen} onRefresh={syncRoom} />}
        {confirmation && wallet && <ConfirmModal title={recovering ? `${product ? "구매" : "거래"} 결과를 확인할까요?` : transactionTitle}
            confirmationLabel={recovering ? "결과 확인" : transactionLabel} busy={busy} blocked={blocked} error={problem}
            onConfirm={handleTransaction} onDismiss={() => setConfirmation(null)}>
            {animal && !recovering ? <>
                <CardStylePreview animal={animal.id} compact />
                <p><strong>구매 가격 {formatChips(total)} 골드</strong></p>
                <p>현재 {formatChips(wallet.gold)} 골드 · 구매 후 {formatChips(wallet.gold - total)} 골드 예상</p>
                <Muted>영구 소장 상품입니다. 다섯 문양을 모두 해금하며 보관함에서 원하는 문양에 직접 장착할 수 있습니다.</Muted>
            </> : product && !animal ? <>
                <p>수량 {formatChips(confirmation.quantity)}개 · 개당 {formatChips(confirmation.unitPrice)} 골드</p>
                <p><strong>총 결제 {formatChips(total)} 골드</strong></p>
                {!recovering && <p>현재 {formatChips(wallet.gold)} 골드 · 구매 후 {formatChips(wallet.gold - total)} 골드 예상</p>}
            </> : recovering ? <p>같은 요청으로 저장된 거래 결과를 확인합니다.</p>
                : quote ? <><ExchangeDetails quote={quote} wallet={wallet} /><Muted as="small">최종 잔액은 실제 교환 시점의 서버 응답을 따릅니다.</Muted></>
                    : <p>보유 칩을 {formatChips(CHIP_RESCUE_TARGET)}칩까지 채웁니다. 골드 코인은 유지됩니다.</p>}
        </ConfirmModal>}
        {info && <InfoDialog title={info === "gold" ? "골드 코인" : info === "shop" ? "구매 도움말" : info === "animal" ? "동물 카드 도움말"
            : `${ABILITY_CATALOG[info].name} 도움말`} onDismiss={() => setInfo(null)}>
            {info === "gold" ? <p>{GOLD_HELP}</p> : info === "shop"
                ? <p>원하는 상품과 수량을 선택한 뒤 개당 가격, 총 결제액과 남을 골드를 확인하세요. 구매한 카드는 내 보관함에 들어갑니다.</p>
                : info === "animal" ? <p>동물 한 종을 구매하면 다섯 문양이 영구 해금됩니다. 내 보관함에서 문양마다 무료로 장착하고, 저장한 디자인은 다음 라운드부터 적용합니다.</p>
                    : <><p>{ABILITY_CATALOG[info].help}</p><p>{ABILITY_CATALOG[info].condition}</p>
                        <Muted>{ABILITY_RARITIES[ABILITY_CATALOG[info].rarity]} · {catalog?.find(({ id }) => id === info)?.price ?? ABILITY_CATALOG[info].price} 골드 / 개</Muted></>}
            <div><Button as={Link} to={info === "gold" ? "/guide/gold" : info === "shop" ? "/guide/shop#buy-special"
                : info === "animal" ? "/guide/shop#animals" : abilityGuidePath(info)}>게임 가이드에서 보기</Button></div>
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
    display: flex; justify-content: space-between; align-items: start; gap: 6px 12px; flex-wrap: wrap;
    a { display: inline-flex; align-items: center; gap: 5px; min-height: 44px; padding: 6px 10px; border-radius: 8px;
        border: 1px solid ${({ theme }) => theme.border}; color: ${({ theme }) => theme.muted}; }
    a[aria-current="page"] { background: ${({ theme }) => theme.raised}; border-color: ${({ theme }) => theme.primary}; color: ${({ theme }) => theme.text}; }
`;
const SalesTabs = styled.div`display: flex; flex-wrap: wrap; gap: 6px;`;
const InventoryTab = styled(NavLink)`margin-inline-start: auto;`;
const InventoryCount = styled.small`
    padding-inline: 5px; border-radius: 4px; background: ${({ theme }) => theme.raised}; color: ${({ theme }) => theme.primary};
    font-size: .75rem; font-variant-numeric: tabular-nums;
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
