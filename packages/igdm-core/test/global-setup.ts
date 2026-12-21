// Vitest global setup (audit 40-od20 F-04): the tests that read the built dist (the ./scene load trace, the OD-20 size test, corpus-check)
// need it current, and `npm run check` runs the tests before it builds. This builds a missing or stale dist ONCE, before any test file runs
// (so two test files never race to build), and fails the run when the build fails instead of testing whatever dist is left.
import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const OUTPUTS = [["dist", "index.js"], ["dist", "scene", "index.js"]];
const INPUTS = ["package.json", "tsconfig.json", "tsconfig.build.json"];
const walk = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)]));

/** True when dist/index.js or dist/scene/index.js is missing, or older than a file under src/ or the package and build configuration. */
export function distIsStale(pkg: string): boolean {
  const outs = OUTPUTS.map((p) => join(pkg, ...p));
  if (!outs.every((f) => existsSync(f))) return true;
  const ins = [...walk(join(pkg, "src")), ...INPUTS.map((f) => join(pkg, f)).filter((f) => existsSync(f))];
  return Math.max(...ins.map((f) => statSync(f).mtimeMs)) > Math.min(...outs.map((f) => statSync(f).mtimeMs));
}

export type Build = () => { status: number | null; output: string };
const npmBuild = (pkg: string): Build => () => {
  const r = spawnSync("npm run build", { cwd: pkg, shell: true, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  return { status: r.status, output: `${r.stdout ?? ""}${r.stderr ?? ""}` };
};

/** Builds when stale; throws when the build exits non-zero or leaves dist missing or stale. */
export function ensureFreshDist(pkg: string, build: Build = npmBuild(pkg)): "fresh" | "built" {
  if (!distIsStale(pkg)) return "fresh";
  const r = build();
  if (r.status !== 0) throw new Error(`npm run build failed (exit ${r.status}):\n${r.output}`);
  if (distIsStale(pkg)) throw new Error("npm run build exited 0 but dist is still missing or stale");
  return "built";
}

export default function setup(): void {
  ensureFreshDist(fileURLToPath(new URL("..", import.meta.url)));
}
