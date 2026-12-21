// scripts/workdir.mjs — the mutation runner's guard for --work (audit 40 F-06): the runner deletes its work directory recursively, so it only
// accepts a directory that does not exist, is empty, or carries the marker file the runner itself writes; never the repository or a path inside
// it, never a filesystem root, never a file.
import { existsSync, readdirSync, statSync } from "node:fs";
import { parse, relative, resolve } from "node:path";

export const WORK_MARKER = ".layout-igdm-mutants-workdir";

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
