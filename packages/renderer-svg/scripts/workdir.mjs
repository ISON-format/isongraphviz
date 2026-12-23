// scripts/workdir.mjs — the guards of the strict J mutation runner (scripts/mutate-igdm.mjs, design 43 section 18.2), copied from
// packages/renderer-core/scripts/workdir.mjs with this runner's own marker. The runner deletes its work directory recursively, so it only accepts a
// directory that does not exist, is empty, or carries the marker file the runner itself writes; never the repository or a path inside it, never a
// filesystem root, never a file. Also: the T-id a failing inline test counts for (each inline test is one top-level describe whose title begins
// with its T-id, design 43 section 16).
import { existsSync, readdirSync, statSync } from "node:fs";
import { parse, relative, resolve } from "node:path";

export const WORK_MARKER = ".renderer-svg-igdm-mutants-workdir";

/** null when `dir` may be used (and later deleted) as the work directory, else the reason it may not. */
export function workDirProblem(dir, repoRoot) {
  const d = resolve(dir), root = resolve(repoRoot);
  if (parse(d).root === d) return `${d} is a filesystem root`;
  const rel = relative(root, d);
  if (rel === "" || (!rel.startsWith("..") && !parse(rel).root)) return `${d} is the repository or inside it`;
  if (!existsSync(d)) return null;
  if (!statSync(d).isDirectory()) return `${d} is not a directory`;
  const entries = readdirSync(d);
  if (entries.length === 0 || entries.includes(WORK_MARKER)) return null;
  return `${d} is not empty and was not created by this runner (no ${WORK_MARKER})`;
}

/** The T-id ("T-01".."T-99") that the top-level describe title (ancestors[0]) begins with, else undefined (an unattributed test). */
export function tIdOf(ancestors) {
  const m = /^(T-\d\d)(?:\s|$)/.exec(ancestors[0] ?? "");
  return m ? m[1] : undefined;
}
