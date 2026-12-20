# 현재 작업

## 2026-12-20 · README 개편 완료

- [README](../README.md)에 화면별 사용 흐름, 플레이·아키텍처 다이어그램, 개발 안내를 반영했습니다. `images/readme/`의 WebP 25장은 루프백에서 실행한 실제 앱과 독립 메모리 저장소를 사용해 캡처했습니다. 네 테스트 계정으로 베팅·능력·정산·관전을 재현하고 390px 모바일 화면도 확인했습니다.
- 15:26 KST · Node 24와 Chromium Playwright로 화면을 캡처했습니다. 로컬 GFM 미리보기에서 WebP 25장 디코딩, 이미지·문서 상대 경로와 목차 앵커 42개, Mermaid 2개를 검증했습니다. GitHub 원격 화면은 게시 후 확인할 범위입니다.

## 2026-12-20 · 운영 문서 정리 완료

- 회원제 멀티플레이의 구조, 규칙, 개발과 운영 절차를 [아키텍처](ARCHITECTURE.md), [게임 규칙](GAME_RULES.md), [개발](DEVELOPMENT.md), [배포](DEPLOYMENT.md)에 정리했습니다.
- 회원 UI/UX와 비밀번호 변경은 저장소 `31a6d8c`에 반영돼 있습니다. 운영 배포 확인은 [운영 기준](DEPLOYMENT.md#운영-기준)의 기록을 따릅니다.
- Markdown 46개와 검증 이미지 76개를 검토해 Markdown 6개로 정리하고 README 링크를 갱신했습니다.
- 15:06 KST · Node 24.23.0에서 `npm run test -- tests/unit/achievements.test.js` 195/195. 업적 기준표 182행의 원본 일치, 문서 상대 링크, Git 변경 경로, `git diff --check`를 확인했습니다.

## 운영에서 남은 확인

- 마지막 운영 보고 이후 Vercel의 실제 Production 배포 SHA와 자동 배포 설정은 후속 릴리스 창에서 확인합니다.
- 운영 RDB 및 전체 복원 리허설을 진행하지 않았습니다. 현재 복구 자료와 복원 검증 범위는 [배포와 운영](DEPLOYMENT.md#데이터-이전-기록)을 기준으로 판단합니다.
- Free Tier 사용량과 Linux cron 성공 주기, 전원 이탈한 방의 정산 지연을 추적합니다. [cron 관측 항목](DEPLOYMENT.md#linux-방-만료-실행기)

## 문서 관리

진행 중인 작업, 실제로 실행한 검증과 미확인 사항을 이 문서에 기록합니다. 완료 뒤에는 계속 적용되는 정책이나 복구에 필요한 결정만 해당 기준 문서에 반영합니다. 이미 끝난 계획서와 검증 이미지는 Git 이력을 사용합니다. 업적 테스트가 읽는 [원본 기준표](ACHIEVEMENTS_V2_REQUIREMENTS.md)는 입력 계약을 보존합니다.
