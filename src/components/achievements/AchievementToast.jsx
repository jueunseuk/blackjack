import { useEffect, useState } from "react";
import { Trophy } from "lucide-react";
import styled from "styled-components";

const seenByProfile = new Map();
const removeSeen = (profileId, notices) => {
    const key = `blackjack:achievement-notices:${profileId}`;
    const seen = seenByProfile.get(profileId) ?? new Set();
    try {
        const saved = JSON.parse(localStorage.getItem(key));
        if (Array.isArray(saved)) for (const id of saved) seen.add(id);
    } catch {
        // The current tab remembers delivered notifications.
    }
    const fresh = notices.filter(({ id }) => !seen.has(id));
    if (!fresh.length) return fresh;
    for (const { id } of fresh) seen.add(id);
    seenByProfile.set(profileId, seen);
    try { localStorage.setItem(key, JSON.stringify([...seen])); } catch { /* Browser storage is optional. */ }
    return fresh;
};

export const AchievementToast = ({ id, notices }) => {
    const [message, setMessage] = useState(null);
    useEffect(() => {
        if (!notices?.length) return;
        const fresh = removeSeen(id, notices);
        if (fresh.length) setMessage(fresh.length === 1 ? fresh[0].name : `${fresh.length}개 업적을 달성했습니다`);
    }, [id, notices]);
    useEffect(() => {
        if (!message) return;
        const timer = setTimeout(() => setMessage(null), 5000);
        return () => clearTimeout(timer);
    }, [message]);
    return message && <Toast role="status">
        <Trophy size={18} aria-hidden="true" /><div><strong>업적 달성 · {message}</strong><small>업적 페이지에서 보상을 받을 수 있습니다.</small></div>
    </Toast>;
};

const Toast = styled.aside`
    position: fixed; z-index: 4; top: 68px; right: max(10px, calc((100vw - 1048px) / 2));
    display: flex; align-items: flex-start; gap: 9px; max-width: min(340px, calc(100vw - 20px));
    padding: 9px 13px; border: 1px solid ${({ theme }) => theme.primary}; border-radius: 8px;
    color: ${({ theme }) => theme.text}; background: ${({ theme }) => theme.raised}; box-shadow: 0 5px 22px #0006; pointer-events: none;
    svg { flex-shrink: 0; margin-top: 3px; color: ${({ theme }) => theme.primary}; }
    small { display: block; color: ${({ theme }) => theme.muted}; }
`;
