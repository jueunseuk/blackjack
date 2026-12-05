import { IDS } from "../game/betting.js";

export class RoomError extends Error {
    constructor(code, message, status = 409) {
        super(message);
        this.code = code;
        this.status = status;
    }
}

export const demand = (condition, code, message, status) => {
    if (!condition) throw new RoomError(code, message, status);
};

export const authenticate = (state, actor) => {
    demand(IDS.includes(actor?.id) && actor.sid && state?.seats?.[actor.id]?.sid === actor.sid, "UNAUTHORIZED", "다시 입장해 주세요.", 401);
    return actor.id;
};
