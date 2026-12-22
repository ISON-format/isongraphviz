// Step 2 surface, dependency and bundle boundaries (design 41 sections 4, 5.1, 7: T-01, T-02, T-03). Each top-level describe title begins with
// its T-id, so that the mutation harness (scripts/mutants.mjs) can attribute a failing test to the killer MUTANTS.tsv names.
import { readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import * as esbuild from "esbuild";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import * as scene from "isongraph-visualize-scene-core";
import * as primitives from "isongraph-visualize-scene-core/primitives";
import * as layout from "isongraph-visualize-layout-core";
import * as layoutIgdm from "isongraph-visualize-layout-igdm";
import * as igdmScene from "isongraph-visualize-igdm-core/scene";
import * as api from "../src/index.js";
import * as enriched from "../src/enriched.js";
import * as enrichment from "../src/enrichment.js";
import { buildRenderModel } from "../src/model.js";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const SRC = join(ROOT, "src");
const walk = (dir: string, out: string[] = []): string[] => { for (const f of readdirSync(dir)) { const p = join(dir, f); if (statSync(p).isDirectory()) walk(p, out); else out.push(p); } return out; };
const sources = walk(SRC).filter((p) => p.endsWith(".ts"));
const pkg = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")) as Record<string, any>;
const LIGHT = ["enrichedModelBytes", "enrichmentOf", "initialEnrichedState", "isEnrichedRenderModel"];

interface Import { spec: string; typeOnly: boolean; names: { name: string; typeOnly: boolean }[]; exported: boolean }
/** Every import and re-export declaration of a source file (TypeScript compiler API), with the imported names and whether each is type-only. */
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
      out.push({ spec: n.moduleSpecifier.text, typeOnly, names, exported: ts.isExportDeclaration(n) });
    }
    if (ts.isCallExpression(n) && n.expression.kind === ts.SyntaxKind.ImportKeyword) out.push({ spec: "dynamic import()", typeOnly: false, names: [], exported: false });
    ts.forEachChild(n, visit);
  };
  visit(sf);
  return out;
}
/** The names a source file exports (declarations with `export` and export clauses), types included. */
function exportedNames(file: string): string[] {
  const sf = ts.createSourceFile(file, readFileSync(file, "utf8"), ts.ScriptTarget.ES2022, true, ts.ScriptKind.TS);
  const out: string[] = [];
  for (const s of sf.statements) {
    const mods = ts.canHaveModifiers(s) ? ts.getModifiers(s) ?? [] : [];
    if (mods.some((m) => m.kind === ts.SyntaxKind.ExportKeyword)) {
      if (ts.isVariableStatement(s)) for (const d of s.declarationList.declarations) out.push(d.name.getText(sf));
      else if ((ts.isFunctionDeclaration(s) || ts.isInterfaceDeclaration(s) || ts.isTypeAliasDeclaration(s) || ts.isClassDeclaration(s)) && s.name) out.push(s.name.text);
    }
    if (ts.isExportDeclaration(s) && s.exportClause && ts.isNamedExports(s.exportClause)) for (const e of s.exportClause.elements) out.push(e.name.text);
  }
  return out;
}
/** The src files a module reaches through relative imports (itself included), as paths relative to src with forward slashes. */
function reach(file: string, seen = new Set<string>()): Set<string> {
  const rel = relative(SRC, file).replace(/\\/g, "/");
  if (seen.has(rel)) return seen;
  seen.add(rel);
  for (const i of importsOf(file)) if (i.spec.startsWith(".") && !i.typeOnly) reach(resolve(dirname(file), i.spec.replace(/\.js$/, ".ts")), seen);
  return seen;
}

