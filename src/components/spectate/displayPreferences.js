export const boardPreferences = { abilities: "랜덤·스페셜 능력 대형 연출", results: "라운드 결과 연출", feed: "실시간 진행 내역",
    achievements: "업적 달성 연출", wake: "화면 절전 방지" };

const settingsKey = "blackjack:spectate:display";
const defaults = Object.fromEntries(Object.keys(boardPreferences).map((key) => [key, true]));

export const readBoardPreferences = () => {
    try {
        const saved = JSON.parse(localStorage.getItem(settingsKey));
        return Object.fromEntries(Object.entries(defaults).map(([key, value]) => [key, typeof saved?.[key] === "boolean" ? saved[key] : value]));
    } catch {
        return defaults;
    }
};

export const saveBoardPreferences = (preferences) => {
    try { localStorage.setItem(settingsKey, JSON.stringify(preferences)); } catch { /* Settings remain usable in this tab. */ }
};
