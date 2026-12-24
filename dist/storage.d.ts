export interface Storage {
    read(name: string): string | null;
    /** False when the browser refused it (quota, blocked). */
    write(name: string, text: string): boolean;
    remove(name: string): void;
    list(): string[];
}
export declare function localStore(backend: globalThis.Storage, prefix: string): Storage;
export declare function memoryStore(items?: Map<string, string>): Storage;
