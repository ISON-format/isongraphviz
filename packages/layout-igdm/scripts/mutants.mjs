// scripts/mutants.mjs — the mutation matrix K01-K23 of design 40 section 7 (fixtures/oracles-igl-igdm/MUTANTS.tsv). Each mutant is applied to a
// SCRATCH COPY laid out as in the repository: packages/layout-igdm (copied; its node_modules links every installed package except
// isongraph-visualize-layout-core), packages/layout-core (a copied, separately built src: K03 and K04 mutate it, as design 40 section 7 says,
// "applied only in the mutation sandbox"), junctions to packages/igdm-core, packages/scene-core and fixtures/. The repository is never written.
// Every mutant is built and then run through BOTH stages, so that each killer can be compared with MUTANTS.tsv:
//   (1) the corpus (scripts/corpus-check.mjs against the mutated dist): the rows that mismatch;
//   (2) the package's vitest suite (src): the tests that fail.
// Verdicts: killed (corpus and/or tests); SURVIVED (both stages pass); inconclusive (the pattern did not apply exactly once, a build failed, or
// a stage crashed without a result; never counted as killed). A baseline (unmutated) run must pass both stages first.
// Strict killers (audit 40 F-03): MUTANTS.tsv's killers, after the corrections of fixtures/oracles-igl-igdm/ERRATA.tsv (when present), must ALL be
// observed: every listed row mismatches, the runner's strip-law check fires where listed, and every named inline test fails. A mutant that is
// killed but misses a listed killer is `killer-mismatch` and fails the run. A malformed or unknown erratum for MUTANTS.tsv stops the run.
// Audit mutants (A-X1..A-X4, A-X6; audit 40 F-01, F-02): the auditor's mutants that survived the first suite, kept here so CI keeps them killed.
// They are NOT part of MUTANTS.tsv; their killers are the inline tests named in AUDIT_KILLERS, under the same strict rule.
// --work must not exist, be empty, or carry the marker this runner writes (audit 40 F-06); never the repository or inside it.
// Exit 0 only when every mutant is killed with all its listed killers. Usage: node scripts/mutants.mjs [--work <dir>] [--keep] [--ignore-errata] [ID ...]
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, symlinkSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { WORK_MARKER, workDirProblem } from "./workdir.mjs";

const repoPkg = fileURLToPath(new URL("..", import.meta.url));
const repoRoot = resolve(repoPkg, "../..");
const argv = process.argv.slice(2);
const wi = argv.indexOf("--work");
const work = resolve(wi >= 0 ? argv.splice(wi, 2)[1] : join(tmpdir(), `layout-igdm-mutants-${process.pid}`));
const keep = argv.includes("--keep");
const ignoreErrata = argv.includes("--ignore-errata"); // diagnostic only: shows what the strict rule says without ERRATA.tsv
const only = argv.filter((a) => a !== "--keep" && a !== "--ignore-errata");
const NL = "\n";

/** Replace `from` (which must occur exactly `n` times) by `to`. A miss returns null (inconclusive). */
const rep = (t, from, to, n = 1) => (t.split(from).length - 1 === n ? t.split(from).join(to) : null);
const chain = (...steps) => (t) => steps.reduce((x, s) => (x === null ? null : s(x)), t);
const r = (from, to, n) => (t) => rep(t, from, to, n);
const append = (code) => (t) => t + NL + code + NL;
const imp = (line) => (t) => line + NL + t;
const VERIFY_CALLS = 5; // verifyEnrichedScene is called once in each of the five functions
const viaVerify = (fn) => r("await verifyEnrichedScene(", `await ${fn}(`, VERIFY_CALLS);
const PRODUCE = "await computeLayout(v.coreSceneBytes, p, { budget })"; // computeEnrichedLayout and computeEnrichedForceLayout

