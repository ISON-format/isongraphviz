// Step 3a (design 43 rev 2, section 3.4 and section 19 item 1), the kit-level part of renderer-core's inline test T-16 (the rest is in
// test/headless-enriched.test.ts): a conformance subject built on createEnrichedHeadlessRenderer gives the same report as the reference subject
// (createHeadlessRenderer) over the whole IGR/1 kit on fixtures/oracles-igr (read only), lifecycle rows L01-L27 included. The kit loads core
// models only, so the two factories must agree on every vector. `createEnrichedHeadlessRenderer` is not a kit subject of record (27 section
// 13.5): this is an equality test, not a conformance claim. In the slow suite because each pass is a whole conformance run.
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { loadCorpus } from "../../src/conformance/node.js";
import { runConformance, type ConformanceSubject } from "../../src/conformance/run.js";
import type { Corpus } from "../../src/conformance/corpus.js";
import { createEnrichedHeadlessRenderer } from "../../src/headless-enriched.js";
import { FIXTURES } from "../helpers.js";
import { referenceSubject } from "../kitHelpers.js";

const SEEDS = [1, 2, 3];
const enrichedSubject = (): ConformanceSubject => ({ manifest: createEnrichedHeadlessRenderer().manifest, create: async () => createEnrichedHeadlessRenderer() });
let cached: Promise<Corpus> | undefined;
const oracle = (): Promise<Corpus> => (cached ??= loadCorpus(join(FIXTURES, "oracles-igr")));

describe("T-16 (kit) a subject built on createEnrichedHeadlessRenderer equals the reference subject over the IGR/1 kit on fixtures/oracles-igr", () => {
  it("the whole kit: the same report (every vector, verdict and detail; level, checked, unchecked, subject), with 0 failures at level 1", async () => {
    const corpus = await oracle();
    const ref = await runConformance(referenceSubject(), corpus, { seeds: SEEDS });
    const rich = await runConformance(enrichedSubject(), corpus, { seeds: SEEDS });
    expect(rich).toEqual(ref);
    expect(rich.results.filter((r) => r.verdict === "fail")).toEqual([]);
    expect(rich.level).toBe(1);
    expect(rich.partial).toBe(false);
  }, 180_000);
  it("the lifecycle rows of oracles-igr (group L): the same results, every one run and none failing", async () => {
    const corpus = await oracle();
    const L = corpus.expect.map((r) => r.id).filter((id) => id[0] === "L");
    expect(L).toHaveLength(31); // L01-L27 with L21b, L24b, L24c, L24d
    const ref = await runConformance(referenceSubject(), corpus, { seeds: SEEDS, only: L });
    const rich = await runConformance(enrichedSubject(), corpus, { seeds: SEEDS, only: L });
    expect(rich.results).toEqual(ref.results);
    const ids = new Set(rich.results.filter((r) => r.id !== "corpus").map((r) => r.id));
    expect([...ids].sort()).toEqual([...L].sort());
    expect(rich.results.filter((r) => r.verdict === "fail")).toEqual([]);
  }, 180_000);
});
