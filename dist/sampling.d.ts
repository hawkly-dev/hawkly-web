import { type JsonObject } from "./util.js";
export declare const playerValue: (salt: string, playerId: string) => number;
/** 0 = out of the sample; > 1 goes in `w`. Debug builds are never sampled. */
export declare function weight(config: JsonObject, playerId: string, debug: boolean): number;
