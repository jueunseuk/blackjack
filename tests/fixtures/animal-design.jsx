import { createRoot } from "react-dom/client";
import styled, { ThemeProvider } from "styled-components";

import { ANIMALS, animalCollection } from "../../shared/cosmetics.js";
import { CardStylePreview } from "@/components/cosmetics/CardStylePreview";
import { animalArtwork } from "@/components/cosmetics/animalArtwork";
import { Global, theme } from "@/styles/theme";

const compact = new URLSearchParams(location.search).has("compact");
const Sheet = styled.main`
    width: min(100%, 880px); margin: auto; padding: 24px 16px 32px;
    h1 { margin-bottom: 6px; }
    > p { color: ${({ theme }) => theme.muted}; margin-bottom: 20px; }
    > div { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 350px), 1fr)); gap: 12px; }
    section { padding: 12px; border: 1px solid ${({ theme }) => theme.border}; border-radius: 12px; background: ${({ theme }) => theme.surface}; }
    section h2 { margin-bottom: 6px; }
`;
createRoot(document.getElementById("root")).render(<ThemeProvider theme={theme}><Global /><Sheet>
    <h1>{animalCollection.name}</h1><p>{animalCollection.englishName} · 문양별 카드 디자인</p>
    <div>{Object.values(ANIMALS).filter(({ id }) => Object.hasOwn(animalArtwork, id)).map(({ id, name }) =>
        <section key={id}><h2>{name}</h2><CardStylePreview animal={id} compact={compact} /></section>)}</div>
</Sheet></ThemeProvider>);
