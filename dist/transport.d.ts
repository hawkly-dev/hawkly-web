export interface Job {
    id: number;
    kind: "config" | "batch" | "forget";
    method: "GET" | "POST";
    url: string;
    headers: Record<string, string>;
    body?: string;
    /** Compress the body (Content-Encoding is already in the headers). */
    gzip?: boolean;
}
export interface Result {
    id: number;
    kind: Job["kind"];
    /** 0 for a network error. */
    status: number;
    headers: Record<string, string>;
    body: string;
}
export interface Transport {
    submit(job: Job): void;
    poll(): Result[];
    /** Starts a keepalive request at once (the page may be closing). False when it was refused. */
    sendNow(url: string, headers: Record<string, string>, body: string): boolean;
    online(): boolean;
}
export declare class FetchTransport implements Transport {
    /** Set while the tab is hidden: the browser may close or kill it. */
    keepalive: boolean;
    onResult: (() => void) | undefined;
    private done;
    private keepaliveBytes;
    submit(job: Job): void;
    private run;
    poll(): Result[];
    sendNow(url: string, headers: Record<string, string>, body: string): boolean;
    online(): boolean;
}
