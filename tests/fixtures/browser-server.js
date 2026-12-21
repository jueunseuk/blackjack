import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { createServer } from "vite";

import { createHandler } from "../../server/controllers/http.js";
import { NORMAL_ABILITIES, SPECIAL_CHOICE } from "../../shared/abilities.js";
import { browserAchievements } from "./achievements.js";
import { seedLegacyChoice, seedLegacyHands } from "./legacy.js";
import { memoryRepository } from "./memory.js";
import { memoryMultiplayer } from "./multiplayer.js";

const decks = [
    ["8", "10", "8", "10", "5", "3"],
    ["A", "10", "K", "7", "K"],
    ["8", "10", "8", "7", "K", "5"]
];
const wagerDecks = [["K", "10", "8", "7", "5", "-1", "-3", "2", "4"]];
const targetDecks = [["K", "10", "Q", "10", "8", "-1", "-3", "A", "2"]];
const perfectDecks = [["A", "K", "A", "Q", "3"]];
const scenarios = {
    members: { multiplayer: true, abilities: Array(25).fill("forcedDraw"),
        roundDecks: [["8", "8", "8", "8", "8", "8", "8", "8", "7", "7", "7", "7", "7", "7", "7", "7", "2", "3", "4"]] },
    chainSwap: { multiplayer: true, randomAbility: (bound) => bound - 1, memberRules: { 100: 0, 5: 1, 16: 2 },
        roundDecks: [["4", "4", "4", "5", "5", "5", "8", "3", "K"]] },
    goldenDominion: {
        roundDecks: [["9", "8", "K", "8", "2"]],
        gold: { PLAYER_ONE: 6, PLAYER_TWO: 4 },
        inventories: { PLAYER_ONE: { specialAbilities: { goldenGrace: 1 } } }
    },
    chipSink: {
        initialChips: "100", roundDecks: [["9", "8", "K", "8"], ["9", "9", "8", "8"]],
        abilities: ["undo", "redraw", "reverse", "swap", "copy", "reroll", "donate", "goldenBlessing", "erase"]
    },
    turnExpansion: {
        target: 27, rules: [12, 99, 12, 99, 12, 99],
        roundDecks: [["K", "8", "9", "7", "8", "4", "-2", "6", "3", "K", "5"]],
        gold: { PLAYER_ONE: 15 }, abilities: ["reroll", "goldenBlessing", "reverse", "erase", "forcedDraw", "undo"],
        inventories: {
            PLAYER_ONE: { specialAbilities: { shield: 1, reorder: 1, goldenGrace: 1, failSafe: 1 },
                cosmetics: { ownedAnimals: ["PUPPY"], equippedCardStyles: { SPADE: "PUPPY" } } },
            PLAYER_TWO: { specialAbilities: { fusion: 1 },
                cosmetics: { ownedAnimals: ["CHICK"], equippedCardStyles: { SPADE: "CHICK", NEGATIVE: "CHICK" } } }
        }
    },
    liveBoard: {
        roundDecks: [["K", "7", "Q", "8", "7", "5", "-3", "2", "4", ...Array(17).fill("-1")]],
        target: 25, rules: [10, 0, 1], abilities: Array(6).fill("reverse"),
        inventories: { PLAYER_ONE: { specialAbilities: { precision: 1 },
            cosmetics: { ownedAnimals: ["PUPPY"], equippedCardStyles: { SPADE: "PUPPY" } } } }
    },
    wagers: { roundDecks: wagerDecks },
    target: { roundDecks: targetDecks, target: 25 },
    perfect: { roundDecks: perfectDecks, target: 22 },
    legacy: { roundDecks: [["8", "10", "8", "Q", "3", "K", "8", "3"]] },
    strategy: {
        roundDecks: [["K", "8", "7", "6", "5", "3", "-1"], ["7", "A", "7", "7", "2"]],
        rules: [10, 0, 2, 3, 13, 0, 1], abilities: ["undo", "swap", "undo", "goldenBlessing", "copy", "reverse"]
    },
    specialChoice: {
        target: 27, roundDecks: [["K", "7", "9", "8", "4", { rank: "4", suit: "♥" }, { rank: "8", suit: "♣" }, { rank: "-2", suit: "♦" }, "J"]],
        gold: { PLAYER_ONE: 12 }, abilities: ["goldenBlessing", "undo", "reverse", "forcedDraw"],
        inventories: { PLAYER_ONE: { specialAbilities: { [SPECIAL_CHOICE]: 1 },
            cosmetics: { ownedAnimals: ["PUPPY"], equippedCardStyles: { HEART: "PUPPY" } } } }
    },
    swap: { roundDecks: [["K", "7", "Q", "9", "4", "-1"]], abilities: ["undo", "redraw", "reverse", "swap", "swap", "swap"] },
    shop: { gold: { PLAYER_ONE: 26 } },
    animals: { gold: { PLAYER_ONE: 45, PLAYER_TWO: 30 } },
    achievements: { gold: { PLAYER_ONE: 10 }, achievementDefinitions: browserAchievements },
    animalGame: {
        roundDecks: [["8", "8", "7", "8", "2", "5"]], abilities: ["undo", "redraw", "reverse", "swap", "swap", "swap"],
        inventories: {
            PLAYER_ONE: { specialAbilities: {}, cosmetics: { ownedAnimals: ["PUPPY", "KITTEN"], equippedCardStyles: { SPADE: "PUPPY" } } },
            PLAYER_TWO: { specialAbilities: {}, cosmetics: { ownedAnimals: ["CHICK"], equippedCardStyles: { SPADE: "CHICK" } } }
        }
    },
    market: { gold: { PLAYER_ONE: 200 } },
    relief: { initialChips: "100" },
    targeted: { roundDecks: [["K", "8", "Q", "9", "4"], ["5", "7", "6", "7", "3"]],
        inventories: { PLAYER_ONE: { specialAbilities: { surgicalRemoval: 1, steal: 1 } } } },
    premium: { roundDecks: [["K", "8", "Q", "9", "4"], ["K", "7", "Q", "8"]], abilities: ["goldenBlessing", "goldenBlessing", "goldenBlessing", "erase", "erase", "erase"],
        inventories: { PLAYER_ONE: { specialAbilities: { precision: 1 } }, PLAYER_TWO: { specialAbilities: { nullify: 1, insurance: 1 } } } }
};

