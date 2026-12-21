import { randomInt, randomUUID } from "node:crypto";

import { ABILITY_CATALOG, ABILITY_LABELS, ABILITY_REWORK_VERSION, abilityDefinition, CHAIN_SWAP, LEGACY_CHOICE, NORMAL_ABILITIES, NORMAL_ABILITY,
    SPECIAL_ABILITIES, SPECIAL_ABILITY, SPECIAL_CHOICE, SPECIAL_CHOICE_RULES_VERSION, TURN_RULES_VERSION } from "../../shared/abilities.js";
import { ABILITY_REROLL_COST, CHIP_SINK_RULES_VERSION } from "../../shared/economy.js";
import { FIRST_MULTIPLAYER_RULES_VERSION } from "../../shared/multiplayer.js";
import { appendCard, legacyNormalEffects, normalEffects } from "./abilityEffects.js";
import { IDS, opponentOf } from "./betting.js";
import { publicCard, recordEvent } from "./events.js";
import { usesLegacyHands } from "./legacyHands.js";
import { handNatural, hasCardRoom, roundTarget, RULES_VERSION, scoreHand } from "./roundRules.js";
import { specialAvailableFor, specialEffects } from "./specialEffects.js";

const effects = { ...normalEffects, ...specialEffects };
const legacyEffects = { ...legacyNormalEffects, ...specialEffects };
const effectFor = (round, type) => (round.rulesVersion >= ABILITY_REWORK_VERSION ? effects : legacyEffects)[type];
const opponentAbilities = new Set(["swap", "erase", "forcedDraw", "donate", "nullify", "steal"]);
const targetCount = (type) => ABILITY_CATALOG[type]?.opponentCount ?? Number(opponentAbilities.has(type));
const isMultiplayer = (round) => round.rulesVersion >= FIRST_MULTIPLAYER_RULES_VERSION;
const opponentsFor = (round, id) => isMultiplayer(round) ? round.order.filter((player) => player !== id && !round.players[player].folded) : [opponentOf(id)];
export const eligibleAbilityPool = ({ rulesVersion = RULES_VERSION, playerCount = IDS.length } = {}) =>
    Object.values(NORMAL_ABILITIES).filter(({ enabled, minRules = 0, minPlayers = 0 }) => enabled &&
        rulesVersion >= minRules && playerCount >= minPlayers).map(({ id }) => id);

export const drawAbilities = (count, random = randomInt, context) => {
    const pool = eligibleAbilityPool(context);
    return Array.from({ length: count }, () => ({ id: randomUUID(), type: pool[random(pool.length)] }));
};
export const dealAbilities = ({ abilities, abilityCount }, random) => Object.fromEntries(IDS.map((id) => [
    id, drawAbilities(abilities ? abilityCount : 0, random)
]));

export const abilityRerollFor = ({ round, settings: config, inventories, abilityRerolls }, id, chips, paused) => {
    const settings = config.rules ?? config;
    if (round.rulesVersion < CHIP_SINK_RULES_VERSION || !settings.abilities) return null;
    if (abilityRerolls?.[id]) return { remaining: 0, reason: "이번 게임에서 재추첨을 이용했습니다. 다음 게임에서 다시 이용할 수 있습니다." };
    const eligible = round.number === 1 && round.phase === "BETTING" && round.initialBet === null && !round.choice;
    const granted = inventories?.[id]?.length === settings.abilityCount && settings.abilityCount > 0;
    const reason = !eligible ? "첫 라운드 베팅이 확정되기 전에만 재추첨할 수 있습니다."
        : !granted ? "랜덤 능력 지급이 완료된 뒤 이용할 수 있습니다."
        : paused ? "두 플레이어가 다시 연결되면 이용할 수 있습니다."
        : chips < ABILITY_REROLL_COST ? `랜덤 능력을 재추첨하려면 ${ABILITY_REROLL_COST}칩이 필요합니다.` : null;
    return { remaining: 1, reason };
};

const activeHand = (round, id) => round.turn?.id === id ? round.hands[id][round.turn.index ?? 0] : null;
const contextFor = (game, id, targetPlayerIds) => {
    const { round } = game;
    const opponents = targetPlayerIds ?? opponentsFor(round, id).slice(0, 1);
    return { round, target: roundTarget(game), own: { id, index: round.turn.index ?? 0, hand: activeHand(round, id) },
        opponents: opponents.flatMap((opponent) => (round.hands[opponent] ?? []).map((hand, index) => ({ id: opponent, index, hand }))) };
};

