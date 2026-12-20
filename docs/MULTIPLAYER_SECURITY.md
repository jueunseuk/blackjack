# 다인용 인증과 데이터 경계

- 비밀번호는 Node.js의 비동기 scrypt로 파생합니다. 사용자별 16바이트 난수 Salt, N=2¹⁷, r=8, p=1을 사용합니다. 비밀번호는 12자 이상이면서 UTF-8에서 128바이트 이하입니다. 등록되지 않은 아이디의 로그인도 동일 비용으로 비교하고 계정 및 요청 출처별 시도를 제한합니다. [Node.js scrypt](https://nodejs.org/api/crypto.html#cryptoscryptpassword-salt-keylen-options-callback) · [OWASP 비밀번호 저장](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html)
- 회원 쿠키에는 계정 UUID와 256비트 난수 토큰이 들어갑니다. Redis에는 토큰의 다이제스트와 만료를 보관합니다. 최신 로그인으로 세션을 교체하고 로그아웃은 저장된 세션을 폐기합니다. HttpOnly, SameSite=Strict와 운영 Secure를 적용합니다.
- 별도의 관전 쿠키는 검증된 방 UUID, 만료와 서명을 갖습니다. 관전 요청은 플레이어의 접속·지갑·게임 상태를 갱신하지 않습니다. 공개 이벤트에서 소유자 전용 후보, 덱 순서, 폐기 카드와 비공개 점수를 필터링합니다.
- 게임·상점·업적 변경은 인증된 ID와 저장된 참가 범위, 권한, 세션 및 리비전을 함께 검사합니다. 지갑 변경과 거래 영수증·지급 표식은 하나의 비교와 저장으로 처리합니다.
- 신규 회원가입에서 고정 플레이어 ID를 받지 않습니다. 운영자 CLI가 별도 식별자를 매핑하며 다른 두 비밀번호를 표준 입력으로 받아 해시로 저장합니다. 일반 HTTP 요청으로 이전을 실행할 수 없습니다. [이전 보호 절차](DATA_MIGRATION_PLAN.md)
