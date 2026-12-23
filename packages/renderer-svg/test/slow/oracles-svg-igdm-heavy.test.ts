// The heavy part of the fixtures/oracles-svg-igdm runner (design 43 section 17.9): SU09, the IGR/1 kit over fixtures/oracles-igr with
// createSvgSubject({svg: {igdm: true}}) (level 2, verdict not fail), and the SD rows with many seeds.
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { runConformance } from "isongraph-visualize-renderer-core";
import { loadCorpus } from "isongraph-visualize-renderer-core/conformance/node";
import { createSvgSubject } from "../../src/index.js";
import { REPO_DIR } from "../helpers.js";
import { igdmRows } from "../igdm-helpers.js";
import { sd01, sd02, sd03 } from "../igdm-diff.js";

describe("oracles-svg-igdm heavy rows", () => {
  it("SU09 the IGR/1 corpus run with createSvgSubject({svg: {igdm: true}}): verdict not fail, level 2", async () => {
    const row = igdmRows().find((r) => r.id === "SU09")!;
    const input = JSON.parse(row.input) as { subject_options: unknown; expect_level: number; expect_verdict_not: string };
    const rep = await runConformance(createSvgSubject(input.subject_options as never) as never, await loadCorpus(join(REPO_DIR, "fixtures", "oracles-igr")), { seeds: [1] });
    expect(rep.verdict).not.toBe(input.expect_verdict_not);
    expect(rep.results.filter((r) => r.verdict === "fail")).toEqual([]);
    expect(rep.level).toBe(input.expect_level);
  });
  const SEEDS = Array.from({ length: 30 }, (_, i) => 100 + i);
  for (const s of SEEDS) {
    it(`SD01 seed ${s}`, async () => { await sd01(s, 20); });
    it(`SD02 seed ${s}`, async () => { await sd02(s, 6); });
    it(`SD03 seed ${s}`, async () => { await sd03(s); });
  }
});