const restriction = ({ round, settings }, id, paused, category = NORMAL_ABILITY) => {
    if (category === NORMAL_ABILITY && !(settings.rules ?? settings).abilities) return "이 게임에서는 랜덤 능력을 사용하지 않습니다.";
    if (category === SPECIAL_ABILITY && settings.specialAbilities === false) return "이 게임에서는 스페셜 능력을 사용하지 않습니다.";
    if (category === SPECIAL_ABILITY && usesLegacyHands(round)) return "이전 규칙으로 시작한 게임입니다. 새 게임에서 스페셜 능력을 사용할 수 있습니다.";
    if (paused) return "두 플레이어가 다시 연결되면 사용할 수 있습니다.";
    if (round.event?.type === "abilityLock") return "능력 봉쇄가 적용된 라운드입니다.";
    if (round.choice) return "선택 능력의 카드 선택을 먼저 완료해 주세요.";
    const used = category === SPECIAL_ABILITY ? round.specialUsed?.[id] : round.abilityUsed?.[id];
    const name = ABILITY_LABELS[category];
    if (used) return `이번 라운드의 ${name}을 이미 사용했습니다. 다음 라운드에 다시 사용할 수 있습니다.`;
    if (round.phase !== "PLAYER_TURN") return "카드 배분이 끝난 뒤 자신의 카드 조작 차례에 사용할 수 있습니다.";
    const hand = activeHand(round, id);
    if (!hand || hand.done) return "자신의 카드 조작 차례에 사용할 수 있습니다.";
    return null;
};

const eligibility = (context, type) => effectFor(context.round, type)?.availability?.(context) ?? {};

const unavailableInRound = (type, category, round) => category === SPECIAL_ABILITY ? !specialAvailableFor(type, round)
    : type === LEGACY_CHOICE ? round.rulesVersion >= SPECIAL_CHOICE_RULES_VERSION
        : Boolean(ABILITY_CATALOG[type]?.minRules && round.rulesVersion < ABILITY_CATALOG[type].minRules);

export const hasOwnedSpecial = (inventories, round = { rulesVersion: RULES_VERSION }) => Object.values(inventories).some(({ specialAbilities = {} } = {}) =>
    Object.values(SPECIAL_ABILITIES).some(({ id, enabled }) => enabled && specialAvailableFor(id, round) && specialAbilities[id] > 0));

const choiceView = (game, id) => {
    const { round } = game;
    const choice = round.choice;
    if (!choice) return null;
    const { playerId, ability } = choice;
    const view = { playerId, ...(ability && { ability }) };
    if (playerId !== id) return view;
    const hand = activeHand(round, id);
    view.options = choice.options.map((card) => ({
        ...publicCard(card, true, round.event),
        ...(ability === SPECIAL_CHOICE && { previewScore: scoreHand({ ...hand, cards: [...hand.cards, card] }, roundTarget(game), round.event).total })
    }));
    return view;
};

export const abilityView = (game, id, paused, inventory = { specialAbilities: {} }) => {
    const { round, inventories = {} } = game;
    const viewItems = (items, category) => {
        const reason = restriction(game, id, paused, category);
        return items.map((item) => {
            const unavailable = reason ?? (unavailableInRound(item.type, category, round)
                ? "현재 게임의 규칙에서는 이 능력을 사용할 수 없습니다." : null);
            if (unavailable) return { ...item, reason: unavailable };
            const needed = targetCount(item.type);
            if (isMultiplayer(round) && needed) {
                const opponents = opponentsFor(round, id);
                if (needed > 1 && opponents.length < needed) return { ...item, reason: "기권하지 않은 상대 두 명이 필요합니다." };
                const targets = opponents.map((targetId) => ({ id: targetId, ...eligibility(contextFor(game, id, [targetId]), item.type) }));
                if (targets.filter((target) => !target.reason).length < needed) return { ...item,
                    reason: targets.find((target) => target.reason)?.reason ?? "대상으로 선택할 수 있는 상대가 없습니다." };
                return { ...item, targets };
            }
            return { ...item, ...eligibility(contextFor(game, id), item.type) };
        });
    };
    const specialItems = Object.values(SPECIAL_ABILITIES).flatMap(({ id: type, enabled }) => {
        const count = inventory?.specialAbilities?.[type] ?? 0;
        return enabled && count > 0 ? [{ id: type, type, count }] : [];
    });
    return {
        items: viewItems(inventories[id] ?? [], NORMAL_ABILITY),
        remaining: Object.fromEntries((isMultiplayer(round) ? round.order : IDS).map((player) => [player, inventories[player]?.length ?? 0])),
        used: round.abilityUsed ?? {},
        special: { items: viewItems(specialItems, SPECIAL_ABILITY), used: round.specialUsed ?? {} },
        goldenBlessing: !!round.goldenBlessing,
        ...(round.safeEffects?.length && { pending: round.safeEffects }),
        choice: choiceView(game, id)
    };
};

