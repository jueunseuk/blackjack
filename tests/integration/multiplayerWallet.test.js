import { randomUUID } from "node:crypto";
import { describe, expect, test } from "vitest";

import { fieldsFor } from "../../server/multiplayer/accounts.js";
import { record } from "../../server/repositories/multiplayer.js";
import { DEFAULT_CARD_STYLES } from "../../shared/cosmetics.js";
import { withApi } from "../fixtures/http.js";
import { localMultiplayer, testRedisPort } from "../fixtures/localRedis.js";
import { memoryMultiplayer } from "../fixtures/multiplayer.js";

const env = { BLACKJACK_MODE: "multiplayer", INITIAL_CHIPS: "1000" };
const registration = { login: "wallet_member", nickname: "지갑 회원", password: "isolated fixture password", confirmation: "isolated fixture password" };

describe.each([
    { label: "메모리", create: memoryMultiplayer, enabled: true },
    { label: "격리 Redis", create: localMultiplayer, enabled: !!testRedisPort }
])("$label 개인 경제", ({ create, enabled }) => {
    test.runIf(enabled)("무료 칩, 동물 장착, 구매 재전송과 업적 보상을 계정별 CAS로 검사한다", async () => {
        const repo = create();
        await withApi(async ({ request, advance }) => {
            const signup = await request("auth/register", null, "POST", registration);
            const { cookie, data } = signup;
            const { wallet } = fieldsFor(data.profile.id);
            const before = await repo.read([wallet]);
            await repo.write(before, new Map([[wallet, { ...record(before, wallet), gold: 6 }]]));
            advance(60 * 60 * 1000);
            const snapshots = await Promise.all(Array.from({ length: 6 }, () => request("shop/inventory", cookie)));
            const { chips, economy } = snapshots[0].data;
            expect(chips).toBeGreaterThan(1000);
            expect(chips).toBeLessThanOrEqual(1003);
            expect(economy.accruedChipSlots).toBe(1);
            expect(snapshots.every((result) => result.data.chips === chips && result.data.economy.accruedChipSlots === 1)).toBe(true);
            const purchase = { productId: "goldenGrace", quantity: 1, unitPrice: 2, requestId: randomUUID() };
            const bought = await Promise.all([1, 2].map(() => request("shop/purchase", cookie, "POST", purchase)));
            expect(bought.map(({ status }) => status)).toEqual([200, 200]);
            expect(bought[0].data.receipt).toEqual(bought[1].data.receipt);
            expect(bought[0].data.wallet).toMatchObject({ gold: 4, specialAbilities: { goldenGrace: 1 } });
            const animal = await request("shop/animal", cookie, "POST", { productId: "PUPPY", unitPrice: 1, requestId: randomUUID() });
            expect(animal.data.wallet.cosmetics.ownedAnimals).toContain("PUPPY");
            const equipped = await request("shop/equip", cookie, "POST", { styles: { ...DEFAULT_CARD_STYLES, SPADE: "PUPPY" },
                expectedStyleVersion: 0, requestId: randomUUID() });
            expect(equipped.data.wallet.cosmetics).toMatchObject({ styleVersion: 1, equippedCardStyles: { SPADE: "PUPPY" } });
            const id = "PERSONAL_WALLET_PEAK_CHIPS_1000";
            const payload = { id, requestId: randomUUID() };
            const awards = await Promise.all([1, 2].map(() => request("achievements/claim", cookie, "POST", payload)));
            expect(awards.map(({ status }) => status)).toEqual([200, 200]);
            expect(awards[0].data.receipt).toEqual(awards[1].data.receipt);
            expect((await request("achievements/claim", cookie, "POST", { id, requestId: randomUUID() })).status).toBe(409);
            expect((await request("auth/session", cookie)).data.wallet).toEqual({ chips: chips + 5, gold: 3 });
        }, { env, multiplayerRepository: repo });
    }, 15_000);
});
