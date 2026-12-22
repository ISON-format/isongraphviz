// Containment, strip and projection laws (design 41 section 6; T-06, T-07). T-06 reads fixtures/oracles-igr/EXPECT.tsv as input only and claims
// nothing about its expected files.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { buildEnrichedRenderModel } from "../src/enriched.js";
import { buildRenderModel, modelBytes } from "../src/model.js";
import { FIXTURES, read } from "./helpers.js";
import { cread, outcomeOf } from "./enrichedHelpers.js";
import { buildRow, NONE, projectionLawProblems, readRows, stripLawProblems } from "./igrIgdmCorpus.js";

const IGR = join(FIXTURES, "oracles-igr/");

async function result(f: () => Promise<{ bytes: Uint8Array }>): Promise<string> {
  try { return `bytes ${Buffer.from((await f()).bytes).toString("base64")}`; } catch (e) { return `${(e as Error).name} ${outcomeOf(e)}`; }
}

describe("T-06 differential: buildEnrichedRenderModel(s, l, o).model agrees with buildRenderModel(s, l, o) on every oracles-igr input (Law 2)", () => {
  it("every row of fixtures/oracles-igr/EXPECT.tsv that names a scene and a layout, with the row's limits: equal modelBytes or the same error class, code and reason", async () => {
    const lines = readFileSync(join(IGR, "EXPECT.tsv"), "utf8").split("\n").slice(1).filter((l) => l !== "");
    const seen = new Map<string, string>();
    let rowsRun = 0;
    const groups: Record<string, number> = {};
    for (const l of lines) {
      const c = l.split("\t");
      const [id, group, , scene, layout, input] = c as [string, string, string, string, string, string];
      if (!scene || !layout || scene === NONE || layout === NONE) continue;
      rowsRun++;
      groups[group] = (groups[group] ?? 0) + 1;
      const limits = input && input.startsWith("{") ? (JSON.parse(input) as { limits?: unknown }).limits : undefined;
      const key = JSON.stringify([scene, layout, limits ?? null]);
      if (seen.has(key)) continue;
      const s = read(join(IGR, scene)), lay = read(join(IGR, layout));
      const o = limits === undefined ? undefined : { limits: limits as never };
      const core = await result(async () => ({ bytes: modelBytes(await buildRenderModel(s, lay, o)) }));
      const enriched = await result(async () => ({ bytes: modelBytes((await buildEnrichedRenderModel(s, lay, o)).model) }));
      expect(enriched, `${id} ${key}`).toBe(core);
      seen.set(key, core);
    }
    expect(rowsRun).toBe(240);
    expect(groups).toEqual({ M: 32, S: 55, R: 53, H: 27, A: 21, L: 31, C: 21 });
    expect(seen.size).toBe(41);
  }, 120_000);
});

describe("T-07 strip law (6.2) and projection law (6.3) on every positive build row of oracles-igr-igdm", () => {
  it("every positive build row", async () => {
    const positive = readRows().filter((r) => r.op === "build" && r.error === NONE);
    expect(positive).toHaveLength(29);
    for (const r of positive) {
      const em = await buildRow(r);
      expect([...(await stripLawProblems(em, cread(r.scene), cread(r.layout))), ...projectionLawProblems(em)], r.id).toEqual([]);
    }
  }, 120_000);
});
