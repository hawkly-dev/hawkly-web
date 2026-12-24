export declare const SEQ_SESSION_START = 0;
export declare const SEQ_SESSION_END = 4294967295;
export declare const SEQ_MAX_REGULAR = 4294967294;
export declare const UINT32_MAX = 4294967295;
export declare const SCENE_MAX_LENGTH = 128;
export declare const DROPPED_NAME_MAX_LENGTH = 128;
export declare const TEXT_MAX_LENGTH = 64;
export interface Event {
    type: string;
    seq: number;
    t: number;
    scene: string;
    name?: string;
    [field: string]: unknown;
}
export interface Build {
    version: string;
    engine: string;
    debug: boolean;
}
export interface Dropped {
    name: string;
    reason: string;
    count: number;
}
export interface Context {
    sdk: {
        name: string;
        version: string;
    };
    build: Build;
    device: Record<string, unknown>;
    player_id: string;
    session_id: string;
    session_index: number;
    steam_id?: string;
}
export interface Batch extends Context {
    v: number;
    sent_at: number;
    config_rev: string;
    session_props?: Record<string, unknown>;
    events: Event[];
    health: {
        queue_bytes: number;
        queue_batches: number;
        oldest_age_s: number;
        retries: number;
        dropped: Dropped[];
    };
}
export declare function envelope(context: Context, events: Event[], dropped: Dropped[], sessionProps?: Record<string, unknown>): Batch;
