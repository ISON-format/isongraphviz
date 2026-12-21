// Dependency boundary (design 39 section 9, OD-1, OD-4, Law 7): scene-core by path and nothing else at run time; no ison-ts, no ison-graph-ts,
// no Ext package, no Python; scene-core is not modified.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const root = fileURLToPath(new URL("..", import.meta.url));
const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
const lod = JSON.parse(readFileSync(join(root, "../lod-core/package.json"), "utf8"));
const sceneCore = JSON.parse(readFileSync(join(root, "../scene-core/package.json"), "utf8"));
const code = (t: string): string => t.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");   // comments may name what the code must not use
const walk = (d: string): string[] => readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? walk(join(d, f)) : [join(d, f)]));

describe("dependency boundary", () => {
  it("links scene-core by path and nothing else at run time", () => {
    expect(pkg.dependencies).toEqual({ "isongraph-visualize-scene-core": "file:../scene-core" });
    expect(pkg.engines.node).toBe(">=22");
    expect(pkg.type).toBe("module");
    expect(pkg.private).toBe(true);
    expect(pkg.exports).toEqual({                                       // ./scene: design 40, OD-20 (test/scene-subpath.test.ts)
      ".": { types: "./dist/index.d.ts", import: "./dist/index.js" },
      "./scene": { types: "./dist/scene/index.d.ts", import: "./dist/scene/index.js" },
    });
  });
  it("pins every dev dependency exactly, to the versions lod-core pins (esbuild, for the OD-20 size test, to scene-core's pin)", () => {
    expect(Object.keys(pkg.devDependencies).sort()).toEqual(["@types/node", "esbuild", "typescript", "vitest"]);
    for (const [n, r] of Object.entries(pkg.devDependencies as Record<string, string>)) {
      expect(r, n).toMatch(/^\d+\.\d+\.\d+$/);
      expect(r, n).toBe(n === "esbuild" ? sceneCore.devDependencies[n] : lod.devDependencies[n]);
    }
  });
  it("has the same build, test and check scripts as lod-core", () => {
    for (const s of ["typecheck", "build", "test", "check"]) expect(pkg.scripts[s], s).toBe(lod.scripts[s]);
  });
  it("src imports only relative modules and scene-core (never ison-ts, ison-graph-ts, Ext or node:)", () => {
    const re = /(?:from\s+|import\s*\(\s*)["']([^"']+)["']/g;
    for (const f of walk(join(root, "src"))) {
      const text = code(readFileSync(f, "utf8"));
      for (const m of text.matchAll(re)) {
        const spec = m[1]!;
        if (spec.startsWith(".")) continue;
        expect(["isongraph-visualize-scene-core", "isongraph-visualize-scene-core/primitives"], `${f} imports ${spec}`).toContain(spec);
      }
      expect(text, f).not.toMatch(/\brequire\(|child_process|\bspawn\b/);   // no Python, no process at run time (Law 7)
    }
  });
});
