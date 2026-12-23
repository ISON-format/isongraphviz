// OD-8 step 3 (design 43 rev 2 + errata E-1..E-4): inline tests T-03, T-04, T-05, T-07, T-09, T-10, T-11, T-13, T-16. Each top-level describe
// title begins with its T-id: the strict mutation harness (scripts/mutate-igdm.mjs) attributes a failing test to the killer MUTANTS.tsv names.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { IgrError, buildRenderModel, initialState, serializeState, verifyManifest, type RenderModel, type SemanticState } from "isongraph-visualize-renderer-core";
import { buildEnrichedRenderModel, initialEnrichedState } from "isongraph-visualize-renderer-core/enriched";
import { canonicalBytesSigned, type CJValue } from "isongraph-visualize-scene-core/primitives";
import { createSvgRenderer, readSvg, readSvgIgdm, renderSvg, renderSvgDetailed, svgManifest, writeSvg } from "../src/index.js";
import { hullPathOf, hullPaths } from "../src/hull.js";
import { resolveRendererOptions } from "../src/renderer.js";
import { ORACLE_DIR, errOf } from "./helpers.js";
import { loadOracle } from "./oracle/runner.js";
import { canonicalBytes, sha256Hex } from "isongraph-visualize-scene-core/primitives";
import { A1, B1, E1, H1, R1, R3, SIZE, centre, enriched, hullPathRef, igdmBytes, igdmRows, igdmText, isEnrichedDoc, rowInputs, strip } from "./igdm-helpers.js";
import { accessibilityUnchanged, projectionLaw } from "./igdm-laws.js";

const dec = (b: Uint8Array): string => new TextDecoder().decode(b);
const code = (e: unknown): string => (e instanceof IgrError ? `${e.code}/${e.reason ?? ""}` : `other:${e instanceof Error ? e.message : String(e)}`);
const env = (size = SIZE) => ({ host: "headless", size, reducedMotion: false });

