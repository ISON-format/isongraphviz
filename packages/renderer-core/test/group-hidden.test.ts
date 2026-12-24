// Step 4b (design 45 rev 5, section 8; owner OD-56 (a2), OD-57..OD-61 (a)): initialEnrichedState also seeds the members of groups hidden by
// declaration (design 44 section 8.3, OD-48 (b), OD-55 (b)). Inline tests T-18 (differential against the stored LH rows of
// fixtures/oracles-lod-igdm, written from design 44 by that corpus's oracle; no lod-core import), T-19 (seed properties against a test-side
// reference, and the copied chain constant), T-20 (forged plain-data models, section 4.4) and T-21 (the default render path). Each top-level
// describe title begins with its T-id: the mutation harness (scripts/mutants.mjs) attributes a failing test to the killer MUTANTS.tsv names.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import { buildAccessibleModel } from "../src/a11y.js";
import { buildEnrichedRenderModel } from "../src/enriched.js";
import { initialEnrichedState, type EnrichedRenderModel, type ModelGroup } from "../src/enrichment.js";
import { createEnrichedHeadlessRenderer } from "../src/headless-enriched.js";
import { fitViewport } from "../src/reduce.js";
import { initialState, parseState, serializeState } from "../src/state.js";
import type { SemanticState } from "../src/types.js";
import { layoutToScreen } from "../src/viewport.js";
import { dec, FIXTURES, read } from "./helpers.js";
import { cread, inlinePair, O1, R, sceneObject, SIZE } from "./enrichedHelpers.js";
import { buildRow, foreignDigestProblem, NONE, readRows } from "./igrIgdmCorpus.js";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const LOD_IGDM = join(FIXTURES, "oracles-lod-igdm");
const sha256 = (b: Uint8Array): string => createHash("sha256").update(b).digest("hex");
const fread = (rel: string): Uint8Array => read(join(FIXTURES, rel));
type Ref = { id: string; type: string };
const refs = (em: EnrichedRenderModel, keep: (i: number) => boolean): Ref[] => em.model.nodes.filter((_, i) => keep(i)).map((n) => ({ id: n.ref.id, type: n.ref.type }));
const ownHidden = (em: EnrichedRenderModel, i: number): boolean => em.nodeHints[i]!.visibility === "hidden";
const parses = (em: EnrichedRenderModel, s: SemanticState): void => { expect(parseState(em.model, serializeState(em.model, s))).toEqual(s); };

