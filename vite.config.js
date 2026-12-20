import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv } from "vite";

export default defineConfig(({ mode }) => ({
    resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
    plugins: [react(), {
        name: "blackjack-api",
        async configureServer(server) {
            const { createHandler } = await import("./server/controllers/http.js");
            const handler = createHandler({ env: { ...loadEnv(mode, process.cwd(), ""), ...process.env } });
            server.middlewares.use((req, res, next) => req.url.startsWith("/api/") ? handler(req, res) : next());
        }
    }],
    server: {
        host: "127.0.0.1",
        port: 5180,
        strictPort: true
    },
    test: { exclude: ["tests/e2e/**", "**/node_modules/**", "**/dist/**"] }
}));
