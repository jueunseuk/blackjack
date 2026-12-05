import { ANIMALS, DEFAULT_CARD_STYLE, DEFAULT_CARD_STYLES, STYLE_SLOTS } from "../../shared/cosmetics.js";
import { demand } from "./roomAuth.js";

export const cosmeticCatalog = () => Object.values(ANIMALS).sort((a, b) => a.order - b.order);

const supported = (id, slot) => Object.hasOwn(ANIMALS, id) && ANIMALS[id].supportedStyles.includes(slot);
export const cosmeticsFor = ({ cosmetics } = {}) => {
    const ownedAnimals = cosmetics?.ownedAnimals ?? [];
    const equippedCardStyles = Object.fromEntries(STYLE_SLOTS.map((slot) => {
        const id = cosmetics?.equippedCardStyles?.[slot];
        return [slot, ownedAnimals.includes(id) && supported(id, slot) ? id : DEFAULT_CARD_STYLES[slot]];
    }));
    return { ownedAnimals, equippedCardStyles, styleVersion: cosmetics?.styleVersion ?? 0 };
};
export const validStyles = (styles) => !!styles && typeof styles === "object" && !Array.isArray(styles) &&
    Object.keys(styles).length === STYLE_SLOTS.length && STYLE_SLOTS.every((slot) => Object.hasOwn(styles, slot) && typeof styles[slot] === "string");
export const sameStyles = (a, b) => validStyles(a) && validStyles(b) && STYLE_SLOTS.every((slot) => a[slot] === b[slot]);

export const buyAnimal = (_state, id, snapshot, { productId, unitPrice }) => {
    const product = typeof productId === "string" && Object.hasOwn(ANIMALS, productId) ? ANIMALS[productId] : null;
    demand(product?.purchasable, "PRODUCT_UNAVAILABLE", "현재 구매할 수 없는 동물입니다.", 404);
    demand(unitPrice === product.price, "PRICE_CHANGED", "상품 가격을 다시 확인해 주세요.");
    const inventory = snapshot.inventories[id];
    const { ownedAnimals } = cosmeticsFor(inventory);
    demand(!ownedAnimals.includes(productId), "ANIMAL_OWNED", "이미 소장한 동물입니다.");
    demand(snapshot.gold[id] >= product.price, "INSUFFICIENT_GOLD", "구매에 필요한 골드 코인이 부족합니다.");
    const gold = snapshot.gold[id] - product.price;
    inventory.cosmetics = { ...inventory.cosmetics, ownedAnimals: [...ownedAnimals, productId] };
    return { gold, inventory, details: { productId, unitPrice, total: product.price, gold } };
};

export const equipStyles = (_state, id, snapshot, { styles, expectedStyleVersion }) => {
    demand(validStyles(styles) && Number.isSafeInteger(expectedStyleVersion) && expectedStyleVersion >= 0,
        "INVALID_CARD_STYLES", "다섯 문양의 카드 스타일을 확인해 주세요.", 400);
    const inventory = snapshot.inventories[id];
    const { ownedAnimals, styleVersion } = cosmeticsFor(inventory);
    for (const slot of STYLE_SLOTS) {
        const animal = styles[slot];
        if (animal === DEFAULT_CARD_STYLE) continue;
        demand(supported(animal, slot), "INVALID_CARD_STYLES", "이 문양에 장착할 수 없는 스타일입니다.", 400);
        demand(ownedAnimals.includes(animal), "ANIMAL_NOT_OWNED", "소장한 동물만 장착할 수 있습니다.", 403);
    }
    demand(styleVersion === expectedStyleVersion, "STALE_CARD_STYLES", "다른 화면에서 장착을 변경했습니다. 최신 설정을 확인해 주세요.");
    demand(Number.isSafeInteger(styleVersion + 1), "INVALID_CARD_STYLES", "장착 변경을 저장할 수 없습니다.", 400);
    const equippedCardStyles = Object.fromEntries(STYLE_SLOTS.map((slot) => [slot, styles[slot]]));
    inventory.cosmetics = { ...inventory.cosmetics, equippedCardStyles, styleVersion: styleVersion + 1 };
    return { inventory, details: { styles: equippedCardStyles, expectedStyleVersion, styleVersion: styleVersion + 1 } };
};