// ---- T-03 -------------------------------------------------------------------------------------------------------------------------
const svgOracle = loadOracle(ORACLE_DIR);
const svgDocRows = svgOracle.rows.filter((r) => /^[GNXYOFL]$/.test(r.group) && r.scene !== "" && /^svg\//.test(r.expected));
const svgErrorRows = ["O10", "O11", "O12", "O14", "O15", "O16", "O17", "O18", "O19", "O20", "O21", "O22", "F02", "F03", "F06", "Y14", "Y15"].map((id) => svgOracle.byId.get(id)!);
function tokens(options: unknown): unknown {
  if (typeof options !== "object" || options === null || Array.isArray(options)) return options;
  const out: Record<string, unknown> = { ...(options as Record<string, unknown>) };
  for (const k of ["maxSvgBytes", "maxDrawnLabelUnits"]) if (out[k] === "NaN") out[k] = NaN;
  return out;
}
const withIgdm = (o: unknown): unknown => (typeof o === "object" && o !== null && !Array.isArray(o) ? { ...(o as object), igdm: true } : o === undefined ? { igdm: true } : o);
async function svgRowModels(row: { scene: string; layout: string }): Promise<RenderModel[]> {
  const s = svgOracle.bytes(row.scene), l = svgOracle.bytes(row.layout);
  return [await buildRenderModel(s, l), (await buildEnrichedRenderModel(s, l)).model];
}
const svgState = (model: RenderModel, input: Record<string, unknown>): SemanticState =>
  input["state"] === "initial" || input["state"] === undefined ? initialState(model, input["size"] as { width: number; height: number }) : (svgOracle.json(input["state"] as string) as SemanticState);
/** A copy of a model (all own properties, the brand included) whose enrichment accessor counts its calls: enrichmentOf calls it once per call. */
function countingCopy(model: RenderModel): { model: RenderModel; calls: () => number } {
  let n = 0;
  const key = Symbol.for("isongraph.igr.model.enrichment/2");
  const d = Object.getOwnPropertyDescriptors(model) as Record<PropertyKey, PropertyDescriptor>;
  delete d[key];
  const copy = Object.defineProperties({}, d);
  Object.defineProperty(copy, key, { get: () => { n++; return undefined; }, enumerable: false });
  return { model: Object.freeze(copy) as RenderModel, calls: () => n };
}

describe("T-03 containment: igr-svg/1 is a fixed point for every oracles-svg input with igdm: true (design 43 sections 1, 16)", () => {
  it("72 document rows at HEAD", () => { expect(svgDocRows).toHaveLength(72); });
  for (const row of svgDocRows) {
    it(`${row.id}: both builders, renderSvg and a renderer created with igdm, equal the expected file; readSvg accepts; enrichmentOf at most once per document`, async () => {
      const input = JSON.parse(row.input) as Record<string, unknown>;
      const want = svgOracle.text(row.expected);
      const options = withIgdm(tokens(input["options"])) as Record<string, unknown>;
      for (const model of await svgRowModels(row)) {
        const state = svgState(model, input);
        expect(renderSvg(model, state, options as never)).toBe(want);
        // a renderer refuses a label budget of 0 at creation (O08), with and without igdm alike
        const plainOptions = { ...options }; delete plainOptions["igdm"];
        const refused = errOf(() => createSvgRenderer({ svg: plainOptions as never }));
        expect(errOf(() => createSvgRenderer({ svg: options as never }))).toBe(refused);
        if (refused === "none") {
          const r = createSvgRenderer({ svg: options as never });
          await r.initialize(env(input["size"] as { width: number; height: number }));
          await r.loadScene(model, state);
          expect(r.svg()).toBe(want);
          await r.dispose();
        }
        expect(() => readSvg(want)).not.toThrow();
        const c = countingCopy(model);
        expect(renderSvg(c.model, state, options as never)).toBe(want);
        expect(c.calls()).toBeLessThanOrEqual(1);
      }
    });
  }
  for (const row of svgErrorRows) {
    it(`${row.id}: the same ${row.error} with igdm: true added (both builders)`, async () => {
      const input = JSON.parse(row.input) as Record<string, unknown>;
      for (const m of await svgRowModels(row)) {
        const model = input["plain_object_model"] === true ? ({ ...m } as RenderModel) : m;
        const state = svgState(m, input);
        let got = "none";
        try { renderSvg(model, state, withIgdm(tokens(input["options"])) as never); } catch (e) { got = code(e); }
        expect(got).toBe(row.error);
      }
    });
  }
  it("F05: writeSvg with igdm: true gives the same error and the sink receives the bytes and lines of json/F05.sink.json", async () => {
    const row = svgOracle.byId.get("F05")!;
    const input = JSON.parse(row.input) as Record<string, unknown>;
    const want = svgOracle.json(row.expected) as { error: string; sink_bytes: number; sink_lines: number };
    for (const model of await svgRowModels(row)) {
      let bytes = 0, lines = 0, got = "none";
      try { writeSvg(model, svgState(model, input), withIgdm(input["options"]) as never, (l) => { bytes += new TextEncoder().encode(l).length; lines++; }); } catch (e) { got = code(e); }
      expect({ got, bytes, lines }).toEqual({ got: want.error, bytes: want.sink_bytes, lines: want.sink_lines });
    }
  });
});

// ---- T-04 and T-16 over the corpus ------------------------------------------------------------------------------------------------
const rows = igdmRows();
const enrichedDocRows = rows.filter((r) => ["SE", "SS", "SH", "SL", "SO"].includes(r.group) && r.error === "" && isEnrichedDoc(igdmText(r.expected)));

describe("T-04 projection and strip law on every enriched document row of the corpus (section 16; erratum E-1)", () => {
  it("the rows exist", () => { expect(enrichedDocRows.length).toBeGreaterThanOrEqual(40); });
  for (const row of enrichedDocRows) it(`${row.id}`, async () => { await projectionLaw(row); });
  it("display-free label lines keep their text when no document elides (B1 at the default budget)", async () => {
    const em = await enriched(B1.scene, B1.layout);
    const s = initialEnrichedState(em, SIZE);
    const a = renderSvg(em.model, s, { igdm: true }).split("\n").filter((l) => l.includes('class="igr-elabel"'));
    const b = renderSvg(em.model, s).split("\n").filter((l) => l.includes('class="igr-elabel"'));
    expect(a.map((l) => l.replace(/ x="[^"]*" y="[^"]*"/, ""))).toEqual(b.map((l) => l.replace(/ x="[^"]*" y="[^"]*"/, "")));
  });
});

describe("T-04 the badge branch of the budget walk of section 7.4 (audit F-03): an omitted badge elides and stops the walk; a badge is never trimmed", () => {
  const rich = (em: Awaited<ReturnType<typeof enriched>>, o: Record<string, unknown>) => renderSvgDetailed(em.model, initialEnrichedState(em, SIZE), { igdm: true, ...o } as never);
  it("B1 + LB1 at budget 6 without edge labels: 1, 77, ann drawn, the badge 9 omitted: elided, 6 units", async () => {
    const r = rich(await enriched(B1.scene, B1.layout), { maxDrawnLabelUnits: 6, edgeLabels: false });
    expect({ labels: r.fidelity.labels, edge_labels: r.fidelity.edge_labels, units: r.label_units }).toEqual({ labels: "elided", edge_labels: false, units: 6 });
    expect(r.svg.split("\n").filter((l) => l.startsWith('<text class="igr-badge"')).map((l) => l.slice(l.indexOf(">") + 1, -7))).toEqual(["77"]);
  });
  it("A1 + LA1 at budget 50: the 27-unit badge is omitted and the walk stops there: no edge label is drawn, 37 units", async () => {
    const r = rich(await enriched(A1.scene, A1.layout), { maxDrawnLabelUnits: 50 });
    expect(r.label_units).toBe(37);
    expect(r.fidelity.labels).toBe("elided");
    expect(r.svg).not.toContain('<text class="igr-elabel"');
  });
  it("a badge with a leading and a trailing space is drawn untrimmed and counted at its full length (B1 rebuilt with badge \" 5 \")", async () => {
    const scene = JSON.parse(igdmText(B1.scene)) as { nodes: { badge?: string }[] };
    scene.nodes[0]!.badge = " 5 ";
    const bytes = canonicalBytes(scene as never);
    const layout = igdmText(B1.layout).replace(await sha256Hex(igdmBytes(B1.scene)), await sha256Hex(bytes));
    const em = await buildEnrichedRenderModel(bytes, new TextEncoder().encode(layout));
    const r = rich(em, {});
    expect(r.svg).toContain('text-anchor="start"> 5 </text>');
    expect(r.label_units).toBe(13); // 1 + 3 (" 5 ") + 3 + 1 + 5
    expect(r.fidelity.labels).toBe("full");
  });
});

describe("T-16 accessibility unchanged (OD-29): every SE and SS row", () => {
  for (const row of rows.filter((r) => r.group === "SE" || r.group === "SS")) it(`${row.id}`, async () => { await accessibilityUnchanged(row); });
});

// ---- T-05 -------------------------------------------------------------------------------------------------------------------------
describe("T-05 options: igdm, its validation order, read-once, undefined, false, resolved renderer options (section 15)", () => {
  const pathOf = (f: () => unknown): string => { try { f(); return "none"; } catch (e) { return e instanceof IgrError ? `${e.code}/${e.reason ?? ""}@${e.path ?? ""}` : "other"; } };
  it("igdm must be a boolean: SCHEMA for strings, numbers, null, objects (SO01-SO03)", async () => {
    const em = await enriched(E1.scene, E1.layout);
    const s = initialEnrichedState(em, SIZE);
    for (const v of ["yes", 1, 0, null, {}, [], "true"]) expect(errOf(() => renderSvg(em.model, s, { igdm: v } as never)), JSON.stringify(v)).toBe("INVALID_INPUT/SCHEMA");
  });
  it("the alphabetical order puts igdm after idPrefix and before labels, maxDrawnLabelUnits, maxSvgBytes, style, xmlDeclaration (every pair)", async () => {
    const em = await enriched(E1.scene, E1.layout);
    const s = initialEnrichedState(em, SIZE);
    const badOf: Record<string, unknown> = { edgeLabels: 1, idPrefix: "1a", labels: 1, maxDrawnLabelUnits: 1.5, maxSvgBytes: -1, style: 1, xmlDeclaration: 1 };
    for (const [k, v] of Object.entries(badOf)) {
      const got = pathOf(() => renderSvg(em.model, s, { [k]: v, igdm: "x" } as never));
      const before = k < "igdm";
      expect(got.endsWith(before ? `@options.${k}` : "@options.igdm"), `${k}: ${got}`).toBe(true);
    }
    expect(errOf(() => renderSvg(em.model, s, { idPrefix: "1a", igdm: "x" } as never))).toBe("INVALID_INPUT/INVALID_VALUE");
    expect(errOf(() => renderSvg(em.model, s, { igdm: 1, maxSvgBytes: -1 } as never))).toBe("INVALID_INPUT/SCHEMA");
  });
  it("each property is read once; an own undefined is absent; igdm false equals absent", async () => {
    const em = await enriched(E1.scene, E1.layout);
    const s = initialEnrichedState(em, SIZE);
    let reads = 0;
    const o = {} as Record<string, unknown>;
    Object.defineProperty(o, "igdm", { get: () => { reads++; return true; }, enumerable: true });
    const doc = renderSvg(em.model, s, o as never);
    expect(reads).toBe(1);
    expect(doc).toBe(renderSvg(em.model, s, { igdm: true }));
    expect(renderSvg(em.model, s, { igdm: undefined })).toBe(renderSvg(em.model, s));
    expect(renderSvg(em.model, s, { igdm: false })).toBe(renderSvg(em.model, s));
    expect(renderSvg(em.model, s, { igdm: true })).not.toBe(renderSvg(em.model, s));
  });
  it("resolveRendererOptions carries igdm into the resolved svg object, for both hosts", () => {
    for (const host of ["headless", "dom"] as const) {
      expect(resolveRendererOptions(host, { svg: { igdm: true } }).svg.igdm).toBe(true);
      expect(resolveRendererOptions(host, { svg: { igdm: false } }).svg.igdm ?? false).toBe(false);
      expect(resolveRendererOptions(host, undefined).svg.igdm ?? false).toBe(false);
      expect(errOf(() => resolveRendererOptions(host, { svg: { igdm: "yes" } }))).toBe("INVALID_INPUT/SCHEMA");
    }
  });
});

// ---- T-07 -------------------------------------------------------------------------------------------------------------------------
describe("T-07 x- end to end: no class token carries x-, degraded rings draw nothing, no error (SE01, SE02, SE04, SE06)", () => {
  for (const id of ["SE01", "SE02", "SE04", "SE06"]) {
    it(id, async () => {
      const row = rows.find((r) => r.id === id)!;
      const { input, em, state } = await rowInputs(row);
      const doc = renderSvg(em!.model, state, input.options as never);
      for (const m of doc.matchAll(/ class="([^"]*)"/g)) for (const t of m[1]!.split(" ")) expect(t.includes("x-"), t).toBe(false);
      const ro = readSvgIgdm(doc);
      for (const n of ro.nodes) {
        const i = em!.model.nodes.findIndex((x) => JSON.stringify(x.ref) === JSON.stringify(n.address));
        expect(n.ring).toBe(em!.nodeHints[i]!.ring);
      }
    });
  }
});

// ---- T-09 -------------------------------------------------------------------------------------------------------------------------
describe("T-09 renderer default state (OD-33 (a)): every SVG renderer seeds initialEnrichedState, whatever igdm", () => {
  const stateText = (m: RenderModel, s: SemanticState): string => dec(serializeState(m, s));
  for (const svg of [undefined, { igdm: true }, { igdm: false }]) {
    it(`options ${JSON.stringify(svg)}: seeding, the size rule after resize, two loads in flight, an explicit initial, a core model`, async () => {
      const em1 = await enriched(R1.scene, R1.layout), em3 = await enriched(R3.scene, R3.layout);
      const r = createSvgRenderer(svg === undefined ? undefined : { svg });
      await r.initialize(env());
      await r.loadScene(em1.model);
      expect(stateText(em1.model, r.getState())).toBe(stateText(em1.model, initialEnrichedState(em1, SIZE)));
      expect(stateText(em1.model, r.getState())).toBe(igdmText("../oracles-igr-igdm/states/GI02.state.json"));
      r.dispatch({ type: "resize", width: 400, height: 300 });
      await r.loadScene(em1.model);
      expect(r.getState()).toEqual(initialEnrichedState(em1, { width: 400, height: 300 }));
      const p1 = r.loadScene(em1.model), p2 = r.loadScene(em3.model);
      await Promise.all([p1, p2]);
      expect(r.getState()).toEqual(initialEnrichedState(em3, { width: 400, height: 300 }));
      const explicit = initialState(em1.model, SIZE);
      await r.loadScene(em1.model, explicit);
      expect(r.getState()).toEqual(explicit);
      const coreModel = await buildRenderModel(new Uint8Array(readFileSync(join(ORACLE_DIR, "../oracles/o1-basic.scene.json"))), new Uint8Array(readFileSync(join(ORACLE_DIR, "../oracles-igl/layouts/F01.layout.json"))));
      await r.loadScene(coreModel);
      expect(r.getState()).toEqual(initialState(coreModel, SIZE)); // the size of the state loaded last (the explicit 900x600)
      await r.dispose();
    });
  }
});

describe("T-09 probe() follows igdm (audit F-04): a default renderer's label pass is blind to hints, as its igr-svg/1 document is", () => {
  it("A1 + LA1: default renderer probe full (its svg() is igr-svg/1); with igdm elided", async () => {
    const em = await enriched(A1.scene, A1.layout);
    for (const [o, want] of [[undefined, "full"], [{ svg: { igdm: true } }, "elided"]] as const) {
      const r = createSvgRenderer(o as never);
      await r.initialize(env());
      await r.loadScene(em.model);
      expect(r.probe().fidelity.labels, JSON.stringify(o)).toBe(want);
      expect(renderSvgDetailed(em.model, r.getState(), o === undefined ? {} : { igdm: true }).fidelity.labels).toBe(want);
      await r.dispose();
    }
  });
});

// ---- T-10 -------------------------------------------------------------------------------------------------------------------------
const px = (x: number, y: number): { x: bigint; y: bigint } => ({ x: BigInt(x) * 1_000_000n, y: BigInt(y) * 1_000_000n });
const asRef = (p: { x: bigint; y: bigint }[]): { X: bigint; Y: bigint }[] => p.map((q) => ({ X: q.x, Y: q.y }));
describe("T-10 hull rule (section 6.3): exact monotone chain, bigint, cycle-safe bounded walk", () => {
  it("0, 1, 2 points; duplicates; collinear; a square with interior and edge points", () => {
    expect(hullPathOf([])).toBeUndefined();
    expect(hullPathOf([px(1, 2)])).toBe("M 1 2 L 1 2");
    expect(hullPathOf([px(5, 1), px(1, 9)])).toBe("M 1 9 L 5 1");
    expect(hullPathOf([px(1, 1), px(1, 1), px(2, 2), px(2, 2)])).toBe("M 1 1 L 2 2");
    expect(hullPathOf([px(3, 3), px(3, 3)])).toBe("M 3 3 L 3 3");
    expect(hullPathOf([px(2, 2), px(0, 0), px(1, 1)])).toBe("M 0 0 L 2 2");
    expect(hullPathOf([px(4, 0), px(0, 0), px(1, 0), px(3, 0), px(2, 0)])).toBe("M 0 0 L 4 0");
    expect(hullPathOf([px(0, 0), px(10, 0), px(10, 10), px(0, 10), px(5, 5), px(5, 0), px(10, 3)])).toBe("M 0 0 L 10 0 L 10 10 L 0 10 z");
    expect(hullPathOf([px(100, 100), px(250, 100), px(250, 200), px(250, 400), px(400, 100)])).toBe("M 100 100 L 400 100 L 250 400 z"); // WE-3 g1
  });
  it("coordinates near +-2^62 micro-pixels: no overflow, exact text", () => {
    const B = 2n ** 62n;
    const pts = [{ x: B - 1n, y: -B }, { x: -B, y: B - 7n }, { x: 0n, y: 0n }, { x: B - 3n, y: B - 5n }, { x: -B + 11n, y: -B + 13n }];
    expect(hullPathOf(pts)).toBe(hullPathRef(asRef(pts)));
    expect(hullPathOf(pts)!.endsWith(" z")).toBe(true);
  });
  it("random point sets agree with an independent gift-wrapping reference", () => {
    let seed = 7;
    const rnd = (n: number): number => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return (seed >>> 8) % n; };
    for (let k = 0; k < 400; k++) {
      const pts = Array.from({ length: rnd(12) }, () => ({ x: BigInt(rnd(9) - 4) * 1_500_000n, y: BigInt(rnd(9) - 4) * 1_500_000n }));
      expect(hullPathOf(pts), JSON.stringify(pts, (_k, v) => (typeof v === "bigint" ? String(v) : v))).toBe(hullPathRef(asRef(pts)));
    }
  });
  const pos = (n: number): { x: bigint; y: bigint }[] => Array.from({ length: n }, (_, i) => px(i, (i * i) % 7));
  it("descendants through a chain of 64 groups below the hull are all found; the 65th level is not reached", () => {
    const chain = (depth: number): unknown[] => Array.from({ length: depth + 1 }, (_, k) => ({ intent: k === 0 ? "hull" : "hierarchy", visibility: "visible", members: [k], ...(k > 0 ? { parent: k - 1 } : {}) }));
    const p = pos(70);
    const all64 = Array.from({ length: 65 }, (_, i) => p[i]!);
    expect(hullPaths(chain(64), 70, p)).toEqual([hullPathOf(all64)]);
    expect(hullPaths(chain(65), 70, p)).toEqual([hullPathOf(all64)]); // member 65 lies 65 levels below: not reached
    expect(hullPathOf([...all64, p[65]!])).not.toBe(hullPathOf(all64)); // control: it would change the hull
  });
  it("descendants of any visibility count (audit F-05): a hidden child group's members are in its visible hull", () => {
    const p = pos(3);
    expect(hullPaths([{ intent: "hull", visibility: "visible", members: [0] }, { intent: "hierarchy", visibility: "hidden", members: [1], parent: 0 }, { intent: "hull", visibility: "hidden", members: [2], parent: 0 }], 3, p))
      .toEqual([hullPathOf([p[0]!, p[1]!, p[2]!])]);
  });
  it("a hidden hull group draws nothing; a hull whose members are all hidden draws nothing; other intents draw nothing", () => {
    const p: ({ x: bigint; y: bigint } | undefined)[] = pos(4);
    expect(hullPaths([{ intent: "hull", visibility: "hidden", members: [0, 1] }], 4, p)).toEqual([]);
    expect(hullPaths([{ intent: "hull", visibility: "visible", members: [0, 1] }], 4, [undefined, undefined, p[2], p[3]])).toEqual([]);
    for (const intent of ["hierarchy", "collapse", "aggregate"]) expect(hullPaths([{ intent, visibility: "visible", members: [0, 1] }], 4, p)).toEqual([]);
    expect(hullPaths([{ intent: "hull", visibility: "collapsed", collapsed: true, members: [0, 1] }], 4, p)).toEqual([hullPathOf([p[0]!, p[1]!])]);
  });
  it("forged groups: parent cycles, self parents, out-of-range, fractional and non-integer members and parents are skipped; nothing loops or throws", () => {
    const p = pos(5);
    const groups = [
      { intent: "hull", visibility: "visible", members: [0, 99, -1, 1.5, "2"], parent: 1 },
      { intent: "hierarchy", visibility: "visible", members: [1], parent: 0 },
      { intent: "hierarchy", visibility: "visible", members: [3], parent: 2 },
      { intent: "hierarchy", visibility: "visible", members: [4], parent: 7.5 },
      null, 5, "g", { intent: "hull", members: "0" }, { intent: "hull", visibility: "visible" },
    ];
    expect(hullPaths(groups, 5, p)).toEqual([hullPathOf([p[0]!, p[1]!])]); // group 0 through the 0<->1 cycle: members 0 and 1, once
  });
  it("the WE-3 hull layer of H1 + LH1 at H-base and its SS04/SS05 variants (independent reference)", async () => {
    const em = await enriched(H1.scene, H1.layout);
    const s = JSON.parse(igdmText("states/SH01.state.json")) as SemanticState;
    const doc = renderSvg(em.model, s, { igdm: true });
    const layer = doc.split("\n").filter((l) => l.startsWith('<path class="igr-hull" d="')).map((l) => l.slice(26, -3));
    expect(layer).toEqual(["M 100 100 L 400 100 L 250 400 z", "M 250 200 L 250 200", "M 250 200 L 400 100", "M 100 100 L 400 100"]);
    const vp = s.viewport;
    expect(centre(s, em.model.nodes[0]!.x, em.model.nodes[0]!.y).X).toBe((BigInt(em.model.nodes[0]!.x) - BigInt(vp.center_x)) * BigInt(vp.zoom) + 450_000_000n);
  });
});

