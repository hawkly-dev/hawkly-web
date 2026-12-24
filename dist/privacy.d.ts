import type { Storage } from "./storage.js";
export declare const STEAM_ID_MAX_LENGTH = 32;
export declare const MAX_FORGET_REQUESTS = 16;
export declare const QUEUE_FILE_PREFIX = "queue-v1-";
export interface Forget {
    player_id: string;
    steam_id: string | null;
}
export declare const isValidSteamId: (value: unknown) => value is string;
export declare function loadConsent(store: Storage): boolean;
export declare function saveConsent(store: Storage, granted: boolean): void;
export declare function loadForgets(store: Storage): Forget[];
export declare function saveForgets(store: Storage, requests: Forget[]): boolean;
export declare function forgetUrl(ingestUrl: string): string;
export declare const forgetBody: (request: Forget, sentAt: number) => string;
export declare function removeOtherQueues(store: Storage, currentPrefix: string): void;