describe("T-18 differential against fixtures/oracles-lod-igdm LH rows (design 45 section 8; lod-core's deriveDeclaredHidden, as stored by that corpus)", () => {
  /** Section 8 T-18 table: the positive `hidden` rows and the layout each is paired with (paths relative to fixtures/oracles-lod-igdm/). */
  const PAIRS: Record<string, string> = {
    LH01: "layouts/LW.layout.json", LH02: "layouts/LVC.layout.json", LH03: "../oracles-igr-igdm/layouts/LR3.layout.json", LH04: "layouts/LHG.layout.json",
    LH05: "../oracles-lod/layouts/w.layout.json", LH09: "../oracles-igr-igdm/layouts/LR1.layout.json", LH10: "layouts/LHGO.layout.json",
  };
  const lines = readFileSync(join(LOD_IGDM, "EXPECT.tsv"), "utf8").split("\n").filter((l) => l !== "");
  const header = lines.shift()!.split("\t");
  const lhRows = lines.map((l) => Object.fromEntries(l.split("\t").map((c, i) => [header[i]!, c])) as Record<string, string>);
  const positive = lhRows.filter((r) => r["op"] === "hidden" && r["expected"] !== NONE);
  /** The corpus-relative path of a file of fixtures/oracles-lod-igdm/ as a path relative to fixtures/. */
  const fx = (rel: string): string => join("oracles-lod-igdm", rel).replace(/\\/g, "/");
  const sums = new Map(readFileSync(join(LOD_IGDM, "SHA256SUMS"), "utf8").split("\n").filter((l) => l !== "").map((l) => { const m = /^([0-9a-f]{64}) [ *](.+)$/.exec(l)!; return [m[2]!, m[1]!]; }));

  it("exactly LH01-LH05, LH09 and LH10 are the positive hidden rows of that corpus (a new LH row must be added here deliberately)", () => {
    expect(header.slice(0, 9)).toEqual(["id", "group", "op", "scene", "layout", "state", "input", "expected", "error"]);
    expect(positive.map((r) => r["id"])).toEqual(Object.keys(PAIRS));
  });
  for (const id of Object.keys(PAIRS)) {
    it(`${id}: the seed holds the own-hidden nodes and exactly the stored group-hidden nodes, in model order; H-1's union adds nothing`, async () => {
      const r = positive.find((x) => x["id"] === id)!;
      const expectedRel = r["expected"]!, sceneRel = r["scene"]!, layoutRel = PAIRS[id]!;
      // (1) digests: the expected file against that corpus's SHA256SUMS line; scene and layout against their sidecar, else their corpus's SHA256SUMS
      const expectedBytes = read(join(LOD_IGDM, expectedRel));
      expect(sums.get(expectedRel), `${expectedRel} listed`).toBeDefined();
      expect(sha256(expectedBytes)).toBe(sums.get(expectedRel));
      for (const rel of [sceneRel, layoutRel]) expect(foreignDigestProblem(fx(rel)), rel).toBeUndefined();
      // (2) the pair builds and binds to the file's scene
      const file = JSON.parse(dec(expectedBytes)) as { lod_hidden: string; nodes: Ref[]; scene_sha256: string };
      expect(file.lod_hidden).toBe("IGLOD-HIDDEN/1");
      const em = await buildEnrichedRenderModel(fread(fx(sceneRel)), fread(fx(layoutRel)));
      expect(em.model.sceneSha256).toBe(file.scene_sha256);
      // (3) the seed's node list
      const key = (x: Ref): string => `${x.type}\u0000${x.id}`;
      const stored = new Set(file.nodes.map(key));
      expect(file.nodes.every((x) => em.model.nodes.some((n) => key(n.ref) === key(x))), "every stored node is a model node").toBe(true);
      const s = initialEnrichedState(em, SIZE);
      expect(s.hidden.nodes).toEqual(refs(em, (i) => ownHidden(em, i) || stored.has(key(em.model.nodes[i]!.ref))));
      // (4) H-1 idempotence: B = seed ∪ deriveDeclaredHidden(...).nodes = seed
      const seeded = new Set(s.hidden.nodes.map(key));
      expect(file.nodes.filter((x) => !seeded.has(key(x)))).toEqual([]);
    });
  }
});

/** Test-side reference of design 45 section 4.1 (verified models only): hidden(g) = own(g) or hidden(parent(g)), recursively. */
function referenceGroupHidden(em: EnrichedRenderModel): boolean[] {
  const memo = new Map<number, boolean>();
  const hidden = (g: number): boolean => {
    if (!memo.has(g)) { const x = em.groups[g]!; memo.set(g, x.visibility === "hidden" || (x.parent !== undefined && hidden(x.parent))); }
    return memo.get(g)!;
  };
  const out = em.model.nodes.map(() => false);
  em.groups.forEach((g, k) => { if (hidden(k)) for (const i of g.members) out[i] = true; });
  return out;
}

/** The top-level numeric constant `name` of a TypeScript source file (as T-10 reads ROLES). */
function numericConstant(file: string, name: string): number {
  const sf = ts.createSourceFile(file, readFileSync(file, "utf8"), ts.ScriptTarget.ES2022, true, ts.ScriptKind.TS);
  for (const s of sf.statements) {
    if (!ts.isVariableStatement(s)) continue;
    for (const d of s.declarationList.declarations) {
      if (d.name.getText(sf) !== name || !d.initializer) continue;
      if (!ts.isNumericLiteral(d.initializer)) throw new Error(`${file}: ${name} is not a numeric literal`);
      return Number(d.initializer.text);
    }
  }
  throw new Error(`${file}: no top-level ${name}`);
}