// ---- T-11 -------------------------------------------------------------------------------------------------------------------------
const cj = (v: unknown): Uint8Array => canonicalBytesSigned(v as CJValue);
const X_IDS = ["x-igdm.badge", "x-igdm.hull", "x-igdm.label", "x-igdm.ring", "x-igdm.role"];
describe("T-11 manifest: x-igdm.* exactly under igdm, supported only; default manifests unchanged (section 11)", () => {
  for (const host of ["headless", "dom"] as const) {
    it(host, () => {
      const off = svgManifest(host), offFalse = svgManifest(host, { svg: { igdm: false } }), on = svgManifest(host, { svg: { igdm: true } });
      expect(dec(cj(off))).toBe(readFileSync(join(ORACLE_DIR, `json/U06.${host}.manifest.json`), "utf8"));
      expect(dec(cj(offFalse))).toBe(dec(cj(off)));
      const offKeys = Object.keys(off.capabilities), onKeys = Object.keys(on.capabilities);
      expect(onKeys.filter((k) => !offKeys.includes(k)).sort()).toEqual(X_IDS);
      expect(offKeys.filter((k) => k.startsWith("x-"))).toEqual([]);
      for (const k of X_IDS) expect((on.capabilities as Record<string, unknown>)[k]).toEqual({ status: "supported" });
      for (const k of offKeys) expect((on.capabilities as Record<string, unknown>)[k]).toEqual((off.capabilities as Record<string, unknown>)[k]);
      expect(() => verifyManifest(on)).not.toThrow();
      expect(svgManifest(host, { svg: { igdm: true, style: false } })).toEqual(on); // the manifest never depends on style
    });
  }
  it("createSvgRenderer(o).manifest equals svgManifest('headless', o)", () => {
    for (const o of [undefined, { svg: { igdm: true } }, { svg: { igdm: true, labels: false } }, { svg: { igdm: false } }]) expect(dec(cj(createSvgRenderer(o).manifest))).toBe(dec(cj(svgManifest("headless", o))));
  });
});

