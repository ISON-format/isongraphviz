// Source-identity test (design 40 section 4.2, OD-19 C''): src/copied-from-layout-core.ts holds verbatim copies of top-level declarations of the
// frozen layout-core (policy.ts, force.ts, fixed.ts). Both sides are parsed with the TypeScript compiler API; top-level function declarations and
// variable statements are collected BY DECLARED NAME, and each copied declaration's getText() must equal the original's after removing one leading
// `export ` modifier from either side. Leading comments (trivia) and import statements are outside the compared text. Any change to one of these
// declarations in layout-core fails this suite until the copy is renewed (mutant K23).
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { describe, expect, it } from "vitest";

const root = fileURLToPath(new URL("..", import.meta.url));
const LAYOUT_CORE_SRC = join(root, "../layout-core/src");
const COPY = join(root, "src/copied-from-layout-core.ts");

/** The exact names design 40 section 4.2 lists, by the layout-core source file they come from. */
export const COPIED: Readonly<Record<string, readonly string[]>> = {
  "policy.ts": ["QUALIFIED_ALGORITHM", "ALL_FAMILIES", "UNQUALIFIED", "KNOWN_ALGORITHMS", "FORCE_KEYS", "MAX_I32", "MAX_U32", "bad", "readOnce", "integer", "validate", "validatePolicy"],
  "force.ts": ["resolveBudget"],
  "fixed.ts": ["schema", "snapshotPositions"],
};

interface Decl { name: string; text: string }

/** Top-level function declarations and variable statements of a source text, keyed by declared name. Anything else is reported in `other`. */
export function topLevel(fileName: string, text: string): { decls: Map<string, Decl>; other: string[] } {
  const sf = ts.createSourceFile(fileName, text, ts.ScriptTarget.ES2022, true, ts.ScriptKind.TS);
  const decls = new Map<string, Decl>();
  const other: string[] = [];
  const add = (name: string, node: ts.Node): void => {
    if (decls.has(name)) throw new Error(`${fileName}: ${name} declared twice at top level`);
    decls.set(name, { name, text: node.getText(sf) });
  };
  for (const s of sf.statements) {
    if (ts.isFunctionDeclaration(s) && s.name !== undefined) add(s.name.text, s);
    else if (ts.isVariableStatement(s)) {
      if (s.declarationList.declarations.length !== 1) throw new Error(`${fileName}: a variable statement declares several names`);
      add(s.declarationList.declarations[0]!.name.getText(sf), s);
    } else if (ts.isImportDeclaration(s)) continue;
    else other.push(s.getText(sf).slice(0, 60));
  }
  return { decls, other };
}

/** Removes one leading `export ` modifier. */
export const unexport = (t: string): string => (t.startsWith("export ") ? t.slice("export ".length) : t);

/** Every problem found comparing a copy text with the layout-core source texts (empty = identical). */
export function identityProblems(copyText: string, sources: Readonly<Record<string, string>>): string[] {
  const problems: string[] = [];
  const copy = topLevel("copied-from-layout-core.ts", copyText);
  if (copy.other.length > 0) problems.push(`the copy has top-level statements other than imports and the copied declarations: ${copy.other.join(" | ")}`);
  const expected = Object.values(COPIED).flat();
  const got = [...copy.decls.keys()];
  if (JSON.stringify([...got].sort()) !== JSON.stringify([...expected].sort())) problems.push(`the copy declares ${JSON.stringify(got)}, expected exactly ${JSON.stringify(expected)}`);
  for (const [file, names] of Object.entries(COPIED)) {
    const original = topLevel(file, sources[file]!);
    for (const name of names) {
      const o = original.decls.get(name), c = copy.decls.get(name);
      if (o === undefined) { problems.push(`layout-core/src/${file} no longer declares ${name} at top level`); continue; }
      if (c === undefined) continue; // reported above
      if (unexport(o.text) !== unexport(c.text)) problems.push(`${name} differs from layout-core/src/${file}`);
    }
  }
  return problems;
}

const sources = (): Record<string, string> => Object.fromEntries(Object.keys(COPIED).map((f) => [f, readFileSync(join(LAYOUT_CORE_SRC, f), "utf8")]));

/**
 * Audit 40 F-04: the layout-core declarations src/enriched.ts RE-COMPOSES (not copies): their order of checks is restated by hand there, with
 * verifyScene replaced by verifyEnrichedScene. Their source text is pinned by SHA-256 of getText(), so any change to one of them in layout-core
 * fails this suite and forces a review of enriched.ts (and of the differential cases in test/containment.test.ts, which guard the behaviour).
 */
export const RECOMPOSED: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  "bind.ts": { bindLayout: "f90fb42d843965fdca830708052be9900aa765eea797765a1140efc5acb55afa" },
  "compute.ts": {
    budgetOf: "1271b58a2ec7f6c24138ec956462c6b896af4f0eb7725bafdb6b90107704b6c7",
    computeLayout: "730339494d35689885ffbeed6ad5e796eb86c6fbf147fa246d493e85cf38cc71",
    verifyReproducible: "9687c2beece9b58c49465122002505bc54ef14e892bcd2de3da692b5b936d4b8",
  },
  "force.ts": { computeForceLayout: "07b7060754643b258188ec100e6e039467cd7ac87ae389c123999f2f137e3a4c" },
  "fixed.ts": { computeFixedLayout: "364ee4babf45b60759e20f2721037c838ab35b8da4f271ef45d5d7a902e2c38b" },
};

