import { SpectateGuide } from "@/guide/documents/spectate";
import { Abilities, Specials } from "@/guide/documents/abilities";
import { CardScores, Gameplay, GettingStarted, Introduction, Results } from "@/guide/documents/basics";
import { AchievementsGuide, Chips, Gold, Inventory, Shop } from "@/guide/documents/economy";
import { Faq } from "@/guide/documents/faq";
import { BettingRules, Events, Payout } from "@/guide/documents/strategy";

const article = (id, title, Body, related) => ({ id, title, Body, related });

export const guideGroups = [
    { group: "시작하기", entries: [
        article("introduction", "게임 소개", Introduction, ["getting-started", "gameplay"]),
        article("getting-started", "게임 시작", GettingStarted, ["cards", "betting"])
    ] },
    { group: "기본 규칙", entries: [
        article("gameplay", "게임 진행", Gameplay, ["results", "abilities"]),
        article("cards", "카드와 점수", CardScores, ["events", "special-abilities"]),
        article("results", "승패 판정", Results, ["payout", "gold"])
    ] },
    { group: "베팅", entries: [
        article("betting", "베팅 방법", BettingRules, ["payout", "chips"]),
        article("payout", "배당 및 정산", Payout, ["results", "special-abilities"])
    ] },
    { group: "전략", entries: [
        article("events", "랜덤 이벤트", Events, ["abilities", "special-abilities"]),
        article("abilities", "랜덤 능력", Abilities, ["events", "special-abilities"]),
        article("special-abilities", "스페셜 능력", Specials, ["shop", "inventory", "abilities"])
    ] },
    { group: "재화", entries: [
        article("chips", "칩", Chips, ["betting", "payout"]),
        article("gold", "골드 코인", Gold, ["shop", "special-abilities"])
    ] },
    { group: "상점", entries: [
        article("shop", "상점 이용 안내", Shop, ["gold", "inventory"]),
        article("inventory", "내 보관함", Inventory, ["shop", "special-abilities"])
    ] },
    { group: "업적", entries: [
        article("achievements", "업적 이용 방법", AchievementsGuide, ["chips", "gameplay"])
    ] },
    { group: "실시간 관전", entries: [
        article("spectate", "게임 진행 현황판", SpectateGuide, ["getting-started", "gameplay"])
    ] },
    { group: "기타", entries: [
        article("faq", "자주 묻는 질문", Faq, ["gameplay", "shop"])
    ] }
];

export const guideDocuments = guideGroups.flatMap(({ group, entries }) => entries.map((document) => ({
    ...document, group, path: `/guide/${document.id}`
})));
export const guidePath = (id) => `/guide/${id}`;
