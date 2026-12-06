import { ANIMALS, STYLE_SLOTS } from "../../shared/cosmetics.js";

export const initialAnimals = ["RABBIT", "CHICK", "OTTER", "PUPPY", "HAMSTER", "KITTEN"];
export const initialAbilities = ["undo", "redraw", "choice", "reverse", "swap", "copy", "erase", "goldenBlessing", "forcedDraw", "donate"];
export const initialSpecials = ["insurance", "nullify", "surgicalRemoval", "precision", "steal"];
export const initialEvents = ["negativeDay", "goldenCard", "luckyNumber", "limitedChoice", "abilityLock"];
export const stylesOf = (styles = {}) => STYLE_SLOTS.map((slot) => Object.hasOwn(ANIMALS, styles[slot]) ? styles[slot] : null);
export const styleCounts = (slots) => {
    const animals = slots.filter(Boolean);
    const unique = new Set(animals);
    return { "style.filled": animals.length, "style.variety": unique.size,
        "style.same": Math.max(0, ...[...unique].map((id) => animals.filter((item) => id === item).length)) };
};
export const pairStyles = (a, b) => ({
    "style.matches": a.filter((id, i) => id && id === b[i]).length,
    "style.bothFilled": Math.min(a.filter(Boolean).length, b.filter(Boolean).length),
    "style.bothVariety": Math.min(new Set(a.filter(Boolean)).size, new Set(b.filter(Boolean)).size)
});
