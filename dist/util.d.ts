export type Json = string | number | boolean | null | Json[] | {
    [key: string]: Json;
};
export type JsonObject = Record<string, unknown>;
/** https anywhere, plain http only for localhost (as the other SDKs). */
export declare function isAllowedUrl(url: unknown): url is string;
export declare const isObject: (value: unknown) => value is JsonObject;
export declare const isInteger: (value: unknown) => value is number;
export declare function parseJson(text: string | null): unknown;
export declare const clamp: (value: number, min: number, max: number) => number;
export declare const utf8Length: (text: string) => number;
export declare const jsonBytes: (value: unknown) => number;
/** Text limits count code points, not UTF-16 units (C1 §6). */
export declare const codePoints: (text: string) => number;
export declare const cut: (text: string, max: number) => string;
