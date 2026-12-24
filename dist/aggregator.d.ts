import type { Event } from "./events.js";
export declare const RESERVE_BYTES = 200;
type Props = Record<string, unknown>;
export interface Target {
    key: string;
    group: string;
    props: Props;
}
export declare class Aggregator {
    private open;
    private combos;
    private lastSeen;
    isRepeat(event: Event, now: number, windowMs: number): boolean;
    target(reason: string, event: Event): Target;
    openAgg(key: string): Event | undefined;
    register(where: Target, agg: Event): void;
    closeBatch(): void;
    reset(): void;
    static create(event: Event, reason: string, props: Props): Event;
    static merge(agg: Event, event: Event): boolean;
}
/** The per-player rate limit (port of internal/rate_limit.gd). */
export declare class RateLimit {
    private windowStart;
    private count;
    allow(now: number, maxPerSecond: number): boolean;
}
export {};
