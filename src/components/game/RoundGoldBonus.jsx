import { Coins } from "lucide-react";
import styled from "styled-components";

export const RoundGoldBonus = ({ multiplier }) => <Bonus>
    <Coins size="1.05em" aria-hidden="true" />
    <span><small>라운드 공통</small><strong>승리 골드 ×{multiplier}</strong></span>
</Bonus>;

const Bonus = styled.span`
    display: inline-flex; align-items: center; justify-content: center; gap: .55em; color: #ffe0a6; text-align: left;
    > span { display: grid; gap: .08em; }
    small { font-size: .72em; font-weight: 650; }
    strong { line-height: 1.15; white-space: nowrap; font-size: 1em; }
`;
