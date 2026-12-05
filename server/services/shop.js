import { SPECIAL_ABILITIES } from "../../shared/abilities.js";
import { authenticate, demand, RoomError } from "./roomAuth.js";

const sells = (item) => item?.enabled && item.purchasable && Number.isSafeInteger(item.price) && item.price > 0;
export const shopCatalog = () => Object.values(SPECIAL_ABILITIES).filter(sells);

const walletFor = (state, id, names, { gold, inventories }) => ({
    id, name: names[id], gold: gold[id], specialAbilities: inventories[id].specialAbilities, revision: state.revision
});

const purchaseFields = new Set(["productId", "quantity", "unitPrice", "requestId"]);
const validatePurchase = (body) => {
    const { productId, quantity, unitPrice, requestId } = body;
    demand(Object.keys(body).every((key) => purchaseFields.has(key)) && typeof productId === "string" &&
        Number.isSafeInteger(quantity) && quantity > 0 && Number.isSafeInteger(unitPrice) && unitPrice > 0 &&
        typeof requestId === "string" && /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i.test(requestId),
    "INVALID_PURCHASE", "상품과 수량을 다시 확인해 주세요.", 400);
};

export const createShop = ({ repository, names, clock }) => ({
    inventory: async (actor) => {
        const snapshot = await repository.readSnapshot();
        const state = JSON.parse(snapshot.before);
        const id = authenticate(state, actor);
        return walletFor(state, id, names, snapshot);
    },
    purchase: async (actor, body) => {
        validatePurchase(body);
        const { productId, quantity, unitPrice, requestId } = body;
        const receiptKey = { id: actor?.id, requestId: requestId.toLowerCase() };
        for (let attempt = 0; attempt < 12; attempt++) {
            const snapshot = await repository.readSnapshot(receiptKey);
            const state = JSON.parse(snapshot.before);
            const id = authenticate(state, actor);
            if (snapshot.receipt) {
                const previous = snapshot.receipt;
                demand(previous.productId === productId && previous.quantity === quantity && previous.unitPrice === unitPrice,
                    "PURCHASE_CONFLICT", "이미 다른 구매에 사용한 요청입니다.");
                return { receipt: previous, wallet: walletFor(state, id, names, snapshot) };
            }

            const item = Object.hasOwn(SPECIAL_ABILITIES, productId) ? SPECIAL_ABILITIES[productId] : null;
            demand(sells(item), "PRODUCT_UNAVAILABLE", "현재 구매할 수 없는 상품입니다.", 404);
            demand(unitPrice === item.price, "PRICE_CHANGED", "상품 가격이 바뀌었습니다. 새 가격을 확인해 주세요.");
            const total = item.price * quantity;
            const inventory = snapshot.inventories[id];
            const owned = (inventory.specialAbilities[productId] ?? 0) + quantity;
            demand(Number.isSafeInteger(total) && Number.isSafeInteger(owned), "INVALID_PURCHASE", "구매할 수 있는 정수 수량을 입력해 주세요.", 400);
            demand(snapshot.gold[id] >= total, "INSUFFICIENT_GOLD", "구매에 필요한 골드 코인이 부족합니다.");
            const gold = snapshot.gold[id] - total;
            inventory.specialAbilities[productId] = owned;
            const receipt = { productId, quantity, unitPrice: item.price, total, gold, owned, requestId: receiptKey.requestId, time: clock() };
            state.revision = (state.revision ?? 0) + 1;
            if (await repository.commit(snapshot.before, JSON.stringify(state), [], null, { id, inventory, gold, receipt })) {
                snapshot.gold[id] = gold;
                return { receipt, wallet: walletFor(state, id, names, snapshot) };
            }
        }
        throw new RoomError("RETRY", "구매 요청이 많습니다. 잠시 후 다시 시도해 주세요.", 503);
    }
});