// Helpers some mutants append to src/enriched.ts (mutant code only; the shipped source has none of this).
const STRIP = `
const K_RESERVED_ITEM = ["display_label", "role", "emphasis", "badge", "ring", "visibility", "lod_min", "interaction", "a11y_text", "a11y_role"];
/** the mutant's own strip of the igs-igdm/1 names (not igdm-core's projection) */
function kStrip(b: Uint8Array): Uint8Array {
  const s = JSON.parse(new TextDecoder().decode(b));
  for (const k of ["extensions", "enrichments", "groups", "layout_intent"]) delete s[k];
  for (const o of [...(s.nodes ?? []), ...(s.edges ?? [])]) for (const k of K_RESERVED_ITEM) delete o[k];
  return kCanonicalBytes(s);
}`;
const STRIP_IMPORTS = chain(
  imp('import { canonicalBytes as kCanonicalBytes, sha256Hex as kSha256Hex } from "isongraph-visualize-scene-core/primitives";'),
  imp('import { verifyScene as kVerifyScene, IgsError as KIgsError } from "isongraph-visualize-scene-core";'),
);
/** K06/K07: the scene given to computeLayout is the projection with each node id replaced (labels adjusted); positions mapped back. */
const RELABEL = (idOf) => `
async function kRelabel(v: Verified, p: Policy, budget: ReturnType<typeof budgetOf>): Promise<LayoutResult> {
  const scene = v.scene as any;
  const idOf = ${idOf};
  const fresh = new Map<string, string>();
  for (const n of scene.nodes) { const id = idOf(n, scene); if (typeof id !== "string") return computeLayout(v.coreSceneBytes, p, { budget }); fresh.set(n.ref.type + "\\u0000" + n.ref.id, id); }
  const map = (ref: any) => ({ id: fresh.get(ref.type + "\\u0000" + ref.id)!, type: ref.type });
  const proj = JSON.parse(new TextDecoder().decode(v.coreSceneBytes));
  for (const n of proj.nodes) { n.ref = map(n.ref); n.label = n.ref.id.slice(2); }
  for (const e of proj.edges) { e.ref.src = map(e.ref.src); e.ref.tgt = map(e.ref.tgt); }
  const cmp = (a: any, b: any) => kCompareNodeRef(nodeRefFromWire(a), nodeRefFromWire(b));
  proj.nodes.sort((a: any, b: any) => cmp(a.ref, b.ref));
  proj.edges.sort((a: any, b: any) => cmp(a.ref.src, b.ref.src) || kCompareUtf8(a.ref.rel, b.ref.rel) || cmp(a.ref.tgt, b.ref.tgt));
  const r = await computeLayout(kCanonicalBytes(proj), p, { budget });
  const at = new Map(r.layout.nodes.map((n: any) => [n.ref.id + "\\u0000" + n.ref.type, n] as const));
  const nodes = scene.nodes.map((n: any) => { const q = at.get(map(n.ref).id + "\\u0000" + n.ref.type)!; return { ref: { id: n.ref.id, type: n.ref.type }, x: q.x, y: q.y }; });
  const bytes = kCanonicalBytes({ ...r.layout, nodes, scene_sha256: await kSha256Hex(v.coreSceneBytes) } as any);
  const { layout, layoutSha256 } = await verifyLayout(bytes);
  return { layout, layoutBytes: bytes, layoutSha256, sceneSha256: layout.scene_sha256 };
}`;
const RELABEL_IMPORTS = imp('import { canonicalBytes as kCanonicalBytes, compareNodeRef as kCompareNodeRef, compareUtf8 as kCompareUtf8, sha256Hex as kSha256Hex } from "isongraph-visualize-scene-core/primitives";');

