import { useEffect, useRef, useState } from "react";
import { ArrowDownLeft, ArrowLeft, ArrowRight, CircleAlert, CircleCheck, Layers3 } from "lucide-react";
import styled, { css, keyframes } from "styled-components";

import { ABILITY_LABELS, ABILITY_RARITIES, ABILITY_REWORK_VERSION, abilityDefinition, waitsForCards, NORMAL_ABILITY, PRECISION_VALUES,
    SPECIAL_ABILITY, SPECIAL_CHOICE } from "../../../shared/abilities.js";
import { cardStyleSlot } from "../../../shared/cosmetics.js";
import { ABILITY_REROLL_COST } from "../../../shared/economy.js";
import { cardLabel, fusionPreview, score } from "../../../shared/scoring.js";
import { AbilityCard } from "@/components/abilities/AbilityCard";
import { signedChips } from "@/components/game/ChipAmount";
import { Cards, PlayingCard } from "@/components/game/PlayingCard";
import { formatChips } from "@/constants/app";
import { breakpoint, Button, motion, Muted, Notice, Panel, Row, Stack } from "@/styles/theme";

const describeCard = (card) => `${cardLabel(card, " ")}${card.fusionValue != null || card.points == null ? "" : ` · ${card.points}점`}`;

const groupAbilities = (items) => {
    const grouped = new Map();
    for (const item of items) {
        const existing = grouped.get(item.type);
        if (existing) existing.count++;
        else grouped.set(item.type, { ...item, count: 1 });
    }
    return [...grouped.values()];
};

const PrecisionInput = ({ hand, target, event, adjustment, onAdjust, disabled }) => <Stack>
    <p>현재 {hand.score}점 · 목표 {target}점</p>
    <Row role="group" aria-label="정밀 보정값">{PRECISION_VALUES.map((value) =>
        <PointButton key={value} type="button" disabled={disabled} aria-pressed={adjustment === value} onClick={() => onAdjust(value)}>{signedChips(value)}</PointButton>)}</Row>
    <p aria-live="polite">{adjustment == null ? "보정값을 선택하세요." : `예상 점수 ${score(hand.cards, target, event, adjustment).total}점`}</p>
    <Muted as="small">정밀 보정을 적용한 핸드는 특별 배당 자격이 사라집니다.</Muted>
</Stack>;

const CardPreview = ({ hand, round, type, targetCards }) => {
    if (type === "fusion" && targetCards.pair?.length === 2) {
        const { points, fusionValue, total } = fusionPreview(hand.cards, targetCards.pair, round.targetScore, round.event, hand.precision);
        return <Stack role="status">
            <Cards>{targetCards.pair.map((id) => <PlayingCard key={id} card={hand.cards.find((card) => card.id === id)} />)}
                <ArrowRight aria-hidden="true" /><PlayingCard card={{ fusionValue }} /></Cards>
            <p>({points[0]}점 + {points[1]}점) ÷ 2 → 융합 {fusionValue}점</p>
            <p>현재 {hand.score}점 → 예상 {total}점 · 목표 {round.targetScore}점</p>
        </Stack>;
    }
    const target = type === "surgicalRemoval" ? targetCards.mine : type === "steal" ? targetCards.theirs : null;
    if (!target) return null;
    const cards = type === "surgicalRemoval" ? hand.cards.filter(({ id }) => id !== target.id) : [...hand.cards, target];
    return <p aria-live="polite">내 예상 점수 {score(cards, round.targetScore, round.event, hand.precision ?? 0).total}점
        {type === "steal" && " · 강탈 발동 시"}</p>;
};

const prediction = (points, current, target) => {
    if (points > target) return { tone: "danger", label: "목표 초과", Icon: CircleAlert };
    if (current > target) return { tone: "primary", label: points === target ? "복구 · 목표 달성" : "유효 점수로 복구", Icon: ArrowDownLeft };
    if (points === target) return { tone: "primary", label: "목표 달성", Icon: CircleCheck };
    return { tone: "muted", label: "유효 점수" };
};

const useChoiceFocus = (obscured) => {
    const heading = useRef(null);
    const panel = useRef(null);
    useEffect(() => {
        if (obscured) return;
        heading.current.focus({ preventScroll: true });
        panel.current.scrollIntoView({ block: "start" });
    }, [obscured]);
    return { heading, panel };
};