export function recomposedProblems(read: (file: string) => string): string[] {
  const problems: string[] = [];
  for (const [file, pins] of Object.entries(RECOMPOSED)) {
    const { decls } = topLevel(file, read(file));
    for (const [name, pin] of Object.entries(pins)) {
      const d = decls.get(name);
      if (d === undefined) { problems.push(`layout-core/src/${file} no longer declares ${name} at top level`); continue; }
      if (createHash("sha256").update(d.text).digest("hex") !== pin) problems.push(`layout-core/src/${file} ${name} changed: re-check src/enriched.ts's re-composition, then renew the pin`);
    }
  }
  return problems;
}

describe("re-composed layout-core declarations are pinned (audit 40 F-04)", () => {
  it("bindLayout, budgetOf, computeLayout, verifyReproducible, computeForceLayout and computeFixedLayout are unchanged in layout-core", () => {
    expect(recomposedProblems((f) => readFileSync(join(LAYOUT_CORE_SRC, f), "utf8"))).toEqual([]);
  });
  it("the pin is sensitive: a reordered check in bindLayout is reported", () => {
    const bind = readFileSync(join(LAYOUT_CORE_SRC, "bind.ts"), "utf8");
    const missing = bind.split("\n").find((l) => l.includes('"MISSING_NODE"'))!, unknown = bind.split("\n").find((l) => l.includes('"UNKNOWN_NODE"'))!;
    const swapped = bind.replace(missing, "\u0000").replace(unknown, missing).replace("\u0000", unknown);
    expect(recomposedProblems((f) => (f === "bind.ts" ? swapped : readFileSync(join(LAYOUT_CORE_SRC, f), "utf8")))).toContain(
      "layout-core/src/bind.ts bindLayout changed: re-check src/enriched.ts's re-composition, then renew the pin",
    );
  });
});

describe("copied helpers are verbatim copies of layout-core's (source identity, design 40 section 4.2)", () => {
  it("every copied declaration equals layout-core's, and the copy holds exactly the listed names", () => {
    expect(identityProblems(readFileSync(COPY, "utf8"), sources())).toEqual([]);
  });
  it("the copy imports only from layout-core's public root (no internals, no file paths) and names its source commit", () => {
    const text = readFileSync(COPY, "utf8");
    const specs = [...text.matchAll(/(?:from\s+|import\s*\(\s*)["']([^"']+)["']/g)].map((m) => m[1]);
    expect(new Set(specs)).toEqual(new Set(["isongraph-visualize-layout-core"]));
    const header = text.split("\n").slice(0, 2).join("\n");
    expect(header).toMatch(/policy\.ts/);
    expect(header).toMatch(/force\.ts/);
    expect(header).toMatch(/fixed\.ts/);
    expect(header).toMatch(/commit [0-9a-f]{7,40}\b/);
  });
  it("the rule is sensitive: a check-order drift in validate (family before MISSING_KEY, mutant K23's example) is reported", () => {
    const text = readFileSync(COPY, "utf8");
    const from = '  for (const k of ["algorithm", "config", "family"]) if (!top.has(k)) throw bad("MISSING_KEY", `policy.${k}`);\n';
    expect(text.split(from).length - 1).toBe(1);
    const familyCheck = '  const family = top.get("family");\n  if (typeof family !== "string" || !ALL_FAMILIES.includes(family)) throw new LayoutError("INVALID_LAYOUT", "UNKNOWN_FAMILY", "policy.family");\n';
    expect(text.split(familyCheck).length - 1).toBe(1);
    const drifted = text.replace(from, "").replace(familyCheck, familyCheck + from);
    expect(identityProblems(drifted, sources())).toEqual(["validate differs from layout-core/src/policy.ts"]);
  });
  it("the rule ignores leading comments and one leading export modifier, nothing else", () => {
    const src = { "policy.ts": "", "force.ts": "", "fixed.ts": "/** doc */\nfunction schema() { return 1; }\nconst snapshotPositions = 2;\n" };
    const names = Object.values(COPIED).flat().filter((n) => n !== "schema" && n !== "snapshotPositions");
    const missing = identityProblems("// header\nexport function schema() { return 1; }\nexport const snapshotPositions = 2;\n", src);
    expect(missing.filter((p) => p.includes("differs"))).toEqual([]);
    expect(missing.length).toBe(1 + names.length); // the name-set problem, and each policy/force name no longer declared in the (empty) sources
    const changed = identityProblems("export function schema() { return 2; }\nexport const snapshotPositions = 2;\n", src);
    expect(changed).toContain("schema differs from layout-core/src/fixed.ts");
  });
});
