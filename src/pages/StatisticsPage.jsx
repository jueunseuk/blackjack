import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import styled from "styled-components";

import { ABILITY_CATALOG, abilityGuidePath, LEGACY_CHOICE } from "../../shared/abilities.js";
import { cardStyleSlot, DEFAULT_CARD_STYLE } from "../../shared/cosmetics.js";
import { FIRST_MULTIPLAYER_RULES_VERSION } from "../../shared/multiplayer.js";
import { cardLabel } from "../../shared/scoring.js";
import { api, errorText } from "@/apis/client";
import { signedChips } from "@/components/game/ChipAmount";
import { ChainSwapResult } from "@/components/game/ChainSwapResult";
import { Cards, PlayingCard } from "@/components/game/PlayingCard";
import { BLACKJACK_TARGET, eventTitle, NEGATIVE_RANKS, RESULTS, formatChips } from "@/constants/app";
import { useRoom } from "@/contexts/RoomContext";
import { safeEffectText } from "@/game/roundMessages";
import { Button, Muted, Notice, Panel, Row, Stack } from "@/styles/theme";

const metrics = [
    ["chips", "보유 칩"], ["peak", "최고 보유 칩"], ["games", "참여 게임"], ["rounds", "참여 라운드"], ["hands", "완료 핸드"], ["wins", "승리"], ["losses", "패배"],
    ["pushes", "무승부"], ["rate", "승률"], ["blackjacks", "블랙잭"], ["perfectHands", "퍼펙트 핸드"], ["busts", "버스트"],
    ["foldWins", "폴드 승리"], ["foldLosses", "폴드 패배"], ["wagered", "누적 베팅"], ["profit", "누적 손익"],
    ["refills", "이전 충전 횟수"], ["refillChips", "이전 충전량"], ["gold", "보유 골드 코인"], ["goldEarned", "기록 초기화 후 골드 획득"],
    ["abilitiesUsed", "랜덤 능력 사용"], ["specialAbilitiesUsed", "스페셜 능력 사용"], ["eventRounds", "이벤트 적용 라운드"], ["luckyChips", "행운의 숫자 추가 보상"]
];
const winRate = ({ wins, losses, pushes }) => {
    const total = wins + losses + pushes;
    return total ? (wins / total * 100).toFixed(1) : 0;
};
const finishedModes = { fixed: "라운드 지정", endless: "무한", bankruptcy: "파산" };
const finishedReasons = { BANKRUPTCY: "파산으로 종료", ROUND_LIMIT: "지정 라운드 완료", NOT_ENOUGH_PLAYERS: "참가 인원 부족",
    HOST_ENDED: "방장 종료", INITIAL_TIMEOUT: "초기 베팅 시간 초과" };
const ruleLabels = {
    1: "이전 규칙 · 딜러 대결", 2: "2인 대결 규칙", 3: "2인 대결 규칙 · 공통 베팅", 4: "2인 대결 규칙 · 사용자 지정 목표",
    5: "2인 대결 규칙 · 라운드 전략", 6: "2인 대결 규칙 · 단일 핸드", 7: "2인 대결 규칙 · 안전 발동", 8: "2인 대결 규칙 · 스페셜 선택",
    9: "2인 대결 규칙 · 턴 교대", 10: "2인 대결 규칙 · 정산 수수료", 11: "2인 대결 규칙 · 라운드 골드 배율"
};

export const StatisticsPage = () => {
    const { room } = useRoom();

    return <Stack>
        <h1>게임 전적</h1>
        <Panel><Comparisons><caption>누적 기록</caption><thead><tr><th scope="col">항목</th>{room.players.map((player) => <th scope="col" key={player.id}>{player.name}</th>)}</tr></thead>
            <tbody>{metrics.map(([key, label]) => <tr key={key} data-gold={key === "gold" ? "true" : undefined}><th scope="row">{label}</th>{room.players.map((player) => <td key={player.id}>{key === "rate" ? `${winRate(player)}%` : formatChips(player[key] ?? 0)}</td>)}</tr>)}</tbody>
        </Comparisons></Panel>
        {room.multiplayer && <CompletedGames key={`${room.id}:${room.historyGeneration}`} count={room.gameHistoryCount} />}
        <History key={room.historyGeneration ?? 0} players={room.players} generation={room.historyGeneration ?? 0} historyCount={room.historyCount} />
        <div><Button as={Link} to={room.multiplayer ? "/" : room.game ? "/game" : "/lobby"}>테이블로 돌아가기</Button></div>
    </Stack>;
};

