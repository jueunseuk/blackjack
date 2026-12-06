import { ACHIEVEMENT_CATEGORIES, ACHIEVEMENT_SCOPES } from "../../shared/achievements.js";

import { catalog } from "./catalog.js";

export const ACHIEVEMENT_DEFINITIONS = Object.freeze(catalog);

const validId = (id) => typeof id === "string" && /^[A-Z][A-Z0-9_]{0,63}$/.test(id);
const operations = ["GTE", "LTE", "EQ"];
const sources = ["SELF", "GROUP", "SUM", "EACH"];
const domains = ["game", "shop", "wallet"];
const metricDomain = (metric) => metric.startsWith("wallet.") ? "wallet" : metric.startsWith("shop.") ? "shop" : "game";

export const compileAchievements = (definitions) => {
    const ids = new Set();
    return definitions.map((definition) => {
        const { id, name, description, scope, category, version, order = 0, enabled = true, retroactive = true,
            condition, evaluate, reward, icon = "trophy", domains: dependencies } = definition;
        const { metric, operator = "GTE", target, source = scope === "PERSONAL" ? "SELF" : "GROUP" } = condition ?? {};
        const simple = typeof metric === "string" && metric.length > 0 && operations.includes(operator) &&
            sources.includes(source) && (scope === "PERSONAL" ? source === "SELF" : source !== "SELF");
        if (!validId(id) || ids.has(id) || !Object.hasOwn(ACHIEVEMENT_SCOPES, scope) || !Object.hasOwn(ACHIEVEMENT_CATEGORIES, category) ||
            typeof name !== "string" || !name.trim() || typeof description !== "string" || !description.trim() ||
            !Number.isSafeInteger(version) || version < 1 || !Number.isSafeInteger(order) || typeof enabled !== "boolean" ||
            typeof retroactive !== "boolean" || typeof icon !== "string" || !Number.isSafeInteger(target) ||
            (evaluate === undefined ? !simple : typeof evaluate !== "function") ||
            (dependencies !== undefined && (!Array.isArray(dependencies) || !dependencies.length || !dependencies.every((domain) => domains.includes(domain)))) ||
            reward?.type !== "CHIPS" || !Number.isSafeInteger(reward.amount) || reward.amount < 1) {
            throw new TypeError(`잘못된 업적 정의: ${id}`);
        }
        ids.add(id);
        return { id, name, description, scope, category, version, order, enabled, retroactive, icon, evaluate,
            condition: { metric, operator, target, source }, reward: { type: "CHIPS", amount: reward.amount },
            domains: dependencies ?? (evaluate ? domains : [metricDomain(metric)]) };
    }).sort((a, b) => a.order - b.order || a.id.localeCompare(b.id));
};