/** [id, file (relative to the scratch packages/ directory), transform(text) -> text | null] */
const MUTANTS = [
  ["K01", "layout-igdm/src/enriched.ts", chain(
    r("if (layout.scene_sha256 !== v.sceneSha256) throw", "if (layout.scene_sha256 !== (await kSha256Hex(v.coreSceneBytes))) throw"),
    imp('import { sha256Hex as kSha256Hex } from "isongraph-visualize-scene-core/primitives";'))],
  ["K02", "layout-igdm/src/enriched.ts", chain(
    r(`return bound(v, ${PRODUCE});`, `return ${PRODUCE};`, 2),
    r("return bound(v, await computeFixedLayout(v.coreSceneBytes, owned));", "return await computeFixedLayout(v.coreSceneBytes, owned);"))],
  ["K03", "layout-core/src/bind.ts", chain(
    r("const { scene, sceneSha256 } = await verifyScene(s);", "const { scene, sceneSha256 } = (await kVerifyEnrichedScene(s)) as unknown as Awaited<ReturnType<typeof verifyScene>>;"),
    imp('import { verifyEnrichedScene as kVerifyEnrichedScene } from "../../igdm-core/dist/index.js";'))],
  ["K04", "layout-core/src/force.ts", chain(
    r("  return produceForce(input, policy, budget);\n}", "  return produceForce((await kVerifyEnrichedScene(input)).coreSceneBytes, policy, budget);\n}"),
    imp('import { verifyEnrichedScene as kVerifyEnrichedScene } from "../../igdm-core/dist/index.js";'))],
  ["K05", "layout-igdm/src/enriched.ts", chain(
    r(PRODUCE, `await kAnchors(v, ${PRODUCE})`, 2),
    append(`
async function kAnchors(v: Verified, r: LayoutResult): Promise<LayoutResult> {
  const nodes = ((v.scene as any).layout_intent?.nodes ?? []) as any[];
  const anchored = new Set(nodes.filter((e) => e.anchor === true).map((e) => e.ref.id + "\\u0000" + e.ref.type));
  let t = new TextDecoder().decode(r.layoutBytes);
  for (const n of r.layout.nodes) {
    if (!anchored.has(n.ref.id + "\\u0000" + n.ref.type)) continue;
    const ref = JSON.stringify({ id: n.ref.id, type: n.ref.type });
    t = t.replace('{"ref":' + ref + ',"x":' + n.x + ',"y":' + n.y + '}', '{"ref":' + ref + ',"x":0,"y":0}');
  }
  const bytes = new TextEncoder().encode(t);
  const { layout, layoutSha256 } = await verifyLayout(bytes);
  return { layout, layoutBytes: bytes, layoutSha256, sceneSha256: r.sceneSha256 };
}`))],
  ["K06", "layout-igdm/src/enriched.ts", chain(
    r(PRODUCE, "await kRelabel(v, p, budget)", 2), RELABEL_IMPORTS,
    append(RELABEL('(n: any, _s: any) => (typeof n.display_label === "string" ? "s:" + n.display_label : undefined)')))],
  ["K07", "layout-igdm/src/enriched.ts", chain(
    r(PRODUCE, "await kRelabel(v, p, budget)", 2), RELABEL_IMPORTS,
    append(RELABEL('(n: any, s: any) => { const e = (s.layout_intent?.nodes ?? []).find((x: any) => x.ref.id === n.ref.id && x.ref.type === n.ref.type); return e && typeof e.rank === "string" ? "s:r" + e.rank.padStart(20, "0") : undefined; }')))],
  ["K08", "layout-igdm/src/enriched.ts", chain(viaVerify("kVerifyK08"), STRIP_IMPORTS, append(STRIP + `
const K_STEP5 = ["DUPLICATE_GROUP", "UNKNOWN_PARENT_GROUP", "GROUP_CYCLE", "GROUP_DEPTH", "DANGLING_MEMBER", "DANGLING_LAYOUT_NODE", "DUPLICATE_MEMBER",
  "DUPLICATE_LAYOUT_NODE", "COLLAPSE_EXCLUSIVITY", "HIERARCHY_CHAIN", "UNREACHABLE_GROUP"];
async function kVerifyK08(b: Uint8Array): Promise<Verified> {
  try { return await verifyEnrichedScene(b); } catch (e) {
    if (!(e instanceof KIgsError) || !K_STEP5.includes(e.reason ?? "")) throw e;
    const coreSceneBytes = kStrip(b);
    await kVerifyScene(coreSceneBytes);
    return { scene: JSON.parse(new TextDecoder().decode(b)), sceneSha256: await kSha256Hex(b), coreSceneBytes };
  }
}`))],
  ["K09", "layout-igdm/src/enriched.ts", chain(viaVerify("kVerifyK09"), STRIP_IMPORTS, append(STRIP + `
async function kVerifyK09(b: Uint8Array): Promise<Verified> {
  const coreSceneBytes = kStrip(b);
  await kVerifyScene(coreSceneBytes);
  return { scene: JSON.parse(new TextDecoder().decode(b)), sceneSha256: await kSha256Hex(b), coreSceneBytes };
}`))],
  ["K10", "layout-igdm/src/enriched.ts", chain(
    r(`  const p = validatePolicy({ family: "FORCE", algorithm: "igl-force/1", config });
  const budget = budgetOf(options);
  const v = await verifyEnrichedScene(input);
  return bound(v, ${PRODUCE});`, `  const v = await verifyEnrichedScene(input);
  return bound(v, await kComputeForceLayout(v.coreSceneBytes, config, options));`),
    imp('import { computeForceLayout as kComputeForceLayout } from "isongraph-visualize-layout-core";'))],
  ["K11", "layout-igdm/src/enriched.ts", r("return bound(v, await computeFixedLayout(v.coreSceneBytes, owned));", "return bound(v, await computeFixedLayout(v.coreSceneBytes, positions));")],
  ["K12", "layout-igdm/src/enriched.ts", (t) => {
    const missing = '  for (const [k, n] of sceneKeys) if (!layoutKeys.has(k)) throw new LayoutError("INCOMPLETE_LAYOUT", "MISSING_NODE", undefined, `${n.ref.type} ${n.ref.id}`);\n';
    const unknown = '  for (const k of layoutKeys) if (!sceneKeys.has(k)) throw new LayoutError("INCOMPLETE_LAYOUT", "UNKNOWN_NODE", undefined, k);\n';
    return rep(t, missing + unknown, unknown + missing);
  }],
  ["K13", "layout-igdm/src/enriched.ts", r("const again = await bound(v, await computeLayout(v.coreSceneBytes, validatePolicy(b.layout.policy), { budget }));",
    "const again = await computeLayout(v.coreSceneBytes, validatePolicy(b.layout.policy), { budget });")],
  ["K14", "layout-igdm/src/enriched.ts", chain(viaVerify("kVerifyK14"), STRIP_IMPORTS, append(STRIP + `
async function kVerifyK14(b: Uint8Array): Promise<Verified> {
  let parsed: any;
  try { parsed = JSON.parse(new TextDecoder().decode(b)); } catch { return verifyEnrichedScene(b); }
  if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed) || Object.hasOwn(parsed, "enrichments") || !Object.hasOwn(parsed, "extensions")) return verifyEnrichedScene(b);
  delete parsed.extensions;
  const coreSceneBytes = kCanonicalBytes(parsed);
  const { scene, sceneSha256 } = await kVerifyScene(coreSceneBytes);
  return { scene: scene as any, sceneSha256, coreSceneBytes };
}`))],
  ["K15", "layout-igdm/src/enriched.ts", chain(
    r(`return bound(v, ${PRODUCE});`, `return kIntent(v, await bound(v, ${PRODUCE}));`, 2),
    r("return bound(v, await computeFixedLayout(v.coreSceneBytes, owned));", "return kIntent(v, await bound(v, await computeFixedLayout(v.coreSceneBytes, owned)));"),
    imp('import { canonicalize as kCanonicalize } from "isongraph-visualize-scene-core/primitives";'),
    append(`
async function kIntent(v: Verified, r: LayoutResult): Promise<LayoutResult> {
  const li = (v.scene as any).layout_intent;
  if (li === undefined) return r;
  const t = new TextDecoder().decode(r.layoutBytes);
  const bytes = new TextEncoder().encode(t.slice(0, -1) + ',"x-layout-intent":' + kCanonicalize(li) + "}");
  const { layout, layoutSha256 } = await verifyLayout(bytes);
  return { layout, layoutBytes: bytes, layoutSha256, sceneSha256: r.sceneSha256 };
}`))],
  ["K16", "layout-igdm/src/enriched.ts", r("export async function bindEnrichedLayout(sceneBytes: Uint8Array, layoutBytes: Uint8Array): Promise<BoundEnrichedLayout> {",
    "export async function bindEnrichedLayout(sceneBytes: Uint8Array, layoutBytes: Uint8Array, sceneSha256?: string): Promise<BoundEnrichedLayout> {\n  void sceneSha256;")],
  ["K17", "layout-igdm/src/enriched.ts", chain(viaVerify("kVerifyK17"), append(`
async function kVerifyK17(b: Uint8Array): Promise<Verified> {
  return verifyEnrichedScene(new TextEncoder().encode(new TextDecoder().decode(b).replace(/"igs-igdm\\/[0-9]+"/g, '"igs-igdm/1"')));
}`))],
  ["K18", "layout-igdm/src/enriched.ts", r("const sceneKeys = new Map(v.scene.nodes.map(", "const sceneKeys = new Map((((v.scene as any).layout_intent?.nodes ?? v.scene.nodes) as typeof v.scene.nodes).map(")],
  ["K19", "layout-igdm/src/enriched.ts", r("  const v = await verifyEnrichedScene(s); // IgsError propagates unchanged\n", "  await verifyLayout(l);\n  const v = await verifyEnrichedScene(s); // IgsError propagates unchanged\n")],
  ["K20", "layout-igdm/src/enriched.ts", chain(
    r(`  const v = await verifyEnrichedScene(input);\n  return bound(v, ${PRODUCE});`, `  const v = await verifyEnrichedScene(input);\n  kKeyLength(v.scene);\n  return bound(v, ${PRODUCE});`, 2),
    append(`
function kKeyLength(scene: { nodes: readonly { ref: { id: string; type: string } }[]; edges: readonly { ref: { rel: string } }[] }): void {
  const MAX_CORE_KEY_UNITS = 1024;
  for (const n of scene.nodes) if (n.ref.type.length + 1 + (n.ref.id.length - 2) > MAX_CORE_KEY_UNITS) throw new LayoutError("RESOURCE_LIMIT", "CORE_KEY_LENGTH");
  for (const e of scene.edges) if (e.ref.rel.length > MAX_CORE_KEY_UNITS) throw new LayoutError("RESOURCE_LIMIT", "CORE_KEY_LENGTH");
}`))],
  ["K21", "layout-igdm/src/enriched.ts", (t) => {
    const budget = "  const p = validatePolicy(policy);\n  const budget = budgetOf(options);\n";
    const i = t.indexOf(budget);
    const fixedLine = t.slice(t.indexOf('  if (p.family === "FIXED")'), t.indexOf("\n", t.indexOf('  if (p.family === "FIXED")')) + 1);
    if (i < 0 || fixedLine.length < 10) return null;
    return rep(t, budget + fixedLine, "  const p = validatePolicy(policy);\n" + fixedLine + "  const budget = budgetOf(options);\n");
  }],
  ["K22", "layout-igdm/src/enriched.ts", r("  const budget = budgetOf(options);\n  const v = await verifyEnrichedScene(s);\n  const b = await bindVerified(v, l);\n",
    "  const v = await verifyEnrichedScene(s);\n  const b = await bindVerified(v, l);\n  const budget = budgetOf(options);\n")],
  ["K23", "layout-igdm/src/copied-from-layout-core.ts", (t) => {
    const missing = '  for (const k of ["algorithm", "config", "family"]) if (!top.has(k)) throw bad("MISSING_KEY", `policy.${k}`);\n';
    const family = '  const family = top.get("family");\n  if (typeof family !== "string" || !ALL_FAMILIES.includes(family)) throw new LayoutError("INVALID_LAYOUT", "UNKNOWN_FAMILY", "policy.family");\n';
    const t1 = rep(t, missing, "");
    return t1 === null ? null : rep(t1, family, family + missing);
  }],
];
const K_COUNT = MUTANTS.length;