const handChange = (game, { id, index, hand }) => {
    const { round } = game;
    const targetScore = roundTarget(game);
    const total = scoreHand(hand, targetScore, round.event).total;
    hand.bust = hand.done && total > targetScore;
    return { playerId: id, handIndex: index, cards: [...hand.cards], score: total, bust: hand.bust, natural: handNatural(hand, targetScore, round.event),
        ...(hand.precision && { precision: hand.precision }) };
};

export const useAbility = (game, id, body, now, { inventory, random = randomInt, prepare = (build) => build() } = {}) => {
    const { abilityId, specialId, cardId, cardIds, otherCardId, adjustment } = body;
    const special = specialId !== undefined;
    const item = special ? null : game.inventories?.[id]?.find((ability) => ability.id === abilityId);
    const type = special ? specialId : item?.type;
    const ability = Object.hasOwn(ABILITY_CATALOG, type) ? abilityDefinition(type, game.round.rulesVersion) : null;
    const counts = inventory?.specialAbilities;
    if (special && (abilityId !== undefined || ability?.category !== SPECIAL_ABILITY || !(counts?.[type] > 0))) return "보관함에 있는 스페셜 능력을 선택해 주세요.";
    if (!special && (!item || ability?.category !== NORMAL_ABILITY)) return "보유 중인 랜덤 능력을 선택해 주세요.";
    if (!ability.enabled) return "현재 사용할 수 없는 능력입니다.";
    if (unavailableInRound(type, ability.category, game.round)) return "현재 게임의 규칙에서는 이 능력을 사용할 수 없습니다.";
    const blocked = restriction(game, id, false, ability.category);
    if (blocked) return blocked;

    let targetId;
    const needed = targetCount(type);
    let chosenOpponents;
    if (needed <= 1 && body.targetPlayerIds !== undefined) return "선택한 능력의 대상 입력을 다시 확인해 주세요.";
    if (isMultiplayer(game.round)) {
        const candidates = opponentsFor(game.round, id);
        if (needed > 1) {
            const { targetPlayerIds } = body;
            if (body.targetId !== undefined || !Array.isArray(targetPlayerIds) || targetPlayerIds.length !== needed ||
                new Set(targetPlayerIds).size !== needed || !targetPlayerIds.every((candidate) => candidates.includes(candidate))) {
                return "이번 라운드에서 활동 중인 서로 다른 상대 두 명을 순서대로 선택해 주세요.";
            }
            chosenOpponents = targetPlayerIds;
        } else if (needed === 1) {
            targetId = body.targetId ?? (candidates.length === 1 ? candidates[0] : undefined);
            if (!candidates.includes(targetId)) return "이번 라운드에서 활동 중인 상대 한 명을 선택해 주세요.";
            chosenOpponents = [targetId];
        } else if (body.targetId !== undefined) return "이 능력에는 상대를 지정할 수 없습니다.";
    }
    const context = contextFor(game, id, chosenOpponents);
    const availability = eligibility(context, type);
    if (availability.reason) return availability.reason;
    const pair = ability.selection === "pair";
    if (pair && (!Array.isArray(cardIds) || cardIds.length !== 2 || new Set(cardIds).size !== 2 ||
        !cardIds.every((candidate) => availability.cardIds.includes(candidate)))) return "서로 다른 내 공개 카드 두 장을 선택해 주세요.";
    if ((!pair && availability.cardIds && !availability.cardIds.includes(cardId)) ||
        (availability.otherCardIds && !availability.otherCardIds.includes(otherCardId))) return "현재 화면에서 사용할 수 있는 공개 카드를 다시 선택해 주세요.";
    if (ability.selection === "random" && (cardId !== undefined || otherCardId !== undefined)) return "이 능력의 대상은 서버가 무작위로 선택합니다.";
    if ((!pair && cardIds !== undefined) || (ability.selection !== "number" && adjustment !== undefined) || (special && ((cardId !== undefined && ability.selection !== "own") ||
        (otherCardId !== undefined && ability.selection !== "opponent")))) return "선택한 능력의 입력값을 다시 확인해 주세요.";
    const effect = effectFor(game.round, type);
    if (!effect) return "이 능력은 새 규칙의 게임에서 사용할 수 있습니다.";
    const invalid = effect.validate?.(body);
    if (invalid) return invalid;

    const { affected = [], sourceId, removedCard, targetIds, selectedIds, pending, blockedCard, fusionSources, replacedIds, removedCount,
        error, moves, blockedPlayerId } = effect.apply(context, body, { random, prepare });
    if (error) return error;
    const { round, own } = context;
    if (special) {
        counts[type]--;
        (round.specialUsed ??= {})[id] = type;
    } else {
        game.inventories[id] = game.inventories[id].filter((entry) => entry !== item);
        round.abilityUsed[id] = type;
    }
    const reopened = round.rulesVersion >= TURN_RULES_VERSION ? affected.filter((target) => target.id !== id && target.hand.done) : [];
    for (const target of reopened) {
        target.hand.done = false;
        if (isMultiplayer(round)) round.players[target.id].stood = false;
    }
    if (round.rulesVersion >= TURN_RULES_VERSION && !blockedCard && !round.choice) round.passStreak = 0;
    const chainSwap = type === CHAIN_SWAP ? { playerId: id, targetPlayerIds: chosenOpponents, moves: moves ?? [], blockedPlayerId } : null;
    if (chainSwap) (round.chainSwaps ??= []).push(chainSwap);
    recordEvent(round, "ABILITY_USED", now, { playerId: id, ability: type, handIndex: own.index,
        changes: affected.map((target) => handChange(game, target)), sourceId, removedCard, targetIds, selectedIds, pending, blockedCard, fusionSources, replacedIds, removedCount,
        ...(targetId && { targetPlayerId: targetId }),
        ...(chainSwap && { chainSwap }),
        ...(type === SPECIAL_CHOICE && { choiceCount: round.choice.options.length }) });
    for (const target of reopened) recordEvent(round, "HAND_REOPENED", now, { playerId: target.id, handIndex: target.index, ability: type });
    return null;
};

