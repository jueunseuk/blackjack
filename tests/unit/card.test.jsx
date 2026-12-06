// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";

import { ANIMALS, CARD_STYLE_SLOTS, STYLE_SLOTS } from "../../shared/cosmetics.js";
import { animalArtwork } from "@/components/cosmetics/animalArtwork";
import { PlayingCard } from "@/components/game/PlayingCard";
import { cardExpression } from "@/game/cardExpression";

afterEach(cleanup);

it("공개 카드와 숨은 카드를 접근성 이름으로 구분한다", () => {
    render(<><PlayingCard card={{ rank: "A", suit: "♥" }} /><PlayingCard card={{ rank: "-3", suit: "♣" }} /><PlayingCard card={{ id: "opaque", isHidden: true }} /></>);
    expect(screen.getByRole("img", { name: "A ♥" })).toBeTruthy();
    expect(screen.getByRole("img", { name: "비공개 카드" })).toBeTruthy();
    expect(screen.getByRole("img", { name: "-3 ♣" }).textContent.match(/-3/g)).toHaveLength(2);
});

it("상품과 SVG 등록 정보가 일치하고 30장 전체의 문양·랭크와 그라디언트가 독립적이다", () => {
    const animals = Object.values(ANIMALS);
    expect(animals).toHaveLength(6);
    expect(Object.keys(animalArtwork)).toEqual(animals.map(({ id }) => id));
    expect(animals.every(({ price, supportedStyles, permanent }) =>
        price === 1 && permanent && supportedStyles.join() === STYLE_SLOTS.join())).toBe(true);
    const { container } = render(animals.flatMap(({ id }) => Object.values(CARD_STYLE_SLOTS).map(({ suit, rank }) =>
        <PlayingCard key={`${id}:${rank}`} card={{ rank, suit }} animal={id} />)));
    expect(screen.getAllByRole("img")).toHaveLength(30);
    expect(container.querySelectorAll("svg[data-style-slot]")).toHaveLength(30);
    const ids = [...container.querySelectorAll("defs [id]")].map(({ id }) => id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const svg of container.querySelectorAll("svg")) {
        const paints = [...svg.querySelectorAll("[fill]")].map((shape) => shape.getAttribute("fill")).filter((fill) => fill.startsWith("url(#"));
        const localIds = [...svg.querySelectorAll("defs [id]")].map(({ id }) => id);
        expect(localIds.length).toBeGreaterThan(0);
        expect(new Set(paints)).toEqual(new Set(localIds.map((id) => `url(#${id})`)));
    }
    for (const { rank, suit } of Object.values(CARD_STYLE_SLOTS)) expect(screen.getAllByRole("img", { name: `${rank} ${suit}` })).toHaveLength(6);
});

it.each([
    ["J", "♥", { reversed: true, points: -10 }, "HEART"],
    ["Q", "♦", { nullified: true, points: 0 }, "DIAMOND"],
    ["K", "♣", { copy: true }, "CLUB"],
    ["7", "♠", { points: 14 }, "SPADE"],
    ["-1", "♣", { reversed: true, points: 1 }, "NEGATIVE"],
    ["-2", "♥", { points: -4 }, "NEGATIVE"],
    ["-3", "♦", {}, "NEGATIVE"]
])("스타일이 카드 %s의 원래 문양 선택과 점수 효과 표식을 보존한다", (rank, suit, effect, slot) => {
    const { container } = render(<PlayingCard card={{ rank, suit, ...effect }} animal="OTTER" />);
    expect(container.querySelector("svg").dataset.styleSlot).toBe(slot);
    expect(screen.getByRole("img").textContent).toContain(rank);
    if (effect.points != null) expect(screen.getByRole("img").textContent).toContain(`${effect.points}점`);
});

it("숨은 카드에는 동물이나 표정을 지정해도 SVG와 식별 정보가 없다", () => {
    const { container } = render(<PlayingCard card={{ id: "private", isHidden: true, rank: "A", suit: "♥" }} animal="RABBIT" expression="HAPPY" animate />);
    expect(container.querySelector("svg")).toBeNull();
    expect(screen.getByRole("img", { name: "비공개 카드" }).textContent).toBe("♠");
});

it("상대방은 정산 전 점수로 유추되는 표정을 볼 수 없고 공개 카드 효과만 표현한다", () => {
    const view = { mine: false, stage: "player", targetScore: 21 };
    const exact = { score: 21, natural: true };
    expect(cardExpression({}, exact, view)).toBe("DEFAULT");
    expect(cardExpression({}, exact, { ...view, mine: true })).toBe("HAPPY");
    expect(cardExpression({ isHidden: true, reversed: true }, exact, view)).toBe("DEFAULT");
    expect(cardExpression({ reversed: true }, { score: 24, bust: true }, view)).toBe("SURPRISED");
    expect(cardExpression({ nullified: true }, exact, view)).toBe("CONFUSED");
    expect(cardExpression({}, { result: "LOSE" }, { ...view, stage: "result" })).toBe("SAD");
    expect(cardExpression({}, { result: "PERFECT_HAND" }, { ...view, stage: "result" })).toBe("HAPPY");
});