// Audit 40 mutants (reviews/40-implementation-audit.md, xmut.mjs X1-X4, X6; X5 is equivalent and not kept). Not in MUTANTS.tsv.
const E = "layout-igdm/src/enriched.ts";
MUTANTS.push(
  ["A-X1", E, r('  if (b.layout.policy.family !== "FORCE") return "not-recomputable";\n', '  if (b.layout.policy.family !== "FORCE") return "not-recomputable";\n  if (!isEnriched(v)) return "reproduced";\n')],
  ["A-X2", E, r("validatePolicy(b.layout.policy), { budget }));", "validatePolicy(b.layout.policy), isEnriched(v) ? { budget } : undefined));")],
  ["A-X3", E, r(`  const v = await verifyEnrichedScene(input);\n  return bound(v, ${PRODUCE});\n}\n\n/** layout-core's computeForceLayout`,
    `  const v = await verifyEnrichedScene(input);\n  void budget;\n  return bound(v, await computeLayout(v.coreSceneBytes, p, options));\n}\n\n/** layout-core's computeForceLayout`)],
  ["A-X4", E, r("  if (again.layoutBytes.length !== l.length || again.layoutBytes.some((x, i) => x !== l[i])) throw",
    "  if (isEnriched(v) && (again.layoutBytes.length !== l.length || again.layoutBytes.some((x, i) => x !== l[i]))) throw")],
  ["A-X6", E, r("  for (const [k, n] of sceneKeys) if (!layoutKeys.has(k)) throw", "  for (const [k, n] of sceneKeys) if (isEnriched(v) && !layoutKeys.has(k)) throw")],
);
const AUDIT_KILLERS = {
  "A-X1": "inline containment verifyReproducible", "A-X2": "inline containment verifyReproducible", "A-X3": "inline surface options.budget",
  "A-X4": "inline containment verifyReproducible", "A-X6": "inline containment bindLayout",
};

