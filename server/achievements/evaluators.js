import { LEGACY_CHOICE, SPECIAL_CHOICE } from "../../shared/abilities.js";
import { STYLE_SLOTS } from "../../shared/cosmetics.js";
import { IDS } from "../game/betting.js";
import { initialAbilities, initialAnimals, initialEvents, initialSpecials, pairStyles, styleCounts } from "./collectionMetrics.js";

const observed = (m, prefix, ids) => ids.filter((id) => m[`${prefix}.${id}`] > 0).length;
const owned = (m) => Object.keys(m).filter((key) => key.startsWith("wallet.animalOwned.") && m[key] > 0);
const slots = (m) => STYLE_SLOTS.map((slot) => {
    const prefix = `wallet.equipped.${slot}.`;
    const animal = Object.keys(m).find((key) => key.startsWith(prefix) && m[key] && !key.endsWith(".DEFAULT"));
    return animal?.slice(prefix.length) ?? null;
});
const individual = {
    "score.targetTypes": (m) => observed(m, "score.exact", Array.from({ length: 21 }, (_, i) => 15 + i)),
    "ability.variety": (m) => Object.keys(m).filter((key) => key.startsWith("settled.ability.") && m[key] > 0).length,
    "ability.initial": (m) => observed(m, "settled.ability", initialAbilities),
    "special.choiceCombined": (m) => (m[`settled.ability.${LEGACY_CHOICE}`] ?? 0) + (m[`settled.special.${SPECIAL_CHOICE}`] ?? 0),
    "special.initial": (m) => observed(m, "settled.special", initialSpecials),
    "event.initial": (m) => observed(m, "event.rounds", initialEvents),
    "wallet.initialAnimals": (m) => observed(m, "wallet.animalOwned", initialAnimals),
    "wallet.initialSpecials": (m) => observed(m, "wallet.specialOwned", initialSpecials)
};

export const customEvaluator = (key, source, target) => {
    const style = key.startsWith("style.");
    if (!style && !individual[key] && key !== "wallet.commonAnimals") return undefined;
    return ({ players, playerId, group }) => {
        const read = (m) => {
            if (!style) return individual[key](m);
            return m[key] >= target ? m[key] : styleCounts(slots(m))[key];
        };
        let value;
        let contributions;
        if (source === "SELF") value = read(players[playerId]);
        else if (source === "EACH") {
            contributions = Object.fromEntries(IDS.map((id) => [id, read(players[id])]));
            value = Math.min(...Object.values(contributions));
        } else if (key === "wallet.commonAnimals") {
            const [a, b] = IDS.map((id) => owned(players[id]));
            value = a.filter((id) => b.includes(id)).length;
        } else if (style) {
            const current = IDS.map((id) => slots(players[id]));
            value = group[key] >= target ? group[key] : pairStyles(...current)[key];
            if (["style.bothFilled", "style.bothVariety"].includes(key) && group[key] < target) {
                contributions = Object.fromEntries(IDS.map((id, i) => [id, styleCounts(current[i])[key === "style.bothFilled" ? "style.filled" : "style.variety"]]));
            }
        } else value = read(group);
        return { value: Math.min(target, value), achieved: value >= target, contributions };
    };
};
