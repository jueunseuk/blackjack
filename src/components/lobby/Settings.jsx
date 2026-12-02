import { useState } from "react";
import styled from "styled-components";

import { DEFAULTS } from "@/constants/app";
import { Button, Input, Row, Select, Stack, breakpoint } from "@/styles/theme";

const numbers = [["min", "최소 베팅", 10, 100], ["max", "최대 베팅", 100, 1000]];
const selections = [["decks", "카드 덱 수", [1, 2, 4, 6, 8]], ["payout", "블랙잭 배당", ["3:2", "6:5"]], ["soft17", "딜러 소프트 17", ["Stand", "Hit"]]];
const toggles = [["double", "더블 다운"], ["split", "스플릿"]];

export const Settings = ({ settings, editable, disabled, save }) => {
    const [draft, setDraft] = useState(settings);
    const values = editable ? draft : settings;
    const set = (key, value) => setDraft((before) => ({ ...before, [key]: value }));
    return <Stack as="form" onSubmit={(event) => { event.preventDefault(); save(draft); }}>
        <h2>게임 설정</h2>
        <Fields disabled={!editable || disabled}>
            {selections.map(([key, label, options]) => <label key={key}>{label}<Select value={values[key]} onChange={(event) => set(key, key === "decks" ? Number(event.target.value) : event.target.value)}>{options.map((option) => <option key={option}>{option}</option>)}</Select></label>)}
            {numbers.map(([key, label, min, max]) => <label key={key}>{label}<Input type="number" required min={min} max={max} step={10} value={values[key]} onChange={(event) => set(key, Number(event.target.value))} /></label>)}
            {toggles.map(([key, label]) => <Toggle key={key}><input type="checkbox" checked={values[key]} onChange={(event) => set(key, event.target.checked)} />{label}</Toggle>)}
        </Fields>
        {editable && <Row><Button type="submit" disabled={disabled}>설정 저장</Button><Button type="button" disabled={disabled} onClick={() => setDraft({ ...DEFAULTS })}>기본값 불러오기</Button></Row>}
    </Stack>;
};

const Fields = styled.fieldset`
    padding: 0; border: 0; margin: 0; display: grid; gap: 12px; grid-template-columns: repeat(2, minmax(0, 1fr));
    label { display: grid; gap: 6px; font-size: .875rem; }
    @media (min-width: ${breakpoint.tablet}) { grid-template-columns: repeat(3, minmax(0, 1fr)); }
`;
const Toggle = styled.label`&& { display: flex; align-items: center; min-height: 44px; } input { width: 20px; height: 20px; accent-color: ${({ theme }) => theme.primary}; }`;
