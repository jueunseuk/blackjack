import { useLayoutEffect, useRef } from "react";
import { BookOpen, X } from "lucide-react";
import styled, { keyframes } from "styled-components";

import { ABILITY_CATALOG, ABILITY_LABELS, abilityDefinition, isChoiceAbility, SPECIAL_ABILITY, waitsForCards } from "../../../shared/abilities.js";
import { cardLabel } from "../../../shared/scoring.js";
import { AbilityCard } from "@/components/abilities/AbilityCard";
import { ChainSwapResult } from "@/components/game/ChainSwapResult";
import { Button, motion, Muted, Row } from "@/styles/theme";

const entrance = 160;
const exit = 120;
const readDuration = (event) => ABILITY_CATALOG[event.ability]?.category === SPECIAL_ABILITY ? 5000 : 4000;
export const spotlightDuration = (event) => entrance + readDuration(event) + exit;

export const AbilitySpotlight = ({ event, name, targetName, names, mine, large, rulesVersion, onDismiss, onDetails }) => {
    const dialog = useRef(null);
    const close = useRef(null);
    const outside = useRef(false);
    const ability = abilityDefinition(event.ability, rulesVersion);
    const label = ABILITY_LABELS[ability.category];
    const title = `${name} ${label} 사용`;
    const remaining = readDuration(event);
    useLayoutEffect(() => {
        const element = dialog.current;
        element.showModal();
        close.current.focus({ preventScroll: true });
        return () => element.close();
    }, []);

    const handlePointerDown = (pointer) => {
        const { left, top, right, bottom } = pointer.currentTarget.getBoundingClientRect();
        outside.current = pointer.target === pointer.currentTarget &&
            (pointer.clientX < left || pointer.clientX > right || pointer.clientY < top || pointer.clientY > bottom);
    };
    const handleBackdrop = (click) => {
        if (outside.current && click.target === click.currentTarget) onDismiss();
        outside.current = false;
    };
    const confirmed = event.removedCard ?? event.removed;
    const targets = (event.changed?.map(({ card }) => card) ??
        event.changes?.flatMap(({ cards }) => cards.filter(({ id }) => event.selectedIds?.includes(id) || event.sourceId === id)) ?? [])
        .filter((card) => !card.isHidden);
    if (event.targetCard && !targets.some(({ id }) => id === event.targetCard.id)) targets.push(event.targetCard);
    const summary = event.blocked ? "보호막으로 효과 차단" : event.ability === "reorder" ? "덱의 다음 세 장 순서를 정하는 중"
        : event.ability === "failSafe" ? "다음 일반 히트에 예약"
        : event.ability === "goldenGrace" ? event.pending ? "사용자의 승리 골드 ×3" : "라운드 공통 · 승리 골드 ×3"
        : event.ability === "goldenBlessing" ? "라운드 공통 · 승리 골드 ×2"
        : event.pending ? "대상 예약 · 정상 정산에서 발동 판정" : isChoiceAbility(event.ability)
        ? event.choiceCount ? "후보 세 장 중 한 장을 선택하는 중" : "후보 카드 선택 중"
        : "능력 사용 확정";
    return <Spotlight ref={dialog} aria-label={title} $large={large} $read={remaining}
        onCancel={(cancel) => { cancel.preventDefault(); onDismiss(); }} onPointerDown={handlePointerDown} onClick={handleBackdrop}>
        <div role="status" aria-label={title}>
            <SpotlightHead><div><span>{label}</span><strong>{name}{large ? "" : mine ? " · 내 능력" : " · 상대 능력"}</strong></div></SpotlightHead>
            <CardArea>
                <AbilityCard type={event.ability} rulesVersion={rulesVersion} />
                <Effect><strong>{summary}</strong><p>{ability.help}</p>
                    {targetName && <p>대상 <b>{targetName}</b></p>}
                    {confirmed && !confirmed.isHidden && <p>제거한 공개 카드 <b>{cardLabel(confirmed)}</b></p>}
                    {event.chainSwap && names ? <ChainSwapResult result={event.chainSwap} names={names} /> :
                        !confirmed && targets.length > 0 && <p>관련 공개 카드 <b>{targets.map((card) => cardLabel(card)).join(" · ")}</b></p>}
                </Effect>
            </CardArea>
        </div>
        <Actions>
            <Button onClick={onDetails}><BookOpen size={16} aria-hidden="true" />자세히 보기</Button>
            <Button ref={close} onClick={onDismiss}><X size={17} aria-hidden="true" />{mine && waitsForCards(event.ability) ? "닫고 후보 보기" : "닫기"}</Button>
        </Actions>
        <Timer aria-hidden="true"><span /></Timer>
        <Muted as="small">바깥 화면을 누르거나 Esc를 누르면 닫힙니다.</Muted>
    </Spotlight>;
};

