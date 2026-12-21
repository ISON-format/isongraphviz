// Types of scripts/corpus-lib.mjs for the vitest corpus test.
export declare const HEADER: string[];
export declare const GROUP_COUNTS: Record<string, number>;
export declare const OUTCOME_COUNTS: Record<string, number>;
export declare const KNOWN_OPS: string[];
export declare const ROW_IDS: string[];
export declare const ROW_IDS_SHA256: string;
export declare function idProblems(rows: Record<string, string>[]): string[];
export declare function selectRows(rows: Record<string, string>[], only: string[] | undefined): { rows: Record<string, string>[]; skipped: number };
export declare function outcomeOf(r: Record<string, string>): string;
export declare function verifyCorpusSums(dir: string): string[];
export declare function readRows(dir: string): Record<string, string>[];
export declare function pathProblem(p: string): string | null;
export declare function rowProblems(r: Record<string, string>): string[];
export declare function restatementProblems(dir: string, rows: Record<string, string>[]): string[];
export declare function corpusProblems(dir: string): string[];
export declare function runRow(mods: { api: unknown; core: unknown; igdm: unknown }, dir: string, r: Record<string, string>): Promise<string[]>;
export declare function runCorpus(
  mods: { api: unknown; core: unknown; igdm: unknown },
  dir: string,
  opts?: { only?: string[] },
): Promise<{ results: { id: string; group: string; op: string; ok: boolean; problems: string[] }[] }>;
