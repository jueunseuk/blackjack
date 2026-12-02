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
