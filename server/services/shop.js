import { SPECIAL_ABILITIES } from "../../shared/abilities.js";
import { CHIP_RESCUE_MIN, CHIP_RESCUE_TARGET, exchangeQuote } from "../../shared/economy.js";
import { SHOP_ACTIVITY_VERSION } from "../achievements/backfill.js";
import { ensureAchievements, recordShopReceipt, recordShopV2, recordWallet } from "../achievements/metrics.js";
import { buyAnimal, cosmeticsFor, equipStyles, sameStyles } from "./cosmetics.js";
import { accrueChips, balancesCanRescue, chipCreditLimit, creditChips, economyView } from "./economy.js";
import { authenticate, demand, RoomError } from "./roomAuth.js";

const sells = (item) => item?.enabled && item.purchasable && Number.isSafeInteger(item.price) && item.price > 0;
export const shopCatalog = () => Object.values(SPECIAL_ABILITIES).filter(sells);

export const walletFor = (state, id, name, { gold, inventories }, observedAt) => ({
    id, name, gold: gold[id], chips: state.players[id].chips, specialAbilities: inventories[id].specialAbilities,
    cosmetics: cosmeticsFor(inventories[id]), revision: state.revision, observedAt, economy: economyView(state, id, observedAt)
});

export const fieldsByKind = {
    purchase: ["productId", "quantity", "unitPrice"], exchange: ["quantity"], rescue: [],
    animal: ["productId", "unitPrice"], equip: ["styles", "expectedStyleVersion"]
};
const validId = (value) => typeof value === "string" && /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i.test(value);

export const applyPurchase = (state, id, snapshot, { productId, quantity, unitPrice }) => {
    demand(typeof productId === "string" && Number.isSafeInteger(quantity) && quantity > 0 &&
        Number.isSafeInteger(unitPrice) && unitPrice > 0, "INVALID_PURCHASE", "상품과 수량을 다시 확인해 주세요.", 400);
    const item = Object.hasOwn(SPECIAL_ABILITIES, productId) ? SPECIAL_ABILITIES[productId] : null;
    demand(sells(item), "PRODUCT_UNAVAILABLE", "현재 구매할 수 없는 상품입니다.", 404);
    demand(unitPrice === item.price, "PRICE_CHANGED", "상품 가격이 바뀌었습니다. 새 가격을 확인해 주세요.");
    const total = item.price * quantity;
    const inventory = snapshot.inventories[id];
    const owned = (inventory.specialAbilities[productId] ?? 0) + quantity;
    const reserved = state.game?.round.safeEffects?.some(({ playerId, type }) => playerId === id && type === productId) ? 1 : 0;
    demand(Number.isSafeInteger(total) && Number.isSafeInteger(owned + reserved), "INVALID_PURCHASE", "구매할 수 있는 정수 수량을 입력해 주세요.", 400);
    demand(snapshot.gold[id] >= total, "INSUFFICIENT_GOLD", "구매에 필요한 골드 코인이 부족합니다.");
    const gold = snapshot.gold[id] - total;
    inventory.specialAbilities[productId] = owned;
    return { gold, inventory, details: { productId, quantity, unitPrice, total, gold, owned } };
};

export const applyExchange = (state, id, snapshot, { quantity }) => {
    const quote = exchangeQuote(quantity);
    demand(quote, "INVALID_EXCHANGE", "교환할 골드 수량을 양의 정수로 입력해 주세요.", 400);
    demand(snapshot.gold[id] >= quantity, "INSUFFICIENT_GOLD", "교환에 필요한 골드 코인이 부족합니다.");
    const player = state.players[id];
    demand(quote.chips <= chipCreditLimit(state.game) - player.chips, "CHIP_OVERFLOW", "지급할 칩이 안전하게 처리할 수 있는 범위를 초과합니다.", 400);
    const gold = snapshot.gold[id] - quantity;
    creditChips(player, quote.chips);
    return { gold, details: { ...quote, gold, balance: player.chips } };
};