describe("T-01 surface of ./enrichment and ./enriched (design 41 sections 4, 5.1)", () => {
  it("./enrichment exports exactly the four light functions; ./enriched the same objects plus buildEnrichedRenderModel", () => {
    expect(Object.keys(enrichment).sort()).toEqual(LIGHT);
    expect(Object.keys(enriched).sort()).toEqual(["buildEnrichedRenderModel", ...LIGHT].sort());
    for (const n of LIGHT) {
      expect(typeof (enrichment as Record<string, unknown>)[n], n).toBe("function");
      expect((enriched as Record<string, unknown>)[n], n).toBe((enrichment as Record<string, unknown>)[n]);
    }
  });
  it(".length: buildEnrichedRenderModel 3 (equal to buildRenderModel's), isEnrichedRenderModel 1, enrichedModelBytes 1, initialEnrichedState 2, enrichmentOf 1", () => {
    expect(enriched.buildEnrichedRenderModel.length).toBe(3);
    expect(enriched.buildEnrichedRenderModel.length).toBe(buildRenderModel.length);
    expect(enrichment.isEnrichedRenderModel.length).toBe(1);
    expect(enrichment.enrichedModelBytes.length).toBe(1);
    expect(enrichment.initialEnrichedState.length).toBe(2);
    expect(enrichment.enrichmentOf.length).toBe(1);
  });
  it("package.json: the two subpaths point at their dist files; dependencies are exactly the four sibling packages by file: path", () => {
    expect(pkg["exports"]["./enriched"]).toEqual({ types: "./dist/enriched.d.ts", import: "./dist/enriched.js" });
    expect(pkg["exports"]["./enrichment"]).toEqual({ types: "./dist/enrichment.d.ts", import: "./dist/enrichment.js" });
    expect(pkg["dependencies"]).toEqual({
      "isongraph-visualize-scene-core": "file:../scene-core", "isongraph-visualize-layout-core": "file:../layout-core",
      "isongraph-visualize-layout-igdm": "file:../layout-igdm", "isongraph-visualize-igdm-core": "file:../igdm-core",
    });
    expect(pkg["scripts"]["mutants"]).toBe("node scripts/mutants.mjs");
  });
  it("the root entry gains nothing: its runtime names are unchanged and it reaches neither src/enriched.ts nor src/enrichment.ts", () => {
    for (const n of ["buildEnrichedRenderModel", ...LIGHT, "deriveModel"]) expect(Object.keys(api), n).not.toContain(n);
    const fromRoot = reach(join(SRC, "index.ts"));
    expect(fromRoot.has("enriched.ts")).toBe(false);
    expect(fromRoot.has("enrichment.ts")).toBe(false);
    for (const sub of ["headless/index.ts", "conformance/index.ts", "conformance/node.ts"]) {
      const r = reach(join(SRC, sub));
      expect(r.has("enriched.ts") || r.has("enrichment.ts"), sub).toBe(false);
    }
  });
  it("deriveModel and BoundPair are package-internal: exported by none of src/index.ts, src/enriched.ts, src/enrichment.ts", () => {
    for (const f of ["index.ts", "enriched.ts", "enrichment.ts"]) {
      const names = exportedNames(join(SRC, f));
      expect(names, f).not.toContain("deriveModel");
      expect(names, f).not.toContain("BoundPair");
    }
    expect(exportedNames(join(SRC, "model.ts"))).toEqual(expect.arrayContaining(["deriveModel", "BoundPair"]));
  });
  it("surface.test.ts's rule holds unedited with the new files: no source function takes a scene_sha256 / sceneSha256 parameter", () => {
    expect(sources.map((p) => relative(SRC, p).replace(/\\/g, "/"))).toEqual(expect.arrayContaining(["enriched.ts", "enrichment.ts", "model.ts"]));
    for (const p of sources) expect(readFileSync(p, "utf8"), relative(ROOT, p)).not.toMatch(/\(\s*(?:[a-z]+: [^,)]+,\s*)*scene_?[sS]ha256\s*:/);
    const decl = readFileSync(join(SRC, "enriched.ts"), "utf8").match(/export async function buildEnrichedRenderModel\(([^)]*)\)/)![1]!;
    expect(decl).not.toMatch(/sha|hash/i);
  });
  it("re-exports no value of scene-core, layout-core, layout-igdm or igdm-core", () => {
    const theirs = [scene, primitives, layout, layoutIgdm, igdmScene].flatMap((m) => Object.values(m));
    for (const [name, v] of [...Object.entries(enriched), ...Object.entries(enrichment)]) expect(theirs.includes(v), name).toBe(false);
  });
});