let offset;
let repository;
const createFixture = ({ roundDecks = decks, target = 21, rules = [], abilities = [], gold = {}, inventories = {}, initialChips = "1000",
    startTime = Date.parse("2026-01-01T09:30:00+09:00"), achievementDefinitions, multiplayer = false, memberRules, randomAbility } = {}) => {
    offset = startTime - Date.now();
    repository = memoryRepository(gold, inventories);
    let roll = 0;
    let starter = 0;
    let inventory = 0;
    return createHandler({
        env: { BLACKJACK_MODE: multiplayer ? "multiplayer" : "legacy", ROOM_PASSWORD: "browser-fixture",
            SESSION_SECRET: "browser-fixture-only-signing-key-01", INITIAL_CHIPS: initialChips },
        multiplayerRepository: multiplayer ? memoryMultiplayer(() => Date.now() + offset) : undefined,
        repository,
        achievementDefinitions,
        clock: () => Date.now() + offset,
        randomStarter: () => starter++ % 2,
        randomRound: (bound) => rules[roll++] ?? (bound === 21 ? target - 15 : bound - 1),
        randomMemberRound: memberRules && ((bound) => memberRules[bound] ?? bound - 1),
        randomAbility: randomAbility ?? (() => Object.keys(NORMAL_ABILITIES).indexOf(abilities[inventory++] ?? "goldenBlessing")),
        randomEffect: () => 0,
        randomChipAmount: () => 3,
        deckFactory: (_settings, round) => (roundDecks[round - 1] ?? roundDecks.at(-1))
            .map((input, index) => ({ id: `browser-${index}`, ...(typeof input === "string" ? { rank: input, suit: "♠" } : input) })).reverse()
    });
};
let handler = createFixture();
const server = await createServer({
    configFile: false,
    resolve: { alias: { "@": fileURLToPath(new URL("../../src", import.meta.url)) } },
    plugins: [react(), {
        name: "blackjack-test-api",
        configureServer(vite) {
            vite.middlewares.use(async (req, res, next) => {
                const url = new URL(req.url, "http://127.0.0.1");
                if (req.method === "POST" && url.pathname === "/__browser/reset") {
                    const scenario = url.searchParams.get("scenario");
                    handler = createFixture(Object.hasOwn(scenarios, scenario) ? scenarios[scenario] : undefined);
                    res.statusCode = 204;
                    return res.end();
                }
                if (req.method === "POST" && url.pathname === "/__browser/advance") {
                    offset += Number(url.searchParams.get("ms"));
                    res.statusCode = 204;
                    return res.end();
                }
                if (req.method === "POST" && url.pathname === "/__browser/achievement-history") {
                    const before = await repository.read();
                    const state = JSON.parse(before);
                    delete state.achievements;
                    const entries = Array.from({ length: 42 }, (_, index) => ({
                        index, generation: 0, record: { playerId: index % 2 ? "PLAYER_TWO" : "PLAYER_ONE",
                            gameId: "archive", roundId: `past-${Math.floor(index / 2)}`, rulesVersion: 7,
                            hands: [{ result: "PUSH", score: 19 }], initialBet: 10, totalBet: 10 }
                    }));
                    state.historyCount = entries.length;
                    state.revision++;
                    res.statusCode = await repository.commit(before, JSON.stringify(state), entries) ? 204 : 409;
                    return res.end();
                }
                if (req.method === "POST" && url.pathname === "/__browser/legacy-hands") {
                    const before = await repository.read();
                    const state = JSON.parse(before);
                    state.schema = 5;
                    seedLegacyHands(state, "PLAYER_ONE", { split: true, doubled: true, now: Date.now() + offset });
                    res.statusCode = await repository.commit(before, JSON.stringify(state), []) ? 204 : 409;
                    return res.end();
                }
                if (req.method === "POST" && url.pathname === "/__browser/legacy-choice") {
                    const before = await repository.read();
                    const state = JSON.parse(before);
                    seedLegacyChoice(state, ["PLAYER_ONE"]);
                    state.revision++;
                    res.statusCode = await repository.commit(before, JSON.stringify(state), []) ? 204 : 409;
                    return res.end();
                }
                return url.pathname.startsWith("/api/") ? handler(req, res) : next();
            });
        }
    }],
    server: { host: "127.0.0.1", port: Number(process.env.BLACKJACK_BROWSER_PORT ?? 4175), strictPort: true }
});
await server.listen();