describe("T-19 seed properties against a test-side reference, and the copied chain constant (design 45 sections 4.1-4.3)", () => {
  const rows = readRows().filter((r) => (r.op === "build" && r.error === NONE) || /^GI(0[89]|1[0-6])$/.test(r.id));
  it("the rows: every positive build row and GI08-GI16", () => {
    expect(rows.filter((r) => r.op === "build").length).toBe(29);
    expect(rows.filter((r) => r.op === "initial").map((r) => r.id)).toEqual(["GI08", "GI09", "GI10", "GI11", "GI12", "GI13", "GI14", "GI15", "GI16"]);
  });
  it("on each row's model: the seed parses back; edges are the own-hidden edges; nodes are own-hidden or group-hidden (reference) in model order; the viewport is the fit of the whole seed", async () => {
    const withGroupHidden: string[] = [];
    for (const r of rows) {
      const em = await buildRow(r);
      const s = initialEnrichedState(em, SIZE);
      parses(em, s);
      expect(s.hidden.edges, r.id).toEqual(em.model.edges.filter((_, j) => em.edgeHints[j]!.visibility === "hidden").map((e) => e.ref));
      const ref = referenceGroupHidden(em);
      if (ref.some((x, i) => x && !ownHidden(em, i))) withGroupHidden.push(r.id);
      expect(s.hidden.nodes, r.id).toEqual(refs(em, (i) => ownHidden(em, i) || ref[i]!));
      const s0 = initialState(em.model, SIZE);
      expect(s.viewport, r.id).toEqual(fitViewport(em.model, { ...s0, hidden: s.hidden }));
      expect({ ...s, viewport: s0.viewport }, r.id).toEqual({ ...s0, hidden: s.hidden }); // nothing else differs from initialState
    }
    // the rows whose seed the rule changes (by the reference): R3 (GE16, GL10, GI08) and the new scenes; GI13 is the control
    expect(withGroupHidden).toEqual(["GE16", "GL10", "GI08", "GI09", "GI10", "GI11", "GI12", "GI14", "GI15", "GI16"]);
  });
  it("a core scene through buildEnrichedRenderModel (O1 + F01) gives initialState's bytes", async () => {
    const em = await buildEnrichedRenderModel(O1().scene, O1().layout);
    expect(em.groups).toEqual([]);
    expect(dec(serializeState(em.model, initialEnrichedState(em, SIZE)))).toBe(dec(serializeState(em.model, initialState(em.model, SIZE))));
  });
  it("a scene whose every node is hidden by a group (none by its own declaration) gives initialState's viewport", async () => {
    const r3 = sceneObject(R(3).scene) as Record<string, unknown> & { nodes: Record<string, unknown>[]; edges: Record<string, unknown>[] };
    const nodes = r3.nodes.map((n) => { const { visibility: _v, ...rest } = n; return rest; });
    const edges = r3.edges.map((e) => { const { visibility: _v, ...rest } = e; return rest; });
    const groups = [{ id: "all", intent: "hull", members: nodes.map((n) => n["ref"]), visibility: "hidden" }];
    const p = await inlinePair({ ...r3, nodes, edges, groups });
    const em = await buildEnrichedRenderModel(p.scene, p.layout);
    expect(em.nodeHints.every((h) => h.visibility !== "hidden")).toBe(true);
    const s = initialEnrichedState(em, SIZE);
    expect(s.hidden.nodes).toHaveLength(5);
    expect(s.hidden.edges).toEqual([]);
    expect(s.viewport).toEqual(initialState(em.model, SIZE).viewport);
    parses(em, s);
  });
  it("MAX_GROUP_CHAIN in src/enrichment.ts equals igdm-core's MAX_GROUP_DEPTH (../igdm-core/src/scene/verify.ts) plus one", () => {
    const theirs = numericConstant(join(ROOT, "../igdm-core/src/scene/verify.ts"), "MAX_GROUP_DEPTH");
    expect(theirs).toBe(64);
    expect(numericConstant(join(ROOT, "src/enrichment.ts"), "MAX_GROUP_CHAIN")).toBe(theirs + 1);
  });
});

