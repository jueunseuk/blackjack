import { useState } from "react";
import styled, { keyframes } from "styled-components";

import { SETTLEMENT_FEE_MIN, SETTLEMENT_FEE_PERCENT } from "../../../shared/economy.js";
import { actionDetails } from "@/components/game/actionDetails";
import { HelpButton } from "@/components/game/HelpButton";
import { BET_STEP, formatChips } from "@/constants/app";
import { Button, Input, motion, Muted, Panel, Row, Stack } from "@/styles/theme";

const BetAmount = ({ min, max, start, committed, disabled, label, onSubmit, onCancel }) => {
    const [draft, setDraft] = useState(String(start));
    const amount = Number(draft);
    const valid = Number.isInteger(amount) && amount % BET_STEP === 0 && amount >= min && amount <= max;
    const handleSubmit = (event) => {
        event.preventDefault();
        if (valid && !disabled) onSubmit(amount);
    };
    return <BetStack as="form" onSubmit={handleSubmit} noValidate>
        <AmountField>목표 베팅 금액<Input type="number" inputMode="numeric" min={min} max={max} step={BET_STEP} value={draft}
            onChange={(event) => setDraft(event.target.value)} disabled={disabled} /></AmountField>
        <Row>{[10, 50, 100, 500].map((step) => <ChipButton key={step} type="button" disabled={disabled || amount + step > max}
            onClick={() => setDraft(String(amount + step))}>+{step}</ChipButton>)}</Row>
        <Muted as="small">제안 가능 {formatChips(min)}~{formatChips(max)}칩 · 10칩 단위{committed != null && valid && ` · 추가 차감 ${formatChips(amount - committed)}칩`}</Muted>
        <Row><Button type="submit" $primary disabled={disabled || !valid}>{label}</Button>
            {onCancel && <Button type="button" disabled={disabled} onClick={onCancel}>금액 선택 닫기</Button>}</Row>
    </BetStack>;
};

export const Betting = ({ settings, me, other, starterId, offer, limits, actions, disabled, command, withSettlementFee }) => {
    const canPropose = actions.includes("propose");
    const actor = offer?.playerId ?? starterId;
    const name = actor === me.id ? me.name : other.name;
    return <BetPanel><BetStack>
        <BetHead><h2>초기 베팅</h2><Muted>최소 {formatChips(settings.min)}칩 · 최대 {formatChips(settings.max)}칩</Muted></BetHead>
        {withSettlementFee && <Muted as="small">승리 배당의 {SETTLEMENT_FEE_PERCENT}%를 정산 수수료로 차감합니다. 최소 수수료는 {SETTLEMENT_FEE_MIN}칩입니다.</Muted>}
        {offer ? <Offer $incoming={offer.responderId === me.id}><strong>{name} 제안 · {formatChips(offer.amount)}칩</strong>
            <Muted as="small">{offer.responderId === me.id ? "수락하면 두 플레이어에게 같은 금액이 차감됩니다." : `${other.name}님의 확인을 기다리고 있어요.`}</Muted>
        </Offer> : <Muted>{name}님의 제안 차례입니다. 수락 전에는 칩이 차감되지 않아요.</Muted>}
        {offer && <Row>
            {actions.includes("accept") && <Button $primary disabled={disabled} onClick={() => command("game/bet/accept")}>수락 · {formatChips(offer.amount)}칩</Button>}
            {actions.includes("cancel") && <Button disabled={disabled} onClick={() => command("game/bet/cancel")}>취소</Button>}
        </Row>}
        {canPropose && <BetAmount key={offer?.amount ?? "first"} min={limits.min} max={limits.max} start={offer?.amount ?? 0}
            disabled={disabled} label={offer ? "금액 올리기" : "베팅 제안"} onSubmit={(amount) => command("game/bet/propose", { amount })} />}
        {offer?.responderId === me.id && !canPropose && !disabled && <Muted as="small">두 사람이 감당할 수 있는 한도에서 더 올릴 수 없어요.</Muted>}
    </BetStack></BetPanel>;
};

