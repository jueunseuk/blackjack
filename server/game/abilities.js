import { randomInt, randomUUID } from "node:crypto";

import { ABILITY_CATALOG, ABILITY_REWORK_VERSION, abilityDefinition, NORMAL_ABILITIES, NORMAL_ABILITY, SPECIAL_ABILITIES, SPECIAL_ABILITY } from "../../shared/abilities.js";
import { appendCard, legacyNormalEffects, normalEffects } from "./abilityEffects.js";
import { IDS, opponentOf } from "./betting.js";
import { publicCard, recordEvent } from "./events.js";
import { usesLegacyHands } from "./legacyHands.js";
import { handNatural, hasCardRoom, roundTarget, scoreHand } from "./roundRules.js";
import { specialAvailableFor, specialEffects } from "./specialEffects.js";

const effects = { ...normalEffects, ...specialEffects };
const legacyEffects = { ...legacyNormalEffects, ...specialEffects };
const effectFor = (round, type) => (round.rulesVersion >= ABILITY_REWORK_VERSION ? effects : legacyEffects)[type];
const types = Object.keys(NORMAL_ABILITIES).filter((id) => NORMAL_ABILITIES[id].enabled);
export const dealAbilities = ({ abilities, abilityCount }, random = randomInt) => Object.fromEntries(IDS.map((id) => [
    id, abilities ? Array.from({ length: abilityCount }, () => ({ id: randomUUID(), type: types[random(types.length)] })) : []
]));

const activeHand = (round, id) => round.turn?.id === id ? round.hands[id][round.turn.index ?? 0] : null;
const contextFor = (game, id) => {
    const { round } = game;
    const opponentId = opponentOf(id);
    return { round, own: { id, index: round.turn.index ?? 0, hand: activeHand(round, id) },
        opponents: round.hands[opponentId].map((hand, index) => ({ id: opponentId, index, hand })) };
};

const restriction = ({ round, settings }, id, paused, category = NORMAL_ABILITY) => {
    if (category === NORMAL_ABILITY && !settings.abilities) return "이 게임에서는 특수 능력을 사용하지 않습니다.";
    if (category === SPECIAL_ABILITY && usesLegacyHands(round)) return "이전 규칙으로 시작한 게임입니다. 새 게임에서 스페셜 능력을 사용할 수 있습니다.";
    if (paused) return "두 플레이어가 다시 연결되면 사용할 수 있습니다.";
    if (round.event?.type === "abilityLock") return "능력 봉쇄가 적용된 라운드입니다.";
    if (round.choice) return "선택 능력의 카드 선택을 먼저 완료해 주세요.";
    const used = category === SPECIAL_ABILITY ? round.specialUsed?.[id] : round.abilityUsed?.[id];
    const name = category === SPECIAL_ABILITY ? "스페셜 능력" : "특수 능력";
    if (used) return `이번 라운드의 ${name}을 이미 사용했습니다. 다음 라운드에 다시 사용할 수 있습니다.`;
    if (round.phase !== "PLAYER_TURN") return "카드 배분이 끝난 뒤 자신의 카드 조작 차례에 사용할 수 있습니다.";
    const hand = activeHand(round, id);
    if (!hand || hand.done) return "자신의 카드 조작 차례에 사용할 수 있습니다.";
    return null;
};

const eligibility = (context, type) => effectFor(context.round, type)?.availability?.(context) ?? {};

export const hasOwnedSpecial = (inventories, round = { rulesVersion: ABILITY_REWORK_VERSION }) => Object.values(inventories).some(({ specialAbilities }) =>
    Object.values(SPECIAL_ABILITIES).some(({ id, enabled }) => enabled && specialAvailableFor(id, round) && specialAbilities[id] > 0));

