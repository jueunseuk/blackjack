import { randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { expect } from "vitest";

import { createHandler } from "../../server/controllers/http.js";
import { memoryRepository } from "./memory.js";

export const withApi = async (exercise, { repository = memoryRepository(), startTime = 1000, ...overrides } = {}) => {
    let now = startTime;
    const env = { BLACKJACK_MODE: "legacy", ROOM_PASSWORD: "test-room", SESSION_SECRET: "test-key".repeat(5), INITIAL_CHIPS: "1200" };
    const deckFactory = () => ["5", "8", "-2", "K", "-3", "7"].map((rank) => ({ id: `raw-${rank}`, rank, suit: "♠" })).reverse();
    const server = createServer(createHandler({ env, repository, clock: () => now, deckFactory, randomStarter: () => 0,
        randomRound: (max) => max === 21 ? 6 : max - 1, randomChipAmount: () => 3, ...overrides }));
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    const origin = `http://127.0.0.1:${server.address().port}`;
    const request = async (path, cookie, method = "GET", body, source = origin) => {
        const headers = { Origin: source, "Content-Type": "application/json", "X-Blackjack-Request": "1" };
        if (cookie) headers.Cookie = cookie;
        const response = await fetch(`${origin}/api/${path}`, { method, headers, body: JSON.stringify(body) });
        const setCookie = response.headers.get("set-cookie");
        return { status: response.status, cookie: setCookie?.split(";")[0], setCookie, ...(await response.json()) };
    };
    const join = (playerId) => request("auth/join", null, "POST", { playerId, password: env.ROOM_PASSWORD });
    const commandBody = (snapshot, values = {}) => ({ requestId: randomUUID(), expectedVersion: snapshot.version, roundId: snapshot.game?.round.id ?? snapshot.roundId ?? null, ...values });
    const command = (path, cookie, snapshot, values, method = "POST") => request(path, cookie, method, commandBody(snapshot, values));
    const start = async () => {
        const a = await join("PLAYER_ONE");
        const b = await join("PLAYER_TWO");
        const ready = await command("room/ready", a.cookie, b.data, { ready: true });
        const both = await command("room/ready", b.cookie, ready.data, { ready: true });
        const started = await command("room/start", a.cookie, both.data);
        return { a, b, started };
    };
    const seed = async (change) => {
        const before = await repository.read();
        const state = JSON.parse(before);
        change(state, now);
        expect(await repository.commit(before, JSON.stringify(state), [])).toBe(true);
    };
    try {
        await exercise({ repository, request, join, start, command, commandBody, seed, advance: (ms) => { now += ms; } });
    } finally {
        await new Promise((resolve) => server.close(resolve));
    }
};
