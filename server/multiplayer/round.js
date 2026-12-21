import { randomBytes, randomInt, randomUUID } from "node:crypto";

import { ACTION_SECONDS, MULTIPLAYER_RULES_VERSION } from "../../shared/multiplayer.js";
import { drawAbilities, hasOwnedSpecial } from "../game/abilities.js";
import { recordEvent } from "../game/events.js";
import { chooseRoundRules } from "../game/roundRules.js";
import { cosmeticsFor } from "../services/cosmetics.js";

const orderFor = (ids, random) => {
    const order = [...ids];
    for (let index = order.length - 1; index > 0; index--) {
        const other = random(index + 1);
        [order[index], order[other]] = [order[other], order[index]];
    }
    return order;
};

export const createRound = (game, ids, inventories, now, random = randomInt) => {
    const settings = game.settings.rules;
    const rulesVersion = game.rulesVersion ?? game.round.rulesVersion;
    const order = orderFor(ids, random);
    const rules = chooseRoundRules(settings, game.inventories, random, game.settings.specialAbilities && hasOwnedSpecial(inventories), rulesVersion);
    if (game.settings.fixedTarget != null) rules.targetScore = game.settings.fixedTarget;
    const round = {
        id: randomUUID(), number: game.completedRounds + 1, rulesVersion,
        phase: "BETTING", order, starterId: order[0], turn: null, offer: null, offerVersion: 0,
        initialBet: null, players: Object.fromEntries(ids.map((id) => [id, { bet: 0, folded: false, stood: false }])),
        ...rules, passStreak: 0, choice: null, safeEffects: [], discard: [], abilityUsed: {}, specialUsed: {},
        goldenBlessing: false, goldenDominion: false, createdAt: now, deadline: now + ACTION_SECONDS * 1000,
        cardStyles: Object.fromEntries(ids.map((id) => [id, cosmeticsFor(inventories[id]).equippedCardStyles])),
        events: [], aliasSeed: randomBytes(32).toString("hex")
    };
    recordEvent(round, "ROUND_STARTED", now);
    return round;
};

export const createMultiplayerGame = (room, inventories, now, random = randomInt, randomAbility = random) => {
    const ids = Object.keys(room.members);
    const game = {
        id: randomUUID(), roomId: room.id, participants: Object.fromEntries(ids.map((id) => [id, { name: room.members[id].name, joinedAt: now }])),
        settings: room.settings, startedAt: now, completedRounds: 0, version: 0, rulesVersion: MULTIPLAYER_RULES_VERSION,
        inventories: Object.fromEntries(ids.map((id) => [id, drawAbilities(room.settings.rules.abilities ? room.settings.rules.abilityCount : 0,
            randomAbility, { rulesVersion: MULTIPLAYER_RULES_VERSION, playerCount: ids.length })]))
    };
    game.round = createRound(game, ids, inventories, now, random);
    return game;
};
