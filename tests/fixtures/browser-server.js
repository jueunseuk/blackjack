import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { createServer } from "vite";

import { createHandler } from "../../server/controllers/http.js";
import { memoryRepository } from "./memory.js";

const decks = [
    ["8", "10", "8", "10", "6", "3", "5", "K"],
    ["A", "10", "K", "7", "K"],
    ["8", "10", "8", "7", "K", "5"]
];

let offset;
const createFixture = () => {
    offset = 0;
    return createHandler({
        env: { ROOM_PASSWORD: "browser-fixture", SESSION_SECRET: "browser-fixture-only-signing-key-01" },
        repository: memoryRepository(),
        clock: () => Date.now() + offset,
        randomStarter: () => 0,
        deckFactory: (_decks, round) => (decks[round - 1] ?? decks.at(-1)).map((rank, index) => ({ id: `browser-${index}`, rank, suit: "♠" })).reverse()
    });
};
let handler = createFixture();
const server = await createServer({
    configFile: false,
    resolve: { alias: { "@": fileURLToPath(new URL("../../src", import.meta.url)) } },
    plugins: [react(), {
        name: "blackjack-test-api",
        configureServer(vite) {
            vite.middlewares.use((req, res, next) => {
                const url = new URL(req.url, "http://127.0.0.1");
                if (req.method === "POST" && url.pathname === "/__browser/reset") {
                    handler = createFixture();
                    res.statusCode = 204;
                    return res.end();
                }
                if (req.method === "POST" && url.pathname === "/__browser/advance") {
                    offset += Number(url.searchParams.get("ms"));
                    res.statusCode = 204;
                    return res.end();
                }
                return url.pathname.startsWith("/api/") ? handler(req, res) : next();
            });
        }
    }],
    server: { host: "127.0.0.1", port: 4175, strictPort: true }
});
await server.listen();