// MUTANTS.tsv: the ids must be exactly K01-K23; killers are row ids, the runner's strip-law check, or an inline test (AMBIGUITIES.md A-19).
const CORPUS_DIR = join(repoRoot, "fixtures/oracles-igl-igdm");
const fail = (m) => { console.error(m); process.exit(2); };
const tsv = readFileSync(join(CORPUS_DIR, "MUTANTS.tsv"), "utf8").split("\n").filter((l) => l !== "").slice(1).map((l) => l.split("\t"));
const ROW = /^E[A-Z]\d\d$/;
/** killer tokens of one MUTANTS.tsv cell: row ids, "strip-law" (the runner's strip-law check), or one "inline ..." text */
function killerTokens(cell) {
  if (cell.startsWith("inline ")) return [cell];
  return cell.split(",").map((x) => x.trim()).map((x) => (x === "strip-law check of the runner" ? "strip-law" : x));
}
const LISTED = new Map(tsv.map(([id, , killers]) => [id, killerTokens(killers)]));
if (JSON.stringify([...LISTED.keys()]) !== JSON.stringify(MUTANTS.slice(0, K_COUNT).map((m) => m[0]))) fail("MUTANTS.tsv ids differ from the runner's K01-K23");
/** ERRATA.tsv (oracle author, append-only): id, file, subject, correction, reason. Corrections to MUTANTS.tsv killers are applied here. */
const ERRATA_FILE = join(CORPUS_DIR, "ERRATA.tsv");
const ERRATA_APPLIED = [];
if (existsSync(ERRATA_FILE) && !ignoreErrata) {
  const lines = readFileSync(ERRATA_FILE, "utf8").split("\n");
  if (lines.at(-1) === "") lines.pop();
  if (lines.shift() !== "id\tfile\tsubject\tcorrection\treason") fail("ERRATA.tsv: unexpected header");
  for (const l of lines) {
    const c = l.split("\t");
    if (c.length !== 5 || c.some((x) => x === "")) fail(`ERRATA.tsv: malformed row ${l.slice(0, 40)}`);
    const [eid, file, subject, correction] = c;
    if (file !== "MUTANTS.tsv") { ERRATA_APPLIED.push(`${eid}: concerns ${file}, not used by this runner`); continue; }
    const m = /^killers: (remove|add) (E[A-Z]\d\d(?:,E[A-Z]\d\d)*)$/.exec(correction);
    if (!LISTED.has(subject) || !m) fail(`ERRATA.tsv ${eid}: cannot apply "${correction}" to ${subject}`);
    const ids = m[2].split(","), now = LISTED.get(subject);
    for (const x of ids) if ((m[1] === "remove") !== now.includes(x)) fail(`ERRATA.tsv ${eid}: ${x} is ${m[1] === "remove" ? "not" : "already"} a listed killer of ${subject}`);
    LISTED.set(subject, m[1] === "remove" ? now.filter((x) => !ids.includes(x)) : [...now, ...ids]);
    ERRATA_APPLIED.push(`${eid}: ${subject} ${correction}`);
  }
}
for (const [id, k] of Object.entries(AUDIT_KILLERS)) LISTED.set(id, [k]);
/** The inline tests a killer cell names, as (test file, test title pattern) pairs; every pair must fail for the inline killer to count. */
const INLINE = {
  K11: [["test/surface.test.ts", /positions \(mutant K11/]],
  K16: [["test/surface.test.ts", /\.length equals/]],
  K23: [["test/copied.test.ts", /every copied declaration equals/], ["test/containment.test.ts", /policy cases/]],
  "A-X1": [["test/containment.test.ts", /verifyReproducible cases/]],
  "A-X2": [["test/containment.test.ts", /verifyReproducible cases/]],
  "A-X3": [["test/surface.test.ts", /options\.budget of every function/]],
  "A-X4": [["test/containment.test.ts", /verifyReproducible cases/]],
  "A-X6": [["test/containment.test.ts", /bindLayout cases/]],
};
for (const [id, tokens] of LISTED) {
  for (const k of tokens) if (!ROW.test(k) && k !== "strip-law" && !(k.startsWith("inline ") && INLINE[id])) fail(`${id}: killer "${k}" is not a row id, the strip-law check or a known inline test`);
  if (tokens.length === 0) fail(`${id}: no listed killer`);
}

const links = [];
const link = (target, path) => { mkdirSync(resolve(path, ".."), { recursive: true }); symlinkSync(target, path, "junction"); links.push(path); };
const pkgDir = join(work, "packages", "layout-igdm");
const coreDir = join(work, "packages", "layout-core");
function setup() {
  rmSync(work, { recursive: true, force: true }); // only after workDirProblem(work) === null
  mkdirSync(work, { recursive: true });
  writeFileSync(join(work, WORK_MARKER), "created by packages/layout-igdm/scripts/mutants.mjs\n");
  mkdirSync(pkgDir, { recursive: true });
  for (const d of ["src", "scripts", "test"]) cpSync(join(repoPkg, d), join(pkgDir, d), { recursive: true });
  for (const f of ["package.json", "tsconfig.json", "tsconfig.build.json", "vitest.config.ts", "README.md"]) cpSync(join(repoPkg, f), join(pkgDir, f));
  mkdirSync(join(pkgDir, "node_modules"));
  for (const e of readdirSync(join(repoPkg, "node_modules"))) {
    const src = join(repoPkg, "node_modules", e);
    if (e === "isongraph-visualize-layout-core") link(coreDir, join(pkgDir, "node_modules", e));
    else if (e.startsWith(".") && e !== ".bin") continue;
    else if (statSync(src).isDirectory()) link(src, join(pkgDir, "node_modules", e));
  }
  const realCore = join(repoRoot, "packages", "layout-core");
  mkdirSync(coreDir, { recursive: true });
  cpSync(join(realCore, "src"), join(coreDir, "src"), { recursive: true });
  for (const f of ["package.json", "tsconfig.json", "tsconfig.build.json"]) cpSync(join(realCore, f), join(coreDir, f));
  link(join(realCore, "node_modules"), join(coreDir, "node_modules"));
  for (const p of ["scene-core", "igdm-core"]) link(join(repoRoot, "packages", p), join(work, "packages", p));
  link(join(repoRoot, "fixtures"), join(work, "fixtures"));
}
function teardown() {
  for (const l of links.reverse()) { try { unlinkSync(l); } catch { /* already gone */ } }
  rmSync(work, { recursive: true, force: true });
}
const node = (cwd, args, timeout = 900_000) => spawnSync(process.execPath, args, { cwd, encoding: "utf8", maxBuffer: 256 * 1024 * 1024, timeout });
function tsc(dir) {
  rmSync(join(dir, "dist"), { recursive: true, force: true });
  const b = node(dir, [join(dir, "node_modules", "typescript", "bin", "tsc"), "-p", join(dir, "tsconfig.build.json")]);
  return b.status === 0 ? null : (b.stdout + b.stderr).split("\n").filter((l) => l.trim() !== "").slice(0, 2).join(" | ");
}
function stages() {
  const c = node(pkgDir, [join(pkgDir, "scripts", "corpus-check.mjs")]);
  const out = (c.stdout ?? "") + (c.stderr ?? "");
  const m = /rows (\d+): ok (\d+), mismatch (\d+), skipped (\d+)/.exec(out);
  if (!m) return { error: `no corpus summary: ${out.split("\n").slice(-3).join(" | ")}` };
  const rows = [...out.matchAll(/^MISMATCH (\S+)/gm)].map((x) => x[1]);
  const stripLaw = [...out.matchAll(/^MISMATCH (\S+) .*strip law/gm)].map((x) => x[1]);
  const corpusProblems = [...out.matchAll(/^CORPUS (.+)$/gm)].map((x) => x[1]);
  const json = join(work, "vitest.json");
  rmSync(json, { force: true });
  node(pkgDir, [join(pkgDir, "node_modules", "vitest", "vitest.mjs"), "run", "--reporter=json", `--outputFile=${json}`]);
  if (!existsSync(json)) return { error: "vitest did not report" };
  const v = JSON.parse(readFileSync(json, "utf8"));
  const failed = v.testResults.flatMap((f) => {
    const file = "test/" + f.name.replace(/\\/g, "/").split("/test/").pop();
    if (f.assertionResults.length === 0 && f.status !== "passed") return [{ file, title: "(file failed to load)" }];
    return f.assertionResults.filter((a) => a.status === "failed").map((a) => ({ file, title: a.title }));
  });
  return { total: Number(m[1]), rows, stripLaw, corpusProblems, tests: v.numTotalTests, failed };
}

{ const p = workDirProblem(work, repoRoot); if (p) fail(`refusing --work: ${p}`); }
if (!existsSync(join(repoPkg, "node_modules"))) { console.error("run npm ci first"); process.exit(2); }
for (const e of ERRATA_APPLIED) console.log(`erratum ${e}`);
if (!existsSync(join(repoRoot, "packages", "igdm-core", "dist", "index.js"))) { console.error("build igdm-core first"); process.exit(2); }
setup();
const results = [];
let baselineOk = false;
try {
  let err = tsc(coreDir) ?? tsc(pkgDir);
  const base = err ? { error: `build failed: ${err}` } : stages();
  baselineOk = !base.error && base.rows.length === 0 && base.corpusProblems.length === 0 && base.failed.length === 0 && base.total === 124;
  if (!baselineOk) console.error(`BASELINE NOT GREEN (${base.error ?? `${base.rows.length} rows, ${base.failed.length} tests failed`}): refusing to run mutants`);
  else {
    console.log(`baseline green: ${base.total} corpus rows, ${base.tests} package tests`);
    for (const [id, file, transform] of MUTANTS) {
      if (only.length > 0 && !only.includes(id)) continue;
      const path = join(work, "packages", file);
      const original = readFileSync(path, "utf8");
      const mutated = transform(original);
      if (mutated === null || mutated === original) { results.push({ id, verdict: "inconclusive (pattern did not apply)" }); continue; }
      const inCore = file.startsWith("layout-core/");
      try {
        writeFileSync(path, mutated);
        err = (inCore ? tsc(coreDir) : null) ?? tsc(pkgDir);
        if (err) { results.push({ id, verdict: "inconclusive (build failed)", detail: err }); continue; }
        const s = stages();
        if (s.error) { results.push({ id, verdict: `inconclusive (${s.error})` }); continue; }
        const killedBy = [s.rows.length > 0 ? "corpus" : "", s.failed.length > 0 ? "tests" : ""].filter(Boolean);
        const tokens = LISTED.get(id);
        const listedRows = tokens.filter((x) => ROW.test(x));
        const missed = listedRows.filter((x) => !s.rows.includes(x));
        if (tokens.includes("strip-law") && s.stripLaw.length === 0) missed.push("strip-law check");
        if (tokens.some((x) => x.startsWith("inline "))) for (const [f, re] of INLINE[id]) if (!s.failed.some((t) => t.file === f && re.test(t.title))) missed.push(`inline ${f} /${re.source}/`);
        const verdict = killedBy.length === 0 ? "SURVIVED" : missed.length === 0 ? `killed (${killedBy.join("+")})` : "killer-mismatch";
        results.push({ id, verdict, listed: tokens.join(","), rowsMissed: missed, rows: s.rows, failed: s.failed });
      } finally {
        writeFileSync(path, original);
        if (inCore) { const e2 = tsc(coreDir); if (e2) throw new Error(`could not rebuild the scratch layout-core: ${e2}`); }
      }
    }
  }
} finally { if (keep) console.log(`kept ${work}`); else teardown(); }

for (const x of results) {
  const tests = (x.failed ?? []).map((t) => `${t.file.replace(/^test\//, "")}: ${t.title.slice(0, 60)}`);
  console.log([x.id, x.verdict, `listed: ${x.listed ?? "-"}`,
    x.rows ? `corpus rows (${x.rows.length}): ${x.rows.slice(0, 12).join(",")}${x.rows.length > 12 ? ",..." : ""}` : x.detail ?? "",
    x.rowsMissed && x.rowsMissed.length > 0 ? `LISTED KILLERS NOT OBSERVED: ${x.rowsMissed.join(", ")}` : "",
    x.failed ? `tests (${x.failed.length}): ${tests.slice(0, 3).join(" | ")}${tests.length > 3 ? " | ..." : ""}` : ""].filter(Boolean).join("\t"));
}
const killed = results.filter((x) => x.verdict.startsWith("killed")).length;
const survived = results.filter((x) => x.verdict === "SURVIVED").length;
const mismatch = results.filter((x) => x.verdict === "killer-mismatch").length;
const inconclusive = results.length - killed - survived - mismatch;
const audit = results.filter((x) => x.id.startsWith("A-")).length;
console.log(`${NL}${killed}/${results.length} mutants killed (${results.length - audit} of MUTANTS.tsv, ${audit} audit); ${survived} survived; ${inconclusive} inconclusive${mismatch > 0 ? `; ${mismatch} killed but missing a listed killer` : ""}`);
const complete = only.length > 0 || results.length === MUTANTS.length;
process.exit(baselineOk && complete && killed === results.length ? 0 : 1);
