import { expect, it } from "vitest";
import { completionCount, filterAchievements } from "../../src/components/achievements/listing.js";

const rows = [
    { name: "첫 기록", description: "Undo 사용", scope: "PERSONAL", category: "ABILITY", status: "IN_PROGRESS", value: null, percent: 0 },
    { name: "다음 기록", description: "Undo 사용", scope: "PERSONAL", category: "ABILITY", status: "CLAIMED", value: 2, percent: 100 },
    { name: "받을 기록", description: "Undo 사용", scope: "PERSONAL", category: "ABILITY", status: "COMPLETED", value: 1, percent: 100 },
    { name: "시작", description: "Undo 사용", scope: "PERSONAL", category: "ABILITY", status: "IN_PROGRESS", value: 0, percent: 0 }
];
it("검색어·카테고리·상태를 조합하고 동률은 서버 표시 순서를 유지한다", () => {
    const options = { scope: "PERSONAL", category: "ABILITY", query: " UNDO " };
    expect(completionCount(rows)).toBe("2 / 4");
    expect(filterAchievements(rows, { ...options, sort: "progress" }).map((item) => item.name)).toEqual(["다음 기록", "받을 기록", "시작", "첫 기록"]);
    expect(filterAchievements(rows, { ...options, sort: "available" }).map((item) => item.name)).toEqual(["받을 기록", "시작", "첫 기록", "다음 기록"]);
    expect(filterAchievements(rows, { ...options, query: "기록", status: "IN_PROGRESS" })).toEqual([rows[0]]);
});
