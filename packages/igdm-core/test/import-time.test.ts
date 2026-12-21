// `"sideEffects": false` (design 40, OD-20; audit 40-od20 F-02): the guard of test/import-time.ts on every src module, and the forms it must refuse.
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { importTimeViolations } from "./import-time.js";

const PKG = fileURLToPath(new URL("..", import.meta.url));
const SRC = join(PKG, "src");
const pkg = JSON.parse(readFileSync(join(PKG, "package.json"), "utf8"));
const files = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(join(d, e.name)) : e.name.endsWith(".ts") ? [join(d, e.name)] : []));
const rel = (f: string): string => relative(SRC, f).replace(/\\/g, "/");

describe('"sideEffects": false (design 40, OD-20): import-time code writes nothing outside its own module (audit 40-od20 F-02)', () => {
  // A bundler may drop a module none of whose exports is used. That is safe when no module's import-time evaluation writes state that another
  // module reads: the brand WeakSets, mint symbols and static blocks of consumer.ts and igar/*.ts belong to their own module. The guard is an
  // allow-list of import-time forms (test/import-time.ts); any other form fails until it is reviewed and the list extended.
  it("is declared", () => {
    expect(pkg.sideEffects).toBe(false);
  });
  it("every src module's import-time code uses only allowed forms", () => {
    expect(files(SRC).flatMap((f) => importTimeViolations(rel(f), readFileSync(f, "utf8")))).toEqual([]);
  });
  const REG = 'import { register, TABLE } from "../registry.js";\n';
  const PROBES: Record<string, string> = {
    // the audit's four bypasses of the first guard (each passed it; a bundle then dropped the module and lost its import-time writes)
    "a plain imported call in an initializer": `${REG}const registered = register("receipt", () => "R");`,
    "an IIFE": `${REG}const viaIife = (() => { TABLE.set("iife", "I"); return true; })();`,
    "a computed member name": `${REG}class Computed { [TABLE.set("computed", "C") && "m"]() { return 0; } }`,
    "Reflect.set": `${REG}const viaGet = TABLE.get("nothing") ?? Reflect.set(TABLE, "x", 1);`,
    // the forms the audit found by reading
    "a mutator on a call result": `${REG}const x = TABLE.get("k").push(1);`,
    "Map.prototype.set.call": `${REG}const y = Map.prototype.set.call(TABLE, "a", 1);`,
    "an extends call": `${REG}class X extends register("k", () => "x") {}`,
    "an alias then a mutator": `${REG}const m = TABLE;\nconst z = m.set("a", 1);`,
    "a dynamic import": "const load = () => import(\"./ison/unicode-cpython312.js\");",
    // more of the same family
    "a global write": "globalThis.x = 1;",
    "a side-effect import": 'import "../registry.js";',
    "a default-exported call": `${REG}export default register("k", () => "d");`,
    "Object.freeze of an imported binding": `${REG}Object.freeze(TABLE);`,
    "a static block that calls": `${REG}let f: () => void;\nclass S { static { f = () => {}; register("k", () => "s"); } }`,
    "a static field initializer that calls": `${REG}class S { static x = register("k", () => "s"); }`,
    "a callback with a statement body": `${REG}const s = new Set([1].map((v) => { TABLE.set("v", "1"); return v; }));`,
    "an own function with a statement body, called": `${REG}function f(): number { TABLE.set("f", "1"); return 1; }\nconst v = f();`,
    "a decorator": `${REG}function d(c: unknown): void { void c; }\n@d class D {}`,
    "an assignment in an initializer": `${REG}let n = 0;\nconst w = (n = 2);`,
    "new of an imported class": `${REG}const t = new (TABLE.constructor as any)();`,
  };
  for (const [name, text] of Object.entries(PROBES)) {
    it(`refuses ${name}`, () => {
      expect(importTimeViolations("probe.ts", text), text).not.toEqual([]);
    });
  }
});