const show = keyframes`from { opacity: 0; transform: translateY(8px) scale(.98); } to { opacity: 1; transform: none; }`;
const hide = keyframes`to { opacity: 0; }`;
const countDown = keyframes`from { transform: scaleX(1); } to { transform: scaleX(0); }`;
const Spotlight = styled.dialog`
    --read: ${({ $read }) => $read}ms;
    --entrance: ${entrance}ms;
    --exit: ${exit}ms;
    position: fixed; inset: 0; margin: auto; width: ${({ $large }) => $large ? "min(calc(100% - 24px), clamp(42rem, 46vw, 64rem))" : "min(calc(100% - 24px), 36rem)"};
    max-width: none; max-height: calc(100dvh - 24px); overflow: auto; overscroll-behavior: contain;
    padding: clamp(14px, 2.5vw, 28px); border: 1px solid ${({ theme }) => theme.border}; border-radius: 15px;
    color: ${({ theme }) => theme.text}; background: ${({ theme }) => theme.surface}; box-shadow: 0 24px 70px #0009;
    &[open] { animation: ${show} var(--entrance) ${motion.ease} both, ${hide} var(--exit) ease-out calc(var(--entrance) + var(--read)) forwards; }
    &::backdrop { background: #090c12b8; }
    > small { display: block; margin-top: 8px; font-size: .78rem; }
    > div[role="status"] { display: grid; gap: 13px; }
`;
const SpotlightHead = styled.div`
    display: grid; padding-bottom: 10px; border-bottom: 1px solid ${({ theme }) => theme.border};
    > div { display: grid; gap: 3px; }
    span { color: ${({ theme }) => theme.warning}; font-size: .8rem; font-weight: 750; }
    strong { font-size: clamp(1.04rem, 1.65vw, 1.65rem); overflow-wrap: anywhere; }
`;
const CardArea = styled.div`
    --ability-name-size: clamp(1.16rem, 1.8vw, 1.6rem);
    --ability-english-size: clamp(.76rem, 1.12vw, .96rem);
    --ability-rarity-size: clamp(.74rem, .95vw, .85rem);
    display: grid; gap: 12px; min-width: 0; align-items: center;
    > article { width: min(100%, 10.5rem); height: auto; }
    > article > div { padding: 8px 10px; }
    @media (max-width: 479px) { > article { width: min(100%, 9.5rem); } }
    @media (min-width: 480px) {
        grid-template-columns: minmax(145px, 32%) minmax(0, 1fr); gap: 18px;
        > article { width: 100%; }
        > article > div > span:nth-child(2) { height: clamp(52px, 8vh, 100px); }
    }
`;
const Effect = styled.div`
    display: grid; gap: 6px; font-size: clamp(.88rem, 1.12vw, 1.16rem); line-height: 1.55; overflow-wrap: anywhere; word-break: keep-all;
    > strong { color: ${({ theme }) => theme.warning}; }
`;
const Actions = styled(Row)`
    justify-content: flex-end; margin-top: 14px; gap: 7px;
    button { font-size: .86rem; padding-inline: 10px; }
`;
const Timer = styled.div`
    height: 3px; margin-top: 12px; overflow: hidden; border-radius: 4px; background: ${({ theme }) => theme.border};
    > span { display: block; height: 100%; background: ${({ theme }) => theme.primary}; transform-origin: left;
        animation: ${countDown} var(--read) linear var(--entrance) both; }
`;