const SpecialChoice = ({ options, round, hand, player, disabled, busy, obscured, instant, onChoose }) => {
    const [picked, setPicked] = useState(null);
    const [error, setError] = useState("");
    const { heading, panel } = useChoiceFocus(obscured);
    const target = round.targetScore;
    const current = hand.score;
    const choice = abilityDefinition(SPECIAL_CHOICE, round.rulesVersion);
    const handleSubmit = () => {
        setError("");
        onChoose(picked, setError);
    };
    return <ChoicePanel ref={panel} aria-labelledby="choice-heading">
        <ChoiceHeader><span>스페셜 능력 · {ABILITY_RARITIES[choice.rarity]} (Epic)</span>
            <h2 id="choice-heading" ref={heading} tabIndex={-1}><Layers3 size={21} aria-hidden="true" />{choice.name} <small>{choice.english}</small></h2></ChoiceHeader>
        <p id="choice-instructions">후보 세 장 중 가져갈 카드 한 장을 고르세요.</p>
        <ChoiceScores><span>목표 <b>{target}점</b></span><span>내 현재 점수 <b>{current}점</b></span></ChoiceScores>
        <ChoiceGrid role="group" aria-labelledby="choice-instructions">{options.map((card, index) => {
            const { label, tone, Icon } = prediction(card.previewScore, current, target);
            return <Forecast key={card.id} type="button" $animate={!instant} disabled={disabled}
                aria-label={`${index + 1}번 ${describeCard(card)} · 예상 ${card.previewScore}점 · ${label}`}
                aria-pressed={picked === card.id} onClick={() => { setPicked(card.id); setError(""); }}>
                <PlayingCard card={card} animal={round.cardStyles?.[player]?.[cardStyleSlot(card)]} />
                <strong><small>예상</small> {card.previewScore}점</strong><ForecastStatus $tone={tone}>{Icon && <Icon size={13} aria-hidden="true" />}{label}</ForecastStatus>
            </Forecast>;
        })}</ChoiceGrid>
        <Muted as="small">선택한 카드는 공개되며 나머지 두 장은 폐기됩니다. 예상 점수는 현재 내 핸드 기준입니다.</Muted>
        {error && <Notice role="alert">{error}</Notice>}
        <Button $primary type="button" disabled={!picked || disabled} onClick={handleSubmit}>{busy ? "선택 확인 중…" : "선택한 카드 받기"}</Button>
    </ChoicePanel>;
};

const Reorder = ({ options, disabled, busy, obscured, onChoose }) => {
    const [cards, setCards] = useState(options);
    const [error, setError] = useState("");
    const { heading, panel } = useChoiceFocus(obscured);
    const handleMove = (position, change) => {
        const next = [...cards];
        [next[position], next[position + change]] = [next[position + change], next[position]];
        setCards(next);
        setError("");
    };
    const handleSubmit = () => { setError(""); onChoose(cards.map(({ id }) => id), setError); };
    return <ChoicePanel ref={panel} aria-labelledby="reorder-heading">
        <ChoiceHeader><span>스페셜 능력 · 영웅</span>
            <h2 id="reorder-heading" ref={heading} tabIndex={-1}>재배치 <small>Reorder</small></h2></ChoiceHeader>
        <p>다음에 나올 카드 세 장의 순서를 정하세요.</p>
        <ChoiceGrid role="group" aria-label="덱에서 나올 순서">{cards.map((card, position) => <ReorderSlot key={card.id}>
            <strong>{position + 1}번째</strong><PlayingCard card={card} />
            <ReorderButtons>
                <Button type="button" aria-label={`${describeCard(card)} 앞으로`} disabled={disabled || position === 0} onClick={() => handleMove(position, -1)}><ArrowLeft size={16} /></Button>
                <Button type="button" aria-label={`${describeCard(card)} 뒤로`} disabled={disabled || position === 2} onClick={() => handleMove(position, 1)}><ArrowRight size={16} /></Button>
            </ReorderButtons>
        </ReorderSlot>)}</ChoiceGrid>
        <Muted as="small">원래 순서대로 확정할 수 있습니다. 카드 세 장은 모두 공용 덱에 남습니다.</Muted>
        {error && <Notice role="alert">{error}</Notice>}
        <Button $primary type="button" disabled={disabled} onClick={handleSubmit}>{busy ? "순서 확인 중…" : "순서 확정"}</Button>
    </ChoicePanel>;
};

