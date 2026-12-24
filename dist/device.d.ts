/** The system under the browser: what tells players apart, since os is always "Web". */
export declare function platform(userAgent: string): string;
export declare function deviceInfo(): Record<string, unknown>;
