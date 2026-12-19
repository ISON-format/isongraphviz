// Types of scripts/corpus-lib.mjs for the vitest corpus test.
export declare const CORPUS_DIGEST: string;
export declare const GROUP_COUNTS: Record<string, number>;
export declare const KNOWN_OPS: string[];
export declare function verifyCorpusSums(dir: string): string[];
export declare function readRows(dir: string): Record<string, string>[];
export declare function runCorpus(
  api: unknown,
  helpers: { canonicalBytes: (v: never) => Uint8Array; pyRepr: (x: number) => string },
  dir: string,
  opts?: { only?: string[] },
): Promise<{ results: { id: string; group: string; op: string; ok: boolean; problems: string[] }[] }>;
