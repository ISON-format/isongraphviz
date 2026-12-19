// scripts/corpus-check.mjs runs the corpus against the BUILT dist (`npm run corpus`, used by tools/ci/run-all.sh). This test runs it as a child
// process on the real corpus and on a perturbed scratch copy, so a mismatch can never exit 0.
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const PKG = fileURLToPath(new URL("..", import.meta.url));
const SCRIPT = join(PKG, "scripts", "corpus-check.mjs");
const CORPUS = fileURLToPath(new URL("../../../fixtures/oracles-igdm/", import.meta.url));
const ORACLES = fileURLToPath(new URL("../../../fixtures/oracles/", import.meta.url));     // group C reads ../oracles/ relative to the corpus
const run = (...args: string[]): { status: number | null; out: string } => {
  const r = spawnSync(process.execPath, [SCRIPT, ...args], { encoding: "utf8", cwd: PKG, maxBuffer: 64 * 1024 * 1024 });
  return { status: r.status, out: `${r.stdout}${r.stderr}` };
};

describe("corpus-check.mjs", () => {
  it("the built dist exists (built here when `npm run check` runs the tests before the build)", () => {
    if (!existsSync(join(PKG, "dist", "index.js"))) spawnSync("npm run build", { cwd: PKG, shell: true, stdio: "ignore" });
    expect(existsSync(join(PKG, "dist", "index.js"))).toBe(true);
  }, 120_000);
  it("passes every row of the real corpus and says so", () => {
    const r = run();
    expect(r.out).toContain("rows 853: ok 853, mismatch 0, skipped 0");
    expect(r.status).toBe(0);
  }, 120_000);
  it("a scratch copy passes 853/853; with one expected file perturbed it reports exactly that row, the broken SHA256SUMS, and exits 1", () => {
    const root = mkdtempSync(join(tmpdir(), "igdm-corpus-"));
    const tmp = join(root, "oracles-igdm");
    try {
      cpSync(CORPUS, tmp, { recursive: true });
      cpSync(ORACLES, join(root, "oracles"), { recursive: true });
      expect(run("--corpus", tmp).out).toContain("rows 853: ok 853, mismatch 0, skipped 0");
      writeFileSync(join(tmp, "expected", "S01.record.json"), "{}");
      const r = run("--corpus", tmp);
      expect(r.out).toMatch(/MISMATCH S01 /);
      expect(r.out).toContain("rows 853: ok 852, mismatch 1, skipped 0");
      expect(r.out).toMatch(/SHA256SUMS: 1 problem/);
      expect(r.status).toBe(1);
    } finally { rmSync(root, { recursive: true, force: true }); }
  }, 120_000);
});
