import type { PropValue, Props } from "./validator.js";
export interface HawklyOptions {
    /** The game's public key (gh_pk_…) and config URL, both on the dashboard. */
    publicKey: string;
    configUrl: string;
    /** A fixed name for this game: separates its data from other games served by the same site. */
    game: string;
    /** Your game's version, as shown in the dashboard. */
    version: string;
    /** For example "phaser 3.90" or "three r170". */
    engine?: string;
    /** Default: true on localhost. A debug build sends every few seconds and is never sampled. */
    debug?: boolean;
    enabled?: boolean;
    /** Collect in automated browsers (navigator.webdriver), which are ignored by default like headless builds. */
    allowAutomation?: boolean;
    /** Tests only: shifts the SDK's wall clock in debug builds. */
    testClockOffsetMs?: number;
}
export declare const isLocalHost: (hostname: string) => boolean;
export declare const Hawkly: {
    /** Call once, when the game loads. Resolves to false when the SDK stays off. Calls made meanwhile are kept. */
    init(options: HawklyOptions): Promise<boolean>;
    event(name: string, props?: Props): void;
    metric(name: string, value: number, props?: Props): void;
    progress(step: string, status: "start" | "complete" | "fail"): void;
    earn(currency: string, amount: number): void;
    spend(currency: string, amount: number): void;
    newPlayer(): void;
    setConsent(granted: boolean): void;
    forgetMe(): void;
    setSteamId(steamId: string): void;
    /** null removes the property. */
    setSessionProperty(key: string, value: PropValue | null): void;
    /** The scene or level the player is in; there is no engine to ask. */
    setScene(name: string): void;
    getPlayerId(): string;
    /** Ends the session and stops the SDK (a game removed from a page that stays open). */
    close(): void;
};
