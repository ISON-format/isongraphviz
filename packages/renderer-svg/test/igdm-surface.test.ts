// OD-8 step 3 (design 43 rev 2): inline source and surface tests T-01, T-02, T-06 (source half), T-08, T-14. They read src/ as text or bundle
// it; nothing here is a runtime behaviour of the writer. Each top-level describe title begins with its T-id (scripts/mutate-igdm.mjs).
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import * as esbuild from "esbuild";
import { describe, expect, it } from "vitest";
import * as core from "../src/index.js";
import * as domEntry from "../src/dom/index.js";
import { THEME_IGDM_LINES } from "../src/constants.js";
import { PKG_DIR } from "./helpers.js";

const walk = (dir: string): string[] => readdirSync(dir).flatMap((f) => { const p = join(dir, f); return statSync(p).isDirectory() ? walk(p) : [p]; });
const SRC = join(PKG_DIR, "src");
const all = walk(SRC).filter((f) => f.endsWith(".ts"));
const coreFiles = all.filter((f) => !f.includes(join(SRC, "dom")));
const read = (f: string): string => readFileSync(f, "utf8");
const code = (f: string): string => read(f).replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`\\])\/\/[^\n]*/g, "$1");
const bare = (f: string): string => code(f).replace(/"(?:[^"\\\n]|\\.)*"/g, '""').replace(/'(?:[^'\\\n]|\\.)*'/g, "''").replace(/`(?:[^`\\]|\\.)*`/g, "``");
/** Every module specifier of a file: static imports, re-exports, `import type`. */
const specifiers = (f: string): string[] => [...code(f).matchAll(/\b(?:from|import)\s+["']([^"']+)["']/g)].map((m) => m[1]!);
const rel = (f: string): string => f.slice(SRC.length + 1).replace(/\\/g, "/");
const pkg = JSON.parse(read(join(PKG_DIR, "package.json"))) as { dependencies: Record<string, string>; exports: Record<string, unknown> };

describe("T-01 surface: the core exports gain SVG_IGDM_FORMAT and readSvgIgdm; ./dom gains setVerificationLabel; package.json unchanged", () => {
  it("core runtime exports", () => {
    expect(Object.keys(core).sort()).toEqual(["DEFAULT_READ_LIMITS", "DEFAULT_SVG_LIMITS", "SVG_FORMAT", "SVG_IGDM_FORMAT", "createSvgRenderer", "createSvgSubject", "decodeElementId", "elementDomId", "pickElement", "readSvg", "readSvgIgdm", "renderSvg", "renderSvgDetailed", "svgManifest", "svgWitness", "writeSvg"]);
    expect(core.SVG_IGDM_FORMAT).toBe("igr-svg-igdm/1");
    expect(core.SVG_FORMAT).toBe("igr-svg/1");
    expect(core.renderSvg.length).toBeLessThanOrEqual(3);
    expect(core.renderSvgDetailed.length).toBeLessThanOrEqual(3);
    expect(core.readSvgIgdm.length).toBeLessThanOrEqual(2);
  });
  it("./dom exports exactly createDomSvgRenderer and setVerificationLabel", () => {
    expect(Object.keys(domEntry).sort()).toEqual(["createDomSvgRenderer", "setVerificationLabel"]);
    expect(domEntry.setVerificationLabel.length).toBe(3);
  });
  it("package.json: dependencies exactly renderer-core, exports exactly . and ./dom", () => {
    expect(pkg.dependencies).toEqual({ "isongraph-visualize-renderer-core": "file:../renderer-core" });
    expect(Object.keys(pkg.exports).sort()).toEqual([".", "./dom"]);
  });
});

describe("T-02 import and bundle boundary: renderer-svg reaches the enriched side only through ./enrichment and ./headless-enriched", () => {
  it("only src/enrich.ts imports ./enrichment, only src/renderer.ts imports ./headless-enriched; nothing imports ./enriched, layout-igdm, igdm-core or scene-core", () => {
    const byEnrichment = all.filter((f) => specifiers(f).includes("isongraph-visualize-renderer-core/enrichment")).map(rel);
    const byHeadlessEnriched = all.filter((f) => specifiers(f).includes("isongraph-visualize-renderer-core/headless-enriched")).map(rel);
    expect(byEnrichment).toEqual(["enrich.ts"]);
    expect(byHeadlessEnriched).toEqual(["renderer.ts"]);
    for (const f of all) for (const s of specifiers(f)) {
      expect(s === "isongraph-visualize-renderer-core/enriched" || /layout-igdm|igdm-core|scene-core|layout-core/.test(s), `${rel(f)}: ${s}`).toBe(false);
    }
  });
  const bundle = async (contents: string, ignoreAnnotations: boolean): Promise<esbuild.Metafile> => {
    const r = await esbuild.build({ stdin: { contents, resolveDir: PKG_DIR, loader: "ts" }, bundle: true, write: false, metafile: true, minify: true, format: "esm", platform: "neutral", mainFields: ["module", "main"], ignoreAnnotations, logLevel: "silent" });
    return r.metafile;
  };
  const ENTRIES: [string, string][] = [
    ["renderSvg", 'export { renderSvg } from "./src/index.ts";'],
    ["createSvgRenderer", 'export { createSvgRenderer } from "./src/index.ts";'],
    ["createDomSvgRenderer", 'export { createDomSvgRenderer } from "./src/dom/index.ts";'],
  ];
  for (const [name, contents] of ENTRIES) for (const ann of [false, true]) {
    it(`${name} bundle (ignoreAnnotations ${ann}): no byte from layout-igdm or igdm-core; the enrichment subpath is reached`, async () => {
      const meta = await bundle(contents, ann);
      const inputs = Object.values(meta.outputs).flatMap((o) => Object.entries(o.inputs).filter(([, v]) => v.bytesInOutput > 0).map(([k]) => k.replace(/\\/g, "/")));
      expect(inputs.filter((k) => /layout-igdm|igdm-core/.test(k))).toEqual([]);
      expect(inputs.some((k) => k.endsWith("renderer-core/dist/enrichment.js"))).toBe(true);
      if (name !== "renderSvg") expect(inputs.some((k) => k.endsWith("renderer-core/dist/headless-enriched.js"))).toBe(true);
    });
  }
});

describe("T-06 OD-24 (source half): no core file names the verification label", () => {
  it("setVerificationLabel and verificationLabel appear only in the ./dom entry", () => {
    for (const f of coreFiles) { expect(read(f), rel(f)).not.toContain("setVerificationLabel"); expect(read(f), rel(f)).not.toContain("verificationLabel"); }
    expect(read(join(SRC, "dom", "index.ts"))).toContain("setVerificationLabel");
  });
});

describe("T-08 Law 5: hints are read only through hintsOf; no scene bytes are parsed", () => {
  it("no src file references modelSceneBytes; JSON.parse only of the serialized state; enrichmentOf only in enrich.ts; hint fields only where hintsOf's result is read", () => {
    for (const f of all) expect(code(f), rel(f)).not.toContain("modelSceneBytes");
    for (const f of all) for (const m of code(f).matchAll(/JSON\.parse\(([^)]*)\)/g)) expect(["write.ts: snapText!", "ids.ts: text"]).toContain(`${rel(f)}: ${m[1]}`); // the state snapshot and the id decoder only
    expect(all.filter((f) => /\benrichmentOf\b/.test(bare(f))).map(rel)).toEqual(["enrich.ts"]);
    expect(all.filter((f) => /\bhintsOf\(/.test(bare(f))).map(rel).sort()).toEqual(["dom/index.ts", "enrich.ts", "renderer.ts", "write.ts"]);
    for (const f of all) if (rel(f) !== "enrich.ts") expect(bare(f), rel(f)).not.toMatch(/\.(nodeHints|edgeHints)\b/);
  });
});

describe("T-14 determinism, security and theme greps over the step-3 code", () => {
  it("hull geometry: bigint only, no float, no Math, no number formatting other than fmt; no Map/Set iteration in the new files", () => {
    const h = code(join(SRC, "hull.ts"));
    expect(h).not.toMatch(/\bMath\./);
    expect(h).not.toMatch(/toFixed|toPrecision|toExponential|parseFloat|Number\(|\.toString\(|String\(/);
    expect(h).toContain("bigint");
    for (const f of ["hull.ts", "enrich.ts"]) expect(code(join(SRC, f)), f).not.toMatch(/\.(values|keys|entries)\(\)|new (Map|Set)\b/);
    for (const f of ["hull.ts", "enrich.ts"]) expect(bare(join(SRC, f)), f).not.toMatch(/\b(Date|Math\.random|Intl|toLocaleString|localeCompare|performance|process\.env|structuredClone)\b/);
  });
  it("no url( other than url(#P-arrow) in the writer, the constants, the hull and selector files; no new element name", () => {
    const w = ["write.ts", "constants.ts", "hull.ts", "enrich.ts"].map((f) => read(join(SRC, f))).join("\n");
    expect([...w.matchAll(/url\(([^)]*)\)/g)].map((m) => m[1])).toEqual(["#${P}-arrow"]);
    for (const bad of ["<script", "<foreignObject", "<image", "<use", "<a ", "<animate", "<set ", "<iframe", "<link", "href=", "xlink", "javascript:", "data:", "@import", "<!--"]) expect(w.includes(bad), bad).toBe(false);
  });
  it("the 15 theme lines: free of url(, @import, </style; no selector reaches an IGR/1 state indicator; every role and emphasis rule names a child class", () => {
    expect(THEME_IGDM_LINES).toHaveLength(15);
    expect(THEME_IGDM_LINES.join("\n").length + 1).toBe(1857); // 1,857 bytes with their LFs (ASCII)
    for (const l of THEME_IGDM_LINES) {
      expect(l).not.toMatch(/url\(|@import|<\/style/i);
      const selectors = l.slice(0, l.indexOf("{")).split(",");
      for (const s of selectors) {
        expect(s, l).not.toMatch(/igr-ring-sel|igr-ring-foc|igr-halo-sel|igr-halo-foc/);
        if (/^\.igr-(role|emph)-/.test(s)) expect(s.includes(" ."), `${s} must descend to a child class`).toBe(true);
      }
    }
  });
});