const CompletedGames = ({ count }) => {
    const [offset, setOffset] = useState(0);
    const [data, setData] = useState(null);
    const [error, setError] = useState("");
    useEffect(() => {
        const controller = new AbortController();
        api(`statistics/games?offset=${offset}`, { signal: controller.signal }).then((result) => {
            if (!controller.signal.aborted) { setData(result); setError(""); }
        }).catch((failure) => {
            if (!controller.signal.aborted) setError(errorText(failure));
        });
        return () => controller.abort();
    }, [count, offset]);
    return <Panel><Stack>
        <h2>완료한 게임</h2>
        {error && <Notice role="alert">{error}</Notice>}
        {data && !data.games.length && <Muted>완료한 다인용 게임이 없습니다.</Muted>}
        {data?.games.map((game) => <Record key={game.id}>
            <strong>{finishedModes[game.mode]} · {finishedReasons[game.reason]} · {game.participants.length}명 · {game.completedRounds}라운드</strong>
            {game.participants.map(({ name, isMe, bankrupt, stats }, index) => <p key={index}>{name}{isMe && " · 나"}{bankrupt && " · 파산"}
                {` · ${stats.wins ?? 0}승 ${stats.losses ?? 0}패 ${stats.pushes ?? 0}무 · 공동 승리 ${stats.sharedWins ?? 0} · 순손익 ${signedChips(stats.profit ?? 0)}칩`}</p>)}
        </Record>)}
        <Row>{offset > 0 && <Button onClick={() => setOffset((value) => Math.max(0, value - 10))}>이전 게임</Button>}
            {data?.next != null && <Button onClick={() => setOffset(data.next)}>다음 게임</Button>}</Row>
    </Stack></Panel>;
};