export const GameAbilities = ({ view, me, other, selected, item, targetCards, hand, round, disabled, busy, instant, settings,
    choiceObscured, reroll, rerolled, onReroll, onSelect, onAdjust, onCancel, onUse, onChoose, onHelp }) => {
    const [tab, setTab] = useState(settings.abilities ? NORMAL_ABILITY : SPECIAL_ABILITY);
    const categoryLabel = ABILITY_LABELS[tab];
    const { choice, remaining, used, special } = view;
    const showSpecial = tab === SPECIAL_ABILITY;
    const primary = showSpecial ? special : { items: groupAbilities(view.items), used };
    const chosen = primary.used[me.id];
    const count = showSpecial ? primary.items.reduce((sum, current) => sum + BigInt(current.count), 0n).toLocaleString("ko-KR") : formatChips(remaining[me.id]);
    const items = chosen && !primary.items.some(({ type }) => type === chosen)
        ? [...primary.items, { type: chosen, id: `used-${chosen}`, count: 0 }] : primary.items;
    const ability = item && abilityDefinition(item.type, round.rulesVersion);
    const canConfirm = item && !disabled && !item.reason && (!item.cardIds || (item.type === "fusion" ? targetCards.pair?.length === 2 : targetCards.mine)) &&
        (!item.otherCardIds || targetCards.theirs) && (ability.selection !== "number" || selected.adjustment != null);
    if (choice?.ability === "reorder") return choice.options
        ? <Reorder key={choice.options[0].id} options={choice.options} disabled={disabled} busy={busy} obscured={choiceObscured} onChoose={onChoose} />
        : <AbilityPanel><Muted role="status">{other.name}님이 덱의 다음 세 장을 재배치하고 있습니다.</Muted></AbilityPanel>;
    if (choice?.ability === SPECIAL_CHOICE) {
        return choice.options && hand ? <SpecialChoice key={choice.options[0].id} options={choice.options} round={round} hand={hand} player={me.id}
            disabled={disabled} busy={busy} obscured={choiceObscured} instant={instant} onChoose={onChoose} />
            : <AbilityPanel><Muted role="status">{other.name}님이 스페셜 선택으로 카드 세 장 중 한 장을 고르고 있습니다.</Muted></AbilityPanel>;
    }
    return <AbilityPanel aria-labelledby="abilities-title"><Stack>
        <InventoryHead><h2 id="abilities-title">능력 카드</h2><Muted as="small">{categoryLabel} {count}개 보유</Muted></InventoryHead>
        {choice ? <Stack>
            {choice.options ? <>
                <p id="choose-card-title">두 카드 중 가져갈 한 장을 선택하세요. {round.rulesVersion >= ABILITY_REWORK_VERSION
                    ? "나머지 카드는 상대에게 공개로 지급됩니다." : "나머지 카드는 버려집니다."}</p>
                <Cards role="group" aria-labelledby="choose-card-title">{choice.options.map((card, index) => <Candidate key={card.id}
                    type="button" disabled={disabled} aria-label={`${index + 1}번 ${describeCard(card)} 선택`} $animate={!instant} onClick={() => onChoose(card.id)}>
                    <PlayingCard card={card} animal={round.cardStyles?.[me.id]?.[cardStyleSlot(card)]} />
                </Candidate>)}</Cards>
            </> : <Muted role="status">{other.name}님이 카드 한 장을 고르고 있습니다.</Muted>}
        </Stack> : <>
            <Categories role="group" aria-label="능력 분류">
                {Object.entries(ABILITY_LABELS).map(([category, label]) =>
                    <Button key={category} aria-pressed={tab === category} onClick={() => { setTab(category); onCancel(); }}>{label}</Button>)}
            </Categories>
            <Muted as="small">{chosen ? `이번 라운드에 ${abilityDefinition(chosen, round.rulesVersion).name} 사용 완료` : "내 카드 차례에 분류별 한 번 사용"}{!showSpecial && ` · 상대 랜덤 능력 ${remaining[other.id]}개`}</Muted>
            {items.length > 0 && <AbilityRail key={rerolled && !showSpecial ? "replaced" : tab} role="group" aria-label={`${categoryLabel} 카드`}>
                {items.map((entry, index) => <AbilityCard key={entry.type} type={entry.type} rulesVersion={round.rulesVersion} count={entry.count} selected={item?.id === entry.id}
                    revealDelay={rerolled && !showSpecial && !instant ? index * 45 : undefined}
                    reason={entry.reason ?? (entry.count === 0 ? "이번 라운드에서 이미 사용했습니다." : disabled ? "현재 카드 조작이 잠겨 있습니다." : undefined)}
                    pending={busy && item?.id === entry.id} consumed={entry.type === chosen && entry.count === 0}
                    onSelect={() => onSelect(entry.id)} onInfo={onHelp} />)}
            </AbilityRail>}
            {!items.length && <Muted as="small">{showSpecial ? "보유한 스페셜 능력이 없습니다."
                : settings.abilities ? "보유한 랜덤 능력이 없습니다." : "이 게임은 랜덤 능력 지급이 꺼져 있습니다."}</Muted>}
            {reroll && !showSpecial && <RerollPanel aria-label="랜덤 능력 전체 재추첨">
                <div>
                    <strong>랜덤 능력 전체 재추첨</strong>
                    <Muted as="small" role="status">{rerolled && `${ABILITY_REROLL_COST}칩 차감 · `}{reroll.remaining ? `${ABILITY_REROLL_COST}칩 · 플레이어별 게임당 1회` : "남은 횟수 0/1"}</Muted>
                    {reroll.reason && <Muted as="small" id="ability-reroll-reason">{reroll.reason}</Muted>}
                </div>
                {reroll.remaining > 0 && <Button type="button" aria-haspopup="dialog" aria-describedby={reroll.reason ? "ability-reroll-reason" : undefined}
                    disabled={disabled || !!reroll.reason} onClick={onReroll}>전체 재추첨</Button>}
            </RerollPanel>}
            {item && <Confirm role="group" aria-label={`${categoryLabel} 사용 확인`}>
                <strong>{ability.name}</strong><p>{ability.help}</p>
                {showSpecial && <Muted as="small">{ability.safe ? "한 개를 예약합니다. 정상 정산에서 미발동하면 반환합니다. 폴드와 게임 취소에는 소모가 확정됩니다."
                    : "확정하면 보관함에서 한 개를 사용합니다."}</Muted>}
                {item.reason && <Muted as="small">{item.reason}</Muted>}
                {ability.selection === "number" && hand && <PrecisionInput hand={hand} target={round.targetScore} event={round.event}
                    adjustment={selected.adjustment} onAdjust={onAdjust} disabled={disabled} />}
                {(item.cardIds || item.otherCardIds) && <p role="status">
                    {item.cardIds && (item.type === "fusion" ? `테이블에서 내 공개 카드 두 장을 선택하세요. ${targetCards.pair?.length ?? 0}/2`
                        : targetCards.mine ? `내 카드 ${describeCard(targetCards.mine)}` : "테이블에서 내 공개 카드를 선택하세요.")}
                    {item.otherCardIds && (targetCards.theirs ? ` 상대 카드 ${describeCard(targetCards.theirs)}` : " 테이블에서 상대 공개 카드를 선택하세요.")}
                </p>}
                {hand && <CardPreview hand={hand} round={round} type={ability.id} targetCards={targetCards} />}
                <Row><Button type="button" onClick={onCancel}>선택 취소</Button>
                    <Button type="button" $primary disabled={!canConfirm} onClick={() => onUse(selected, ability)}>{waitsForCards(item.type) ? "후보 카드 보기"
                        : item.type === "fusion" ? "융합 확정" : `${categoryLabel} 사용`}</Button></Row>
            </Confirm>}
        </>}
    </Stack></AbilityPanel>;
};