// ---- T-13 -------------------------------------------------------------------------------------------------------------------------
describe("T-13 readSvgIgdm: W11-W17 beyond the bad/ rows (section 14)", () => {
  const se01 = igdmText("svg/SE01.svg"), se02 = igdmText("svg/SE02.svg"), ss08 = igdmText("svg/SS08.svg"), sh01 = igdmText("svg/SH01.svg"), se17 = igdmText("svg/SE17.svg");
  const rejects = (svg: string): string => errOf(() => readSvgIgdm(svg));
  const swapLines = (svg: string, a: string, b: string): string => { const l = svg.split("\n"); const i = l.findIndex((x) => x.startsWith(a)), j = l.findIndex((x) => x.startsWith(b)); [l[i], l[j]] = [l[j]!, l[i]!]; return l.join("\n"); };
  it("accepts every enriched expected document of the corpus and rejects igr-svg/1 (W17); readSvg rejects enriched documents", () => {
    for (const r of rows) if (r.expected.startsWith("svg/") && isEnrichedDoc(igdmText(r.expected))) expect(() => readSvgIgdm(igdmText(r.expected)), r.id).not.toThrow();
    expect(rejects(readFileSync(join(ORACLE_DIR, "svg/G01.svg"), "utf8"))).toBe("INVALID_INPUT/SCHEMA");
    expect(errOf(() => readSvg(se01))).toBe("INVALID_INPUT/SCHEMA");
    expect(rejects(se01.replace('data-igr-svg="igr-svg-igdm/1"', 'data-igr-svg="igr-svg/1"'))).toBe("INVALID_INPUT/SCHEMA");
  });
  it("readSvg keeps the igr-svg/1 allowlist (audit F-02): an igr-svg/1 document carrying exactly one enriched production is rejected; the strip-map outputs are accepted", () => {
    const plain02 = strip(se02).join("\n"), plain01 = strip(se01).join("\n");
    expect(() => readSvg(plain02)).not.toThrow();
    expect(() => readSvg(plain01)).not.toThrow();
    for (const r of rows) if (r.expected.startsWith("svg/") && isEnrichedDoc(igdmText(r.expected))) expect(() => readSvg(strip(igdmText(r.expected)).join("\n")), r.id).not.toThrow();
    const one: [string, string][] = [
      ["hint ring", plain02.replace("<title>p 2</title>\n", '<title>p 2</title>\n<circle class="igr-ring-hint igr-ringrole-info" cx="450" cy="300" r="22"/>\n')],
      ["role token", plain02.replace('class="igr-node igr-k0"', 'class="igr-node igr-k0 igr-role-warning"')],
      ["emphasis token", plain02.replace('class="igr-node igr-k0"', 'class="igr-node igr-k0 igr-emph-low"')],
      ["edge role token", plain01.replace('class="igr-edge"', 'class="igr-edge igr-role-active"')],
      ["badge", plain01.replace('text-anchor="middle">One</text>\n', 'text-anchor="middle">One</text>\n<text class="igr-badge" x="50.072" y="175.6" text-anchor="start">7</text>\n')],
      ["hull layer", plain01.replace('<g class="igr-nodes">\n', '<g class="igr-hulls" aria-hidden="true">\n<path class="igr-hull" d="M 32.072 193.6 L 867.928 406.4"/>\n</g>\n<g class="igr-nodes">\n')],
    ];
    for (const [what, svg] of one) {
      expect(svg, what).not.toBe(what.includes("edge") || what === "badge" || what === "hull layer" ? plain01 : plain02); // the piece was inserted
      expect(errOf(() => readSvg(svg)), what).toBe("INVALID_INPUT/SCHEMA");
    }
  });
  it("W13: both orders of every pair of optional class tokens; unknown or repeated tokens", () => {
    expect(rejects(se02.replace("igr-role-warning igr-emph-low", "igr-emph-low igr-role-warning"))).toBe("INVALID_INPUT/SCHEMA");
    expect(rejects(ss08.replace("igr-role-warning igr-emph-low igr-selected", "igr-role-warning igr-selected igr-emph-low"))).toBe("INVALID_INPUT/SCHEMA");
    expect(rejects(ss08.replace("igr-k0 igr-role-warning", "igr-k0 igr-selected igr-role-warning").replace("igr-emph-low igr-selected", "igr-emph-low"))).toBe("INVALID_INPUT/SCHEMA");
    expect(rejects(ss08.replace("igr-selected igr-focused", "igr-focused igr-selected"))).toBe("INVALID_INPUT/SCHEMA");
    expect(rejects(se02.replace("igr-role-warning igr-emph-low", "igr-role-warning igr-role-warning igr-emph-low"))).toBe("INVALID_INPUT/SCHEMA");
    expect(rejects(se02.replace(' igr-emph-low"', ' igr-emph-none"'))).toBe("INVALID_INPUT/SCHEMA");
    expect(rejects(se02.replace("igr-role-warning igr-emph-low", "igr-role-neutral igr-emph-low"))).toBe("INVALID_INPUT/SCHEMA");
    expect(() => readSvgIgdm(se02.replace("igr-role-warning igr-emph-low", "igr-role-info igr-emph-medium"))).not.toThrow(); // control: a valid pair
    expect(rejects(se01.replace('class="igr-edge igr-role-active"', 'class="igr-edge igr-emph-high igr-role-active"'))).toBe("INVALID_INPUT/SCHEMA");
    expect(() => readSvgIgdm(se17)).not.toThrow(); // edge role then emphasis
  });
  it("W14: one hint ring before the IGR/1 rings and the shape, r 22, the shape's centre, a ROLE10 token", () => {
    expect(rejects(swapLines(se02, '<circle class="igr-ring-hint', '<circle class="igr-shape"'))).toBe("INVALID_INPUT/SCHEMA");
    expect(rejects(swapLines(ss08, '<circle class="igr-ring-hint', '<circle class="igr-ring-sel"'))).toBe("INVALID_INPUT/SCHEMA");
    expect(rejects(se02.replace('r="22"', 'r="21"'))).toBe("INVALID_INPUT/SCHEMA");
    expect(rejects(se02.replace('class="igr-ring-hint igr-ringrole-info"', 'class="igr-ring-hint igr-ringrole-x-halo"'))).toBe("INVALID_INPUT/SCHEMA");
    expect(rejects(se02.replace(/(<circle class="igr-ring-hint[^\n]*\n)/, "$1$1"))).toBe("INVALID_INPUT/SCHEMA");
    expect(() => readSvgIgdm(se02.replace('class="igr-ring-hint igr-ringrole-info"', 'class="igr-ring-hint igr-ringrole-neutral"'))).not.toThrow();
  });
  it("W15: one badge after the shape and the label, text-anchor start", () => {
    expect(rejects(se01.replace('text-anchor="start">7<', 'text-anchor="middle">7<'))).toBe("INVALID_INPUT/SCHEMA");
    expect(rejects(se01.replace(/(<text class="igr-badge"[^\n]*\n)/, "$1$1"))).toBe("INVALID_INPUT/SCHEMA");
    expect(rejects(swapLines(se01, '<circle class="igr-shape" cx="32.072"', '<text class="igr-badge"'))).toBe("INVALID_INPUT/SCHEMA");
    expect(() => readSvgIgdm(se01.replace(/<text class="igr-label" x="32.072"[^\n]*\n/, ""))).not.toThrow(); // a badge without a label
  });
  it("W11/W12: hull layer placement and path grammar", () => {
    expect(rejects(se01.replace("L 867.928 406.4\"/>", "L 867.928 406.4 z\"/>"))).toBe("INVALID_INPUT/SCHEMA"); // z on two points
    expect(rejects(sh01.replace("L 250 400 z\"/>", "L 250 400\"/>"))).toBe("INVALID_INPUT/SCHEMA"); // three points without z
    expect(rejects(se01.replace('d="M 32.072 193.6 L 867.928 406.4"', 'd="M 32.072 193.6"'))).toBe("INVALID_INPUT/SCHEMA"); // one point
    expect(rejects(se01.replace('d="M 32.072 193.6 L 867.928 406.4"', 'd="M 32.072 193.6 Q 1 2 867.928 406.4"'))).toBe("INVALID_INPUT/SCHEMA");
    expect(rejects(se01.replace('d="M 32.072 193.6 L 867.928 406.4"', 'd="M 32.072 193.6 L 867.928 406.40"'))).toBe("INVALID_INPUT/SCHEMA");
    expect(rejects(se01.replace('<g class="igr-hulls" aria-hidden="true">\n', '<g class="igr-hulls" aria-hidden="true">\n<circle class="igr-shape" cx="1" cy="1" r="10"/>\n'))).toBe("INVALID_INPUT/SCHEMA");
    expect(rejects(se02.replace('<g class="igr-hulls" aria-hidden="true">\n</g>\n', ""))).toBe("INVALID_INPUT/SCHEMA"); // the layer is required
    expect(() => readSvgIgdm(se02)).not.toThrow(); // the empty layer
  });
  it("W16: the style body is the 19 + 15 lines exactly; without <style> the hull layer still follows", () => {
    expect(rejects(se01.replace(/\.igr-badge\{[^\n]*\n/, ""))).toBe("INVALID_INPUT/SCHEMA");
    expect(() => readSvgIgdm(igdmText("svg/SO08.svg"))).not.toThrow();
  });
  it("the readout carries the hint fields of section 14 for SE02 (decoded)", () => {
    const ro = readSvgIgdm(se02);
    expect(ro.hulls).toEqual([]);
    expect(ro.nodes[0]).toMatchObject({ role: "warning", emphasis: "low", ring: "info", label: "Two" });
    expect(ro.nodes[0]!.badge).toBeUndefined();
    const r1 = readSvgIgdm(se01);
    expect(r1.hulls).toEqual([{ d: "M 32.072 193.6 L 867.928 406.4" }]);
    expect(r1.nodes[0]).toMatchObject({ badge: "7", badge_x: "50.072", badge_y: "175.6", label: "One" });
    expect(r1.nodes[1]).toMatchObject({ emphasis: "high" });
    expect(r1.edges[0]).toMatchObject({ role: "active" });
    expect(readSvgIgdm(se17).nodes[0]!.badge).toBe('"&<>');
  });
});

