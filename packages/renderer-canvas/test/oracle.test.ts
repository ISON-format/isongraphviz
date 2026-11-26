// Conformance test, renderer side: the `both` rows of fixtures/oracles-dl run against the Canvas renderer, and every `subject` row (U) (design 13.3, 14 (2)).
// The function side of the same rows is packages/display-list/test/oracle.test.ts. Heavy rows (the kit run over the IGR/1 corpus, U10-U12) run in
// test/slow/oracle-heavy.test.ts.
import { describe, expect, it } from "vitest";
import * as dl from "isongraph-visualize-display-list";
import * as cv from "isongraph-visualize-display-list/canvas2d";
import { canvasManifest, createCanvasRenderer, createCanvasSubject } from "../src/index.js";
import { ORACLE_DIR } from "./helpers.js";
import { HEAVY, RENDERER_GROUPS, RENDERER_SKIPPED_BY_DESIGN, SKIPPED_BY_DESIGN, UNROUTED, loadOracle, runRow, type RendererImpl } from "./oracle/runner.js";

const impl: RendererImpl = { canvasManifest, createCanvasRenderer, createCanvasSubject, fn: { ...dl, ...cv } } as unknown as RendererImpl;
const oracle = loadOracle(ORACLE_DIR);

const rows = oracle.rows.filter((r) => RENDERER_GROUPS.has(r.group) && (r.tier === "both" || r.group === "U") && !HEAVY.has(r.id));
for (const t of ["both", "subject"]) {
  describe(`dl: renderer rows, tier ${t}`, () => {
    for (const row of rows.filter((r) => r.tier === t)) {
      it(`${row.id}${row.error ? ` -> ${row.error}` : ""}`, async () => {
        const outcome = await runRow(impl, oracle, row);
        // audit D21 V-2 / L-1: a row asserts something on this side, or it is one of the named skips; it never falls through silently
        expect(outcome === SKIPPED_BY_DESIGN, `${row.id} skipped-by-design only if it is in RENDERER_SKIPPED_BY_DESIGN`).toBe(RENDERER_SKIPPED_BY_DESIGN.has(row.id));
        expect(outcome, `${row.id} reached no handler`).not.toBe(UNROUTED);
      });
    }
  });
}

describe("tier bookkeeping", () => {
  it("the renderer rows are the `both` rows (function and subject) and the `subject` rows U01-U09, U13-U21 (U10-U12 are heavy, D rows are runtime)", () => {
    expect(rows.filter((r) => r.tier === "both").length).toBe(oracle.rows.filter((r) => r.tier === "both" && RENDERER_GROUPS.has(r.group)).length);
    expect(rows.filter((r) => r.tier === "subject").map((r) => r.id)).toEqual(["U01", "U02", "U03", "U04", "U05", "U06", "U07", "U08", "U09", "U13", "U14", "U15", "U16", "U17", "U18", "U19", "U20", "U21"]);
    expect([...HEAVY]).toEqual(["U10", "U11", "U12"]);
  });
});

// Audit D21 finding V-2 (reviews/38-runner-audit.md): seven `both` rows asserted nothing on the renderer side (callsRow returned early) but were counted
// as passing. They are now an explicit, named skip: their bytes are asserted by the display-list (function side) runner, and the counts below say so.
describe("renderer side: rows skipped by design (V-2) and counters (L-1)", () => {
  it("the skipped rows are exactly C16 C17 C18 C22 C23 C24 C25 (every one is a `both` C row of the corpus)", () => {
    expect([...RENDERER_SKIPPED_BY_DESIGN]).toEqual(["C16", "C17", "C18", "C22", "C23", "C24", "C25"]);
    for (const id of RENDERER_SKIPPED_BY_DESIGN) {
      const row = oracle.byId.get(id)!;
      expect([row.group, row.tier], id).toEqual(["C", "both"]);
    }
  });
  it("counts: 142 non-heavy renderer rows = 135 that assert on this side + 7 skipped by design; none unrouted", async () => {
    let asserted = 0; const skipped: string[] = [], unrouted: string[] = [];
    for (const row of rows) {
      const outcome = await runRow(impl, oracle, row);
      if (outcome === SKIPPED_BY_DESIGN) skipped.push(row.id); else if (outcome === UNROUTED) unrouted.push(row.id); else asserted++;
    }
    expect(rows.length).toBe(142);
    expect(skipped).toEqual([...RENDERER_SKIPPED_BY_DESIGN]);
    expect(unrouted).toEqual([]);
    expect(asserted).toBe(135);
  }, 120_000);
});
