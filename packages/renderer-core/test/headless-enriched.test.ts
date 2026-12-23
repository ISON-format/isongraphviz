// Step 3a (design 43 rev 2, section 3.4, OD-33 (a)): the light subpath ./headless-enriched and createEnrichedHeadlessRenderer. Inline tests T-16
// (behaviour) and T-17 (boundaries) of renderer-core, continuing design 41's T-01..T-15 (design 43 section 16 numbers renderer-svg's own tests
// separately). Each top-level describe title begins with its T-id: the mutation harness (scripts/mutants.mjs) attributes a failing test to the
// killer MUTANTS.tsv names (N47, N48: T-16). The kit-level part of T-16 (a whole conformance pass over fixtures/oracles-igr, lifecycle rows
// included) is in the slow suite: test/slow/headless-enriched-kit.test.ts.
import { readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import * as esbuild from "esbuild";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import * as headlessEnriched from "../src/headless-enriched.js";
import { createEnrichedHeadlessRenderer } from "../src/headless-enriched.js";
import { createHeadlessRenderer } from "../src/headless/index.js";
import { buildAccessibleModel } from "../src/a11y.js";
import { buildEnrichedRenderModel } from "../src/enriched.js";
import { enrichmentOf, initialEnrichedState } from "../src/enrichment.js";
import { buildRenderModel } from "../src/model.js";
import { initialState, parseState, serializeState } from "../src/state.js";
import { layoutToScreen } from "../src/viewport.js";
import type { RenderModel, Renderer, SemanticState } from "../src/types.js";
import { dec, FIXTURES, read } from "./helpers.js";
import { cread, O1, R, settle, SIZE } from "./enrichedHelpers.js";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const SRC = join(ROOT, "src");
const pkg = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")) as Record<string, any>;
const env = (size: { width: number; height: number } = SIZE) => ({ host: "headless", size, reducedMotion: false });
const same = (a: Uint8Array, b: Uint8Array): boolean => Buffer.from(a).equals(Buffer.from(b));
const stateBytes = (m: RenderModel, r: Renderer): string => dec(serializeState(m, r.getState()));
const I1 = { id: "i:1", type: "p" };

async function loadedPair(m: RenderModel, size = SIZE, initial?: SemanticState): Promise<[Renderer, Renderer]> {
  const out: [Renderer, Renderer] = [createHeadlessRenderer(), createEnrichedHeadlessRenderer()];
  for (const r of out) { await r.initialize(env(size)); await r.loadScene(m, initial); }
  return out;
}

/** The 72 document rows of fixtures/oracles-svg (design 43 section 16 T-03: groups G, N, X, Y, O, F, L with a scene, a size and an svg/ file). */
const SVG = join(FIXTURES, "oracles-svg");
interface SvgRow { id: string; scene: string; layout: string; size: { width: number; height: number }; state: string }
const svgRows: SvgRow[] = readFileSync(join(SVG, "EXPECT.tsv"), "utf8").split("\n").slice(1).filter((l) => l !== "").map((l) => l.split("\t"))
  .filter((c) => /^[GNXYOFL]$/.test(c[1]!) && c[3] !== "" && /^svg\//.test(c[6]!))
  .map((c) => { const input = JSON.parse(c[5]!) as { size: { width: number; height: number }; state: string }; return { id: c[0]!, scene: c[3]!, layout: c[4]!, size: input.size, state: input.state }; });

describe("T-16 createEnrichedHeadlessRenderer: default seeding, explicit initial, equality with createHeadlessRenderer (design 43 section 3.4)", () => {
  it("default seeding on R1 + LR1 at 900x600: the state is GI02 (initialEnrichedState); createHeadlessRenderer gives initialState (control)", async () => {
    const em = await buildEnrichedRenderModel(R(1).scene, R(1).layout);
    const gi02 = cread("states/GI02.state.json");
    const [plain, enriched] = await loadedPair(em.model);
    expect(stateBytes(em.model, enriched)).toBe(dec(gi02));
    expect(enriched.getState()).toEqual(initialEnrichedState(em, SIZE));
    expect(enriched.getState().hidden.nodes).toEqual([I1]); // the declared-hidden node starts hidden
    expect(plain.getState()).toEqual(initialState(em.model, SIZE));
    expect(stateBytes(em.model, plain)).not.toBe(dec(gi02)); // control: the two factories differ on this input
  });
  it("the seeded state is what the renderer reports: probe().accessible is buildAccessibleModel(em.model, GI02); the hidden node is not in it", async () => {
    const em = await buildEnrichedRenderModel(R(1).scene, R(1).layout);
    const gi02 = parseState(em.model, cread("states/GI02.state.json"));
    const [, enriched] = await loadedPair(em.model);
    expect(enriched.probe().accessible).toEqual(buildAccessibleModel(em.model, gi02));
    expect(enriched.probe().state).toEqual(gi02);
    expect(JSON.stringify(enriched.probe().accessible.items.map((x) => x.address))).not.toContain('"node":{"id":"i:1"');
  });
  it("hitTest follows the seeded state (audit F-04): at the screen centre of the declared-hidden i:1 the enriched renderer hits nothing; createHeadlessRenderer hits i:1", async () => {
    const em = await buildEnrichedRenderModel(R(1).scene, R(1).layout);
    const n = em.model.nodes.find((x) => x.ref.id === "i:1")!;
    const [plain, enriched] = await loadedPair(em.model);
    const atRich = layoutToScreen(enriched.getState().viewport, { x: n.x, y: n.y });
    expect(enriched.hitTest(atRich)).toBeUndefined();
    const atPlain = layoutToScreen(plain.getState().viewport, { x: n.x, y: n.y });
    expect(plain.hitTest(atPlain)).toEqual({ node: I1 });
    // control: the same point under the same (GI02) viewport hits i:1 once the host un-hides it
    const shown: SemanticState = { ...enriched.getState(), hidden: { nodes: [], edges: [] } };
    const [, e2] = await loadedPair(em.model, SIZE, shown);
    expect(e2.hitTest(atRich)).toEqual({ node: I1 });
  });
  it("the size is chosen when the queued load runs: after a resize to 1x1 a reload seeds GI05; a load queued behind a load with an explicit 1x1 state likewise", async () => {
    const em = await buildEnrichedRenderModel(R(1).scene, R(1).layout);
    const gi05 = dec(cread("states/GI05.state.json"));
    const [plain, enriched] = await loadedPair(em.model);
    for (const r of [plain, enriched]) { r.dispatch({ type: "resize", width: 1, height: 1 }); await r.loadScene(em.model); }
    expect(stateBytes(em.model, enriched)).toBe(gi05);
    expect(plain.getState()).toEqual(initialState(em.model, { width: 1, height: 1 }));
    const r2 = createEnrichedHeadlessRenderer();
    const p = [r2.initialize(env()), r2.loadScene(em.model, initialState(em.model, { width: 1, height: 1 })), r2.loadScene(em.model)];
    await Promise.all(p);
    expect(stateBytes(em.model, r2)).toBe(gi05);
  });
  it("an explicit initial is used unchanged (never seeded): initialState, a state with a selection, and GI02 itself", async () => {
    const em = await buildEnrichedRenderModel(R(1).scene, R(1).layout);
    const core = initialState(em.model, { width: 640, height: 480 });
    const withSel: SemanticState = { ...core, selection: { nodes: [I1], edges: [] }, focus: { node: I1 } };
    for (const init of [core, withSel, initialEnrichedState(em, SIZE)]) {
      const [plain, enriched] = await loadedPair(em.model, SIZE, init);
      expect(enriched.getState()).toEqual(init);
      expect(enriched.getState()).toEqual(plain.getState());
      expect(enriched.probe()).toEqual(plain.probe());
    }
    const [, e] = await loadedPair(em.model, SIZE, core);
    expect(e.getState().hidden).toEqual({ nodes: [], edges: [] }); // the declared-hidden node is NOT hidden when the host gives the state
  });
  it("a core model (buildRenderModel) and a core scene through buildEnrichedRenderModel: equal to createHeadlessRenderer (GI07 = S01)", async () => {
    const o1 = O1();
    const core = await buildRenderModel(o1.scene, o1.layout);
    const em = await buildEnrichedRenderModel(o1.scene, o1.layout);
    expect(enrichmentOf(core)).toBeUndefined();
    expect(enrichmentOf(em.model)).toBe(em); // control: the seeding branch runs for this model
    const s01 = dec(cread("../oracles-igr/states/S01.state.json"));
    for (const m of [core, em.model]) {
      const [plain, enriched] = await loadedPair(m);
      expect(stateBytes(m, enriched)).toBe(s01);
      expect(enriched.probe()).toEqual(plain.probe());
    }
  });
  it("same manifest (default and given options), .length 0, same errors in every phase", async () => {
    expect(createEnrichedHeadlessRenderer().manifest).toEqual(createHeadlessRenderer().manifest);
    const o = { name: "x-subject", version: "1.2.3", capacity: { maxNodes: 5, maxEdges: 6, maxDrawnLabelUnits: 7 } };
    expect(createEnrichedHeadlessRenderer(o).manifest).toEqual(createHeadlessRenderer(o).manifest);
    expect(createEnrichedHeadlessRenderer.length).toBe(0);
    expect(createEnrichedHeadlessRenderer.length).toBe(createHeadlessRenderer.length);
    const em = await buildEnrichedRenderModel(R(1).scene, R(1).layout);
    const script = async (r: Renderer): Promise<string[]> => {
      const out: string[] = [];
      out.push(await settle(() => r.loadScene(em.model)));
      out.push(await settle(() => r.getState()));
      out.push(await settle(() => r.initialize({ ...env(), size: { width: 0, height: 1 } })));
      out.push(await settle(() => r.initialize(env())));
      out.push(await settle(() => r.probe()));
      out.push(await settle(() => r.loadScene({} as never)));
      out.push(await settle(() => r.loadScene(em.model, { igr: "IGR/1" } as never)));
      const pending = r.loadScene(em.model);
      out.push(await settle(() => r.getState()));
      out.push(await settle(() => pending));
      out.push(await settle(() => r.applySceneDelta({})));
      out.push(await settle(() => r.export("svg")));
      out.push(await settle(() => r.dispose()));
      out.push(await settle(() => r.loadScene(em.model)));
      return out;
    };
    const a = await script(createHeadlessRenderer()), b = await script(createEnrichedHeadlessRenderer());
    expect(b).toEqual(a);
    expect(a).toContain("INVALID_LIFECYCLE/BUSY");
    expect(a).toContain("INVALID_LIFECYCLE/DISPOSED");
  });
  it("a model over the renderer's own capacity is refused before seeding, as by createHeadlessRenderer", async () => {
    const em = await buildEnrichedRenderModel(R(1).scene, R(1).layout);
    const run = async (r: Renderer) => { await r.initialize(env()); return settle(() => r.loadScene(em.model)); };
    const got = await run(createEnrichedHeadlessRenderer({ capacity: { maxNodes: 1 } }));
    expect(got).toBe(await run(createHeadlessRenderer({ capacity: { maxNodes: 1 } })));
    expect(got).toBe("RESOURCE_LIMIT/NODE_LIMIT");
  });
  it(`containment over the ${svgRows.length} oracles-svg document inputs: through both builders, the same state, probe and export as createHeadlessRenderer (row size; row state when given)`, async () => {
    expect(svgRows).toHaveLength(72);
    for (const row of svgRows) {
      const s = read(join(SVG, row.scene)), l = read(join(SVG, row.layout));
      const em = await buildEnrichedRenderModel(s, l);
      expect(enrichmentOf(em.model), row.id).toBe(em);
      for (const m of [await buildRenderModel(s, l), em.model]) {
        const initials: (SemanticState | undefined)[] = [undefined];
        if (row.state !== "initial") initials.push(parseState(m, read(join(SVG, row.state))));
        for (const init of initials) {
          const [plain, enriched] = await loadedPair(m, row.size, init);
          expect(serializeState(m, enriched.getState()), row.id).toEqual(serializeState(m, plain.getState()));
          expect(enriched.probe(), row.id).toEqual(plain.probe());
          expect(same((await enriched.export("scene")).bytes, (await plain.export("scene")).bytes), row.id).toBe(true);
        }
      }
    }
  }, 120_000);
});

// Audit F-05: the shared body (src/headless/core.ts) of both factories. Gaps that predate step 3a, closed in the fast suite so that the mutation
// harness (which runs no slow test) sees them: V04 (a failed load swaps the model), V19 (EDGE_LIMIT checked before NODE_LIMIT), V07 (default name).
describe("T-16 (shared body) both factories: a failed load changes nothing, NODE_LIMIT before EDGE_LIMIT, the default renderer identity (audit F-05)", () => {
  const factories: [string, (o?: Parameters<typeof createHeadlessRenderer>[0]) => Renderer][] = [["createHeadlessRenderer", createHeadlessRenderer], ["createEnrichedHeadlessRenderer", createEnrichedHeadlessRenderer]];
  it("V04 (27 Law 7): a failed load of ANOTHER model leaves the previous scene and state: getState, probe, hitTest and export('scene') bytes unchanged", async () => {
    const o1 = O1();
    const core = await buildRenderModel(o1.scene, o1.layout);
    const other = (await buildEnrichedRenderModel(R(1).scene, R(1).layout)).model;
    const n = core.nodes[0]!;
    for (const [name, make] of factories) {
      const r = make();
      await r.initialize(env());
      await r.loadScene(core);
      r.dispatch({ type: "select", mode: "replace", targets: [{ node: { id: n.ref.id, type: n.ref.type } }] });
      const before = { state: r.getState(), probe: r.probe(), bytes: (await r.export("scene")).bytes };
      const at = layoutToScreen(before.state.viewport, { x: n.x, y: n.y });
      const hitBefore = r.hitTest(at);
      expect(hitBefore, name).toBeDefined();
      for (const bad of [{ igr: "IGR/1" }, initialState(core, SIZE)]) { // a malformed state; a state of the wrong scene
        expect(await settle(() => r.loadScene(other, bad as never)), name).not.toBe("ok");
        expect(r.getState(), name).toEqual(before.state);
        expect(r.probe(), name).toEqual(before.probe);
        expect(r.hitTest(at), name).toEqual(hitBefore);
        expect(same((await r.export("scene")).bytes, before.bytes), `${name}: export('scene') is still the previous scene`).toBe(true);
      }
    }
  });
  it("V19 (27 section 8.3): a model over both of the renderer's own limits is NODE_LIMIT (nodes are checked first); over the edge limit only, EDGE_LIMIT", async () => {
    const m = (await buildEnrichedRenderModel(R(1).scene, R(1).layout)).model;
    expect(m.nodes.length).toBe(2);
    expect(m.edges.length).toBe(2); // capacities must be positive: "over the edge limit" is maxEdges 1
    for (const [name, make] of factories) {
      const load = async (capacity: { maxNodes: number; maxEdges: number }) => { const r = make({ capacity }); await r.initialize(env()); return settle(() => r.loadScene(m)); };
      expect(await load({ maxNodes: 1, maxEdges: 1 }), name).toBe("RESOURCE_LIMIT/NODE_LIMIT");
      expect(await load({ maxNodes: 2, maxEdges: 1 }), name).toBe("RESOURCE_LIMIT/EDGE_LIMIT");
      expect(await load({ maxNodes: 2, maxEdges: m.edges.length }), name).toBe("ok");
    }
  });
  it("V07: the default renderer identity is isongraph-reference-headless 0.0.0 on host headless, for both factories", () => {
    for (const [name, make] of factories) expect(make().manifest.renderer, name).toEqual({ name: "isongraph-reference-headless", version: "0.0.0", host: "headless" });
  });
});

// ------------------------------------------------------------------------------------------------------------------------------------------
// T-17: the boundaries (design 43 section 3.4; Appendix A2 item 5)
// ------------------------------------------------------------------------------------------------------------------------------------------
interface Import { spec: string; typeOnly: boolean; names: { name: string; typeOnly: boolean }[] }
function importsOf(file: string): Import[] {
  const sf = ts.createSourceFile(file, readFileSync(file, "utf8"), ts.ScriptTarget.ES2022, true, ts.ScriptKind.TS);
  const out: Import[] = [];
  const visit = (n: ts.Node): void => {
    if ((ts.isImportDeclaration(n) || ts.isExportDeclaration(n)) && n.moduleSpecifier && ts.isStringLiteral(n.moduleSpecifier)) {
      const typeOnly = ts.isImportDeclaration(n) ? n.importClause?.isTypeOnly === true : n.isTypeOnly;
      const names: Import["names"] = [];
      if (ts.isImportDeclaration(n)) {
        const b = n.importClause?.namedBindings;
        if (n.importClause?.name) names.push({ name: "default", typeOnly });
        if (b && ts.isNamespaceImport(b)) names.push({ name: "*", typeOnly });
        if (b && ts.isNamedImports(b)) for (const e of b.elements) names.push({ name: (e.propertyName ?? e.name).text, typeOnly: typeOnly || e.isTypeOnly });
      } else if (n.exportClause && ts.isNamedExports(n.exportClause)) {
        for (const e of n.exportClause.elements) names.push({ name: (e.propertyName ?? e.name).text, typeOnly: typeOnly || e.isTypeOnly });
      } else names.push({ name: "*", typeOnly });
      out.push({ spec: n.moduleSpecifier.text, typeOnly, names });
    }
    if (ts.isCallExpression(n) && n.expression.kind === ts.SyntaxKind.ImportKeyword) out.push({ spec: "dynamic import()", typeOnly: false, names: [] });
    ts.forEachChild(n, visit);
  };
  visit(sf);
  return out;
}
/** The runtime names a source file exports (value declarations and value export clauses; types excluded). */
function valueExports(file: string): string[] {
  const sf = ts.createSourceFile(file, readFileSync(file, "utf8"), ts.ScriptTarget.ES2022, true, ts.ScriptKind.TS);
  const out: string[] = [];
  for (const s of sf.statements) {
    const mods = ts.canHaveModifiers(s) ? ts.getModifiers(s) ?? [] : [];
    if (mods.some((m) => m.kind === ts.SyntaxKind.ExportKeyword)) {
      if (ts.isVariableStatement(s)) for (const d of s.declarationList.declarations) out.push(d.name.getText(sf));
      else if ((ts.isFunctionDeclaration(s) || ts.isClassDeclaration(s)) && s.name) out.push(s.name.text);
    }
    if (ts.isExportDeclaration(s) && !s.isTypeOnly) {
      if (s.exportClause && ts.isNamedExports(s.exportClause)) { for (const e of s.exportClause.elements) if (!e.isTypeOnly) out.push(e.name.text); }
      else if (!s.exportClause) out.push("*");
    }
  }
  return out;
}
/** The src files a module reaches through relative non-type imports (itself included), relative to src with forward slashes. */
function reach(file: string, seen = new Set<string>()): Set<string> {
  const rel = relative(SRC, file).replace(/\\/g, "/");
  if (seen.has(rel)) return seen;
  seen.add(rel);
  for (const i of importsOf(file)) if (i.spec.startsWith(".") && !i.typeOnly && i.names.some((n) => !n.typeOnly)) reach(resolve(dirname(file), i.spec.replace(/\.js$/, ".ts")), seen);
  return seen;
}
const walk = (dir: string, out: string[] = []): string[] => { for (const f of readdirSync(dir)) { const p = join(dir, f); if (statSync(p).isDirectory()) walk(p, out); else out.push(p); } return out; };

describe("T-17 boundaries of ./headless-enriched and the package-internal src/headless/core.ts (design 43 section 3.4, Appendix A2)", () => {
  it("./headless-enriched exports exactly createEnrichedHeadlessRenderer; package.json maps it to its dist files, as the last exports key", () => {
    expect(Object.keys(headlessEnriched)).toEqual(["createEnrichedHeadlessRenderer"]);
    expect(typeof headlessEnriched.createEnrichedHeadlessRenderer).toBe("function");
    expect(valueExports(join(SRC, "headless-enriched.ts"))).toEqual(["createEnrichedHeadlessRenderer"]);
    expect(pkg["exports"]["./headless-enriched"]).toEqual({ types: "./dist/headless-enriched.d.ts", import: "./dist/headless-enriched.js" });
    expect(Object.keys(pkg["exports"]).at(-1)).toBe("./headless-enriched");
  });
  it("createHeadlessRendererWith is package-internal: exported by src/headless/core.ts only, re-exported by no entry, and core.ts is no exports target", () => {
    expect(valueExports(join(SRC, "headless/core.ts"))).toContain("createHeadlessRendererWith");
    const entries = Object.values(pkg["exports"] as Record<string, { import: string }>).map((e) => e.import.replace(/^\.\/dist\//, "").replace(/\.js$/, ".ts"));
    expect(entries).not.toContain("headless/core.ts");
    for (const f of entries) {
      expect(valueExports(join(SRC, f)), f).not.toContain("createHeadlessRendererWith");
      expect(valueExports(join(SRC, f)), f).not.toContain("*");
    }
    expect(valueExports(join(SRC, "headless/index.ts"))).toEqual(["createHeadlessRenderer"]);
  });
  it("src/headless/index.ts reaches src/headless/core.ts and neither src/enriched.ts nor src/enrichment.ts; core.ts reaches neither either", () => {
    const fromIndex = reach(join(SRC, "headless/index.ts"));
    expect(fromIndex.has("headless/core.ts")).toBe(true);
    for (const f of ["enriched.ts", "enrichment.ts", "headless-enriched.ts"]) expect(fromIndex.has(f), f).toBe(false);
    const fromCore = reach(join(SRC, "headless/core.ts"));
    for (const f of ["enriched.ts", "enrichment.ts", "headless-enriched.ts", "headless/index.ts"]) expect(fromCore.has(f), f).toBe(false);
  });
  it("src/headless-enriched.ts imports only ./headless/core.js, ./enrichment.js and ./state.js / ./types.js, and reaches only light modules", () => {
    for (const i of importsOf(join(SRC, "headless-enriched.ts"))) expect(["./headless/core.js", "./enrichment.js", "./state.js", "./types.js"], i.spec).toContain(i.spec);
    const reached = reach(join(SRC, "headless-enriched.ts"));
    expect(reached.has("headless/core.ts")).toBe(true);
    expect(reached.has("enrichment.ts")).toBe(true);
    expect(reached.has("enriched.ts")).toBe(false);
    const light = new Set(["headless-enriched.ts", ...reach(join(SRC, "headless/index.ts")), ...reach(join(SRC, "enrichment.ts"))]);
    for (const f of reached) expect(light.has(f), `${f} is not a light module`).toBe(true);
    for (const f of reached) for (const i of importsOf(join(SRC, f))) {
      expect(/layout-igdm|igdm-core/.test(i.spec), `${f} imports ${i.spec}`).toBe(false);
      if (!i.spec.startsWith(".")) expect(["isongraph-visualize-scene-core", "isongraph-visualize-scene-core/primitives", "isongraph-visualize-layout-core"], `${f} imports ${i.spec}`).toContain(i.spec);
    }
  });
  it("no other source file imports src/headless/core.ts", () => {
    for (const p of walk(SRC).filter((x) => x.endsWith(".ts"))) {
      const rel = relative(SRC, p).replace(/\\/g, "/");
      if (rel === "headless/index.ts" || rel === "headless-enriched.ts") continue;
      for (const i of importsOf(p)) expect(resolve(dirname(p), i.spec.replace(/\.js$/, ".ts")) === join(SRC, "headless/core.ts"), `${rel} imports ${i.spec}`).toBe(false);
    }
  });

  // Bundle check, as T-03 (esbuild 0.28.2, --bundle --format=esm --minify --platform=browser over src; metafile.outputs[*].inputs with
  // bytesInOutput > 0), in both modes (package sideEffects annotations honoured and ignored).
  interface Bundle { total: number; inputs: [string, number][] }
  const bundle = async (contents: string, ignoreAnnotations: boolean): Promise<Bundle> => {
    const r = await esbuild.build({ stdin: { contents, resolveDir: ROOT, loader: "ts" }, absWorkingDir: ROOT, bundle: true, format: "esm", minify: true,
      platform: "browser", write: false, metafile: true, logLevel: "silent", ignoreAnnotations });
    const inputs = Object.entries(Object.values(r.metafile!.outputs)[0]!.inputs).map(([k, v]) => [k.replace(/\\/g, "/"), v.bytesInOutput] as [string, number]).filter(([, b]) => b > 0);
    return { total: r.outputFiles![0]!.contents.length, inputs };
  };
  const under = (b: Bundle, re: RegExp): string[] => b.inputs.filter(([k]) => re.test(k)).map(([k]) => k);
  const LAYOUT_IGDM = /(^|\/)(isongraph-visualize-)?layout-igdm\//;
  const IGDM_CORE = /(^|\/)(isongraph-visualize-)?igdm-core\//;
  const ownBytes = (b: Bundle): number => b.inputs.filter(([k]) => !/ison-graph-ts/.test(k)).reduce((n, [, x]) => n + x, 0);
  const sizes: string[] = [];
  for (const ignoreAnnotations of [false, true]) {
    const mode = ignoreAnnotations ? "sideEffects ignored" : "sideEffects honoured";
    it(`bundles: createEnrichedHeadlessRenderer has no layout-igdm, igdm-core or src/enriched.ts byte; createHeadlessRenderer has no enrichment byte either (${mode})`, async () => {
      const plain = await bundle('import { createHeadlessRenderer } from "./src/headless/index.js"; console.log(createHeadlessRenderer);', ignoreAnnotations);
      const rich = await bundle('import { createEnrichedHeadlessRenderer } from "./src/headless-enriched.js"; console.log(createEnrichedHeadlessRenderer);', ignoreAnnotations);
      for (const b of [plain, rich]) {
        expect(under(b, LAYOUT_IGDM)).toEqual([]);
        expect(under(b, IGDM_CORE)).toEqual([]);
        expect(under(b, /src\/enriched\.ts$/)).toEqual([]);
        expect(under(b, /src\/headless\/core\.ts$/)).toHaveLength(1); // control: the shared body is in both bundles
      }
      expect(under(plain, /src\/(enrichment|headless-enriched)\.ts$/)).toEqual([]);
      expect(under(rich, /src\/enrichment\.ts$/)).toHaveLength(1); // control: the light module is in the bundle
      expect(under(rich, /src\/headless-enriched\.ts$/)).toHaveLength(1);
      sizes.push(`${mode}: createHeadlessRenderer ${plain.total}, createEnrichedHeadlessRenderer ${rich.total} (+${rich.total - plain.total}; own bytes +${ownBytes(rich) - ownBytes(plain)})`);
    }, 120_000);
  }
  it("recorded sizes (not asserted)", () => { console.log(`T-17 sizes (minified bytes): ${sizes.join("; ")}`); });
});
