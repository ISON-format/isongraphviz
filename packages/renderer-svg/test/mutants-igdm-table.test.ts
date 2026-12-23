// Guards the strict J harness (scripts/mutate-igdm.mjs, design 43 section 18.2) without running it: the table has exactly J01-J62, the ids of
// fixtures/oracles-svg-igdm/MUTANTS.tsv, every patch applies exactly `count` times to the CURRENT src/ and changes it, every listed killer is a
// row of the corpus, an oracles-svg row or a T-id of an inline test that exists, and the work-directory guard refuses the repository.
import { readdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { MUTANTS } from "../scripts/mutants-igdm-table.mjs";
import { tIdOf, workDirProblem } from "../scripts/workdir.mjs";
import { ORACLE_DIR, PKG_DIR, REPO_DIR } from "./helpers.js";
import { IGDM_DIR, igdmRows } from "./igdm-helpers.js";

const SRC = join(PKG_DIR, "src");
const tsv = readFileSync(join(IGDM_DIR, "MUTANTS.tsv"), "utf8").split("\n").slice(1).filter((l) => l !== "").map((l) => l.split("\t"));

describe("the J table (scripts/mutants-igdm-table.mjs)", () => {
  it("has J01..J62 once each, in the order of MUTANTS.tsv, each with a description and a patch", () => {
    const ids = Array.from({ length: 62 }, (_, i) => `J${String(i + 1).padStart(2, "0")}`);
    expect(MUTANTS.map((m) => m.id)).toEqual(ids);
    expect(tsv.map((c) => c[0])).toEqual(ids);
    for (const m of MUTANTS) { expect(m.desc, m.id).toBeTruthy(); expect(m.patches.length, m.id).toBeGreaterThan(0); }
  });
  it("every patch applies exactly `count` times to the current src and changes it", () => {
    for (const m of MUTANTS) for (const p of m.patches) {
      const text = readFileSync(join(SRC, p.file), "utf8");
      expect(text.split(p.find).length - 1, `${m.id}: ${p.file}: ${p.find.slice(0, 60)}`).toBe(p.count);
      expect(p.replace, m.id).not.toBe(p.find);
    }
  });
  it("every listed killer exists: a row of this corpus, a row of oracles-svg, or an inline T-id", () => {
    const rows = new Set(igdmRows().map((r) => r.id));
    const svgRows = new Set(readFileSync(join(ORACLE_DIR, "EXPECT.tsv"), "utf8").split("\n").slice(1).map((l) => l.split("\t")[0]));
    const testText = readdirSync(join(PKG_DIR, "test")).filter((f) => f.endsWith(".test.ts")).map((f) => readFileSync(join(PKG_DIR, "test", f), "utf8")).join("\n");
    for (const [id, , killers] of tsv) for (const k of killers!.split(",")) {
      if (/^T-\d\d$/.test(k)) expect(testText.includes(`describe("${k} `), `${id}: ${k}`).toBe(true);
      else if (k.startsWith("oracles-svg:")) expect(svgRows.has(k.slice(12)), `${id}: ${k}`).toBe(true);
      else expect(rows.has(k), `${id}: ${k}`).toBe(true);
    }
  });
  it("the work directory guard refuses the repository and paths inside it; T-ids come from the top-level describe", () => {
    expect(workDirProblem(REPO_DIR, REPO_DIR)).toMatch(/inside/);
    expect(workDirProblem(join(PKG_DIR, "x"), REPO_DIR)).toMatch(/inside/);
    expect(workDirProblem(join(tmpdir(), "renderer-svg-igdm-guard-test-absent"), REPO_DIR)).toBeNull();
    expect(tIdOf(["T-12 DOM adapter", "inner"])).toBe("T-12");
    expect(tIdOf(["oracles-svg-igdm rows"])).toBeUndefined();
  });
});
