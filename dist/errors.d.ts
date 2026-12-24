export interface CapturedError {
    kind: "script" | "engine";
    message: string;
    stack?: string;
}
/**
 * The frames of a browser stack, without the "Error: message" header Chrome puts first and without the page's origin
 * (portals serve a game from changing hosts, which would split one error into many groups).
 */
export declare function frames(stack: unknown, origin: string): string;
export declare class Errors {
    private pending;
    private counts;
    private accepted;
    capture(kind: CapturedError["kind"], message: string, stack?: string): void;
    take(): CapturedError[];
    reset(): void;
}
