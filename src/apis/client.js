export const api = async (path, { method = "GET", body, signal } = {}) => {
    const deadline = AbortSignal.timeout(8000);
    const response = await fetch(`/api/${path}`, {
        method, signal: signal ? AbortSignal.any([signal, deadline]) : deadline,
        headers: body ? { "Content-Type": "application/json", "X-Blackjack-Request": "1" } : undefined,
        body: body && JSON.stringify(body)
    });
    const result = await response.json();
    if (!result.success) throw Object.assign(new Error(result.error.message), { code: result.error.code, status: response.status });
    return result.data;
};

export const errorText = (error) => error.code ? error.message : "연결이 원활하지 않습니다. 잠시 후 다시 시도해 주세요.";

export const newRequestId = () => {
    if (crypto.randomUUID) return crypto.randomUUID();
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    bytes[6] = (bytes[6] & 15) | 64;
    bytes[8] = (bytes[8] & 63) | 128;
    const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
};
