// Runner of the DRAFT oracle corpus fixtures/oracles-igr-igdm/ (design 41 section 8.7; OD-30 (a)). It runs in `npm test`. One test per row, titled
// by its row id, so that a failure names the row (the mutation harness reads these titles). Besides each row it checks: the header, ops and path
// prefixes, the pinned per-(group, op, outcome) counts and row ids, SHA256SUMS and the .sha256 sidecars, every input outside the corpus against its
// sidecar (else its own corpus's SHA256SUMS line), and RETIRED.tsv; for every positive `build` row the core file, the strip law (6.2), the projection
// law (6.3) and that initialEnrichedState(em, 900x600) passes parseState; for GE01, GE02, GE04-GE09 and GE12 the strip pin against oracles-igr. A row
// listed in RETIRED.tsv is not run as a claim: its titled test checks the retirement instead (design 45 section 9.2, OD-57 (a)). The corpus digest
// is not pinned (DRAFT; pinned only at freeze).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { canonicalBytesSigned, type CJValue } from "isongraph-visualize-scene-core/primitives";
import { enrichedModelBytes, initialEnrichedState } from "../src/enriched.js";
import { buildAccessibleModel, graphSummary } from "../src/a11y.js";
import { buildRenderModel, modelBytes } from "../src/model.js";
import { parseState, serializeState } from "../src/state.js";
import { CORPUS, cread, outcomeOf, SIZE } from "./enrichedHelpers.js";
import {
  buildRow, foreignDigestProblem, foreignPath, GROUP_COUNTS, inputOf, KNOWN_OPS, NONE, outcome, OUTCOME_COUNTS, pathProblem, projectionLawProblems, readRetired,
  readRows, ROW_IDS, stripLawProblems, stripPinProblems, STRIP_PINS, verifyCorpusSums, type Retired, type Row,
} from "./igrIgdmCorpus.js";

const rows = readRows();
const retired = readRetired();
const same = (a: Uint8Array, b: Uint8Array): boolean => Buffer.from(a).equals(Buffer.from(b));

describe("oracles-igr-igdm corpus structure", () => {
  it("80 rows with exactly the ids GE01-GE20, GC01-GC08, GB01-GB13, GO01-GO08, GL01-GL12, GI01-GI07, GA01-GA02, GI08-GI16, GA03, in order", () => {
    expect(rows.map((r) => r.id)).toEqual(ROW_IDS);
    expect(ROW_IDS.length).toBe(80);
    for (const [g, n] of Object.entries(GROUP_COUNTS)) expect(rows.filter((r) => r.group === g).length, g).toBe(n);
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
  it("every scene and layout outside the corpus matches its .sha256 sidecar, else its line in its own corpus's SHA256SUMS (design 45 section 9.4)", () => {
    const foreign = [...new Set(rows.flatMap((r) => [r.scene, r.layout]).map(foreignPath).filter((p): p is string => p !== undefined))];
    expect(foreign.length).toBeGreaterThan(0);
    expect(foreign.map(foreignDigestProblem).filter(Boolean)).toEqual([]);
  });
  it("RETIRED.tsv (design 45 section 9.2): its header, every retired id an EXPECT.tsv row, none retired twice, check differs or none; listed in SHA256SUMS", () => {
    expect(readFileSync(join(CORPUS, "RETIRED.tsv"), "utf8").split("\n")[0]).toBe("id\terratum\tsuccessor\tcheck\treason");
    const ids = retired.map((x) => x.id);
    expect(ids.filter((id) => !rows.some((r) => r.id === id))).toEqual([]);
    expect(new Set(ids).size).toBe(ids.length);
    expect(retired.every((x) => x.check === "differs" || x.check === "none")).toBe(true);
    expect(retired.map((x) => [x.id, x.erratum, x.successor, x.check])).toEqual([["GI03", "RT-01", "GI08", "differs"]]);
    expect(readFileSync(join(CORPUS, "SHA256SUMS"), "utf8")).toMatch(/^[0-9a-f]{64} [ *]RETIRED\.tsv$/m);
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

/** What the implementation answers today for a row's inputs: its bytes (by the row's op) or its error outcome. */
async function currentOutput(r: Row): Promise<{ bytes?: Uint8Array; error?: string }> {
  const i = inputOf(r);
  try {
    if (r.op === "core-build") return { bytes: modelBytes(await buildRenderModel(cread(r.scene), cread(r.layout), i.limits === undefined ? undefined : { limits: i.limits })) };
    const em = await buildRow(r);
    if (r.op === "build") return { bytes: enrichedModelBytes(em) };
    const state = initialEnrichedState(em, i.size as never);
    if (r.op === "initial") return { bytes: serializeState(em.model, state) };
    return { bytes: canonicalBytesSigned({ accessible: buildAccessibleModel(em.model, state), announcements: [], summary: graphSummary(em.model) } as unknown as CJValue) };
  } catch (e) { return { error: outcomeOf(e) }; }
}

/** A retired row (design 45 section 9.2, OD-57 (a)): listed once; its successor exists, is not retired and has the same op, scene, layout and input;
 * with check `differs`, today's output for its inputs is of the same kind as its stored claim and differs from it: for a bytes row the call must
 * return bytes (an error is not "differs": audit 45 F-01) other than the stored file; for an error row, a different error. Problems, or []. */
async function retirementProblems(r: Row, x: Retired): Promise<string[]> {
  const problems: string[] = [];
  if (retired.filter((y) => y.id === r.id).length !== 1) problems.push("not retired exactly once");
  const succ = rows.find((y) => y.id === x.successor);
  if (!succ) return [...problems, `successor ${x.successor} missing`];
  if (retired.some((y) => y.id === succ.id)) problems.push(`successor ${succ.id} is retired`);
  for (const k of ["op", "scene", "layout", "input"] as const) if (succ[k] !== r[k]) problems.push(`successor ${k} ${succ[k]} != ${r[k]}`);
  if (x.check === "differs") {
    const got = await currentOutput(r);
    if (r.expected !== NONE) {
      if (got.bytes === undefined) problems.push(`check differs: the output is now an error (${got.error}), not bytes`);
      else if (same(got.bytes, cread(r.expected))) problems.push("check differs: the output still equals the stored expected file");
    } else if (got.error === undefined) problems.push("check differs: the row's inputs are now accepted, not an error");
    else if (got.error === r.error) problems.push("check differs: the output is still the stored error");
  } else if (x.check !== "none") problems.push(`unknown check ${x.check}`);
  return problems;
}

describe("oracles-igr-igdm rows", () => {
  for (const r of rows) {
    const x = retired.find((y) => y.id === r.id);
    if (x) {
      it(`${r.id} retired (${x.erratum}, successor ${x.successor}, check ${x.check})`, async () => {
        expect(await retirementProblems(r, x)).toEqual([]);
      });
      continue;
    }
    it(`${r.id} ${r.op} ${r.error !== NONE ? r.error : r.expected}`, async () => {
      expect(await rowProblems(r)).toEqual([]);
    });
  }
});
