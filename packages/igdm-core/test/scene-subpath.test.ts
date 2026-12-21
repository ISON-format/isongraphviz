// The table-free `./scene` subpath (design 40, OD-20): a scene consumer gets verifyEnrichedScene, groupsOf, layoutIntentOf, the error classes they
// throw and the scene types without evaluating the CPython Unicode tables, the ISON reader, IGDC or IGAR. A new name, no changed signature (V0
// gate, 39 section 9): the root keeps every export, and `./scene` hands out the SAME objects (one module instance, so instanceof and brands hold
// across the two entry points). Also the size bound of OD-20 and the dist build the load-trace and size tests use. `"sideEffects": false`: import-time.test.ts.
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import * as esbuild from "esbuild";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import * as root from "../src/index.js";
import * as scene from "../src/scene/index.js";
import { distIsStale, ensureFreshDist } from "./global-setup.js";

const PKG = fileURLToPath(new URL("..", import.meta.url));
const SRC = join(PKG, "src");
const pkg = JSON.parse(readFileSync(join(PKG, "package.json"), "utf8"));
const SCENE_VALUES = ["HashUnavailableError", "IgsError", "groupsOf", "layoutIntentOf", "verifyEnrichedScene"];
const ROOT_VALUES = [
  "DEFAULT_IGDM_LIMITS", "DeliveryPins", "EnrichmentReceipt", "HOST_DEFAULT_IGDM_LIMITS", "HashUnavailableError", "IgdmError", "IgsError", "Receipt",
  "TrustPolicy", "TrustedAdmission", "authorizeHints", "buildReceiptPins", "checkSubject", "compareTypedEdge", "compareTypedNode", "createIgdmConsumer",
  "groupsOf", "inspectReceipt", "layoutIntentOf", "parseId", "qualifyPolicy", "readHintSet", "tagId", "verificationLabel", "verifyEnrichedScene",
];
const SCENE_TYPES = [
  "EdgeInteraction", "EnrichedScene", "EnrichedSceneEdge", "EnrichedSceneNode", "EnrichmentRecord", "LayoutIntent", "LayoutNodeIntent", "NodeInteraction", "SceneGroup",
];
const files = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(join(d, e.name)) : e.name.endsWith(".ts") ? [join(d, e.name)] : []));
const parse = (f: string): ts.SourceFile => ts.createSourceFile(f, readFileSync(f, "utf8"), ts.ScriptTarget.ES2022, true, ts.ScriptKind.TS);
const rel = (f: string): string => relative(SRC, f).replace(/\\/g, "/");

/** Relative modules a file loads at run time (type-only imports and exports are erased by tsc and load nothing). */
function runtimeImports(f: string): string[] {
  const out: string[] = [];
  for (const s of parse(f).statements) {
    if (!(ts.isImportDeclaration(s) || ts.isExportDeclaration(s)) || !s.moduleSpecifier || !ts.isStringLiteral(s.moduleSpecifier)) continue;
    if (ts.isImportDeclaration(s) ? s.importClause?.isTypeOnly === true : s.isTypeOnly) continue;
    const named = ts.isImportDeclaration(s) ? s.importClause?.namedBindings : s.exportClause;
    const elems = named && (ts.isNamedImports(named) || ts.isNamedExports(named)) ? named.elements : undefined;
    if (elems !== undefined && elems.length > 0 && elems.every((e) => e.isTypeOnly) && !(ts.isImportDeclaration(s) && s.importClause?.name)) continue;
    const spec = s.moduleSpecifier.text;
    out.push(spec.startsWith(".") ? resolve(dirname(f), spec.replace(/\.js$/, ".ts")) : spec);
  }
  return out;
}
function closure(entry: string): string[] {
  const seen = new Set<string>();
  const go = (f: string): void => { if (seen.has(f)) return; seen.add(f); for (const i of runtimeImports(f)) if (!i.startsWith("isongraph-")) go(i); };
  go(entry);
  return [...seen].map(rel).sort();
}