describe("T-20 forged plain-data models terminate with the stated, order-independent results (design 45 section 4.4, OD-60 (a))", () => {
  const BRAND2 = Symbol.for("isongraph.igr.model/2");
  const f = Object.freeze;
  /** A branded faithful copy of a genuine em whose `groups` are replaced by frozen plain objects (intent "hull" unless stated, as R3's own group). */
  const forged = (em: EnrichedRenderModel, groups: Partial<ModelGroup>[]): EnrichedRenderModel => {
    const g = groups.map((x, k) => {
      const o: Record<string, unknown> = { index: k, id: `f${k}`, intent: "hull", members: [], role: "neutral", collapsed: false, visibility: "visible", lod_min: 0, ...x };
      o["members"] = f([...(o["members"] as unknown[])]);
      return f(o);
    });
    const o: Record<PropertyKey, unknown> = { igr_model: em.igr_model, model: em.model, nodeHints: em.nodeHints, edgeHints: em.edgeHints, groups: f(g) };
    if (em.extensions !== undefined) o["extensions"] = em.extensions;
    Object.defineProperty(o, BRAND2, { value: true });
    return f(o) as unknown as EnrichedRenderModel;
  };
  const ALICE = { id: "s:alice", type: "person" }, CAROL = { id: "s:carol", type: "person" }, P1 = { id: "s:p1", type: "project" };
  const chain = (len: number, hiddenAt: (k: number) => boolean, parentOf: (k: number) => unknown, membersOf: (k: number) => unknown[]): Partial<ModelGroup>[] =>
    Array.from({ length: len }, (_, k) => {
      const g: Record<string, unknown> = { members: membersOf(k), visibility: hiddenAt(k) ? "hidden" : "visible" };
      const p = parentOf(k);
      if (p !== undefined) g["parent"] = p;
      return g as Partial<ModelGroup>;
    });
  /** Section 8 T-20: [name, groups, expected hidden.nodes]. R3's nodes: 0 s:acme, 1 s:alice (own hidden), 2 s:bob, 3 s:carol, 4 s:p1. */
  const CASES: [string, Partial<ModelGroup>[], Ref[]][] = [
    ["self-parent, visible", [{ parent: 0, members: [4] }], [ALICE]],
    ["2-cycle with one hidden group", [{ parent: 1, members: [4] }, { parent: 0, visibility: "hidden" }], [ALICE, P1]],
    ["2-cycle without a hidden group", [{ parent: 1, members: [4] }, { parent: 0 }], [ALICE]],
    ["parent 99", [{ parent: 99, members: [4] }], [ALICE]],
    ["parent -1", [{ parent: -1, members: [4] }], [ALICE]],
    ["parent 1.5", [{ parent: 1.5, members: [4] }], [ALICE]],
    ['parent "0"', [{ parent: "0" as never, members: [4] }], [ALICE]],
    ['a string parent "1" naming a hidden group (not followed)', [{ parent: "1" as never, members: [4] }, { visibility: "hidden" }], [ALICE]],
    ["a hidden group with members [99, -1, 1.5, 4]", [{ visibility: "hidden", members: [99, -1, 1.5, 4] }], [ALICE, P1]],
    ['a hidden group with members [4], then a hidden group with members ["length"] (ignored)', [{ visibility: "hidden", members: [4] }, { visibility: "hidden", members: ["length" as never] }], [ALICE, P1]],
    ['a hidden group with members ["4"] (ignored)', [{ visibility: "hidden", members: ["4" as never] }], [ALICE]],
    ["a 100-cycle whose only hidden group is 99 steps from the member's group (not reached)", chain(100, (k) => k === 99, (k) => (k + 1) % 100, (k) => (k === 0 ? [4] : [])), [ALICE]],
    ["a forged 66-chain, root hidden, members at depths 64 (s:carol) and 65 (s:p1)", chain(66, (k) => k === 0, (k) => (k === 0 ? undefined : k - 1), (k) => (k === 64 ? [3] : k === 65 ? [4] : [])), [ALICE, CAROL]],
  ];
  it("each case returns (no throw, no hang) the stated hidden.nodes, and the result parses back", async () => {
    const em = await buildEnrichedRenderModel(R(3).scene, R(3).layout);
    expect(em.model.nodes.map((n) => n.ref.id)).toEqual(["s:acme", "s:alice", "s:bob", "s:carol", "s:p1"]);
    const got: Record<string, Ref[]> = {}, want: Record<string, Ref[]> = {};
    for (const [name, groups, expected] of CASES) {
      const x = forged(em, groups);
      const s = initialEnrichedState(x, SIZE);
      got[name] = s.hidden.nodes.map((n) => ({ id: n.id, type: n.type }));
      want[name] = expected;
      parses(em, s);
    }
    expect(got).toEqual(want);
  });
  /** The same groups in reverse order, every parent that names a group (an in-range integer, or such an integer as a string) remapped to its new index. */
  const reversed = (groups: Partial<ModelGroup>[]): Partial<ModelGroup>[] => {
    const G = groups.length;
    const remap = (p: unknown): unknown => {
      if (typeof p === "number" && Number.isInteger(p) && p >= 0 && p < G) return G - 1 - p;
      if (typeof p === "string" && /^\d+$/.test(p) && Number(p) < G) return String(G - 1 - Number(p));
      return p;
    };
    return [...groups].reverse().map((g) => (Object.hasOwn(g, "parent") ? { ...g, parent: remap(g.parent) as never } : g));
  };
  it("order independence (audit 45 F-02): every case with two or more groups, its groups reversed and parents remapped, gives the same hidden.nodes", async () => {
    const em = await buildEnrichedRenderModel(R(3).scene, R(3).layout);
    const multi = CASES.filter(([, groups]) => groups.length > 1);
    expect(multi.map(([name]) => name)).toContain('a hidden group with members [4], then a hidden group with members ["length"] (ignored)');
    expect(multi.length).toBe(6);
    const got: Record<string, Ref[]> = {}, want: Record<string, Ref[]> = {};
    for (const [name, groups, expected] of multi) {
      const s = initialEnrichedState(forged(em, reversed(groups)), SIZE);
      got[name] = s.hidden.nodes.map((n) => ({ id: n.id, type: n.type }));
      want[name] = expected;
      parses(em, s);
    }
    expect(got).toEqual(want);
  });
});

