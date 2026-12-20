import { createHash, randomBytes, randomUUID, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";

import { CHIP_ACCRUAL_INTERVAL } from "../../shared/economy.js";
import { isMultiplayerId } from "../../shared/multiplayer.js";
import { MAX_PASSWORD_BYTES, PASSWORD_POLICY_MESSAGE, validMemberPassword } from "../../shared/passwordPolicy.js";
import { isChipAmount } from "../../shared/settings.js";
import { record } from "../repositories/multiplayer.js";
import { demand } from "../services/roomAuth.js";
import { accrueMember, memberGameScope } from "./wallet.js";

export const SESSION_SECONDS = 7 * 24 * 60 * 60;
export const MEMBER_COOKIE = "blackjack_member";
const SCRYPT_OPTIONS = { N: 2 ** 17, r: 8, p: 1, maxmem: 160 * 1024 * 1024 };
const derive = promisify(scrypt);
const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;
const sessionPattern = /^([a-f0-9-]{36})\.([A-Za-z0-9_-]{43})$/;
const digest = (value) => createHash("sha256").update(value).digest("hex");
const dummyCredential = { salt: "00000000000000000000000000000000", hash: "0".repeat(64) };
const emptyStatistics = { games: 0, rounds: 0, hands: 0, wins: 0, losses: 0, pushes: 0, profit: 0 };

export const fieldsFor = (id) => ({
    user: `user:${id}`, profile: `profile:${id}`, wallet: `wallet:${id}`, inventory: `inventory:${id}`,
    session: `session:${id}`, achievements: `achievements:${id}`, statistics: `statistics:${id}`
});

export const loginName = (value) => typeof value === "string" && /^[A-Za-z0-9_]{4,24}$/.test(value.trim()) ? value.trim().toLowerCase() : null;
const nickname = (value) => {
    if (typeof value !== "string") return null;
    const name = value.trim().normalize("NFC");
    return /^[\p{L}\p{N} _-]{2,16}$/u.test(name) ? name : null;
};
const passwordLength = (value) => typeof value === "string" && Buffer.byteLength(value) <= MAX_PASSWORD_BYTES;
const requirePasswordPolicy = (password) => demand(validMemberPassword(password), "INVALID_PASSWORD", PASSWORD_POLICY_MESSAGE, 400);

export const passwordCredential = async (password) => {
    requirePasswordPolicy(password);
    const salt = randomBytes(16).toString("hex");
    const hash = (await derive(password, Buffer.from(salt, "hex"), 32, SCRYPT_OPTIONS)).toString("hex");
    return { algorithm: "scrypt-v1", salt, hash };
};

const verifyPassword = async (password, credentials = dummyCredential) => {
    const actual = await derive(password, Buffer.from(credentials.salt, "hex"), 32, SCRYPT_OPTIONS);
    return timingSafeEqual(actual, Buffer.from(credentials.hash, "hex"));
};

export const initialAccount = (id, name, login, credentials, chips, now) => {
    const fields = fieldsFor(id);
    return new Map([
        [`login:${login}`, id],
        [fields.user, { schema: 1, createdAt: now, credential: credentials }],
        [fields.profile, { id, name }],
        [fields.wallet, { chips, gold: 0, peak: chips, lastChipHour: Math.floor(now / CHIP_ACCRUAL_INTERVAL) }],
        [fields.inventory, { specialAbilities: {}, cosmetics: { ownedAnimals: [], equippedCardStyles: {}, styleVersion: 0 } }],
        [fields.statistics, emptyStatistics],
        [fields.achievements, { schema: 1, startedAt: now, metrics: {}, claims: {} }]
    ]);
};

const createSession = (id, now) => {
    const raw = randomBytes(32).toString("base64url");
    return { token: `${id}.${raw}`, stored: { digest: digest(raw), expiresAt: now + SESSION_SECONDS * 1000 } };
};

const ownView = (snapshot, fields, account) => {
    const { id, name } = record(snapshot, fields.profile);
    return { profile: { id, name }, wallet: { chips: account.chips, gold: account.gold } };
};

export const createAccounts = ({ repository, initialChips, clock = Date.now }) => {
    const register = async (body, source) => {
        demand(await repository.limit(`signup:${digest(source)}`) <= 5, "RATE_LIMIT", "가입 요청이 너무 많습니다. 잠시 후 다시 시도해 주세요.", 429);
        const login = loginName(body.login);
        const name = nickname(body.nickname);
        demand(Object.keys(body).every((key) => ["login", "nickname", "password", "confirmation"].includes(key)),
            "INVALID_BODY", "가입 항목을 확인해 주세요.", 400);
        demand(login && name && body.confirmation === body.password, "INVALID_ACCOUNT", "아이디, 닉네임과 비밀번호 확인을 확인해 주세요.", 400);
        demand(isChipAmount(initialChips) && initialChips >= 100, "CONFIG", "초기 칩 설정을 확인해 주세요.", 503);
        const credential = await passwordCredential(body.password);
        const now = clock();
        const id = randomUUID();
        const fields = fieldsFor(id);
        const session = createSession(id, now);
        const updates = initialAccount(id, name, login, credential, initialChips, now);
        updates.set(fields.session, session.stored);
        const before = await repository.read([...updates.keys()]);
        demand([...before.values()].every((value) => value === null) && await repository.write(before, updates),
            "REGISTRATION_REJECTED", "가입할 수 없습니다. 입력한 아이디를 다시 확인해 주세요.", 409);
        return { token: session.token, data: { profile: updates.get(fields.profile), wallet: { chips: initialChips, gold: 0 } } };
    };

    const login = async (body, source) => {
        const name = loginName(body.login);
        demand(await repository.limit(`signin:${digest(source)}`) <= 12, "RATE_LIMIT", "로그인 요청이 너무 많습니다. 잠시 후 다시 시도해 주세요.", 429);
        const accountLimit = name ? await repository.limit(`signin-account:${digest(name)}`) : 0;
        demand(accountLimit <= 8, "RATE_LIMIT", "로그인 요청이 너무 많습니다. 잠시 후 다시 시도해 주세요.", 429);
        const id = name ? record(await repository.read([`login:${name}`]), `login:${name}`) : null;
        const fields = id && uuid.test(id) ? fieldsFor(id) : null;
        const account = fields && record(await repository.read([fields.user]), fields.user);
        const acceptable = passwordLength(body.password);
        const matches = await verifyPassword(acceptable ? body.password : "", account?.credential);
        demand(account && acceptable && matches, "BAD_CREDENTIALS", "아이디 또는 비밀번호를 확인해 주세요.", 401);
        const session = createSession(id, clock());
        for (let attempt = 0; attempt < 8; attempt++) {
            const before = await repository.read([fields.user, fields.profile, fields.wallet, fields.session]);
            const current = record(before, fields.user);
            demand(current?.credential?.hash === account.credential.hash, "BAD_CREDENTIALS", "아이디 또는 비밀번호를 확인해 주세요.", 401);
            const wallet = record(before, fields.wallet);
            demand(wallet && record(before, fields.profile), "ACCOUNT_UNAVAILABLE", "계정 데이터를 확인할 수 없습니다.", 503);
            if (await repository.write(before, new Map([[fields.session, session.stored]]))) {
                return { token: session.token, data: ownView(before, fields, wallet) };
            }
        }
        demand(false, "CONFLICT", "다시 로그인해 주세요.", 409);
    };

    const actor = async (token, { accrueChips = true } = {}) => {
        const [, id, secret] = typeof token === "string" && token.match(sessionPattern) || [];
        demand(id && uuid.test(id), "UNAUTHORIZED", "로그인해 주세요.", 401);
        const fields = fieldsFor(id);
        const expected = Buffer.from(digest(secret), "hex");
        for (let attempt = 0; attempt < 12; attempt++) {
            const before = await repository.read([fields.session, fields.profile, fields.wallet]);
            const now = clock();
            const session = record(before, fields.session);
            const valid = typeof session?.digest === "string" && /^[a-f0-9]{64}$/.test(session.digest);
            demand(session?.expiresAt > now && valid && timingSafeEqual(expected, Buffer.from(session.digest, "hex")) &&
                record(before, fields.wallet) && record(before, fields.profile), "UNAUTHORIZED", "다시 로그인해 주세요.", 401);
            const snapshot = accrueChips ? await accrueMember(repository, before, id, fields, now) : before;
            if (snapshot) return { id, before: snapshot, fields, session: before.get(fields.session), data: ownView(snapshot, fields, record(snapshot, fields.wallet)) };
        }
        demand(false, "RETRY", "계정을 다시 불러와 주세요.", 503);
    };

    const changePassword = async ({ id, fields, session }, body) => {
        const { currentPassword, newPassword, confirmation } = body;
        demand(Object.keys(body).every((key) => ["currentPassword", "newPassword", "confirmation"].includes(key)) &&
            [currentPassword, newPassword, confirmation].every((value) => typeof value === "string" && value.length > 0),
            "INVALID_BODY", "현재 비밀번호, 새 비밀번호, 새 비밀번호 확인을 모두 입력해 주세요.", 400);
        demand(newPassword === confirmation, "PASSWORD_CONFIRMATION", "새 비밀번호 확인이 일치하지 않습니다.", 400);
        requirePasswordPolicy(newPassword);

        const before = await repository.read([fields.user, fields.session]);
        const user = record(before, fields.user);
        const expiresAt = record(before, fields.session)?.expiresAt;
        demand(before.get(fields.session) === session && expiresAt > clock() && user?.credential, "UNAUTHORIZED", "다시 로그인해 주세요.", 401);
        demand(await repository.limit(`password-change:${id}`) <= 5, "RATE_LIMIT", "비밀번호 확인 시도가 너무 많습니다. 잠시 후 다시 시도해 주세요.", 429);
        demand(passwordLength(currentPassword) && await verifyPassword(currentPassword, user.credential),
            "CURRENT_PASSWORD_MISMATCH", "현재 비밀번호가 일치하지 않습니다.", 403);
        demand(!Buffer.from(currentPassword).equals(Buffer.from(newPassword)), "PASSWORD_UNCHANGED", "새 비밀번호는 현재 비밀번호와 달라야 합니다.", 400);

        const credential = await passwordCredential(newPassword);
        const updates = new Map([[fields.user, { ...user, credential }], [fields.session, null]]);
        demand(expiresAt > clock() && await repository.write(before, updates), "UNAUTHORIZED", "다시 로그인해 주세요.", 401);
    };

    const logout = async (token) => {
        if (!token) return {};
        for (let attempt = 0; attempt < 8; attempt++) {
            const current = await actor(token).catch((error) => {
                if (error.code === "UNAUTHORIZED") return null;
                throw error;
            });
            if (!current || await repository.write(current.before, new Map([[current.fields.session, null]]))) return {};
        }
        demand(false, "CONFLICT", "다시 로그아웃해 주세요.", 409);
    };

    const resetStatistics = async ({ id, fields, session }, body) => {
        demand(isMultiplayerId(body.requestId) && passwordLength(body.password) && Object.keys(body).every((key) => ["requestId", "password"].includes(key)),
            "INVALID_BODY", "비밀번호와 초기화 요청을 확인해 주세요.", 400);
        demand(await repository.limit(`statistics-reset:${id}`) <= 5, "RATE_LIMIT", "암호 확인 시도가 너무 많습니다. 잠시 후 다시 시도해 주세요.", 429);
        const receipt = `statistics-reset:${id}:${body.requestId}`;
        const original = await repository.read([fields.user]);
        demand(await verifyPassword(body.password, record(original, fields.user)?.credential), "BAD_CREDENTIALS", "비밀번호를 확인해 주세요.", 401);
        for (let attempt = 0; attempt < 8; attempt++) {
            const { before: scope } = await memberGameScope(repository, id);
            const roomId = record(scope, `membership:${id}`);
            const before = await repository.read([fields.session, fields.user, fields.statistics, receipt]);
            demand(before.get(fields.session) === session && record(before, fields.session)?.expiresAt > clock() && before.get(fields.user) === original.get(fields.user),
                "UNAUTHORIZED", "다시 로그인해 주세요.", 401);
            const saved = record(before, receipt);
            if (saved) return saved;
            demand(!roomId || !record(scope, `room:${roomId}`)?.gameId, "GAME_IN_PROGRESS", "참가한 게임을 마친 뒤 기록을 초기화해 주세요.");
            const stats = record(before, fields.statistics);
            const result = { historyGeneration: (stats.historyGeneration ?? 0) + 1 };
            const historyCount = stats.historyCount ?? 0;
            const gameHistoryCount = stats.gameHistoryCount ?? 0;
            const next = { ...emptyStatistics, ...result, historyCount, gameHistoryCount, historyBase: historyCount, gameHistoryBase: gameHistoryCount };
            if (await repository.write(new Map([...scope, ...before]), new Map([[fields.statistics, next], [receipt, result]]))) return result;
        }
        demand(false, "RETRY", "다시 시도해 주세요.", 503);
    };

    const updateProfile = async (current, body) => {
        const name = nickname(body.nickname);
        demand(name && Object.keys(body).length === 1, "INVALID_ACCOUNT", "닉네임을 2~16자로 입력해 주세요.", 400);
        const { fields } = current;
        for (let attempt = 0; attempt < 12; attempt++) {
            const before = await repository.read([fields.session, fields.profile, fields.wallet]);
            demand(before.get(fields.session) === current.session && record(before, fields.session)?.expiresAt > clock(),
                "UNAUTHORIZED", "다시 로그인해 주세요.", 401);
            const profile = { ...record(before, fields.profile), name };
            const next = new Map([[fields.profile, profile]]);
            if (await repository.write(before, next)) {
                before.set(fields.profile, JSON.stringify(profile));
                return ownView(before, fields, record(before, fields.wallet));
            }
        }
        demand(false, "RETRY", "계정 설정을 다시 저장해 주세요.", 503);
    };

    return { register, login, actor, changePassword, logout, updateProfile, resetStatistics };
};
