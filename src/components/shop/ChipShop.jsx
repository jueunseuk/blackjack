import { useState } from "react";
import { Coins } from "lucide-react";
import { Link } from "react-router-dom";
import styled from "styled-components";

import { CHIP_RESCUE_MIN, CHIP_RESCUE_TARGET, CHIPS_PER_GOLD, exchangeQuote, GOLD_EXCHANGE_PRESETS } from "../../../shared/economy.js";
import { GoldAmount } from "@/components/game/GoldAmount";
import { ChipAccrual } from "@/components/shop/ChipAccrual";
import { formatChips } from "@/constants/app";
import { breakpoint, Button, Input, Muted, Panel, Row, Stack } from "@/styles/theme";

const format = formatChips;

export const ExchangeDetails = ({ quote, wallet }) => <Breakdown>
    <dt>교환 비용</dt><dd>{format(quote.quantity)} 골드</dd>
    <dt>기본 지급</dt><dd>{format(quote.base)}칩</dd>
    <dt>보너스 {quote.percent}%</dt><dd>+{format(quote.bonus)}칩</dd>
    <dt><strong>총 지급</strong></dt><dd><strong>{format(quote.chips)}칩</strong></dd>
    <dt>보유 골드</dt><dd>{format(wallet.gold)} → {format(wallet.gold - quote.quantity)}</dd>
    <dt>보유 칩</dt><dd>{format(wallet.chips)} → {format(BigInt(wallet.chips) + BigInt(quote.chips))}</dd>
</Breakdown>;

const Preset = ({ quote, disabled, onOpen }) => <PresetButton disabled={disabled}
    onClick={() => onOpen({ kind: "exchange", quantity: quote.quantity })}>
    <span><Coins size={15} aria-hidden="true" /> {format(quote.quantity)} 골드</span>
    <strong>{format(quote.chips)}칩</strong>
    <small>기본 {format(quote.base)}칩{quote.percent > 0 && <Bonus> · +{quote.percent}%</Bonus>}</small>
</PresetButton>;

export const ChipShop = ({ wallet, disabled, onOpen, onRefresh }) => {
    const [draft, setDraft] = useState("");
    const quote = exchangeQuote(/^\d+$/.test(draft) ? Number(draft) : 0);
    const friendly = wallet?.economy;
    const handleExchange = (event) => {
        event.preventDefault();
        if (quote && wallet && !disabled && quote.quantity <= wallet.gold) onOpen({ kind: "exchange", quantity: quote.quantity });
    };
    return <Stack>
        <Panel aria-labelledby="chip-balances"><Stack>
            <h2 id="chip-balances">재화 현황</h2>
            {wallet ? <Balances>
                <div><Muted as="small">보유 칩</Muted><strong>{format(wallet.chips)}칩</strong></div>
                <div><Muted as="small">보유 골드</Muted><GoldAmount value={wallet.gold} /></div>
                <ChipAccrual id={wallet.id} {...friendly} observedAt={wallet.observedAt} observedTick={wallet.observedTick} onRefresh={onRefresh} />
            </Balances> : <Muted>입장하면 내 재화와 무료 칩 적립 시간을 확인할 수 있습니다.</Muted>}
        </Stack></Panel>
        <Panel aria-labelledby="chip-exchange"><Stack>
            <Row><h2 id="chip-exchange">골드 코인 교환</h2><Muted as="small">1 골드 = 기본 {CHIPS_PER_GOLD}칩</Muted></Row>
            <Presets>{GOLD_EXCHANGE_PRESETS.map((quantity) => <Preset key={quantity} quote={exchangeQuote(quantity)}
                disabled={disabled || !wallet || quantity > wallet.gold} onOpen={onOpen} />)}</Presets>
            <Custom as="form" onSubmit={handleExchange}>
                <label>교환할 골드 수량<Input type="text" inputMode="numeric" value={draft} disabled={!wallet || disabled}
                    aria-invalid={!!draft && !quote} onChange={(event) => setDraft(event.target.value)} /></label>
                <Button $primary disabled={disabled || !wallet || !quote || quote.quantity > wallet.gold}>교환 확인</Button>
                <Muted as="small" aria-live="polite">{quote && wallet && quote.quantity > wallet.gold ? "교환에 필요한 골드가 부족합니다."
                    : quote ? `총 ${format(quote.chips)}칩 지급 · 보너스 ${quote.percent}%` : draft ? "교환 가능한 양의 정수를 입력해 주세요." : "원하는 수량을 직접 입력할 수 있습니다."}</Muted>
            </Custom>
            <Muted as="small">완료된 교환은 취소하거나 환불할 수 없습니다. <Guide to="/guide/chips">칩 이용 안내</Guide></Muted>
        </Stack></Panel>
        <Panel aria-labelledby="chip-rescue"><Stack>
            <h2 id="chip-rescue">파산 구제</h2>
            <Muted>{friendly && !friendly.rescueAllowed ? "라운드의 베팅과 정산이 끝나면 신청할 수 있습니다."
                : friendly?.rescueEligible ? `보유 칩이 기본 최소 베팅보다 부족합니다. 보유량을 무료로 ${CHIP_RESCUE_TARGET}칩까지 채울 수 있습니다.`
                    : `보유 칩이 ${CHIP_RESCUE_MIN}칩 미만이면 ${CHIP_RESCUE_TARGET}칩까지 무료로 채울 수 있습니다.`}</Muted>
            <div><Button disabled={disabled || !friendly?.rescueEligible} onClick={() => onOpen({ kind: "rescue" })}>파산 구제 신청</Button></div>
        </Stack></Panel>
    </Stack>;
};

const Balances = styled.div`
    display: flex; flex-wrap: wrap; justify-content: space-between; gap: 14px 24px;
    > div { display: grid; align-content: start; gap: 3px; }
`;
const Presets = styled.div`
    display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px;
    @media (min-width: ${breakpoint.mobile}) { grid-template-columns: repeat(3, minmax(0, 1fr)); }
    @media (min-width: ${breakpoint.desktop}) { grid-template-columns: repeat(6, minmax(0, 1fr)); }
`;
const PresetButton = styled(Button)`
    display: grid; align-content: start; justify-content: stretch; gap: 3px; padding: 9px; text-align: start;
    > span { display: flex; align-items: center; gap: 4px; color: ${({ theme }) => theme.warning}; font-size: .875rem; }
    > small { color: ${({ theme }) => theme.muted}; font-size: .75rem; font-weight: 400; }
`;
const Bonus = styled.b`color: ${({ theme }) => theme.primary};`;
const Custom = styled(Row)`
    align-items: end;
    label { display: grid; gap: 4px; flex: 1 1 160px; max-width: 280px; }
    p, small { flex-basis: 100%; }
`;
const Guide = styled(Link)`color: ${({ theme }) => theme.primary}; text-decoration: underline;`;
const Breakdown = styled.dl`
    margin: 0; display: grid; grid-template-columns: 1fr auto; gap: 6px 12px; font-variant-numeric: tabular-nums;
    dt { color: ${({ theme }) => theme.muted}; }
    dd { margin: 0; text-align: end; }
    strong { color: ${({ theme }) => theme.primary}; }
`;
