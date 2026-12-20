import { RoomError } from "../services/roomAuth.js";

// Check the shared switch in the same Redis execution as the first possible write.
export const guardedScript = (script, service) => `
local gate = redis.call("GET", KEYS[2]) or "open"
if not (${service === "migration" ? 'gate == "frozen"' : `gate == "open" or gate == "${service}-open"`}) then return -3 end
${script}`;

export const guardedResult = (value) => {
    if (Number(value) === -3) throw new RoomError("MAINTENANCE", "서비스 전환을 준비 중입니다. 잠시 후 다시 이용해 주세요.", 503);
    return Number(value);
};
