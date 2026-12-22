// Runner of the DRAFT oracle corpus fixtures/oracles-igr-igdm/ (design 41 section 8.7; OD-30 (a)). It runs in `npm test`. One test per row, titled
// by its row id, so that a failure names the row (the mutation harness reads these titles). Besides each row it checks: the header, ops and path
// prefixes, the pinned per-(group, op, outcome) counts and row ids, SHA256SUMS and the .sha256 sidecars; for every positive `build` row the core
// file, the strip law (6.2), the projection law (6.3) and that initialEnrichedState(em, 900x600) passes parseState; for GE01, GE02, GE04-GE09 and
// GE12 the strip pin against oracles-igr. The corpus digest is not pinned (DRAFT; pinned only at freeze).
import { describe, expect, it } from "vitest";
import { canonicalBytesSigned, type CJValue } from "isongraph-visualize-scene-core/primitives";
import { enrichedModelBytes, initialEnrichedState } from "../src/enriched.js";
import { buildAccessibleModel, graphSummary } from "../src/a11y.js";
import { buildRenderModel, modelBytes } from "../src/model.js";
import { parseState, serializeState } from "../src/state.js";
import { cread, outcomeOf, SIZE } from "./enrichedHelpers.js";
import {
  buildRow, GROUP_COUNTS, inputOf, KNOWN_OPS, NONE, outcome, OUTCOME_COUNTS, pathProblem, projectionLawProblems, readRows, stripLawProblems, stripPinProblems,
  STRIP_PINS, verifyCorpusSums, type Row,
} from "./igrIgdmCorpus.js";

const rows = readRows();
const same = (a: Uint8Array, b: Uint8Array): boolean => Buffer.from(a).equals(Buffer.from(b));

describe("oracles-igr-igdm corpus structure", () => {
  it("70 rows with exactly the ids GE01-GE20, GC01-GC08, GB01-GB13, GO01-GO08, GL01-GL12, GI01-GI07, GA01-GA02, in order", () => {
    const ids = Object.entries(GROUP_COUNTS).flatMap(([g, n]) => Array.from({ length: n }, (_, i) => g + String(i + 1).padStart(2, "0")));
    expect(rows.map((r) => r.id)).toEqual(ids);
    expect(rows.every((r) => r.group === r.id.slice(0, 2))).toBe(true);
  });
  it("every op is known and every path cell has an allowed prefix", () => {
    for (const r of rows) {
      expect(KNOWN_OPS, `${r.id} op`).toContain(r.op);
      for (const c of [r.scene, r.layout, r.expected, r.core]) expect(pathProblem(c), r.id).toBeUndefined();
      expect([r.scene, r.layout].includes(NONE), r.id).toBe(false);
      expect(r.expected === NONE, `${r.id}: exactly one of expected and error`).toBe(r.error !== NONE);
    }
  });
  it("per-(group, op, outcome) counts are the pinned ones", () => {
    const counts: Record<string, number> = {};
    for (const r of rows) { const k = `${r.group} ${r.op} ${outcome(r)}`; counts[k] = (counts[k] ?? 0) + 1; }
    expect(counts).toEqual(OUTCOME_COUNTS);
  });
  it("SHA256SUMS lists every file (tools/ excepted) with its digest; every .sha256 sidecar is its file's digest + LF", () => {
    expect(verifyCorpusSums()).toEqual([]);
  });
  it("the nine strip pins name positive GE build rows", () => {
    for (const id of Object.keys(STRIP_PINS)) expect(rows.find((r) => r.id === id)!.op).toBe("build");
  });
});

/** Everything one row claims, as a list of problems (empty = the row passes). */
async function rowProblems(r: Row): Promise<string[]> {
  const i = inputOf(r);
  const problems: string[] = [];
  const expectError = (got: string): void => { if (got !== r.error) problems.push(`error ${got}, expected ${r.error}`); };
  if (r.op === "core-build") {
    try {
      const m = await buildRenderModel(cread(r.scene), cread(r.layout), i.limits === undefined ? undefined : { limits: i.limits });
      if (r.error !== NONE) problems.push(`accepted, expected ${r.error}`);
      else if (!same(modelBytes(m), cread(r.expected))) problems.push("model bytes");
    } catch (e) { expectError(outcomeOf(e)); }
    return problems;
  }
  let em;
  try { em = await buildRow(r); } catch (e) {
    if (r.op === "build") expectError(outcomeOf(e)); else problems.push(`build failed: ${outcomeOf(e)}`);
    return problems;
  }
  if (r.op === "build") {
    if (r.error !== NONE) return [`accepted, expected ${r.error}`];
    if (!same(enrichedModelBytes(em), cread(r.expected))) problems.push("model bytes");
    if (!same(modelBytes(em.model), cread(r.core))) problems.push("core bytes");
    problems.push(...(await stripLawProblems(em, cread(r.scene), cread(r.layout))));
    problems.push(...projectionLawProblems(em));
    const s = initialEnrichedState(em, SIZE);
    try { parseState(em.model, serializeState(em.model, s)); } catch (e) { problems.push(`initial state does not parse: ${outcomeOf(e)}`); }
    problems.push(...(await stripPinProblems(r)));
    return problems;
  }
  let state;
  try { state = initialEnrichedState(em, i.size as never); } catch (e) { expectError(outcomeOf(e)); return problems; }
  if (r.error !== NONE) return [`accepted, expected ${r.error}`];
  if (r.op === "initial") {
    if (!same(serializeState(em.model, state), cread(r.expected))) problems.push("state bytes");
  } else {
    const doc = { accessible: buildAccessibleModel(em.model, state), announcements: [], summary: graphSummary(em.model) };
    if (!same(canonicalBytesSigned(doc as unknown as CJValue), cread(r.expected))) problems.push("a11y bytes");
  }
  return problems;
}

describe("oracles-igr-igdm rows", () => {
  for (const r of rows) {
    it(`${r.id} ${r.op} ${r.error !== NONE ? r.error : r.expected}`, async () => {
      expect(await rowProblems(r)).toEqual([]);
    });
  }
});
