import { useState } from "react";
import styled from "styled-components";

import { BET_STEP, deckComposition, DEFAULTS, MAX_NATURAL_TARGET, NEGATIVE_CARD_RANGE, NEGATIVE_RANKS, TARGET_SCORE_RANGE } from "@/constants/app";
import { Button, Input, Muted, Row, Select, Stack, breakpoint } from "@/styles/theme";

const numbers = [["min", "최소 베팅", 10, 100], ["max", "최대 베팅", 100, 1000]];
const toggles = [["double", "더블 다운"], ["split", "스플릿"]];

const percent = (count, total) => (count / total * 100).toLocaleString("ko-KR", { maximumFractionDigits: 2 }) + "%";

const DeckPreview = ({ settings, targetValid }) => {
    const { standard, byRank, negative, total, tenPoint } = deckComposition(settings);
    const rows = [
        ["카드 덱", `${settings.decks}덱`], ["일반 카드", `${standard}장`], ["전체 카드", `${total}장`],
        ...NEGATIVE_RANKS.map((rank) => [`${rank} 카드`, `${byRank[rank]}장`]),
        ["마이너스 카드 비중", percent(negative, total)], ["10점 카드 비중", percent(tenPoint, total)],
        ["목표 점수", targetValid ? `${settings.targetScore}점` : "—"]
    ];
    return <Preview aria-labelledby="deck-preview-title">
        <h3 id="deck-preview-title">카드 구성 미리보기</h3>
        <PreviewList>{rows.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</PreviewList>
    </Preview>;
};

export const Settings = ({ settings, editable, disabled, save }) => {
    const [draft, setDraft] = useState(settings);
    const values = editable ? draft : settings;
    const fieldsDisabled = !editable || disabled;
    const targetValid = Number.isInteger(values.targetScore) && values.targetScore >= TARGET_SCORE_RANGE.min && values.targetScore <= TARGET_SCORE_RANGE.max;
    const specialAvailable = values.targetScore <= MAX_NATURAL_TARGET;
    const handleChange = (key, value) => setDraft((before) => ({ ...before, [key]: value }));
    const handleChangeCount = (rank, amount) => setDraft((before) => ({
        ...before,
        negativeCardCounts: { ...before.negativeCardCounts, [rank]: before.negativeCardCounts[rank] + amount }
    }));
    const handleSave = (event) => {
        event.preventDefault();
        if (!fieldsDisabled && targetValid) save(draft);
    };

    return <Stack as="form" onSubmit={handleSave}>
        <h2>게임 규칙 설정</h2>
        <Fields disabled={fieldsDisabled}>
            <legend>게임 규칙</legend>
            <FieldGrid>
                <label>목표 점수 (Target Score)<Input type="number" inputMode="numeric" required min={TARGET_SCORE_RANGE.min} max={TARGET_SCORE_RANGE.max} step={1}
                    value={values.targetScore} aria-describedby="target-score-help"
                    onChange={(event) => handleChange("targetScore", event.target.value === "" ? "" : event.target.valueAsNumber)} /></label>
                <label>카드 덱 수<Select value={values.decks} onChange={(event) => handleChange("decks", Number(event.target.value))}>
                    {[1, 2, 4, 6, 8].map((option) => <option key={option}>{option}</option>)}
                </Select></label>
                <FieldNote as="small" id="target-score-help">{TARGET_SCORE_RANGE.min}~{TARGET_SCORE_RANGE.max}점 · 기본 {DEFAULTS.targetScore}점. 설정한 목표 점수를 초과하지 않으면서 상대방보다 높은 점수를 획득하면 승리합니다.</FieldNote>
                <label>마이너스 카드 사용<Select value={String(values.negativeCards)} onChange={(event) => handleChange("negativeCards", event.target.value === "true")}>
                    <option value="true">사용</option><option value="false">미사용</option>
                </Select></label>
                {values.negativeCards && <Counts role="group" aria-labelledby="negative-count-title">
                    <h3 id="negative-count-title">덱당 마이너스 카드 수</h3>
                    {NEGATIVE_RANKS.map((rank) => {
                        const count = values.negativeCardCounts[rank];
                        return <Counter key={rank}>
                            <strong>{rank} 카드</strong>
                            <CounterButtons>
                                <StepButton type="button" aria-label={`${rank} 카드 감소`} disabled={count <= NEGATIVE_CARD_RANGE.min} onClick={() => handleChangeCount(rank, -1)}>−</StepButton>
                                <output aria-label={`${rank} 카드 수`}>{count}장</output>
                                <StepButton type="button" aria-label={`${rank} 카드 증가`} disabled={count >= NEGATIVE_CARD_RANGE.max} onClick={() => handleChangeCount(rank, 1)}>+</StepButton>
                            </CounterButtons>
                        </Counter>;
                    })}
                </Counts>}
            </FieldGrid>
        </Fields>
        <DeckPreview settings={values} targetValid={targetValid} />
        <Fields disabled={fieldsDisabled}>
            <legend>베팅 규칙</legend>
            <FieldGrid>
                {numbers.map(([key, label, min, max]) => <label key={key}>{label}<Input type="number" required min={min} max={max} step={BET_STEP} value={values[key]} onChange={(event) => handleChange(key, Number(event.target.value))} /></label>)}
                <label>특별 배당<Select value={values.payout} disabled={!specialAvailable} onChange={(event) => handleChange("payout", event.target.value)}>
                    <option>3:2</option><option>6:5</option>
                </Select></label>
                {!specialAvailable && <FieldNote as="small">목표 점수가 {MAX_NATURAL_TARGET + 1}점 이상이면 최초 두 장으로 목표 점수를 달성할 수 없어 특별 배당이 적용되지 않습니다.</FieldNote>}
            </FieldGrid>
        </Fields>
        <Fields disabled={fieldsDisabled}>
            <legend>추가 행동</legend>
            <Row>{toggles.map(([key, label]) => <Toggle key={key}><input type="checkbox" checked={values[key]} onChange={(event) => handleChange(key, event.target.checked)} />{label}</Toggle>)}</Row>
        </Fields>
        {editable && <Row><Button type="submit" disabled={disabled || !targetValid}>설정 저장</Button><Button type="button" disabled={disabled} onClick={() => setDraft(DEFAULTS)}>기본값 불러오기</Button></Row>}
    </Stack>;
};

const Fields = styled.fieldset`
    padding: 0; border: 0; margin: 0; min-width: 0;
    legend { padding: 0; margin-bottom: 10px; font-weight: 700; }
`;
const FieldGrid = styled.div`
    display: grid; gap: 10px 12px; grid-template-columns: repeat(2, minmax(0, 1fr)); align-items: end;
    label { display: grid; gap: 6px; font-size: .875rem; }
    @media (min-width: ${breakpoint.tablet}) { grid-template-columns: repeat(3, minmax(0, 1fr)); }
`;
const FieldNote = styled(Muted)`grid-column: 1 / -1;`;
const Toggle = styled.label`display: flex; align-items: center; min-height: 44px; input { width: 20px; height: 20px; accent-color: ${({ theme }) => theme.primary}; }`;
const Counts = styled.div`
    grid-column: 1 / -1; display: grid; gap: 6px 10px;
    h3 { grid-column: 1 / -1; font-size: .875rem; }
    @media (min-width: ${breakpoint.tablet}) { grid-template-columns: repeat(3, minmax(0, 1fr)); }
`;
const Counter = styled.div`
    display: flex; align-items: center; justify-content: space-between; gap: 6px; padding: 4px 8px;
    border: 1px solid ${({ theme }) => theme.border}; border-radius: 8px; font-size: .875rem;
`;
const CounterButtons = styled.div`
    display: grid; grid-template-columns: 44px 3ch 44px; align-items: center; gap: 6px; text-align: center;
    output { font-variant-numeric: tabular-nums; white-space: nowrap; }
`;
const StepButton = styled(Button)`min-width: 44px; padding: 0;`;
const Preview = styled.section`
    padding: 12px; border-radius: 8px; background: ${({ theme }) => theme.bg}; border: 1px solid ${({ theme }) => theme.border};
    h3 { font-size: 1rem; }
`;
const PreviewList = styled.dl`
    display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 6px 12px; margin: 8px 0 0;
    dt { color: ${({ theme }) => theme.muted}; font-size: .8125rem; }
    dd { margin: 0; font-weight: 700; font-variant-numeric: tabular-nums; }
    @media (min-width: ${breakpoint.tablet}) { grid-template-columns: repeat(3, minmax(0, 1fr)); }
`;
