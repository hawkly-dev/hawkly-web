export declare const PLAYER_PREFIX = "p_";
export declare const SESSION_PREFIX = "s_";
export declare function uuid7(unixMs?: number): string;
export declare const newPlayerId: () => string;
export declare const newSessionId: () => string;
export declare function isValidId(id: unknown, prefix: string): id is string;