describe("the ./scene subpath (design 40, OD-20)", () => {
  it("is declared in package.json beside the unchanged root export", () => {
    expect(pkg.exports["./scene"]).toEqual({ types: "./dist/scene/index.d.ts", import: "./dist/scene/index.js" });
    expect(pkg.exports["."]).toEqual({ types: "./dist/index.d.ts", import: "./dist/index.js" });
  });
  it("exports exactly the scene consumer's runtime names, and the root still exports everything it did", () => {
    expect(Object.keys(scene).sort()).toEqual(SCENE_VALUES);
    expect(Object.keys(root).sort()).toEqual(ROOT_VALUES);
  });
  it("hands out the root's own objects (same functions and classes, so instanceof and brands hold across the entry points)", () => {
    for (const k of SCENE_VALUES) expect((scene as Record<string, unknown>)[k], k).toBe((root as Record<string, unknown>)[k]);
  });
  it("exports the scene types (type-only re-exports of the same declarations the root exports)", () => {
    const names = (f: string): string[] => parse(f).statements.flatMap((s) => (ts.isExportDeclaration(s) && s.exportClause && ts.isNamedExports(s.exportClause)
      && (s.moduleSpecifier as ts.StringLiteral | undefined)?.text.endsWith("types.js") ? s.exportClause.elements.map((e) => e.name.text) : []));
    expect(names(join(SRC, "scene", "index.ts")).sort()).toEqual(SCENE_TYPES);
    expect(names(join(SRC, "index.ts")).sort()).toEqual(SCENE_TYPES);
  });
  it("loads no CPython Unicode table, no ISON reader, no IGDC and no IGAR module (static run-time import closure of src)", () => {
    expect(closure(join(SRC, "scene", "index.ts"))).toEqual(["scene/index.ts", "scene/relations.ts", "scene/types.ts", "scene/verify.ts", "vocabulary.ts"]);
    expect(closure(join(SRC, "index.ts"))).toContain("ison/unicode-cpython312.ts");          // the root still does (readHintSet needs it)
  });
  it("resolves by package name in Node, is the root's module instance, and evaluates no table module (load trace of the built dist)", () => {
    expect(distIsStale(PKG), "dist is built and newer than src (test/global-setup.ts builds it once, before any test file)").toBe(false);
    const probe = [
      'import { registerHooks } from "node:module";',
      "const loaded = [];",
      "registerHooks({ load(url, ctx, next) { loaded.push(url); return next(url, ctx); } });",
      'const s = await import("isongraph-visualize-igdm-core/scene");',
      "const afterScene = loaded.filter((u) => u.includes(\"/igdm-core/dist/\")).map((u) => u.slice(u.indexOf(\"/dist/\") + 6)).sort();",
      'const r = await import("isongraph-visualize-igdm-core");',
      "const same = Object.keys(s).every((k) => s[k] === r[k]);",
      "console.log(JSON.stringify({ names: Object.keys(s).sort(), same, afterScene }));",
    ].join("\n");
    const p = spawnSync(process.execPath, ["--input-type=module", "-e", probe], { cwd: PKG, encoding: "utf8" });
    expect(p.stderr).toBe("");
    const got = JSON.parse(p.stdout);
    expect(got.names).toEqual(SCENE_VALUES);
    expect(got.same).toBe(true);
    expect(got.afterScene).toEqual(["scene/index.js", "scene/relations.js", "scene/types.js", "scene/verify.js", "vocabulary.js"]);
  }, 120_000);
});

