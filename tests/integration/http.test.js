import { createServer } from "node:http";
import { expect, it } from "vitest";

import { createHandler } from "../../server/controllers/http.js";
import { memoryRepository } from "../fixtures/memory.js";

it("입장 암호, Origin, 쿠키, 인증된 세션 및 저장소 장애", async () => {
    const repository = memoryRepository();
    const env = { ROOM_PASSWORD: "test-room", SESSION_SECRET: "test-key".repeat(5) };
    const server = createServer(createHandler({ env, repository }));
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    const origin = `http://127.0.0.1:${server.address().port}`;
    const login = (password, source = origin) => fetch(origin + "/api/auth/join", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Blackjack-Request": "1", Origin: source },
        body: JSON.stringify({ playerId: "PLAYER_ONE", password })
    });
    try {
        expect((await fetch(origin + "/api/statistics")).status).toBe(401);
        expect((await login("test-room", "http://different.invalid")).status).toBe(403);
        expect((await (await login("bad")).json()).error.code).toBe("BAD_PASSWORD");
        const joined = await login("test-room");
        expect(joined.status).toBe(200);
        const cookie = joined.headers.get("set-cookie");
        expect(cookie).toContain("HttpOnly");
        expect(cookie).toContain("SameSite=Strict");
        const headers = { Cookie: cookie.split(";")[0] };
        expect((await fetch(origin + "/api/auth/session", { headers })).status).toBe(200);
        expect((await login("test-room")).status).toBe(409);
        for (let index = 0; index < 7; index++) await login("bad");
        expect((await login("bad")).status).toBe(429);
        repository.read = async () => { throw new Error("private detail"); };
        const failed = await fetch(origin + "/api/auth/session", { headers });
        expect(failed.status).toBe(503);
        expect(await failed.text()).not.toContain("private detail");
    } finally {
        await new Promise((resolve) => server.close(resolve));
    }
});
