export declare const ESSENTIAL_TYPES: string[];
/** Dev-type events sent by the SDK itself that skip rules, dedupe and rate limit (C1 §5). */
export declare const MARKER_NAMES: string[];
export interface Rule {
    match: string;
    prefix: boolean;
    action: string;
    max: number;
}
/** A known action with bad fields invalidates the config; an unknown action only needs `match` and is skipped. */
export declare function isValidRule(rule: unknown): boolean;
export declare class Rules {
    private rules;
    private byName;
    private capCounts;
    /** Cap counters stay: a new config in the middle of a session does not reset them. */
    load(rules: unknown): void;
    /** The first rule matching `name`. */
    find(name: string): Rule | undefined;
    capReached(name: string, rule: Rule | undefined): boolean;
    accepted(name: string, rule: Rule | undefined): void;
    resetSession(): void;
}
