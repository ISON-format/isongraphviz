// Audit D21 finding S-1 (reviews/38-runner-audit.md): scripts/corpus-check.mjs skipped the 22 rows whose oversize inputs are git-ignored (generated/) in a clean
// clone and exited 0. It must now exit 1 when anything is skipped, unless --allow-skipped is given (then it says how many rows were skipped and exits 0).
// The script runs against the BUILT dist (npm run build first); this test runs it as a child process on the real fixtures/oracles-lod corpus.
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const PKG = fileURLToPath(new URL("..", import.meta.url));
const SCRIPT = join(PKG, "scripts", "corpus-check.mjs");
const CORPUS = fileURLToPath(new URL("../../../fixtures/oracles-lod/", import.meta.url));
const GENERATED_FILES = existsSync(join(CORPUS, "generated", "B01.scene.json"));
const run = (...args: string[]): { status: number | null; out: string } => {
  const r = spawnSync(process.execPath, [SCRIPT, ...args], { encoding: "utf8", cwd: PKG });
  return { status: r.status, out: `${r.stdout}${r.stderr}` };
};

describe("corpus-check.mjs: skipped rows are never silent (audit S-1)", () => {
  it("the built dist exists (the script runs against dist; built here when `npm run check` runs the tests before the build)", () => {
    if (!existsSync(join(PKG, "dist", "index.js"))) spawnSync("npm run build", { cwd: PKG, shell: true, stdio: "ignore" });
    expect(existsSync(join(PKG, "dist", "index.js")), "the build produced no dist/index.js").toBe(true);
  }, 120_000);
  // The 22 rows need git-ignored generated inputs; if a developer has materialized them (python tools/make_oracles.py --materialize generated) there is nothing to skip.
  it.skipIf(GENERATED_FILES)("on the real corpus of a clean clone: default mode prints the number skipped and exits 1", () => {
    const r = run();
    expect(r.out).toMatch(/rows 429: ok 407, mismatch 0, skipped 22/);
    expect(r.out).toMatch(/skipped 22/);
    expect(r.status).toBe(1);
  });
  it.skipIf(GENERATED_FILES)("with --allow-skipped it prints how to materialize the inputs and exits 0", () => {
    const r = run("--allow-skipped");
    expect(r.out).toContain("skipped 22 (generated inputs not stored; see README: python tools/make_oracles.py --materialize generated)");
    expect(r.status).toBe(0);
  });
  it("--allow-skipped does not hide a mismatch: a perturbed scratch copy of the corpus exits 1 in both modes", () => {
    const tmp = mkdtempSync(join(tmpdir(), "lod-corpus-"));
    cpSync(CORPUS, tmp, { recursive: true });
    writeFileSync(join(tmp, "expected", "W01.view.json"), "{}\n");
    for (const extra of [[], ["--allow-skipped"]]) {
      const r = run(tmp, ...extra);
      expect(r.out, extra.join(" ")).toMatch(/mismatch 1\b/);
      expect(r.status, extra.join(" ")).toBe(1);
    }
  });
});
