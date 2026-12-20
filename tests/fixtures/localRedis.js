import { randomUUID } from "node:crypto";
import { createConnection } from "node:net";

import { redisMultiplayer } from "../../server/repositories/multiplayer.js";

const encode = (command) => Buffer.concat([Buffer.from(`*${command.length}\r\n`), ...command.flatMap((argument) => {
    const value = Buffer.from(String(argument));
    return [Buffer.from(`$${value.length}\r\n`), value, Buffer.from("\r\n")];
})]);

const valueAt = (bytes, start) => {
    const newline = bytes.indexOf("\r\n", start);
    if (newline < 0) return null;
    const kind = String.fromCharCode(bytes[start]);
    const text = bytes.toString("utf8", start + 1, newline);
    const end = newline + 2;
    if (kind === "+") return { value: text, end };
    if (kind === "-") return { error: text, end };
    const size = Number(text);
    if (kind === ":") return { value: size, end };
    if (size === -1) return { value: null, end };
    if (kind === "$") {
        if (end + size + 2 > bytes.length) return null;
        return { value: bytes.toString("utf8", end, end + size), end: end + size + 2 };
    }
    if (kind !== "*") throw new Error("REDIS_RESPONSE_TYPE");
    const list = [];
    let offset = end;
    for (let index = 0; index < size; index++) {
        const item = valueAt(bytes, offset);
        if (!item || item.error) return item;
        list.push(item.value);
        offset = item.end;
    }
    return { value: list, end: offset };
};

export const localRedisClient = (port) => ({
    eval: (script, keys, args) => new Promise((resolve, reject) => {
        const connection = createConnection({ host: "127.0.0.1", port });
        let received = Buffer.alloc(0);
        connection.setTimeout(4000, () => connection.destroy(new Error("LOCAL_REDIS_TIMEOUT")));
        connection.on("error", reject);
        connection.on("end", () => reject(new Error("LOCAL_REDIS_EOF")));
        connection.on("connect", () => connection.write(encode(["EVAL", script, keys.length, ...keys, ...args])));
        connection.on("data", (chunk) => {
            try {
                received = Buffer.concat([received, chunk]);
                const reply = valueAt(received, 0);
                if (!reply) return;
                connection.end();
                if (reply.error) reject(new Error(reply.error));
                else resolve(reply.value);
            } catch (error) {
                connection.destroy(error);
            }
        });
    })
});

export const testRedisPort = Number(process.env.BLACKJACK_TEST_REDIS_PORT ?? 0);
export const localMultiplayer = () => {
    if (!Number.isInteger(testRedisPort) || testRedisPort < 1024 || testRedisPort > 65535) throw new Error("INVALID_TEST_REDIS_PORT");
    return redisMultiplayer({ REDIS_KEY_PREFIX: `blackjack:isolated:${randomUUID()}` }, localRedisClient(testRedisPort));
};
