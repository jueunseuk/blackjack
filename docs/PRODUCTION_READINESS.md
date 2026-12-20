# 운영 전환 판단

**운영 공개 완료 · 2026-12-20 KST.** 운영자 보고 기준 `a58c1ae` 회원 서비스가 일반 공개됐고, 기존 두 계정 이전·로그인·자산·멀티플레이와 Linux 5분 cron이 확인됐습니다. 전체 DB 백업·RDB·운영 복원 리허설은 위험 수용으로 생략했습니다. 자동 배포 재개와 Production 브랜치 반영은 아직 승인 대기입니다. 아래 CONDITIONAL GO는 전환 전 리뷰 기록입니다. [실제 운영 이전](DATA_MIGRATION_VERIFICATION.md#실제-운영-결과--2026-12-20) · [운영 공개 후 인계](DEPLOYMENT_RUNBOOK.md#운영-공개-후-인계)

**CONDITIONAL GO · 2026-12-20 KST.** 리뷰 11개 영역을 마쳤습니다. 확인한 CRITICAL 1건, HIGH 6건, MEDIUM 4건, LOW 1건을 수정했습니다. 실제 운영 창에서 입증해야 하는 조건은 아래와 같습니다. [전체 발견 목록과 Phase별 근거](FINAL_CODE_REVIEW.md)

## 운영 담당자가 확인할 조건

| 시점 | 충족할 조건 | 중단 기준 |
|---|---|---|
| 창을 잡기 전 | 미커밋 작업 트리를 포함한 릴리스를 승인하고 회원·호환 legacy 배포를 고정. 운영 접두어, 두 사용자 신원과 서로 다른 로그인·비밀번호를 확인 | 배포 산출물과 리뷰 대상이 다르거나 원래 두 사용자 매핑이 불확실함 |
| 백업 전 | 구 배포의 직접 URL·예약 작업과 쓰기 자격을 차단. 드레인 중 원래 엔진으로 활성 게임을 종료한 뒤 Redis 상태를 frozen으로 확인 | 이전 빌드에 유효한 쓰기 토큰이 남거나 미정산 게임이 있음 |
| 실제 이전 전 | 공급자 전체 백업을 확보해 별도 빈 DB에서 복원·대조. 운영 원본 Dry Run 및 수치와 매핑을 검토하고 쓰기를 별도 승인 | 복구 검증 실패, 알 수 없는 필드, 원본·namespace·계정 충돌 |
| 일반 개방 전 | 인증과 자산의 활성화 전 검증, 보호된 접속에서 두 계정 로그인 및 신규 회원 게임·정산·관전 확인. 방 만료 실행기를 등록하고 오류 관측 담당자 지정 | 인증·지갑·전적 불일치, 보호 불완전, 부하 또는 만료 처리 오류 |

각 조건의 명령, 허용되는 쓰기 주체와 중단 시 복구 경로는 [운영 Runbook](DEPLOYMENT_RUNBOOK.md)에 있습니다. 호환 빌드 이전의 배포에는 이번 Redis 차단이 들어 있지 않으므로 기존 자격 증명 폐기가 필수입니다.

## 최종 검증

| 항목 | 실제 결과 | 범위 |
|---|---|---|
| Vitest | **864/864**, 31개 파일 | Node 24.23.0과 독립 루프백 Redis 7.0.15. 23:35:31 KST 전체 실행 |
| Playwright Chromium | **42/42** | 전체 기존 및 회원 서비스 7.4분. 전체 실행 도중 보완된 회원 서버 경로는 최종 코드로 신규 서버를 띄워 회원 E2E **7/7** 별도 재검증 |
| Playwright Firefox / WebKit | **2/2씩** | 엔진별 모바일 회원가입·세션 복구·로그아웃·로그인 및 4인 공동 정산. Safari 실기기 검증은 별도 |
| 실제 Redis 및 CLI | **통과** | 두 8인 방 경합, 모든 연결이 끊긴 뒤 중복 만료, 동결 중 적립·미정산 팟 보존, 두 계정 이전·재실행·인증 오류와 복구 검증 |
| ESLint / Vite | **모두 통과** | 메인 청크 520.27 kB, gzip 170.64 kB 경고 유지 |
| Git | 브랜치·분기 기준·HEAD 및 작업 트리 대조, 공백 검사 통과 | 추적·미추적 소스 및 문서를 검사. 인덱스에 staged 변경 없음 |

서버·CLI 수정의 주요 위치는 `server/repositories/{maintenance,multiplayer,redis}.js`, `server/controllers/http.js`, `server/multiplayer/{migration,games,actions,rooms,achievements,spectator}.js`, `server/achievements/metrics.js`, `scripts/{migrate-multiplayer,multiplayer-maintenance,expire-multiplayer}.mjs`입니다. 검증 파일은 `tests/integration/multiplayer{Maintenance,Migration,MigrationCli,Load,Games,Accounts}.test.js`와 `tests/unit/multiplayerRules.test.js`입니다.

실제 Upstash 지연·메모리·백업 복원, Vercel 보호 설정과 운영 처리량, 실휴대폰·TV의 절전과 Safari는 현장 검증 사항입니다. 단일 해시를 사용하는 현재 구조에서는 운영 전용 임시 데이터와 영수증의 증가를 측정한 후 보존 비용을 정해야 합니다. 운영 Redis 접근, 운영 이전, 커밋, Push 또는 Production 배포는 수행하지 않았습니다.