export const abilityView = (game, id, paused, inventory = { specialAbilities: {} }) => {
    const { round, inventories = {} } = game;
    const viewItems = (items, category) => {
        const reason = restriction(game, id, paused, category);
        const context = reason ? null : contextFor(game, id);
        return items.map((item) => {
            const unavailable = reason ?? (category === SPECIAL_ABILITY && !specialAvailableFor(item.type, round)
                ? "이 능력은 새 규칙의 게임에서 사용할 수 있습니다." : null);
            return { ...item, ...(unavailable ? { reason: unavailable } : eligibility(context, item.type)) };
        });
    };
    const specialItems = Object.values(SPECIAL_ABILITIES).flatMap(({ id: type, enabled }) => {
        const count = inventory.specialAbilities[type] ?? 0;
        return enabled && count > 0 ? [{ id: type, type, count }] : [];
    });
    return {
        items: viewItems(inventories[id] ?? [], NORMAL_ABILITY),
        remaining: Object.fromEntries(IDS.map((player) => [player, inventories[player]?.length ?? 0])),
        used: round.abilityUsed ?? {},
        special: { items: viewItems(specialItems, SPECIAL_ABILITY), used: round.specialUsed ?? {} },
        goldenBlessing: !!round.goldenBlessing,
        ...(round.safeEffects?.length && { pending: round.safeEffects }),
        choice: round.choice ? {
            playerId: round.choice.playerId,
            ...(round.choice.playerId === id && { options: round.choice.options.map((card) => publicCard(card, true, round.event)) })
        } : null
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
    const { abilityId, specialId, cardId, otherCardId, adjustment } = body;
    const special = specialId !== undefined;
    const item = special ? null : game.inventories?.[id]?.find((ability) => ability.id === abilityId);
    const type = special ? specialId : item?.type;
    const ability = Object.hasOwn(ABILITY_CATALOG, type) ? abilityDefinition(type, game.round.rulesVersion) : null;
    const counts = inventory?.specialAbilities;
    if (special && (abilityId !== undefined || ability?.category !== SPECIAL_ABILITY || !(counts?.[type] > 0))) return "보관함에 있는 스페셜 능력을 선택해 주세요.";
    if (!special && (!item || ability?.category !== NORMAL_ABILITY)) return "보유 중인 특수 능력을 선택해 주세요.";
    if (!ability.enabled) return "현재 사용할 수 없는 능력입니다.";
    if (special && !specialAvailableFor(type, game.round)) return "이 능력은 새 규칙의 게임에서 사용할 수 있습니다.";
    const blocked = restriction(game, id, false, ability.category);
    if (blocked) return blocked;

    const context = contextFor(game, id);
    const availability = eligibility(context, type);
    if (availability.reason) return availability.reason;
    if ((availability.cardIds && !availability.cardIds.includes(cardId)) ||
        (availability.otherCardIds && !availability.otherCardIds.includes(otherCardId))) return "현재 화면에서 사용할 수 있는 공개 카드를 다시 선택해 주세요.";
    if (ability.selection === "random" && (cardId !== undefined || otherCardId !== undefined)) return "이 능력의 대상은 서버가 무작위로 선택합니다.";
    if ((ability.selection !== "number" && adjustment !== undefined) || (special && ((cardId !== undefined && ability.selection !== "own") ||
        (otherCardId !== undefined && ability.selection !== "opponent")))) return "선택한 능력의 입력값을 다시 확인해 주세요.";
    const effect = effectFor(game.round, type);
    if (!effect) return "이 능력은 새 규칙의 게임에서 사용할 수 있습니다.";
    const invalid = effect.validate?.(body);
    if (invalid) return invalid;

    const { affected = [], sourceId, removedCard, targetIds, selectedIds, pending } = effect.apply(context, body, { random, prepare });
    const { round, own } = context;
    if (special) {
        counts[type]--;
        (round.specialUsed ??= {})[id] = type;
    } else {
        game.inventories[id] = game.inventories[id].filter((entry) => entry !== item);
        round.abilityUsed[id] = type;
    }
    recordEvent(round, "ABILITY_USED", now, { playerId: id, ability: type, handIndex: own.index,
        changes: affected.map((target) => handChange(game, target)), sourceId, removedCard, targetIds, selectedIds, pending });
    return null;
};

export const chooseCard = (game, id, cardId, now) => {
    const { round } = game;
    const pending = round.choice;
    const hand = activeHand(round, id);
    const index = round.turn?.index ?? 0;
    if (round.phase !== "PLAYER_TURN" || pending?.playerId !== id || !hand || index !== (pending.handIndex ?? 0)) {
        return "본인이 선택 중인 카드가 없습니다.";
    }
    const selected = pending.options.find((option) => option.id === cardId);
    if (!selected || !hasCardRoom(round, hand)) return "지금 확인한 두 카드 중 한 장을 선택해 주세요.";
    const otherId = opponentOf(id);
    const otherHand = round.rulesVersion >= ABILITY_REWORK_VERSION ? round.hands[otherId][0] : null;
    if (otherHand && !hasCardRoom(round, otherHand)) return "상대 핸드에 카드를 추가할 수 없습니다.";
    const remaining = pending.options.find((card) => card.id !== cardId);
    appendCard(hand, selected);
    const changes = [handChange(game, { id, index, hand })];
    if (otherHand) {
        appendCard(otherHand, remaining);
        changes.push(handChange(game, { id: otherId, index: 0, hand: otherHand }));
    } else round.discard.push(remaining);
    round.choice = null;
    recordEvent(round, "CHOICE_SELECTED", now, { playerId: id, ability: "choice", handIndex: index, changes });
    return null;
};
