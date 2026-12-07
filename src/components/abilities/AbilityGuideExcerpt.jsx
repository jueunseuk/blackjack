import { lazy, Suspense } from "react";

const GuideDetails = lazy(() => import("@/guide/documents/abilities").then(({ AbilityGuideDetails }) => ({ default: AbilityGuideDetails })));

export const AbilityGuideExcerpt = ({ type, rulesVersion }) => <Suspense fallback={<p role="status">능력 설명을 불러오는 중…</p>}>
    <GuideDetails type={type} rulesVersion={rulesVersion} />
</Suspense>;
