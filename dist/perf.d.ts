export declare class Perf {
    started: number;
    private frames;
    private frameMsSum;
    private maxFrameMs;
    private bands;
    private sliceFrames;
    private sliceMs;
    private fpsMin;
    private skip;
    private pausedAt;
    constructor();
    reset(now: number): void;
    pause(now: number): void;
    resume(now: number): void;
    skipNextFrame(): void;
    addFrame(frameMs: number): void;
    /** The perf event's fields, or null when the window is too short to report. */
    report(trigger: string, now: number, memMb: number): Record<string, unknown> | null;
    private p95;
}
