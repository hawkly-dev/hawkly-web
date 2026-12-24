import { type Settings } from "./defaults.js";
import { type JsonObject } from "./util.js";
export declare const CONTRACT_VERSION = 1;
export declare const requestUrl: (configUrl: string, sdkVersion: string, sdkName: string) => string;
/** "" when the body is a usable config. */
export declare function validateConfig(c: unknown): string;
export declare function effectiveSettings(config: JsonObject): Settings;
/** C2 §6. With no config yet, collect with the defaults and send later (C2 §7). */
export declare function collectingAllowed(config: JsonObject, buildVersion: string): boolean;
