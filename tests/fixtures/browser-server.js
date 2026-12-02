import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { createServer } from "vite";

import { createHandler } from "../../server/controllers/http.js";
import { memoryRepository } from "./memory.js";

const handler = createHandler({
    env: { ROOM_PASSWORD: "browser-fixture", SESSION_SECRET: "browser-fixture-only-signing-key-01" },
    repository: memoryRepository(),
    deckFactory: () => ["8", "10", "10", "8", "8", "7", "K", "5"].map((rank, index) => ({ id: index, rank, suit: "♠" })).reverse()
});
const server = await createServer({
    configFile: false,
    resolve: { alias: { "@": fileURLToPath(new URL("../../src", import.meta.url)) } },
    plugins: [react(), {
        name: "blackjack-test-api",
        configureServer(vite) {
            vite.middlewares.use((req, res, next) => req.url.startsWith("/api/") ? handler(req, res) : next());
        }
    }],
    server: { host: "127.0.0.1", port: 4175, strictPort: true }
});
await server.listen();
