// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";

import { PlayingCard } from "@/components/game/PlayingCard";

afterEach(cleanup);

it("공개 카드와 숨은 카드를 접근성 이름으로 구분한다", () => {
    render(<><PlayingCard card={{ rank: "A", suit: "♥" }} /><PlayingCard card={{ rank: "-3", suit: "♣" }} /><PlayingCard card={{ id: "opaque", isHidden: true }} /></>);
    expect(screen.getByRole("img", { name: "A ♥" })).toBeTruthy();
    expect(screen.getByRole("img", { name: "비공개 카드" })).toBeTruthy();
    expect(screen.getByRole("img", { name: "-3 ♣" }).textContent.match(/-3/g)).toHaveLength(2);
});
