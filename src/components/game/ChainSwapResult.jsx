import { cardLabel } from "../../../shared/scoring.js";

export const chainSwapDirection = ({ playerId, targetPlayerIds }, names) =>
    [playerId, ...targetPlayerIds, playerId].map((id) => names[id] ?? "참가자").join(" → ");

export const ChainSwapResult = ({ result, names }) => <div>
    <p>{chainSwapDirection(result, names)}</p>
    {result.blockedPlayerId ? <p>{names[result.blockedPlayerId]}의 보호막으로 교환 전체 차단</p> :
        result.moves.map(({ fromId, toId, card }) => <p key={fromId}>{names[fromId]} → {names[toId]} · {cardLabel(card, " ")}</p>)}
</div>;
