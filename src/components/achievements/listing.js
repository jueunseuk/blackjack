const priority = { COMPLETED: 0, IN_PROGRESS: 1, CLAIMED: 2 };

export const filterAchievements = (items, { scope, category, status, query, sort }) => {
    const term = query.trim().toLowerCase();
    const matches = items.filter((item) => item.scope === scope && (!category || category === item.category) &&
        (!status || status === item.status) && (!term || `${item.name} ${item.description}`.toLowerCase().includes(term)));
    const percent = (item) => item.value == null ? -1 : item.percent;
    if (sort === "available") matches.sort((a, b) => priority[a.status] - priority[b.status] || percent(b) - percent(a));
    if (sort === "progress") matches.sort((a, b) => percent(b) - percent(a));
    return matches;
};

export const completionCount = (items) => `${items.filter(({ status }) => status !== "IN_PROGRESS").length} / ${items.length}`;
