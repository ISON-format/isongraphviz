// The DRAFT oracle corpus fixtures/oracles-igl-igdm/ (design 40 section 6.6), run row by row against src. Every row of EXPECT.tsv runs; nothing
// is skipped; the corpus is checked as a whole first (SHA256SUMS and sidecars, pinned counts, paths, EC restatements). Expected files are never
// regenerated or edited here: a mismatch is a finding.
import * as igdm from "isongraph-visualize-igdm-core";
import * as core from "isongraph-visualize-layout-core";
import { beforeAll, describe, expect, it } from "vitest";
import {
  GROUP_COUNTS, KNOWN_OPS, OUTCOME_COUNTS, corpusProblems, outcomeOf, pathProblem, readRows, restatementProblems, rowProblems, runCorpus, verifyCorpusSums,
} from "../scripts/corpus-lib.mjs";
import * as api from "../src/index.js";
import { CORPUS } from "./helpers.js";

type Result = Awaited<ReturnType<typeof runCorpus>>["results"][number];
let results: Result[] = [];

beforeAll(async () => {
  ({ results } = await runCorpus({ api, core, igdm }, CORPUS));
}, 300_000);

describe("oracle corpus fixtures/oracles-igl-igdm (DRAFT)", () => {
  it("is intact: SHA256SUMS lists every file except tools/ and itself, every digest and every .sha256 sidecar matches", () => {
    expect(verifyCorpusSums(CORPUS)).toEqual([]);
  });
  it("has the pinned 124 rows per group and per (group, op, outcome), only known ops, and no shape problem", () => {
    const rows = readRows(CORPUS);
    expect(rows.length).toBe(124);
    const g: Record<string, number> = {}, o: Record<string, number> = {};
    for (const r of rows) { g[r["group"]!] = (g[r["group"]!] ?? 0) + 1; const k = `${r["group"]} ${r["op"]} ${outcomeOf(r)}`; o[k] = (o[k] ?? 0) + 1; }
    expect(g).toEqual(GROUP_COUNTS);
    expect(o).toEqual(OUTCOME_COUNTS);
    expect(rows.filter((r) => !KNOWN_OPS.includes(r["op"]!))).toEqual([]);
    expect(corpusProblems(CORPUS)).toEqual([]);
    expect(results.length).toBe(124);
  });
  it("fails on an unknown op, a path outside the allowed prefixes and a non-canonical input", () => {
    const row = readRows(CORPUS).find((r) => r["id"] === "EF01")!;
    expect(rowProblems({ ...row, op: "frobnicate" })).toEqual(["unknown op frobnicate"]);
    expect(pathProblem("../oracles-igdm/x.json")).not.toBeNull();
    expect(pathProblem("scenes/../../x.json")).not.toBeNull();
    expect(pathProblem("../oracles-igl/fixed/X01.positions.json")).toBeNull();
    expect(rowProblems({ ...row, input: '{"config": {"width": 900}}' })).toContain("input is not compact JSON with sorted keys");
  });
  it("EC01-EC46 restate the frozen oracles-igl rows exactly (A-03, A-04); a changed restatement is caught", () => {
    const rows = readRows(CORPUS);
    expect(restatementProblems(CORPUS, rows)).toEqual([]);
    const changed = rows.map((r) => (r["id"] === "EC05" ? { ...r, input: r["input"]!.replace('"seed":7', '"seed":8') } : r["id"] === "EC40" ? { ...r, expected: "-", error: "SCENE_MISMATCH/" } : r));
    expect(new Set(restatementProblems(CORPUS, changed).map((p) => p.slice(0, 4)))).toEqual(new Set(["EC05", "EC40"]));
  });
  for (const group of Object.keys(GROUP_COUNTS)) {
    it(`group ${group}: every row matches (bytes, or error class, code and reason; strip law; positive layouts verify and bind)`, () => {
      const mine = results.filter((r) => r.group === group);
      expect(mine.length).toBe(GROUP_COUNTS[group]);
      expect(mine.filter((r) => !r.ok).map((r) => `${r.id}: ${r.problems.join("; ")}`)).toEqual([]);
    });
  }
});
