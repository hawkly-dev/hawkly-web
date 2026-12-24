export declare const PROGRESS_STATUSES: string[];
export type PropValue = string | number | boolean;
export type Props = Record<string, PropValue>;
export declare function checkName(raw: unknown): {
    name: string;
    error: string;
};
export declare function checkPropKey(raw: unknown): {
    key: string;
    error: string;
};
export declare function checkPropValue(value: unknown): string;
export declare function checkProps(props: unknown, maxProps: number): {
    props: Props;
    error: string;
};