const AbilityPanel = styled(Panel)`padding: clamp(8px, 2vw, 14px); > div { gap: 8px; }`;
const InventoryHead = styled.div`
    display: flex; justify-content: space-between; gap: 5px 12px; align-items: baseline; flex-wrap: wrap;
    h2 { font-size: 1rem; }
`;
const Categories = styled.div`
    display: flex; flex-wrap: wrap; gap: 6px;
    button { padding-inline: 12px; font-size: .875rem; }
    button[aria-pressed="true"] { color: ${({ theme }) => theme.primary}; border-color: currentColor; }
`;
const AbilityRail = styled.div`
    display: grid; grid-auto-flow: column; grid-auto-columns: clamp(145px, 47%, 164px); justify-content: start;
    gap: 8px; padding: 5px 4px 8px; overflow-x: auto; scroll-snap-type: x proximity; scrollbar-width: thin;
    > article { scroll-snap-align: start; }
`;
const RerollPanel = styled.section`
    display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 8px 14px;
    border-top: 1px solid ${({ theme }) => theme.border}; padding: 10px 2px 0;
    > div { display: grid; gap: 3px; }
    strong { font-size: .875rem; }
`;
const Confirm = styled(Stack)`background: ${({ theme }) => theme.bg}; border-radius: 8px; padding: 10px; gap: 8px; font-size: .875rem;`;
const PointButton = styled(Button)`
    min-width: 44px; padding: 4px; font-variant-numeric: tabular-nums;
    &[aria-pressed="true"] { color: ${({ theme }) => theme.primary}; border-color: currentColor; }
`;
const appear = keyframes`from { opacity: .3; transform: translateY(6px); } to { opacity: 1; transform: none; }`;
const Candidate = styled(Button)`
    padding: 5px; --card-width: 51px;
    ${({ $animate }) => $animate && css`animation: ${appear} ${motion.card}ms ${motion.ease} both;`}
`;
const ChoicePanel = styled(Panel)`
    display: grid; gap: 10px; min-width: 0; border-color: #c0a4ff84; scroll-margin-top: 1rem;
    @media (max-width: calc(${breakpoint.tablet} - 1px)) { scroll-margin-top: 10rem; }
    p { line-height: 1.55; word-break: keep-all; overflow-wrap: anywhere; }
    > button { justify-self: start; }
`;
const ChoiceHeader = styled.div`
    display: grid; gap: 3px;
    > span { color: #d3baff; font-size: .78rem; font-weight: 700; }
    h2 { display: flex; align-items: center; gap: 7px; }
    h2 svg { color: #d3baff; }
    small { font-size: .75rem; color: ${({ theme }) => theme.muted}; font-weight: 650; }
`;
const ChoiceScores = styled(Row)`
    font-size: .84rem; gap: 5px 16px; color: ${({ theme }) => theme.muted};
    b { margin-left: 3px; color: ${({ theme }) => theme.text}; font-variant-numeric: tabular-nums; }
`;
const ChoiceGrid = styled.div`display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: clamp(4px, 2vw, 12px); max-width: 470px;`;
const ReorderSlot = styled.div`
    display: grid; gap: 6px; justify-items: center; padding: 6px 0; border-radius: 8px; background: ${({ theme }) => theme.raised};
`;
const ReorderButtons = styled.div`
    display: flex; gap: 2px; width: 100%; justify-content: center;
    button { flex: 0 1 44px; min-width: 0; padding-inline: 4px; }
`;
const Forecast = styled(Candidate)`
    display: grid; grid-template-rows: 1fr auto auto; justify-items: center; align-items: start; align-content: start;
    gap: 5px; padding: clamp(5px, 2vw, 12px) 2px; min-width: 0; --card-width: clamp(40px, 14vw, 76px); --card-mark: clamp(1.55rem, 5vw, 2.2rem);
    > strong { font-variant-numeric: tabular-nums; font-size: clamp(.96rem, 3vw, 1.25rem); }
    > strong small { color: ${({ theme }) => theme.muted}; font-size: .66em; font-weight: 650; }
    &[aria-pressed="true"] { border-color: ${({ theme }) => theme.primary}; box-shadow: inset 0 0 0 1px ${({ theme }) => theme.primary}; }
`;
const ForecastStatus = styled.small`
    display: flex; align-items: center; justify-content: center; flex-wrap: wrap; gap: 2px 4px; text-align: center;
    color: ${({ theme, $tone }) => theme[$tone]}; font-size: clamp(.68rem, 2.55vw, .85rem); font-weight: 750; line-height: 1.25; word-break: keep-all;
`;
