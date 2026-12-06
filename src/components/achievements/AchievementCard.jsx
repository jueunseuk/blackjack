import { Award, Spade, Check, Coins, Layers, Sparkles, Target, Trophy, Users } from "lucide-react";
import styled from "styled-components";

import { ACHIEVEMENT_CATEGORIES, ACHIEVEMENT_SCOPES, ACHIEVEMENT_STATES } from "../../../shared/achievements.js";
import { formatChips } from "@/constants/app";
import { Button, Muted, Panel, Row } from "@/styles/theme";

const icons = { trophy: Trophy, chips: Coins, cards: Spade, target: Target, collection: Layers, team: Users, sparkles: Sparkles, award: Award };
const number = (value) => value == null ? "—" : formatChips(value);
const rewardStatus = { IN_PROGRESS: "달성 대기", COMPLETED: "수령 가능", CLAIMED: "수령 완료" };

export const AchievementCard = ({ item, owner, onClaim, disabled, claiming }) => {
    const { id, name, description, scope, category, icon, status, value, target, percent, reward, members, partnerClaimed } = item;
    const Icon = Object.hasOwn(icons, icon) ? icons[icon] : Trophy;
    const peer = members?.find((member) => member.id !== owner);
    return <Card as="article" aria-labelledby={`achievement-${id}`} $status={status}>
        <Row><Badge $status={status}><Icon size={22} aria-hidden="true" /></Badge>
            <Title><Muted as="small">{ACHIEVEMENT_SCOPES[scope]} · {ACHIEVEMENT_CATEGORIES[category]}</Muted>
                <h2 id={`achievement-${id}`}>{name}</h2></Title></Row>
        <Muted>{description}</Muted>
        <div>
            <ProgressCaption><span>{members ? "공동 진행도" : "진행도"}</span><strong>{value == null ? "관측 기록 없음" : `${number(value)} / ${number(target)} · ${percent}%`}</strong></ProgressCaption>
            <Progress value={percent} max={100} aria-label={`${name} 진행도`} />
            {members?.some((member) => member.value != null) && <Contributions aria-label="플레이어별 기여도">
                {members.map((member) => <div key={member.id}><dt>{member.name}{item.source === "SUM" ? " 기여" : ""}</dt><dd>{number(member.value)}{item.source === "EACH" && ` / ${number(target)}`}</dd></div>)}
            </Contributions>}
        </div>
        {peer && <Muted as="small">내 보상 {rewardStatus[status]} · {peer.name} 보상 {partnerClaimed ? "수령 완료" : status === "IN_PROGRESS" ? "달성 대기" : "미수령"}</Muted>}
        <Footer>
            <Row><Coins size={16} aria-hidden="true" /><strong>{formatChips(reward.amount)}칩</strong></Row>
            {status === "COMPLETED" ? <Button $primary disabled={disabled} onClick={() => onClaim(id)} aria-label={`${name} 보상 받기`}>
                {claiming ? "확인 중…" : "보상 받기"}</Button>
                : <Status>{status === "CLAIMED" && <Check size={15} aria-hidden="true" />}{ACHIEVEMENT_STATES[status]}</Status>}
        </Footer>
    </Card>;
};

const Card = styled(Panel)`
    display: grid; align-content: start; gap: 12px;
    border-color: ${({ theme, $status }) => $status === "COMPLETED" ? theme.primary : theme.border};
`;
const Badge = styled.span`
    display: grid; place-items: center; flex: 0 0 42px; height: 42px; border-radius: 10px;
    background: ${({ theme }) => theme.raised}; color: ${({ theme, $status }) => $status === "COMPLETED" ? theme.primary : theme.muted};
`;
const Title = styled.div`flex: 1; min-width: 0; h2 { line-height: 1.25; }`;
const ProgressCaption = styled(Row)`justify-content: space-between; gap: 3px 10px; font-size: .875rem; font-variant-numeric: tabular-nums;`;
const Progress = styled.progress`display: block; height: 10px; width: 100%; margin-top: 8px; accent-color: ${({ theme }) => theme.primary};`;
const Contributions = styled.dl`
    display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; margin: 10px 0 0; font-size: .875rem;
    div { padding: 6px 8px; background: ${({ theme }) => theme.raised}; border-radius: 6px; overflow-wrap: anywhere; }
    dt { color: ${({ theme }) => theme.muted}; } dd { margin: 0; }
`;
const Footer = styled(Row)`justify-content: space-between; min-height: 44px; border-top: 1px solid ${({ theme }) => theme.border}; padding-top: 8px; > div { color: ${({ theme }) => theme.warning}; }`;
const Status = styled.span`display: inline-flex; align-items: center; gap: 5px; color: ${({ theme }) => theme.muted}; font-size: .875rem;`;
