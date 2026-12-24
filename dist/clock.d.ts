export interface Stop {
    reason: "idle" | "background";
    at: number;
    active_ms: number;
}
export declare class SessionClock {
    started: number;
    focused: boolean;
    activeMs: number;
    private lastTick;
    private lastInput;
    private focusLostAt;
    private activeAtInput;
    private activeAtFocusLost;
    open(now: number): void;
    accumulate(now: number, idleMs: number): void;
    input(now: number, idleMs: number): void;
    setFocus(value: boolean, now: number, idleMs: number): void;
    playing(now: number, idleMs: number): boolean;
    expired(now: number, timeoutMs: number): Stop | null;
}
