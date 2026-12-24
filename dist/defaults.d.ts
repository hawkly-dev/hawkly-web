export declare const DEFAULTS: {
    ttl_s: number;
    flush: {
        interval_s: number;
        interval_debug_s: number;
        max_events: number;
        max_bytes: number;
    };
    limits: {
        max_eps_player: number;
        max_event_bytes: number;
        max_props: number;
        dedupe_window_ms: number;
        max_queue_bytes: number;
        max_queue_age_h: number;
    };
    session: {
        timeout_min: number;
        idle_min: number;
        state_save_s: number;
    };
    perf: {
        interval_min: number;
    };
};
export type Settings = typeof DEFAULTS;