export const Wagering = ({ frame, me, other, limits, actions, disabled, onAction, onFold, onHelp }) => {
    const [choosing, setChoosing] = useState(false);
    const { stage, turn, offer } = frame;
    const responding = stage === "wager" && offer?.responderId === me.id;
    if (stage !== "wager" && turn?.id !== me.id) return null;

    const callAmount = responding ? limits.callAmount ?? offer.amount - frame.bets[me.id] : 0;
    const choosingAction = responding ? "raise" : "bet";
    const canIncrease = actions.includes(choosingAction);
    const increaseLabel = responding ? "Raise · 레이즈" : "Bet · 추가 베팅";
    const limitReason = frame.individualBets
        ? "개별 베팅이 확정된 이전 라운드에서는 공통 베팅을 더 늘릴 수 없어요."
        : responding ? "최대 베팅 또는 두 사람의 보유 칩 한도여서 더 올릴 수 없어요."
            : "최대 베팅 또는 두 사람의 보유 칩 한도에 도달했어요.";

    return <BetStack as="section" aria-label="공통 추가 베팅">
        {stage === "wager" && <Offer $incoming={responding}>
            <strong>{offer?.playerId === me.id ? me.name : other.name} 요청 · 누적 {formatChips(offer?.amount ?? 0)}칩</strong>
            <Muted as="small">{responding ? `콜 차액 ${formatChips(callAmount)}칩 · 최대 레이즈 ${formatChips(limits.max)}칩` : "상대방이 응답하면 카드 조작을 재개합니다."}</Muted>
        </Offer>}
        {(responding || stage === "player") && <>
            <Row>
                {responding && <ActionRow><Button $primary disabled={disabled || !actions.includes("call")} onClick={() => onAction("call")}>Call · 콜 {formatChips(callAmount)}칩</Button>
                    <HelpButton label="콜 도움말" description={actionDetails.call.description} onClick={() => onHelp({ action: "call", reason: !actions.includes("call") && "콜에 필요한 칩이 부족합니다." })} /></ActionRow>}
                {!choosing && <ActionRow><Button disabled={disabled || !canIncrease} onClick={() => setChoosing(true)}>{increaseLabel}</Button>
                    <HelpButton label={responding ? "레이즈 도움말" : "추가 베팅 도움말"} description={actionDetails[choosingAction].description}
                        onClick={() => onHelp({ action: choosingAction, reason: !canIncrease && limitReason })} /></ActionRow>}
                <ActionRow><Button $danger aria-haspopup="dialog" disabled={disabled || !actions.includes("fold")} onClick={onFold}>Fold · 기권</Button>
                    <HelpButton label="폴드 도움말" description={actionDetails.fold.description} onClick={() => onHelp({ action: "fold" })} /></ActionRow>
            </Row>
            {!disabled && !canIncrease && <Muted as="small">{limitReason}</Muted>}
            {choosing && canIncrease && <BetAmount min={limits.min} max={limits.max} start={limits.min} committed={frame.bets[me.id]}
                disabled={disabled} label={responding ? "레이즈 확정" : "추가 베팅 제안"} onCancel={() => setChoosing(false)}
                onSubmit={(amount) => onAction(choosingAction, amount)} />}
        </>}
    </BetStack>;
};

const enter = keyframes`from { opacity: 0; transform: translateY(5px); } to { opacity: 1; transform: none; }`;
const BetPanel = styled(Panel)`
    position: sticky; bottom: env(safe-area-inset-bottom, 0px); z-index: 1;
    animation: ${enter} ${motion.ui}ms ${motion.ease} both;
`;
const BetStack = styled(Stack)`gap: 9px;`;
const BetHead = styled(Row)`justify-content: space-between;`;
const AmountField = styled.label`display: flex; flex-wrap: wrap; align-items: center; gap: 6px 12px; input { width: min(10rem, 100%); }`;
const ChipButton = styled(Button)`padding-inline: 10px;`;
const ActionRow = styled.span`display: inline-flex; gap: 3px; max-width: 100%;`;
const Offer = styled.div`
    display: grid; gap: 2px; padding: 7px 10px; border-radius: 6px; background: ${({ theme }) => theme.raised};
    border-left: 3px solid ${({ $incoming, theme }) => $incoming ? theme.primary : theme.border};
    animation: ${enter} ${motion.ui}ms ${motion.ease};
`;
