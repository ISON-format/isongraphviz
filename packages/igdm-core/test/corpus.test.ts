// The independent oracle corpus fixtures/oracles-igdm/ (design 39 section 11.3), run row by row against src. Every row of EXPECT.tsv runs;
// nothing is skipped; the corpus is verified against its SHA256SUMS and pinned digest first. Group D (seeded differential) is not stored in
// the corpus (README): it is `npm run differential`, which needs the Ext reference and is not part of this suite.
import { canonicalBytes } from "isongraph-visualize-scene-core/primitives";
import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";
import { GROUP_COUNTS, KNOWN_OPS, readRows, runCorpus, verifyCorpusSums } from "../scripts/corpus-lib.mjs";
import * as api from "../src/index.js";
import { pyRepr } from "../src/ison/pyfloat.js";

const CORPUS = fileURLToPath(new URL("../../../fixtures/oracles-igdm/", import.meta.url));
type Result = Awaited<ReturnType<typeof runCorpus>>["results"][number];
let results: Result[] = [];

beforeAll(async () => {
  ({ results } = await runCorpus(api, { canonicalBytes: canonicalBytes as never, pyRepr }, CORPUS));
}, 300_000);

describe("oracle corpus fixtures/oracles-igdm", () => {
  it("is intact: SHA256SUMS verifies every file and sha256(SHA256SUMS) is the pinned digest 4880c016...", () => {
    expect(verifyCorpusSums(CORPUS)).toEqual([]);
  });
  it("has the pinned 768 rows (M 19, H 526, S 61, A 28, C 68, V 66), only known ops, and 39 field-claimed rows", () => {
    const rows = readRows(CORPUS);
    const counts: Record<string, number> = {};
    for (const r of rows) counts[r["group"]!] = (counts[r["group"]!] ?? 0) + 1;
    expect(counts).toEqual(GROUP_COUNTS);
    expect(rows.length).toBe(768);
    expect(rows.filter((r) => r["field_claimed"] === "yes").length).toBe(39);
    expect(results.length).toBe(768);
    expect([...new Set(results.map((r) => r.op))].filter((op) => !KNOWN_OPS.includes(op))).toEqual([]);
  });
  for (const group of Object.keys(GROUP_COUNTS)) {
    it(`group ${group}: every row matches (status, code, step, reason, claimed field, expected bytes)`, () => {
      const mine = results.filter((r) => r.group === group);
      expect(mine.length).toBe(GROUP_COUNTS[group]);
      expect(mine.filter((r) => !r.ok).map((r) => `${r.id}: ${r.problems.join("; ")}`)).toEqual([]);
    });
  }
});
