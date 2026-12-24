import type { Batch } from "./events.js";
import type { Storage } from "./storage.js";
export interface Entry {
    id: number;
    batch: Batch;
    created: number;
    expires: number;
    bytes: number;
    slot: number;
    /** In memory only: the crash ticket removed once this entry leaves the queue. */
    ticket?: string;
}
export declare class QueueStore {
    private store;
    private prefix;
    private warn;
    private written;
    constructor(store: Storage, prefix: string, warn: () => void);
    /** The saved batches of this scope; `liveSessions` belong to other open tabs, which send their own. */
    load(loadSaved: boolean, now: number, liveSessions: ReadonlySet<string>): Entry[];
    private parse;
    private removeIfExpired;
    save(entries: Entry[]): void;
}