describe("T-21 the default render path: createEnrichedHeadlessRenderer seeds the members of hidden groups (design 45 sections 1, 7.4)", () => {
  const env = { host: "headless", size: SIZE, reducedMotion: false };
  const P1 = { id: "s:p1", type: "project" };
  const loaded = async (m: EnrichedRenderModel["model"], initial?: SemanticState) => {
    const r = createEnrichedHeadlessRenderer();
    await r.initialize(env);
    await r.loadScene(m, initial);
    return r;
  };
  it("R3 + LR3 without initial: the state is GI08's bytes; probe().accessible lists neither s:alice nor s:p1; hitTest misses s:p1 where a control renderer hits it", async () => {
    const em = await buildEnrichedRenderModel(R(3).scene, R(3).layout);
    const r = await loaded(em.model);
    expect(dec(serializeState(em.model, r.getState()))).toBe(dec(cread("states/GI08.state.json")));
    expect(r.getState()).toEqual(initialEnrichedState(em, SIZE));
    const listed = JSON.stringify(r.probe().accessible.items.map((x) => x.address));
    expect(listed).not.toContain('"id":"s:alice"');
    expect(listed).not.toContain('"id":"s:p1"');
    expect(r.probe().accessible).toEqual(buildAccessibleModel(em.model, r.getState()));
    // the control: initialState's viewport shows s:p1 inside the 900x600 rectangle; the default renderer, moved to the same viewport, hits nothing there
    const s0 = initialState(em.model, SIZE);
    const control = await loaded(em.model, s0);
    const p1 = em.model.nodes.find((n) => n.ref.id === "s:p1")!;
    const at = layoutToScreen(s0.viewport, { x: p1.x, y: p1.y });
    expect(control.hitTest(at)).toEqual({ node: P1 });
    r.dispatch({ type: "set-viewport", center_x: s0.viewport.center_x, center_y: s0.viewport.center_y, zoom: s0.viewport.zoom });
    expect(r.getState().viewport).toEqual(s0.viewport);
    expect(r.hitTest(at)).toBeUndefined();
    r.dispatch({ type: "set-hidden", targets: [{ node: P1 }], hidden: false }); // the user may still show a group-hidden node
    expect(r.hitTest(at)).toEqual({ node: P1 });
  });
  it("with an explicit initial (GI03's state, the step-2 seed) the renderer keeps it unchanged (the opt-out path of section 5)", async () => {
    const em = await buildEnrichedRenderModel(R(3).scene, R(3).layout);
    const gi03 = cread("states/GI03.state.json");
    const r = await loaded(em.model, parseState(em.model, gi03));
    expect(dec(serializeState(em.model, r.getState()))).toBe(dec(gi03));
  });
});
