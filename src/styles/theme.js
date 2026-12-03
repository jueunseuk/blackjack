import styled, { createGlobalStyle, css } from "styled-components";

export const theme = { bg: "#111318", surface: "#191c23", raised: "#22262e", border: "#303641", text: "#f1f3f5", muted: "#a1a8b3", primary: "#3fbf94", warning: "#e9b85c", danger: "#e16a72" };
export const breakpoint = { mobile: "480px", tablet: "768px", desktop: "1024px", wide: "1440px" };
export const motion = { button: 140, ui: 190, sheet: 240, exit: 180, deal: 220, card: 290, flip: 420, result: 320, chips: 340, ease: "cubic-bezier(.2,.65,.25,1)", travel: "cubic-bezier(.35,.05,.25,1)" };
export const Global = createGlobalStyle`
    * { box-sizing: border-box; }
    body { margin: 0; min-width: 320px; min-height: 100dvh; color: ${({ theme }) => theme.text}; background: ${({ theme }) => theme.bg}; font: 1rem/1.55 Pretendard, "Malgun Gothic", system-ui, sans-serif; }
    button, input, select { font: inherit; }
    button { cursor: pointer; }
    button:disabled { cursor: default; opacity: .45; }
    a { color: inherit; text-decoration: none; }
    :focus-visible { outline: 2px solid ${({ theme }) => theme.primary}; outline-offset: 3px; }
    h1, h2, h3, p { margin: 0; overflow-wrap: anywhere; }
    h1 { font-size: clamp(1.7rem, 4vw, 2.45rem); line-height: 1.15; letter-spacing: -.045em; }
    h2 { font-size: 1.125rem; }
    small { font-size: .875rem; }
    @media (prefers-reduced-motion: reduce) { *, *::before, *::after { animation: none !important; transition: none !important; } }
`;

export const control = css`
    display: inline-flex; align-items: center; justify-content: center; gap: 8px; min-height: 44px; border-radius: 8px;
    padding: 9px 15px; border: 1px solid ${({ theme, $primary, $danger }) => $danger ? theme.danger : $primary ? theme.primary : theme.border};
    background: ${({ theme, $primary }) => $primary ? theme.primary : theme.raised};
    color: ${({ theme, $primary, $danger }) => $danger ? theme.danger : $primary ? theme.bg : theme.text}; font-weight: 650;
    transition: filter ${motion.button}ms ${motion.ease}, opacity ${motion.button}ms ${motion.ease}, transform ${motion.button}ms ${motion.ease};
    &:hover:not(:disabled) { filter: brightness(1.12); }
    &:active:not(:disabled) { transform: scale(.98); }
`;
export const Button = styled.button`${control}`;
export const Panel = styled.section`border: 1px solid ${({ theme }) => theme.border}; background: ${({ theme }) => theme.surface}; border-radius: 12px; padding: clamp(14px, 3vw, 24px);`;
export const Stack = styled.div`display: grid; gap: 16px; min-width: 0;`;
export const Row = styled.div`display: flex; flex-wrap: wrap; align-items: center; gap: 10px;`;
export const Muted = styled.p`color: ${({ theme }) => theme.muted};`;
export const Notice = styled.p`padding: 10px 14px; border: 1px solid ${({ theme }) => theme.border}; border-left: 3px solid ${({ theme }) => theme.warning}; border-radius: 6px; overflow-wrap: anywhere;`;
export const Input = styled.input`min-height: 44px; width: 100%; color: inherit; background: ${({ theme }) => theme.bg}; border: 1px solid ${({ theme }) => theme.border}; padding: 8px 12px; border-radius: 8px;`;
export const Select = styled.select`min-height: 44px; width: 100%; color: inherit; background: ${({ theme }) => theme.bg}; border: 1px solid ${({ theme }) => theme.border}; padding: 8px 12px; border-radius: 8px;`;