describe("test/global-setup.ts builds a missing or stale dist once, and fails the run when the build fails (audit 40-od20 F-04)", () => {
  const tmpPkg = (): string => {
    const d = mkdtempSync(join(tmpdir(), "igdm-dist-"));
    mkdirSync(join(d, "src"), { recursive: true });
    writeFileSync(join(d, "src", "a.ts"), "export const a = 1;\n");
    return d;
  };
  const emit = (d: string): void => { mkdirSync(join(d, "dist", "scene"), { recursive: true }); writeFileSync(join(d, "dist", "index.js"), ""); writeFileSync(join(d, "dist", "scene", "index.js"), ""); };
  it("a failing build is an error, never a silent fall-through to whatever dist is left", () => {
    const d = tmpPkg();
    try {
      expect(() => ensureFreshDist(d, () => ({ status: 2, output: "tsc: error TS1005" }))).toThrow(/npm run build failed \(exit 2\)[\s\S]*TS1005/);
      emit(d);
      const later = new Date(Date.now() + 5_000);
      utimesSync(join(d, "src", "a.ts"), later, later);                                    // src newer than dist: stale
      expect(() => ensureFreshDist(d, () => ({ status: 1, output: "" }))).toThrow(/exit 1/);
    } finally { rmSync(d, { recursive: true, force: true }); }
  });
  it("builds only when needed, and checks that the build left a fresh dist", () => {
    const d = tmpPkg();
    try {
      let calls = 0;
      expect(ensureFreshDist(d, () => { calls++; emit(d); return { status: 0, output: "" }; })).toBe("built");
      expect(ensureFreshDist(d, () => { calls++; return { status: 0, output: "" }; })).toBe("fresh");
      expect(calls).toBe(1);
      rmSync(join(d, "dist"), { recursive: true });
      expect(() => ensureFreshDist(d, () => ({ status: 0, output: "" }))).toThrow(/still missing or stale/);
    } finally { rmSync(d, { recursive: true, force: true }); }
  });
});

describe("bundle size (design 40, OD-20: <= 20 KB minified over verifyScene; audit 40-od20 F-01)", () => {
  // esbuild 0.28.2 (pinned like scene-core's), the settings of design 40 section 4: --bundle --format=esm --minify --platform=browser, over the built dist.
  const LIMIT = 20 * 1024;
  const TABLE_ROW = "[1632,1641,0]";                                       // DECIMAL_RUNS' second row, as esbuild minifies it
  const bundle = async (contents: string): Promise<{ bytes: number; text: string; tableBytes: number }> => {
    const r = await esbuild.build({ stdin: { contents, resolveDir: PKG, loader: "js" }, bundle: true, format: "esm", minify: true, platform: "browser",
      write: false, metafile: true, logLevel: "silent" });
    const out = r.outputFiles[0]!;
    const inputs = Object.values(r.metafile.outputs)[0]!.inputs;
    const tableBytes = Object.entries(inputs).filter(([k]) => /unicode-cpython312/.test(k)).reduce((n, [, v]) => n + v.bytesInOutput, 0);
    return { bytes: out.contents.length, text: out.text, tableBytes };
  };
  it("verifyEnrichedScene from ./scene stays within 20 KB of verifyScene and carries no Unicode table; from the root too (sideEffects honoured)", async () => {
    expect(distIsStale(PKG)).toBe(false);
    const base = await bundle('export { verifyScene } from "isongraph-visualize-scene-core";');
    const sub = await bundle('export { verifyEnrichedScene } from "./dist/scene/index.js";');
    const fromRoot = await bundle('export { verifyEnrichedScene } from "./dist/index.js";');
    const whole = await bundle('export * from "./dist/index.js";');
    console.log(`verifyScene ${base.bytes}; ./scene verifyEnrichedScene ${sub.bytes} (+${sub.bytes - base.bytes}); root verifyEnrichedScene ${fromRoot.bytes}; root whole ${whole.bytes}`);
    expect(whole.text).toContain(TABLE_ROW);                                // control: the probe string is how the table looks when bundled
    expect(whole.tableBytes).toBeGreaterThan(20_000);
    for (const [name, b] of [["./scene", sub], ["root", fromRoot]] as const) {
      expect(b.bytes - base.bytes, `${name}: minified bytes over verifyScene`).toBeLessThanOrEqual(LIMIT);
      expect(b.text.includes(TABLE_ROW), `${name}: table row in the bundle`).toBe(false);
      expect(b.tableBytes, `${name}: table bytes in the bundle`).toBe(0);
    }
  }, 120_000);
});

