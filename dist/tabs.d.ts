export interface Slot {
    slot: number;
    /** Slots held by other open tabs. */
    others: number[];
    release(): void;
}
export declare function acquireSlot(prefix: string): Promise<Slot>;
