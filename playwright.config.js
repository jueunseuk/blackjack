import { defineConfig } from "@playwright/test";

export default defineConfig({
    testDir: "./tests/e2e",
    workers: 1,
    use: { baseURL: "http://127.0.0.1:4175", browserName: "chromium" },
    webServer: { command: `"${process.execPath}" tests/fixtures/browser-server.js`, url: "http://127.0.0.1:4175", reuseExistingServer: false }
});
