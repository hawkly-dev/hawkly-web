import { Errors } from "./errors.js";
import { type Context } from "./events.js";
import type { Storage } from "./storage.js";
import type { Transport } from "./transport.js";
/** session.json, or session.<n>.json for the other tabs open at the same time. */
export declare const TICKET_FILE: RegExp;
export declare const ticketFileName: (slot: number) => string;
/** 1 s, 2 s, 4 s… up to 5 min, ±20% random (C1 §8). */
export declare function backoffMs(attempt: number): number;
export interface ClientOptions {
    configUrl: string;
    publicKey: string;
    context: Context;
    debug: boolean;
    store: Storage;
    transport: Transport;
    ticketFile?: string;
    liveTickets?: ReadonlySet<string>;
    /** Monotonic ms for scheduling. */
    ticks?: () => number;
    /** Wall clock ms for `t` and `sent_at`. */
    now?: () => number;
    /** For perf.mem_mb; < 0 when unavailable. */
    memoryMb?: () => number;
    warn?: (message: string) => void;
    log?: (message: string) => void;
}
export declare class Client {
    playerId: string;
    sessionId: string;
    sessionIndex: number;
    readonly errors: Errors;
    private readonly configUrl;
    private readonly publicKey;
    private readonly context;
    private readonly debug;
    private readonly store;
    private readonly transport;
    private ticketFile;
    private readonly liveTickets;
    private readonly ticks;
    private readonly now;
    private readonly memoryMb;
    private readonly warn;
    private readonly log;
    private config;
    private settings;
    private etag;
    private fetchedAt;
    private configDue;
    private configInFlight;
    private initialConfigChecked;
    private configFailures;
    private refetchRequestedFor;
    private sessionOpen;
    private clock;
    private resumable;
    private endedTickets;
    private perf;
    private scene;
    private nextSeq;
    private startEvent;
    private startQueued;
    private startedMs;
    private ticketSession;
    private ticketSaved;
    private sessionProps;
    private sessionPropsBytes;
    private buffer;
    private bufferBytes;
    private bufferSince;
    private pending;
    private pendingBytes;
    private queue;
    private queueDirty;
    private dropped;
    private inFlight;
    private nextSend;
    private sendBackoff;
    private sendFailures;
    private lastSendId;
    private sendAttempts;
    private nextJobId;
    private collecting;
    private disabledByIngest;
    private stopped;
    private closed;
    private unloaded;
    private warned;
    private rules;
    private aggregator;
    private eps;
    private weight;
    private consent;
    private forgets;
    private forgetInFlight;
    private forgetSending;
    private nextForget;
    private forgetBackoff;
    constructor(options: ClientOptions);
    /** Loads ids and the saved config and opens the session. False when this build must not collect at all. */
    start(): boolean;
    private openSession;
    /** Active time, session timeout, automatic events, flush timer, config refresh, sends and responses. */
    tick(): void;
    /** Ends the session and hands what fits to keepalive requests; safe to call twice. */
    close(): void;
    /** The tab was hidden: the browser may close or kill it, so the buffer is saved and the oldest batch goes now. */
    onPageHidden(): void;
    /** A result arrived while no frame runs (hidden tab): handle it and send the next batch. */
    pump(): void;
    /** The page is going away (closed, reload, navigation). It may come back from the back/forward cache. */
    onPageUnload(): void;
    /** The page may get another ticket file: another tab can have taken its slot while it was cached. */
    onPageRestored(ticketFile?: string): void;
    private unload;
    /** A batch handed to the browser while online leaves the queue: sending it again next visit would count twice. */
    private sendOnUnload;
    /** Player input. Ends a session that already timed out and opens one with reason resume. */
    onInput(): void;
    onFocus(focused: boolean): void;
    onFrame(frameMs: number): void;
    /** The first known scene only fills in the session_start still queued; later changes send perf and scene. */
    setScene(name: string): void;
    trackEvent(name: unknown, props?: unknown): void;
    trackMetric(name: unknown, value: unknown, props?: unknown): void;
    trackProgress(step: unknown, status: unknown): void;
    trackEconomy(currency: unknown, amount: unknown, flow: "earn" | "spend"): void;
    /** Once per device; kept as pending until the ingest accepts the batch that carries it (C1 §5). */
    trackNewPlayer(): void;
    private newPlayerState;
    private queueNewPlayer;
    private resendPendingNewPlayer;
    private confirmNewPlayer;
    /** A call after a timeout opens a new session (reason resume). */
    private accepting;
    /** Dev events: rule off/cap_session, size, then rule aggregate or the dedupe window, then the rate limit. */
    private queueRegular;
    /** "event" (queue it alone), "agg" (merged into or opened as an agg) or "" (dropped and counted). */
    private admit;
    private aggregate;
    private queueStartEvent;
    /** `stop` comes from a timeout: the end is dated when the session stopped, not now. */
    private endSession;
    private checkSessionTimeout;
    private maybeResume;
    /** Automatic events are essential: no dev rules. Only an error message can be too large. */
    private queueAuto;
    private queuePerf;
    private maybeQueuePerfInterval;
    private takeErrors;
    private push;
    /** Moves the buffered events into a batch waiting to be sent. */
    private flush;
    private makeEntry;
    private enforceQueueLimit;
    private removeEntry;
    private dropEntry;
    private clearQueue;
    private restoreQueue;
    private expireQueue;
    private removeDisabledBuilds;
    private updateQueueExpiration;
    private saveQueue;
    private reject;
    private countDrop;
    private takeDropped;
    private canSend;
    private ingestUrl;
    private maybeSend;
    /** The batch as sent now: sent_at, config_rev and the queue state in health. */
    private stamped;
    private batchHeaders;
    private onResult;
    private onBatchResult;
    /** 413: halves go back to the front of the queue; a lone event is dropped as too_large. */
    private splitOrDrop;
    private retryAfterS;
    private maybeFetchConfig;
    private onConfigResult;
    private applyConfig;
    /** C2 §6, consent (C1 §7) and the player sample (C2 §4) gate collection. */
    private updateCollecting;
    private disableByIngest;
    private stop;
    private loadConfig;
    private saveConfig;
    private queueScope;
    private queuePrefix;
    private ticket;
    private saveTicket;
    /** A timed-out session's end is only in memory: its ticket keeps that exact end until the batch leaves. */
    private keepEndedTicket;
    private removeTickets;
    private crashTickets;
    private liveSessions;
    /**
     * A ticket still open whose tab is gone means that run ended without closing its session: its session_end (crash,
     * t = last_seen) goes in a batch of its own, before the new session.
     */
    private recoverCrashedSessions;
    private rebuildable;
    private queueCrashEnd;
    /** false: nothing more is sent and the queue, tickets and player ID are deleted. true after: a new player. */
    setConsent(granted: boolean): void;
    /** Another tab changed the stored choice. Only a revocation is applied here: it is the one that cannot wait. */
    syncConsent(): void;
    forgetMe(): void;
    setSteamId(steamId: unknown): void;
    /** null or undefined removes the key. */
    setSessionProperty(rawKey: unknown, value: unknown): void;
    private warnSessionProperty;
    private allowed;
    private refreshWeight;
    private removePlayer;
    private maybeSendForget;
    /** 202 done; other 4xx (except 429) drop the request; 429, 5xx and network retry with backoff. */
    private onForgetResult;
    private dropForget;
    private loadOrCreatePlayer;
    private newPlayer;
    private savePlayer;
    private accumulateActive;
    private idleMs;
}
