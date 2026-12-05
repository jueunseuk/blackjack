import { useEffect, useRef } from "react";
import { ArrowLeftRight, Copy, ListChecks, RefreshCw, Repeat2, Sparkles, Undo2 } from "lucide-react";
import styled, { css, keyframes } from "styled-components";

import { HelpButton } from "@/components/game/HelpButton";
import { Cards, PlayingCard } from "@/components/game/PlayingCard";
import { ABILITIES } from "@/constants/app";
import { breakpoint, Button, motion, Muted, Panel, Row, Stack } from "@/styles/theme";

const icons = { undo: Undo2, redraw: RefreshCw, choice: ListChecks, reverse: Repeat2, swap: ArrowLeftRight, copy: Copy, goldenBlessing: Sparkles };
const describeCard = (card) => `${card.rank} ${card.suit}${card.points == null ? "" : ` · ${card.points}점`}`;

const groupAbilities = (items) => {
    const grouped = new Map();
    for (const item of items) {
        const existing = grouped.get(item.type);
        if (existing) existing.count++;
        else grouped.set(item.type, { ...item, count: 1 });
    }
    return [...grouped.values()];
};

const AbilityTile = ({ item, selected, disabled, onSelect, onHelp }) => {
    const hold = useRef(null);
    const consumedPress = useRef(false);
    const { type, count, reason } = item;
    const ability = ABILITIES[type];
    const Icon = icons[type];
    const handleInfo = () => onHelp({ ability: type, reason });
    const clearHold = () => {
        window.clearTimeout(hold.current?.timer);
        hold.current = null;
    };
    useEffect(() => () => window.clearTimeout(hold.current?.timer), []);
    const handlePressStart = (event) => {
        consumedPress.current = false;
        if (event.pointerType !== "touch") return;
        const { clientX, clientY } = event;
        hold.current = { clientX, clientY, timer: window.setTimeout(() => {
            hold.current = null;
            consumedPress.current = true;
            handleInfo();
        }, 520) };
    };
    const handlePressMove = (event) => {
        if (hold.current && Math.hypot(hold.current.clientX - event.clientX, hold.current.clientY - event.clientY) > 10) clearHold();
    };
    const handleSelect = () => {
        if (!consumedPress.current) onSelect(item.id);
        consumedPress.current = false;
    };
    return <Tile>
        <TileButton type="button" title={reason ?? ability.help} disabled={disabled || !!reason} aria-pressed={selected}
            onPointerDown={handlePressStart} onPointerMove={handlePressMove} onPointerUp={clearHold} onPointerCancel={clearHold} onPointerLeave={clearHold} onClick={handleSelect}>
            <Icon size={17} aria-hidden="true" /><strong>{ability.name}</strong>{count > 1 && <Count>×{count}</Count>}
        </TileButton>
        <HelpButton label={`${ability.name} 도움말`} description={reason ?? ability.help} onClick={handleInfo} align="start" />
    </Tile>;
};

export const GameAbilities = ({ view, me, other, selected, item, targetCards, disabled, instant, onSelect, onCancel, onUse, onChoose, onHelp }) => {
    const { choice, remaining, used } = view;
    const groups = groupAbilities(view.items);
    const canConfirm = !disabled && !item?.reason && (!item?.cardIds || targetCards.mine) && (!item?.otherCardIds || targetCards.theirs);
    const chosen = used[me.id];
    return <AbilityPanel aria-labelledby="abilities-title"><Stack>
        <InventoryHead><h2 id="abilities-title">특수 능력</h2><Muted>내 능력 {remaining[me.id]}개 · 상대 {remaining[other.id]}개</Muted></InventoryHead>
        {chosen && <Muted as="small">이번 라운드에서 {ABILITIES[chosen].name} 사용. 남은 능력은 다음 라운드에서 사용할 수 있습니다.</Muted>}
        {choice ? <Stack>
            {choice.options ? <>
                <p id="choose-card-title">두 카드 중 가져갈 한 장을 선택하세요. 나머지 카드는 버려집니다.</p>
                <Cards role="group" aria-labelledby="choose-card-title">{choice.options.map((card, index) => <Candidate key={card.id}
                    type="button" disabled={disabled} aria-label={`${index + 1}번 ${describeCard(card)} 선택`} $animate={!instant} onClick={() => onChoose(card.id)}>
                    <PlayingCard card={card} />
                </Candidate>)}</Cards>
            </> : <Muted role="status">{other.name}님이 카드 한 장을 고르고 있습니다.</Muted>}
        </Stack> : <>
            {groups.length > 0 && <AbilityGrid>{groups.map((group) => <AbilityTile key={group.type} item={group} selected={item?.id === group.id}
                disabled={disabled} onSelect={onSelect} onHelp={onHelp} />)}</AbilityGrid>}
            {!groups.length && !chosen && <Muted as="small">보유한 능력이 없습니다.</Muted>}
            {item && <Confirm aria-label="특수 능력 사용 확인">
                <strong>{ABILITIES[item.type].name}</strong>
                <p>{ABILITIES[item.type].help}</p>
                {item.reason && <Muted as="small">{item.reason}</Muted>}
                {item.cardIds && <p role="status">
                    {targetCards.mine ? `내 카드 ${describeCard(targetCards.mine)}` : "테이블에서 내 공개 카드를 선택하세요."}
                    {item.otherCardIds && (targetCards.theirs ? ` · 상대 카드 ${describeCard(targetCards.theirs)}` : " 상대 공개 카드도 한 장 선택하세요.")}
                </p>}
                <Row><Button type="button" onClick={onCancel}>선택 취소</Button>
                    <Button type="button" $primary disabled={!canConfirm} onClick={() => onUse(selected)}>{item.type === "choice" ? "후보 카드 보기" : "능력 사용"}</Button></Row>
            </Confirm>}
        </>}
    </Stack></AbilityPanel>;
};

const AbilityPanel = styled(Panel)`padding: clamp(8px, 2vw, 14px); > div { gap: 8px; }`;
const InventoryHead = styled.div`
    display: flex; justify-content: space-between; gap: 5px 12px; align-items: baseline; flex-wrap: wrap;
    h2 { font-size: 1rem; }
    p { font-size: .8125rem; }
`;
const AbilityGrid = styled.div`
    display: grid; gap: 5px; grid-template-columns: repeat(2, minmax(0, 1fr));
    @media (min-width: ${breakpoint.tablet}) { grid-template-columns: repeat(4, minmax(0, 1fr)); }
`;
const Tile = styled.div`display: grid; grid-template-columns: minmax(0, 1fr) 44px; gap: 3px;`;
const TileButton = styled(Button)`
    min-width: 0; padding: 4px; gap: 3px; color: ${({ theme }) => theme.warning}; background: ${({ theme }) => theme.raised};
    font-size: .8125rem; user-select: none; touch-action: pan-y;
    &[aria-pressed="true"] { border-color: ${({ theme }) => theme.warning}; }
    svg { flex: 0 0 auto; }
`;
const Count = styled.span`font-variant-numeric: tabular-nums; color: ${({ theme }) => theme.text};`;
const Confirm = styled(Stack)`
    background: ${({ theme }) => theme.bg}; border-radius: 8px; padding: 8px; gap: 6px; font-size: .875rem;
`;
const appear = keyframes`from { opacity: .3; transform: translateY(6px); } to { opacity: 1; transform: none; }`;
const Candidate = styled(Button)`
    padding: 5px; --card-width: 51px;
    ${({ $animate }) => $animate && css`animation: ${appear} ${motion.card}ms ${motion.ease} both;`}
`;
