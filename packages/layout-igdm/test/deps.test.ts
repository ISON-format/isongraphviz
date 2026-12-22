// Dependency boundary (design 40 section 5.1): scene-core, layout-core and igdm-core by path and nothing else at run time; only their public
// entry points (never layout-core internals or file paths); from igdm-core only verifyEnrichedScene, IgsError and types; browser-safe (no node:).
// igdm-core is imported only through its table-free ./scene subpath, never its root (design 41 OD-27 (ii)), so a bundler that ignores
// sideEffects does not pull igdm-core's Unicode tables into a layout-igdm bundle.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { describe, expect, it } from "vitest";

const root = fileURLToPath(new URL("..", import.meta.url));
const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
const sibling = (p: string) => JSON.parse(readFileSync(join(root, `../${p}/package.json`), "utf8"));
const walk = (d: string): string[] => readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? walk(join(d, f)) : [join(d, f)]));
const ALLOWED = ["isongraph-visualize-scene-core", "isongraph-visualize-scene-core/primitives", "isongraph-visualize-layout-core", "isongraph-visualize-igdm-core/scene"];
const IGDM_VALUES = ["verifyEnrichedScene", "IgsError"];

interface Import { file: string; spec: string; typeOnly: boolean; names: { name: string; typeOnly: boolean }[] }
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
      out.push({ file, spec: n.moduleSpecifier.text, typeOnly, names });
    }
    if (ts.isCallExpression(n) && n.expression.kind === ts.SyntaxKind.ImportKeyword) out.push({ file, spec: "dynamic import()", typeOnly: false, names: [] });
    ts.forEachChild(n, visit);
  };
  visit(sf);
  return out;
}

describe("dependency boundary (design 40 section 5.1)", () => {
  it("links scene-core, layout-core and igdm-core by path and nothing else at run time; private ESM, Node >= 22, root export only", () => {
    expect(pkg.name).toBe("isongraph-visualize-layout-igdm");
    expect(pkg.dependencies).toEqual({
      "isongraph-visualize-igdm-core": "file:../igdm-core",
      "isongraph-visualize-layout-core": "file:../layout-core",
      "isongraph-visualize-scene-core": "file:../scene-core",
    });
    expect(pkg.engines.node).toBe(">=22");
    expect(pkg.type).toBe("module");
    expect(pkg.private).toBe(true);
    expect(pkg.exports).toEqual({ ".": { types: "./dist/index.d.ts", import: "./dist/index.js" } });
  });
  it("pins every dev dependency exactly, to the versions igdm-core pins", () => {
    const igdm = sibling("igdm-core");
    expect(Object.keys(pkg.devDependencies).sort()).toEqual(["@types/node", "typescript", "vitest"]);
    for (const [n, r] of Object.entries(pkg.devDependencies as Record<string, string>)) {
      expect(r, n).toMatch(/^\d+\.\d+\.\d+$/);
      expect(r, n).toBe(igdm.devDependencies[n]);
    }
  });
  it("has the same typecheck, build, test and check scripts as igdm-core, plus corpus and mutants", () => {
    const igdm = sibling("igdm-core");
    for (const s of ["typecheck", "build", "test", "check"]) expect(pkg.scripts[s], s).toBe(igdm.scripts[s]);
    expect(pkg.scripts.corpus).toBe("node scripts/corpus-check.mjs");
    expect(pkg.scripts.mutants).toBe("node scripts/mutants.mjs");
  });
  it("src has exactly the three source files of section 5.1", () => {
    expect(walk(join(root, "src")).map((f) => f.slice(root.length).replace(/\\/g, "/")).sort()).toEqual(["src/copied-from-layout-core.ts", "src/enriched.ts", "src/index.ts"]);
  });
  it("src imports only relative modules and the allowed public entry points; igdm-core only via ./scene, and only verifyEnrichedScene, IgsError and types", () => {
    const all = walk(join(root, "src")).flatMap(importsOf);
    expect(all.length).toBeGreaterThan(0);
    for (const i of all) {
      if (i.spec.startsWith("./")) { expect(i.spec, `${i.file}`).toMatch(/^\.\/[a-z-]+\.js$/); continue; }
      expect(i.spec, `${i.file} imports igdm-core's root; use its table-free ./scene subpath`).not.toBe("isongraph-visualize-igdm-core");
      expect(ALLOWED, `${i.file} imports ${i.spec}`).toContain(i.spec);
      if (i.spec.startsWith("isongraph-visualize-igdm-core")) {
        for (const n of i.names) if (!n.typeOnly) expect(IGDM_VALUES, `${i.file} imports ${n.name} from igdm-core`).toContain(n.name);
      }
    }
    expect(all.some((i) => i.spec === "isongraph-visualize-igdm-core/scene" && i.names.some((n) => n.name === "verifyEnrichedScene" && !n.typeOnly)), "src must value-import verifyEnrichedScene from isongraph-visualize-igdm-core/scene").toBe(true);
    for (const f of walk(join(root, "src"))) {
      const t = readFileSync(f, "utf8");
      expect(t, f).not.toMatch(/\brequire\(|child_process|\bspawn\b|process\.|from\s+["']node:/);
    }
  });
});