export const chooseCard = (game, id, cardId, now, cardIds) => {
    const { round } = game;
    const pending = round.choice;
    const hand = activeHand(round, id);
    const index = round.turn?.index ?? 0;
    if (round.phase !== "PLAYER_TURN" || pending?.playerId !== id || !hand || index !== (pending.handIndex ?? 0)) {
        return "본인이 선택 중인 카드가 없습니다.";
    }
    const ability = pending.ability ?? LEGACY_CHOICE;
    if (ability === "reorder") {
        const top = round.deck.slice(-3).reverse();
        const byId = new Map(top.map((card) => [card.id, card]));
        if (cardId !== undefined || !Array.isArray(cardIds) || cardIds.length !== 3 || new Set(cardIds).size !== 3 ||
            !cardIds.every((key) => byId.has(key)) || !pending.options.every((card, position) => card.id === top[position]?.id)) {
            return "확정된 카드 세 장을 한 번씩 배치해 주세요.";
        }
        round.deck.splice(-3, 3, ...cardIds.map((key) => byId.get(key)).reverse());
        round.choice = null;
        round.passStreak = 0;
        recordEvent(round, "DECK_REORDERED", now, { playerId: id });
        return null;
    }
    if (cardIds !== undefined) return "후보 카드 한 장을 선택해 주세요.";
    const selected = pending.options.find((option) => option.id === cardId);
    if (!selected || !hasCardRoom(round, hand)) return ability === LEGACY_CHOICE ? "지금 확인한 두 카드 중 한 장을 선택해 주세요."
        : "지금 확인한 후보 세 장 중 한 장을 선택해 주세요.";
    const otherId = opponentOf(id);
    const otherHand = ability === LEGACY_CHOICE && round.rulesVersion >= ABILITY_REWORK_VERSION ? round.hands[otherId][0] : null;
    if (otherHand && !hasCardRoom(round, otherHand)) return "상대 핸드에 카드를 추가할 수 없습니다.";
    const remaining = pending.options.filter((card) => card.id !== cardId);
    appendCard(hand, selected);
    const changes = [handChange(game, { id, index, hand })];
    if (otherHand) {
        appendCard(otherHand, remaining[0]);
        changes.push(handChange(game, { id: otherId, index: 0, hand: otherHand }));
    } else round.discard.push(...remaining);
    round.choice = null;
    if (round.rulesVersion >= TURN_RULES_VERSION) round.passStreak = 0;
    recordEvent(round, "CHOICE_SELECTED", now, { playerId: id, ability, handIndex: index, changes, ...(ability === SPECIAL_CHOICE && { card: selected }) });
    return null;
};