describe("T-02 dependency boundary (design 41 section 4)", () => {
  const IGDM_SCENE = "isongraph-visualize-igdm-core/scene";
  it("src/enriched.ts imports from layout-igdm only bindEnrichedLayout (and types), from igdm-core only ./scene (groupsOf and types)", () => {
    const imps = importsOf(join(SRC, "enriched.ts"));
    for (const i of imps.filter((x) => x.spec.startsWith("isongraph-visualize-layout-igdm"))) {
      expect(i.spec).toBe("isongraph-visualize-layout-igdm");
      for (const n of i.names) if (!n.typeOnly) expect(n.name).toBe("bindEnrichedLayout");
    }
    expect(imps.some((i) => i.spec === "isongraph-visualize-layout-igdm" && i.names.some((n) => n.name === "bindEnrichedLayout" && !n.typeOnly))).toBe(true);
    for (const i of imps.filter((x) => x.spec.startsWith("isongraph-visualize-igdm-core"))) {
      expect(i.spec).toBe(IGDM_SCENE);
      for (const n of i.names) if (!n.typeOnly) expect(n.name).toBe("groupsOf");
    }
    for (const i of imps.filter((x) => x.spec === "isongraph-visualize-scene-core/primitives")) {
      for (const n of i.names) if (!n.typeOnly) expect(["canonicalBytesSigned", "nodeKey", "nodeRefFromWire", "snapshotBytes", "compareUtf8"]).toContain(n.name);
    }
    for (const i of imps) expect(i.exported && !i.typeOnly && !i.spec.startsWith("."), `re-export from ${i.spec}`).toBe(false);
  });
  it("no other file of src imports layout-igdm or igdm-core", () => {
    for (const p of sources.filter((x) => relative(SRC, x) !== "enriched.ts")) {
      for (const i of importsOf(p)) expect(/layout-igdm|igdm-core/.test(i.spec), `${relative(SRC, p)} imports ${i.spec}`).toBe(false);
    }
  });
  it("src/enrichment.ts imports only relative renderer-core modules and scene-core/primitives, and reaches no src/enriched.ts", () => {
    const imps = importsOf(join(SRC, "enrichment.ts"));
    for (const i of imps) {
      if (i.spec.startsWith(".")) { expect(["./model.js", "./state.js", "./reduce.js", "./elements.js", "./errors.js", "./types.js"], i.spec).toContain(i.spec); continue; }
      expect(i.spec).toBe("isongraph-visualize-scene-core/primitives");
    }
    const reached = reach(join(SRC, "enrichment.ts"));
    expect(reached.has("enriched.ts")).toBe(false);
    for (const f of reached) for (const i of importsOf(join(SRC, f))) expect(/layout-igdm|igdm-core/.test(i.spec), `${f} imports ${i.spec}`).toBe(false);
  });
});

