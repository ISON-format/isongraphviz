// Types of scripts/qualify-lib.mjs and scripts/qualify-facts.mjs for the vitest qualification test.
export interface QualRow { set: string; op: string; expect: string; id: string; claimed: boolean | "cross-check"; ok: boolean; problem: string | null; reason?: string }
export declare const EXT_COMMIT: string;
export declare function runQualification(mods: unknown, extDir: string, corpusDir: string): Promise<{ rows: QualRow[] }>;
export declare function countProblems(rows: QualRow[]): string[];
export declare function renderRecord(res: { rows: QualRow[] }, facts: unknown): string;
