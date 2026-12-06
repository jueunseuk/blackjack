import { useState } from "react";
import { Link } from "react-router-dom";
import styled from "styled-components";

import { animalCollection } from "../../../shared/cosmetics.js";
import { AnimalSuitArtwork } from "@/components/cosmetics/AnimalSuitArtwork";
import { CardStylePreview } from "@/components/cosmetics/CardStylePreview";
import { PlayingCard } from "@/components/game/PlayingCard";
import { HelpButton } from "@/components/game/HelpButton";
import { InfoDialog } from "@/components/InfoDialog";
import { breakpoint, Button, Muted, Panel, Row, Stack } from "@/styles/theme";

export const animalInventoryPath = "/shop/inventory?tab=cosmetics";
export const animalStylesPath = "/shop/cosmetics";
const expressions = { DEFAULT: "기본", HAPPY: "기쁨", SAD: "시무룩", SURPRISED: "놀람", CONFUSED: "멍함" };

const AnimalDetails = ({ product, onDismiss }) => {
    const [expression, setExpression] = useState("DEFAULT");
    const [animation, setAnimation] = useState(0);
    return <InfoDialog title={`${product.name} 카드 미리보기`} onDismiss={onDismiss}>
        <DetailStage $accent={product.accent}><AnimalSuitArtwork key={animation} animal={product.id} expression={expression} animate={animation > 0} />
            <p>{product.description}</p></DetailStage>
        <DetailCards><CardStylePreview key={animation} animal={product.id} expression={expression} animate={animation > 0} /></DetailCards>
        <Row role="group" aria-label="동물 표정">{Object.entries(expressions).map(([id, label]) =>
            <Expression key={id} aria-pressed={id === expression} onClick={() => { setExpression(id); setAnimation(animation + 1); }}>{label}</Expression>)}</Row>
    </InfoDialog>;
};

export const AnimalShop = ({ products, wallet, waiting, onBuy, onHelp }) => {
    const [preview, setPreview] = useState(null);
    const owned = wallet?.cosmetics.ownedAnimals ?? [];
    const collected = products.filter(({ id }) => owned.includes(id)).length;
    const percent = products.length ? Math.round(collected / products.length * 100) : 0;
    return <Stack>
        <CollectionHead as="section" aria-label={animalCollection.name}>
            <div><English>{animalCollection.englishName}</English><Row><h2>{animalCollection.name}</h2>
                <HelpButton label="동물 카드 도움말" description="구매와 장착 방법을 확인합니다." onClick={onHelp} /></Row>
                <Muted>마음에 드는 동물을 골라 카드 문양을 꾸며 보세요.</Muted></div>
            {wallet && <Progress><strong>{percent === 100 ? "컬렉션 완성" : "수집 현황"} {collected} / {products.length}</strong>
                <progress aria-label="동물 수집 진행률" max={products.length || 1} value={collected} /><small>{percent}%</small>
            </Progress>}
        </CollectionHead>
        <Products>{products.map((product) => {
            const isOwned = owned.includes(product.id);
            const insufficient = wallet && wallet.gold < product.price;
            return <AnimalProduct key={product.id} $accent={product.accent}>
                <AnimalStage>
                    <LargeAnimal animal={product.id} slot="HEART" />
                    <Sample><PlayingCard card={{ rank: "A", suit: "♥" }} animal={product.id} /></Sample>
                </AnimalStage>
                <div><h3>{product.name}</h3><English>{product.englishName}</English></div>
                <Muted as="small">{product.description}</Muted>
                <Row><Price>{product.price} 골드</Price>
                    <Muted as="small">{isOwned ? "소장 중" : !product.purchasable ? "판매 중지" : insufficient ? "골드 부족" : wallet ? "구매 가능" : ""}</Muted></Row>
                <ProductActions>
                    <Button aria-label={`${product.name} 미리보기`} onClick={() => setPreview(product)}>미리보기</Button>
                    {isOwned ? <Button as={Link} to={animalInventoryPath}>보관함</Button> :
                        <Button $primary aria-label={`${product.name} 구매`} disabled={!wallet || insufficient || waiting || !product.purchasable}
                            onClick={() => onBuy({ kind: "animal", productId: product.id, unitPrice: product.price })}>구매</Button>}
                </ProductActions>
            </AnimalProduct>;
        })}</Products>
        {preview && <AnimalDetails product={preview} onDismiss={() => setPreview(null)} />}
    </Stack>;
};

const CollectionHead = styled(Panel)`
    display: flex; justify-content: space-between; align-items: center; gap: 14px; flex-wrap: wrap;
    background: radial-gradient(ellipse at 75% 0%, #342a39, transparent 70%), ${({ theme }) => theme.surface};
    h2 { font-size: clamp(1.2rem, 3vw, 1.65rem); }
`;
const English = styled.p`color: ${({ theme }) => theme.muted}; font-size: .76rem;`;
const Progress = styled.div`
    display: grid; grid-template-columns: minmax(100px, 1fr) auto; align-items: center; gap: 4px 8px; min-width: 145px;
    strong { grid-column: 1 / -1; }
    progress { width: 100%; height: .5rem; accent-color: ${({ theme }) => theme.primary}; }
`;
const Products = styled.div`
    display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 245px), 1fr)); gap: 12px;
    @media (min-width: ${breakpoint.desktop}) { grid-template-columns: repeat(3, minmax(0, 1fr)); }
`;
const AnimalProduct = styled.article`
    --animal-accent: ${({ $accent }) => $accent}; min-width: 0; display: grid; grid-template-rows: auto auto 1fr auto auto; gap: 8px;
    background: ${({ theme }) => theme.surface}; border: 1px solid ${({ theme }) => theme.border}; border-radius: 14px; padding: 12px;
`;
const AnimalStage = styled.div`
    min-height: 162px; position: relative; display: grid; place-items: center; isolation: isolate;
    background: radial-gradient(ellipse at 44% 60%, color-mix(in srgb, var(--animal-accent) 32%, #423942), transparent 72%),
        linear-gradient(155deg, #282832, #23242c 70%, #30303a);
    border-radius: 10px; border: 1px solid color-mix(in srgb, var(--animal-accent) 25%, #34323b);
    &::before { content: ""; position: absolute; z-index: -1; width: 60%; height: 9%; bottom: 5%;
        border-radius: 50%; background: radial-gradient(ellipse, #19151e55, transparent 72%); }
`;
const LargeAnimal = styled(AnimalSuitArtwork)`width: min(152px, 62%); margin-right: 28px;`;
const Sample = styled.div`position: absolute; right: 6%; bottom: 12px; transform: rotate(8deg); --card-width: 48px;`;
const DetailStage = styled.div`
    display: flex; align-items: center; justify-content: center; gap: clamp(12px, 3vw, 24px); padding: 10px 16px;
    background: radial-gradient(ellipse at 27% 65%, ${({ $accent }) => `color-mix(in srgb, ${$accent} 24%, #36313a)`}, #252730 80%);
    border-radius: 10px;
    svg { width: clamp(100px, 24vw, 150px); flex: none; }
    p { max-width: 13em; line-height: 1.55; text-wrap: pretty; }
`;
const DetailCards = styled.div`
    > div { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: clamp(3px, 1vw, 8px); }
    [role="img"] { width: min(100%, 82px); }
    small { white-space: nowrap; }
`;
const Price = styled.strong`color: var(--animal-accent);`;
const ProductActions = styled.div`display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 6px;`;
const Expression = styled(Button)`
    padding-inline: 9px;
    &[aria-pressed="true"] { border-color: ${({ theme }) => theme.primary}; color: ${({ theme }) => theme.primary}; }
`;
