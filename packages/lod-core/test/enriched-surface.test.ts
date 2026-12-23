// Design 44 (OD-8 step 4) section 4: the ./enriched subpath's surface (T-01), its import boundary by parsing (T-02), its bundle boundary with
// esbuild 0.28.2 (T-03) and the identity of the error classes across the two entry points (T-14).
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import * as esbuild from "esbuild";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import * as root from "../src/index.js";
import * as enriched from "../src/enriched.js";
import { ARGS, layoutOf, readC, readF, sceneOf } from "./igdm-helpers.js";

const PKG = fileURLToPath(new URL("..", import.meta.url));
const SRC = join(PKG, "src");
const pkg = JSON.parse(readFileSync(join(PKG, "package.json"), "utf8"));
const LAYOUT_IGDM = "isongraph-visualize-layout-igdm", IGDM_SCENE = "isongraph-visualize-igdm-core/scene";

const NINE: Array<[string, number]> = [
  ["aggregateGlyphs", 5], ["checkEnrichedViewConservation", 3], ["deriveDeclaredHidden", 2], ["deriveEnrichedView", 4], ["deriveLevelFilter", 3],
  ["enrichedGroupCatalog", 2], ["initialEnrichedLODState", 4], ["resolveEnrichedAggregateEdge", 4], ["suggestEnrichedGroups", 3],
];

const parse = (f: string): ts.SourceFile => ts.createSourceFile(f, readFileSync(f, "utf8"), ts.ScriptTarget.ES2022, true, ts.ScriptKind.TS);
/** Run-time imports of a source file: [specifier, value names] (type-only imports and exports load nothing and are skipped). */
function runtimeImports(f: string): Array<[string, string[]]> {
  const out: Array<[string, string[]]> = [];
  for (const s of parse(f).statements) {
    if (!(ts.isImportDeclaration(s) || ts.isExportDeclaration(s)) || !s.moduleSpecifier || !ts.isStringLiteral(s.moduleSpecifier)) continue;
    if (ts.isImportDeclaration(s) ? s.importClause?.isTypeOnly === true : s.isTypeOnly) continue;
    const named = ts.isImportDeclaration(s) ? s.importClause?.namedBindings : s.exportClause;
    let names: string[] = ["*"];
    if (named && (ts.isNamedImports(named) || ts.isNamedExports(named))) names = named.elements.filter((e) => !e.isTypeOnly).map((e) => (e.propertyName ?? e.name).text);
    if (ts.isImportDeclaration(s) && s.importClause?.name) names.push("default");
    if (names.length === 0) continue;
    out.push([s.moduleSpecifier.text, names]);
  }
  return out;
}
const srcFiles = (): string[] => readdirSync(SRC).filter((f) => f.endsWith(".ts")).map((f) => join(SRC, f));
function closure(entry: string): string[] {
  const seen = new Set<string>();
  const go = (f: string): void => {
    if (seen.has(f)) return;
    seen.add(f);
    for (const [spec] of runtimeImports(f)) if (spec.startsWith(".")) go(resolve(dirname(f), spec.replace(/\.js$/, ".ts")));
  };
  go(entry);
  return [...seen].map((f) => relative(SRC, f).replace(/\\/g, "/")).sort();
}

describe("T-01 surface of ./enriched (design 44 section 4.1, 4.2)", () => {
  it("exports exactly the nine functions with the .length values of section 4.1", () => {
    expect(Object.keys(enriched).sort()).toEqual(NINE.map(([n]) => n));
    for (const [n, len] of NINE) {
      const f = (enriched as Record<string, unknown>)[n];
      expect(typeof f, n).toBe("function");
      expect((f as (...a: unknown[]) => unknown).length, n).toBe(len);
    }
  });
  it("the counterparts have the .length of the root functions they parallel", () => {
    expect(enriched.deriveEnrichedView.length).toBe(root.deriveView.length);
    expect(enriched.suggestEnrichedGroups.length).toBe(root.suggestGroups.length);
    expect(enriched.resolveEnrichedAggregateEdge.length).toBe(root.resolveAggregateEdge.length);
    expect(enriched.checkEnrichedViewConservation.length).toBe(root.checkViewConservation.length);
  });
  it("the root export list is unchanged, and the package-internal helpers are reachable from neither entry point", () => {
    expect(Object.keys(root).sort()).toEqual([
      "DEFAULT_LOD_BUDGET", "HashUnavailableError", "IgsError", "LODError", "LOD_HARD_LIMITS", "LayoutError", "checkViewConservation", "collapseGroup", "deriveAggregateId", "deriveView",
      "emptyState", "expandGroup", "hashLODState", "isAggregateId", "projectToView", "replaceGroups", "resolveAggregateEdge", "resolveFromView", "serializeLODState", "serializeView",
      "setPinned", "suggestGroups", "verifyLODState", "withLayout", "withZoom",
    ]);
    for (const k of ["deriveWith", "suggestWith", "resolveAggregateEdgeWith", "checkViewConservationWith", "deriveViewDetailed", "assembleCatalog"]) {
      expect(k in root, k).toBe(false);
      expect(k in enriched, k).toBe(false);
    }
    for (const n of NINE.map(([x]) => x)) expect(n in root, n).toBe(false);
  });
  it("package.json: exports and dependencies exactly as section 4.2", () => {
    expect(pkg.exports).toEqual({ ".": { types: "./dist/index.d.ts", import: "./dist/index.js" }, "./enriched": { types: "./dist/enriched.d.ts", import: "./dist/enriched.js" } });
    expect(pkg.dependencies).toEqual({
      "isongraph-visualize-scene-core": "file:../scene-core", "isongraph-visualize-layout-core": "file:../layout-core",
      "isongraph-visualize-layout-igdm": "file:../layout-igdm", "isongraph-visualize-igdm-core": "file:../igdm-core",
    });
    expect(pkg.devDependencies.esbuild).toBe("0.28.2");
    expect(pkg.scripts.mutants).toBe("node scripts/mutate-igdm.mjs");
  });
});

