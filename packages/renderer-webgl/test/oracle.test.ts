// Conformance test: every `gl:` row of fixtures/oracles-gl through the implementation, tier-aware (design 13.2, 13.4, 14 (2)). The SHA256SUMS of the
// corpus is verified first. K rows are the mutation matrix (scripts/mutate.mjs, test/slow/mutants.test.ts); D rows are runtime tests.
import { describe, expect, it } from "vitest";
import * as dl from "isongraph-visualize-display-list";
import * as cv from "isongraph-visualize-display-list/canvas2d";
import * as gl from "../src/index.js";
import { composeWebglRenderer } from "../src/renderer.js";
import { ORACLE_DIR, ORACLE_DIGEST } from "./helpers.js";
import { FUNCTION_GROUPS, HEAVY, UNROUTED, loadOracle, runRow, sumsDigest, verifySums, type GlImpl } from "./oracle/runner.js";

const impl: GlImpl = { ...gl, composeWebglRenderer, dl: { ...dl, ...cv } } as unknown as GlImpl;
const oracle = loadOracle(ORACLE_DIR);

describe("the corpus", () => {
  it("SHA256SUMS verifies and its digest is the reference digest e7717091...", () => {
    expect(verifySums(ORACLE_DIR)).toEqual([]);
    expect(sumsDigest(ORACLE_DIR)).toBe(ORACLE_DIGEST);
  });
  it("has 371 ids", () => { expect(oracle.rows.length).toBe(371); });
});

// audit D21 L-1: the tier loops below register a test only for the three tiers; a function row with another tier would silently never run
const functionRows = oracle.rows.filter((r) => FUNCTION_GROUPS.has(r.group) && !HEAVY.has(r.id));
describe("counters: every function row is registered and none reaches a no-op branch", () => {
  it("186 non-heavy function rows, each of tier core, both or subject (the tiers the loops below run)", () => {
    expect(functionRows.length).toBe(186);
    expect(functionRows.filter((r) => !["core", "both", "subject"].includes(r.tier)).map((r) => r.id)).toEqual([]);
  });
});

for (const t of ["core", "both", "subject"]) {
  describe(`gl: function rows, tier ${t}`, () => {
    for (const row of oracle.rows.filter((r) => FUNCTION_GROUPS.has(r.group) && r.tier === t && !HEAVY.has(r.id))) {
      it(`${row.id}${row.error ? ` -> ${row.error}` : ""}`, async () => { await runRow(impl, oracle, row); });
    }
  });
}

// runs after every row test above (vitest runs a file in order): no id reached a default / no-op branch of the dispatch (audit D21 L-1)
describe("counters after the row tests", () => {
  it("no row id reached the default branch of the H (shaders) or U (renderer rows) dispatch", () => {
    expect(UNROUTED).toEqual([]);
  });
});
