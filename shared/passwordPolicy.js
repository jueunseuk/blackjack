export const MAX_PASSWORD_BYTES = 128;
const MIN_PASSWORD_LENGTH = 12;

export const PASSWORD_POLICY_MESSAGE = `비밀번호는 ${MIN_PASSWORD_LENGTH}자 이상, UTF-8 ${MAX_PASSWORD_BYTES}바이트 이하여야 합니다.`;
export const validMemberPassword = (value) => typeof value === "string" && Array.from(value).length >= MIN_PASSWORD_LENGTH &&
    new TextEncoder().encode(value).length <= MAX_PASSWORD_BYTES;