describe("T-02 import boundary (by parsing the sources)", () => {
  it("only src/enriched.ts and src/igdm.ts import layout-igdm and igdm-core/scene, and only the named values", () => {
    const users: Record<string, string[]> = {};
    for (const f of srcFiles()) {
      const name = relative(SRC, f).replace(/\\/g, "/");
      for (const [spec, names] of runtimeImports(f)) {
        expect(spec, `${name}: ${spec}`).not.toMatch(/renderer/i);
        expect(spec === "isongraph-visualize-igdm-core" || (spec.startsWith("isongraph-visualize-igdm-core") && spec !== IGDM_SCENE), `${name}: the igdm-core root or another subpath`).toBe(false);
        if (spec === LAYOUT_IGDM || spec === IGDM_SCENE) {
          (users[spec] ??= []).push(name);
          const allowed = spec === LAYOUT_IGDM ? ["bindEnrichedLayout"] : ["verifyEnrichedScene", "groupsOf"];
          for (const v of names) expect(allowed, `${name} imports ${v} from ${spec}`).toContain(v);
        }
      }
    }
    for (const spec of [LAYOUT_IGDM, IGDM_SCENE]) for (const f of users[spec] ?? []) expect(["enriched.ts", "igdm.ts"], `${f} imports ${spec}`).toContain(f);
    expect(users[LAYOUT_IGDM]?.length ?? 0).toBeGreaterThan(0);
    expect(users[IGDM_SCENE]?.length ?? 0).toBeGreaterThan(0);
  });
  it("src/index.ts reaches neither new file transitively", () => {
    const c = closure(join(SRC, "index.ts"));
    expect(c).not.toContain("enriched.ts");
    expect(c).not.toContain("igdm.ts");
    expect(closure(join(SRC, "enriched.ts"))).toContain("igdm.ts");
  });
});

describe("T-03 bundle boundary (esbuild 0.28.2, metafile; sizes recorded, not asserted)", () => {
  const bundle = async (contents: string, ignoreAnnotations: boolean): Promise<{ inputs: string[]; bytes: number }> => {
    const r = await esbuild.build({
      stdin: { contents, resolveDir: PKG, loader: "ts", sourcefile: "entry.ts" }, bundle: true, format: "esm", platform: "browser", minify: true,
      write: false, metafile: true, logLevel: "silent", ignoreAnnotations,
    });
    const inputs: string[] = [];
    for (const o of Object.values(r.metafile.outputs)) for (const [k, v] of Object.entries(o.inputs)) if (v.bytesInOutput > 0) inputs.push(k.replace(/\\/g, "/"));
    return { inputs, bytes: r.outputFiles[0]!.contents.length };
  };
  it("the root's deriveView has no layout-igdm or igdm-core byte; ./enriched has no igdm-core byte outside dist/scene/ and dist/vocabulary.js", async () => {
    expect(esbuild.version).toBe("0.28.2");
    const sizes: Record<string, number> = {};
    for (const ign of [false, true]) {
      const r = await bundle('import { deriveView } from "./src/index.ts"; console.log(deriveView);', ign);
      expect(r.inputs.filter((p) => /layout-igdm|igdm-core/.test(p)), `root (ignoreAnnotations ${ign})`).toEqual([]);
      sizes[`root deriveView${ign ? " ignoreAnnotations" : ""}`] = r.bytes;
      const e = await bundle('import * as e from "./src/enriched.ts"; console.log(e);', ign);
      const igdm = e.inputs.filter((p) => /igdm-core\//.test(p));
      expect(igdm.length, "enriched reaches igdm-core").toBeGreaterThan(0);
      for (const p of igdm) expect(/igdm-core\/dist\/(scene\/[^/]+\.js|vocabulary\.js)$/.test(p), p).toBe(true);
      sizes[`./enriched${ign ? " ignoreAnnotations" : ""}`] = e.bytes;
    }
    console.log(`T-03 bundle sizes (bytes, minified): ${JSON.stringify(sizes)}`);
  }, 60_000);
});

describe("T-14 error identity across the entry points", () => {
  it("IgsError, LODError and LayoutError thrown by ./enriched functions are the root's classes", async () => {
    const x02 = readF("oracles-lod/scenes/X02.scene.json");
    const igs = await enriched.enrichedGroupCatalog(x02).then(() => undefined, (e: unknown) => e);
    expect(igs).toBeInstanceOf(root.IgsError);
    const lod = await enriched.deriveLevelFilter(sceneOf("W"), -1).then(() => undefined, (e: unknown) => e);
    expect(lod).toBeInstanceOf(root.LODError);
    const lay = await enriched.initialEnrichedLODState(sceneOf("W"), readF("oracles-lod/layouts/w.layout.json"), ARGS).then(() => undefined, (e: unknown) => e);
    expect(lay).toBeInstanceOf(root.LayoutError);
    const ok = await enriched.initialEnrichedLODState(sceneOf("W"), layoutOf("W"), ARGS);
    expect(root.serializeLODState(ok)).toEqual(readC("expected/LW02.state.json"));
  });
});