const History = ({ players, generation, historyCount }) => {
    const [page, setPage] = useState(0);
    const [attempt, setAttempt] = useState(0);
    const [result, setResult] = useState(null);
    const [error, setError] = useState("");

    useEffect(() => {
        const controller = new AbortController();
        api(`statistics/history?offset=${page}`, { signal: controller.signal }).then((data) => {
            if (!controller.signal.aborted) {
                setResult(data.historyGeneration === generation ? data : null);
                setError("");
            }
        }).catch((failure) => {
            if (!controller.signal.aborted) setError(errorText(failure));
        });
        return () => controller.abort();
    }, [page, attempt, generation, historyCount]);

    const handlePage = (offset) => { setResult(null); setError(""); setPage(offset); };

    return <Panel><Stack><h2>최근 게임 기록</h2>
        {error && <><Notice role="alert">{error}</Notice><Button onClick={() => { setError(""); setAttempt(attempt + 1); }}>다시 시도</Button></>}
        {!error && !result && <Muted role="status">기록을 불러오는 중…</Muted>}
        {result && !result.rows.length && <Muted>완료한 라운드가 없습니다.</Muted>}
        {result?.rows.map((row) => <Record key={`${row.roundId}:${row.playerId}`}>
            <strong>{players.find((player) => player.id === row.playerId || player.legacyId === row.playerId)?.name ?? "내 기록"}{row.sharedWin && " · 공동 승리"}</strong>
            {row.participantNames?.length > 0 && <Muted>당시 참가 {row.participantNames.join(" · ")}</Muted>}
            <Muted>{ruleLabels[row.rulesVersion] ?? (row.rulesVersion >= FIRST_MULTIPLAYER_RULES_VERSION ? "다인용 규칙" : "게임 기록")} · {Number.isFinite(row.time) ?
                <time dateTime={new Date(row.time).toISOString()}>{new Date(row.time).toLocaleString("ko-KR")}</time> : "시각 미기록"}</Muted>
            <Muted>목표 점수 {row.targetScore ?? BLACKJACK_TARGET}점
                {row.decks && ` · ${row.decks}덱`}
                {row.negativeCards === false && " · 마이너스 카드 미사용"}
                {row.negativeCards === true && row.negativeCardCounts && ` · 덱당 ${NEGATIVE_RANKS.map((rank) => `${rank} 카드 ${row.negativeCardCounts[rank]}장`).join(" · ")}`}
            </Muted>
            {(row.event || row.ability || row.specialAbility || row.goldenBlessing || row.goldEarned) && <Muted>
                {[row.event && eventTitle(row.event, { includeLegacyGoldenScore: true }), row.ability && `랜덤 능력 · ${ABILITY_CATALOG[row.ability].name} 사용`,
                    row.specialAbility && `스페셜 능력 · ${ABILITY_CATALOG[row.specialAbility].name} 사용`, row.goldenBlessing && "골드 보상 2배",
                    row.goldEarned && `골드 코인 +${row.goldEarned}개 · 적용 배율 ×${row.goldEarned}`].filter(Boolean).join(" · ")}
            </Muted>}
            {row.ability === LEGACY_CHOICE && <Link to={abilityGuidePath(LEGACY_CHOICE)}>이전 랜덤 선택 규칙</Link>}
            {row.chainSwap && <ChainSwapResult result={row.chainSwap} names={row.chainSwapNames} />}
            {row.initialBet != null && <Muted>초기 {formatChips(row.initialBet)}칩 · 공통 추가 {formatChips(row.additionalBet)}칩 · 전체 베팅 {formatChips(row.totalBet)}칩</Muted>}
            {row.hands.map((hand, index) => <p key={index}>{row.hands.length > 1 && `핸드 ${index + 1} · `}{RESULTS[hand.result]} · {hand.score}점 · {(hand.cards ?? []).map((card) => cardLabel(card)).join(" ")}
                {hand.settlement ? ` · 베팅 ${formatChips(hand.bet)}칩 · 최종 지급액 ${formatChips(hand.paid)}칩 · 순손익 ${signedChips(hand.paid - hand.bet)}칩`
                    : ` · 베팅 ${formatChips(hand.bet)} · 지급 ${formatChips(hand.paid)} · 순손익 ${formatChips(hand.paid - hand.bet)}칩`}</p>)}
            {row.cardStyles && Object.values(row.cardStyles).some((style) => style !== DEFAULT_CARD_STYLE) && <HistoricalCards>
                <summary>당시 카드 디자인</summary>
                {row.hands.map((hand, index) => <Cards key={index}>{(hand.cards ?? []).map((card, cardIndex) =>
                    <PlayingCard key={card.id ?? cardIndex} card={card} animal={row.cardStyles[cardStyleSlot(card)]} />)}</Cards>)}
            </HistoricalCards>}
            {row.hands.map((hand, index) => hand.settlement?.winningProfit > 0 && <Muted as="small" key={`settlement-${index}`}>
                반환 원금 {formatChips(hand.settlement.returnedPrincipal)}칩 · 승리 배당 {formatChips(hand.settlement.winningProfit)}칩
                {hand.luckyBonus > 0 && ` · 그중 행운의 숫자 ${formatChips(hand.luckyBonus)}칩`}
                {hand.settlement.fee > 0 && ` · 정산 수수료 ${signedChips(-hand.settlement.fee)}칩`}
            </Muted>)}
            {row.hands.map((hand, index) => !hand.settlement && Boolean(hand.luckyBonus) && <Muted as="small" key={`lucky-${index}`}>{row.hands.length > 1 && `핸드 ${index + 1} · `}기본 수익 {formatChips(hand.paid - hand.bet - hand.luckyBonus)}칩 · 행운의 숫자 +{formatChips(hand.luckyBonus)}칩</Muted>)}
            {row.hands.map((hand, index) => (hand.precision || hand.insuranceRefund) && <Muted as="small" key={`effects-${index}`}>
                {hand.precision ? `정밀 보정 ${signedChips(hand.precision)}점` : `패배 보험 +${formatChips(hand.insuranceRefund)}칩`}
            </Muted>)}
            {row.erasedCard && <Muted as="small">소거 {cardLabel(row.erasedCard)}</Muted>}
            {row.nullifiedCard && !row.safeEffects && <Muted as="small">무효화 {row.nullifiedCard.rank}{row.nullifiedCard.suit}</Muted>}
            {row.safeEffects?.map((effect) => <Muted as="small" key={effect.type}>{safeEffectText(effect)}</Muted>)}
        </Record>)}
        {page > 0 && <Button onClick={() => handlePage(Math.max(0, page - 20))}>이전 기록 페이지</Button>}
        {result?.next != null && <Button onClick={() => handlePage(result.next)}>다음 기록 페이지</Button>}
    </Stack></Panel>;
};

const Comparisons = styled.table`
    width: 100%; table-layout: fixed; border-collapse: collapse; font-variant-numeric: tabular-nums;
    caption { text-align: left; font-weight: 700; padding-bottom: 12px; }
    th, td { text-align: right; overflow-wrap: anywhere; padding: 7px 3px; border-bottom: 1px solid ${({ theme }) => theme.border}; }
    th:first-child { text-align: left; }
    [data-gold] { color: ${({ theme }) => theme.warning}; }
`;
const Record = styled.article`border-bottom: 1px solid ${({ theme }) => theme.border}; padding-bottom: 12px;`;
const HistoricalCards = styled.details`
    --card-width: 42px;
    > summary { cursor: pointer; color: ${({ theme }) => theme.primary}; }
    > div { justify-content: start; margin-block: 6px; }
`;
