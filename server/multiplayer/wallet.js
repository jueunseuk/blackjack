import { CHIP_ACCRUAL_INTERVAL } from "../../shared/economy.js";
import { isMultiplayerId } from "../../shared/multiplayer.js";
import { SHOP_ACTIVITY_VERSION } from "../achievements/backfill.js";
import { add, recordShopReceipt, recordShopV2 } from "../achievements/metrics.js";
import { record } from "../repositories/multiplayer.js";
import { buyAnimal, cosmeticsFor, equipStyles, sameStyles } from "../services/cosmetics.js";
import { accrueChips, economyView } from "../services/economy.js";
import { demand } from "../services/roomAuth.js";
import { applyExchange, applyPurchase, applyRescue, fieldsByKind } from "../services/shop.js";

const handlers = { purchase: applyPurchase, exchange: applyExchange, rescue: applyRescue, animal: buyAnimal, equip: equipStyles };
const revision = (wallet) => (wallet.revision ?? 0) + 1;

export const memberGameScope = async (repository, id) => {
    const membership = `membership:${id}`;
    const before = await repository.read([membership]);
    const room = record(before, membership);
    if (!room) return { before, game: null };
    const field = `room:${room}`;
    for (const pair of await repository.read([field])) before.set(...pair);
    const gameId = record(before, field)?.gameId;
    if (!gameId) return { before, game: null };
    const key = `game:${gameId}`;
    for (const pair of await repository.read([key])) before.set(...pair);
    const game = record(before, key);
    if (!game || game.ended || !game.round.players[id]) return { before, game: null };
    return { before, game: { ...game, settings: { ...game.settings.rules, max: game.settings.rules.max * 8 } } };
};

export const accrueMember = async (repository, snapshot, id, fields, now) => {
    const wallet = record(snapshot, fields.wallet);
    if (!wallet || wallet.lastChipHour >= Math.floor(now / CHIP_ACCRUAL_INTERVAL)) return snapshot;
    const scope = await memberGameScope(repository, id);
    const accrualId = wallet.accrualId ?? id;
    const state = { players: { [accrualId]: wallet }, game: scope.game, chipAccrualPolicy: wallet.accrualPolicy };
    if (!accrueChips(state, now, accrualId)) return snapshot;
    wallet.accrualPolicy = state.chipAccrualPolicy;
    wallet.revision = revision(wallet);
    if (!await repository.write(new Map([...snapshot, ...scope.before]), new Map([[fields.wallet, wallet]]))) return null;
    const updated = new Map(snapshot);
    updated.set(fields.wallet, JSON.stringify(wallet));
    return updated;
};

const dto = (actor, wallet, inventory, game, now) => ({
    id: actor.id, name: actor.data.profile.name, chips: wallet.chips, gold: wallet.gold, revision: wallet.revision ?? 0,
    specialAbilities: inventory.specialAbilities ?? {}, cosmetics: cosmeticsFor(inventory), observedAt: now,
    economy: economyView({ players: { [actor.id]: wallet }, game }, actor.id, now)
});

export const memberReceipt = async (repository, actor, scope, id) => {
    demand(["shop", "game", "achievement"].includes(scope) && isMultiplayerId(id), "INVALID_BODY", "영수증 요청을 확인해 주세요.", 400);
    const prefixes = { shop: "member-receipt", game: "member-game-receipt", achievement: "achievement-receipt" };
    const key = `${prefixes[scope]}:${actor.id}:${id}`;
    const legacy = `legacy-receipt:${actor.id}:${scope === "game" ? "game" : "shop"}:${id}`;
    const rows = await repository.read([key, legacy]);
    const current = record(rows, key);
    if (current) return current;
    const archived = record(rows, legacy);
    const receipt = archived ? JSON.parse(record(await repository.read([archived]), archived) ?? "null") : null;
    demand(receipt && (scope !== "achievement" || ["achievement", "achievementAll"].includes(receipt.kind)),
        "RECEIPT_NOT_FOUND", "개인 영수증을 찾을 수 없습니다.", 404);
    return receipt;
};

export const createMemberShop = ({ repository, clock = Date.now }) => {
    const run = async (actor, kind, body) => {
        const fields = fieldsByKind[kind];
        demand(!kind || isMultiplayerId(body.requestId) && Object.keys(body).every((key) => key === "requestId" || fields.includes(key)),
            "INVALID_BODY", "거래 요청을 확인해 주세요.", 400);
        const { id } = actor;
        const keys = actor.fields;
        const receiptKey = kind ? `member-receipt:${id}:${body.requestId}` : null;
        const legacyKey = kind ? `legacy-receipt:${id}:shop:${body.requestId}` : null;
        for (let attempt = 0; attempt < 12; attempt++) {
            const scope = await memberGameScope(repository, id);
            const before = await repository.read([keys.wallet, keys.inventory, keys.session, keys.achievements, ...(kind ? [receiptKey, legacyKey] : [])]);
            const now = clock();
            demand(before.get(keys.session) === actor.session && record(before, keys.session)?.expiresAt > now,
                "UNAUTHORIZED", "다시 로그인해 주세요.", 401);
            const wallet = record(before, keys.wallet);
            const inventory = record(before, keys.inventory);
            if (!kind) return dto(actor, wallet, inventory, scope.game, now);
            let receipt = record(before, receiptKey);
            const archived = record(before, legacyKey);
            if (!receipt && archived) receipt = JSON.parse(record(await repository.read([archived]), archived) ?? "null");
            if (receipt) {
                demand((receipt.kind ?? "purchase") === kind && fields.every((field) => field === "styles"
                    ? sameStyles(receipt.styles, body.styles) : receipt[field] === body[field]),
                "TRANSACTION_CONFLICT", "이미 다른 거래에 사용한 요청입니다.");
                return { receipt, wallet: dto(actor, wallet, inventory, scope.game, now) };
            }
            inventory.specialAbilities ??= {};
            const game = scope.game;
            const applied = handlers[kind]({ players: { [id]: wallet }, game }, id, { gold: { [id]: wallet.gold }, inventories: { [id]: inventory } }, body);
            wallet.gold = applied.gold ?? wallet.gold;
            wallet.revision = revision(wallet);
            receipt = { kind, ...applied.details, requestId: body.requestId, time: now, activityVersion: SHOP_ACTIVITY_VERSION, metricVersion: 2 };
            const ledger = record(before, keys.achievements);
            const metrics = (ledger.metrics ??= {});
            recordShopReceipt(metrics, receipt);
            recordShopV2(metrics, receipt);
            if (["animal", "purchase"].includes(kind)) add(metrics, "shop.products");
            const updates = new Map([[keys.wallet, wallet], [keys.achievements, ledger], [receiptKey, receipt]]);
            if (applied.inventory) updates.set(keys.inventory, applied.inventory);
            if (await repository.write(new Map([...scope.before, ...before]), updates)) return { receipt, wallet: dto(actor, wallet, inventory, game, now) };
        }
        demand(false, "RETRY", "요청이 많습니다. 잠시 후 다시 시도해 주세요.", 503);
    };
    return { inventory: (actor) => run(actor), trade: (actor, kind, body) => run(actor, kind, body) };
};
