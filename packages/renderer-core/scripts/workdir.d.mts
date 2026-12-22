// Types of scripts/workdir.mjs for the vitest guard test.
export declare const WORK_MARKER: string;
export declare function workDirProblem(dir: string, repoRoot: string): string | null;
export declare function tIdOf(ancestors: readonly string[]): string | undefined;