export const applyRescue = (state, id) => {
    const player = state.players[id];
    demand(balancesCanRescue(state.game), "RESCUE_ACTIVE_ROUND", "라운드의 베팅과 정산이 끝난 후 파산 구제를 신청할 수 있습니다.");
    demand(player.chips < CHIP_RESCUE_MIN, "RESCUE_UNAVAILABLE", `보유 칩이 ${CHIP_RESCUE_MIN}칩 미만일 때 파산 구제를 신청할 수 있습니다.`);
    const chips = CHIP_RESCUE_TARGET - player.chips;
    creditChips(player, chips);
    return { details: { chips, balance: player.chips } };
};

export const createShop = ({ repository, names, clock, randomChipAmount, achievements }) => {
    const transact = async (actor, kind, body, apply) => {
        const fields = fieldsByKind[kind];
        demand(!kind || (validId(body.requestId) && Object.keys(body).every((key) => key === "requestId" || fields.includes(key))),
            kind === "purchase" ? "INVALID_PURCHASE" : "INVALID_BODY", "거래 요청을 확인해 주세요.", 400);
        const lookup = kind ? { id: actor?.id, requestId: body.requestId.toLowerCase() } : undefined;
        for (let attempt = 0; attempt < 12; attempt++) {
            const snapshot = await repository.readSnapshot(lookup);
            const state = snapshot.before ? JSON.parse(snapshot.before) : { seats: {} };
            const id = authenticate(state, actor);
            const now = clock();
            const opened = !state.achievements;
            const ledger = ensureAchievements(state, now);
            if (opened) recordWallet(state, snapshot.gold);
            const accrued = accrueChips(state, now, id, randomChipAmount);
            let receipt = snapshot.receipt;
            let transaction;
            let inventories;
            let failure;
            try {
                if (receipt) {
                    demand((receipt.kind ?? "purchase") === kind && fields.every((field) =>
                        field === "styles" ? sameStyles(receipt.styles, body.styles) : receipt[field] === body[field]),
                        kind === "purchase" && (receipt.kind ?? "purchase") === "purchase" ? "PURCHASE_CONFLICT" : "TRANSACTION_CONFLICT", "이미 다른 거래에 사용한 요청입니다.");
                } else if (kind) {
                    const { gold, inventory, details } = apply(state, id, snapshot, body);
                    receipt = { kind, ...details, requestId: lookup.requestId, time: now, activityVersion: SHOP_ACTIVITY_VERSION, metricVersion: 2 };
                    recordShopReceipt(ledger.live.players[id], receipt);
                    recordShopV2(ledger.live.players[id], receipt);
                    ledger.revision++;
                    transaction = { id, gold, receipt };
                    inventories = inventory ? [{ id, inventory }] : [];
                }
            } catch (error) {
                if (!(error instanceof RoomError)) throw error;
                failure = error;
            }

            if (opened || accrued || transaction) {
                if (transaction?.gold !== undefined) snapshot.gold[id] = transaction.gold;
                recordWallet(state, snapshot.gold);
                achievements?.observe(state, snapshot, now, transaction ? ["shop", "wallet"] : ["wallet"]);
                state.revision = (state.revision ?? 0) + 1;
                if (!await repository.commit(snapshot.before, JSON.stringify(state), [], null, { inventories, transaction })) continue;
            }
            if (failure) throw failure;
            const wallet = walletFor(state, id, names[id], snapshot, now);
            return kind ? { receipt, wallet } : wallet;
        }
        throw new RoomError("RETRY", "요청이 많습니다. 잠시 후 다시 시도해 주세요.", 503);
    };

    return {
        inventory: (actor) => transact(actor),
        purchase: (actor, body) => transact(actor, "purchase", body, applyPurchase),
        animal: (actor, body) => transact(actor, "animal", body, buyAnimal),
        equip: (actor, body) => transact(actor, "equip", body, equipStyles),
        exchange: (actor, body) => transact(actor, "exchange", body, applyExchange),
        rescue: (actor, body) => transact(actor, "rescue", body, applyRescue)
    };
};