describe("T-03 bundle boundary (design 41 section 7 T-03, errata E-5)", () => {
  // esbuild 0.28.2 (the pinned devDependency), --bundle --format=esm --minify --platform=browser, over this package's src (so the test never
  // depends on a stale dist). Assertions read metafile.outputs[*].inputs entries with bytesInOutput > 0 (never metafile.inputs), and never a bundle
  // total (E-5): the light-subpath delta is the change in bytes contributed by inputs other than the two bundled ison-graph-ts copies.
  const TABLE_ROW = "[1632,1641,0]"; // igdm-core's CPython Unicode table, as esbuild minifies it (igdm-core test/scene-subpath.test.ts)
  interface Bundle { text: string; total: number; inputs: [string, number][] }
  const bundle = async (contents: string, ignoreAnnotations: boolean): Promise<Bundle> => {
    const r = await esbuild.build({ stdin: { contents, resolveDir: ROOT, loader: "ts" }, absWorkingDir: ROOT, bundle: true, format: "esm", minify: true,
      platform: "browser", write: false, metafile: true, logLevel: "silent", ignoreAnnotations });
    const inputs = Object.entries(Object.values(r.metafile!.outputs)[0]!.inputs).map(([k, v]) => [k.replace(/\\/g, "/"), v.bytesInOutput] as [string, number]).filter(([, b]) => b > 0);
    return { text: r.outputFiles![0]!.text, total: r.outputFiles![0]!.contents.length, inputs };
  };
  const under = (b: Bundle, re: RegExp): string[] => b.inputs.filter(([k]) => re.test(k)).map(([k]) => k);
  const LAYOUT_IGDM = /(^|\/)(isongraph-visualize-)?layout-igdm\//;
  const IGDM_CORE = /(^|\/)(isongraph-visualize-)?igdm-core\//;
  const ownBytes = (b: Bundle): number => b.inputs.filter(([k]) => !/ison-graph-ts/.test(k)).reduce((n, [, x]) => n + x, 0);
  const ROOT_ONLY = 'import { buildRenderModel } from "./src/index.js"; console.log(buildRenderModel);';
  const sizes: string[] = [];

  for (const ignoreAnnotations of [false, true]) {
    const mode = ignoreAnnotations ? "sideEffects ignored" : "sideEffects honoured";
    it(`root buildRenderModel: no layout-igdm or igdm-core byte (${mode})`, async () => {
      const b = await bundle(ROOT_ONLY, ignoreAnnotations);
      expect(under(b, LAYOUT_IGDM)).toEqual([]);
      expect(under(b, IGDM_CORE)).toEqual([]);
      sizes.push(`${mode}: buildRenderModel ${b.total}`);
    }, 120_000);
    it(`./enriched buildEnrichedRenderModel: igdm-core bytes only from dist/scene/ and dist/vocabulary.js, no Unicode table (${mode})`, async () => {
      const b = await bundle('import { buildEnrichedRenderModel } from "./src/enriched.js"; console.log(buildEnrichedRenderModel);', ignoreAnnotations);
      expect(under(b, LAYOUT_IGDM).length).toBeGreaterThan(0); // control: the builder does bundle layout-igdm
      expect(under(b, IGDM_CORE).filter((k) => !/igdm-core\/dist\/(scene\/|vocabulary\.js$)/.test(k))).toEqual([]);
      expect(b.text.includes(TABLE_ROW)).toBe(false);
      sizes.push(`${mode}: buildEnrichedRenderModel ${b.total}`);
    }, 120_000);
    it(`./enrichment: enrichmentOf adds no layout-igdm or igdm-core byte and at most 2,048 bytes of its own over buildRenderModel; all four likewise free of them (${mode})`, async () => {
      const base = await bundle(ROOT_ONLY, ignoreAnnotations);
      const withOf = await bundle('import { buildRenderModel } from "./src/index.js"; import { enrichmentOf } from "./src/enrichment.js"; console.log(buildRenderModel, enrichmentOf);', ignoreAnnotations);
      expect(under(withOf, LAYOUT_IGDM)).toEqual([]);
      expect(under(withOf, IGDM_CORE)).toEqual([]);
      expect(ownBytes(withOf) - ownBytes(base)).toBeLessThanOrEqual(2048);
      expect(under(withOf, /src\/enrichment\.ts$/).length).toBe(1); // control: the light module is in the bundle
      const all = await bundle(`import { ${LIGHT.join(", ")} } from "./src/enrichment.js"; console.log(${LIGHT.join(", ")});`, ignoreAnnotations);
      expect(under(all, LAYOUT_IGDM)).toEqual([]);
      expect(under(all, IGDM_CORE)).toEqual([]);
      sizes.push(`${mode}: +enrichmentOf own bytes +${ownBytes(withOf) - ownBytes(base)} (total ${withOf.total}, +${withOf.total - base.total}); all four light functions ${all.total}`);
    }, 120_000);
  }
  it("recorded sizes (not asserted)", () => { console.log(`T-03 sizes (minified bytes): ${sizes.join("; ")}`); });
});
