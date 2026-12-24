// scripts/mutants.mjs — the mutation harness of design 41 section 9.1: mutants N01-N46 of section 9, N47-N48 of design 43 section 18.1 (step 3a,
// OD-33 (a)) and N49-N62 of design 45 section 11 (step 4b) (fixtures/oracles-igr-igdm/MUTANTS.tsv): N01-N62 (N38 retired by ERRATA.tsv ER-06),
// modelled on packages/layout-igdm/scripts/mutants.mjs. Each mutant is a text transform ("replace exactly once") of the renderer-core source file
// that holds the code it changes (R-29): src/enriched.ts (the builder and the hint derivation), src/enrichment.ts (the serializer,
// initialEnrichedState and its group walk, enrichmentOf), src/model.ts (N30 degree, N35 buildRenderModel, N36 isRenderModel),
// src/headless-enriched.ts (N47 createEnrichedHeadlessRenderer's default state), src/headless/core.ts (N48 the shared renderer body's loadScene).
// It is applied to a SCRATCH COPY laid out as the repository:
// packages/renderer-core copied (src, test, scripts, package.json, tsconfig*.json, vitest*.config.ts), its node_modules entries linked (junctions on
// Windows, symlinks elsewhere) to the installed packages, and links to packages/scene-core, layout-core, layout-igdm, igdm-core and fixtures/. The
// repository is never written. After each transform the copy is rebuilt (tsc -p tsconfig.build.json) and run through two stages:
//   (1) the corpus runner test/oracles-igr-igdm.test.ts: the row ids whose test fails (each row test is titled by its id);
//   (2) the default vitest suite without the corpus runner (the slow suite is not run: no listed killer lives there): the T-id of every failing test
//       (the prefix of its top-level describe title, design 41 section 7); a failing test without a T-id prefix is an unattributed kill.
// Verdicts: killed (every listed killer observed); killer-mismatch (killed, but a listed killer was not observed: fails the run); SURVIVED;
// inconclusive (the transform did not apply exactly once, the build failed, or a stage crashed; never counted as killed). The unmutated copy must
// build and pass both stages first (baseline). Strict killers: MUTANTS.tsv's (row ids and T-ids), corrected by an ERRATA.tsv when one exists; a
// mutant the ERRATA.tsv retires is not run (design 45 OD-58 (a)). One corpus row test per EXPECT.tsv row, a retired row's titled test included.
// --work must not exist, be empty, or carry the marker this runner writes; never the repository or inside it (scripts/workdir.mjs).
// Exit 0 only when every mutant is killed with all its listed killers. Usage: node scripts/mutants.mjs [--work <dir>] [--keep] [ID ...]
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, symlinkSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { tIdOf, WORK_MARKER, workDirProblem } from "./workdir.mjs";

const upper = (p) => p.replace(/^[a-z]:/, (d) => d.toUpperCase()); // Vite needs one spelling of the drive letter (scripts/vitest.mjs)
const repoPkg = upper(fileURLToPath(new URL("..", import.meta.url)));
const repoRoot = resolve(repoPkg, "../..");
const argv = process.argv.slice(2);
const wi = argv.indexOf("--work");
const work = upper(resolve(wi >= 0 ? argv.splice(wi, 2)[1] : join(tmpdir(), `renderer-core-mutants-${process.pid}`)));
const keep = argv.includes("--keep");
const only = argv.filter((a) => a !== "--keep");
const NL = "\n";
const CORPUS_TEST = "test/oracles-igr-igdm.test.ts";
const CORPUS_ROWS = 80;

/** Replace `from` (which must occur exactly `n` times) by `to`. A miss returns null (inconclusive). */
const rep = (t, from, to, n = 1) => (t.split(from).length - 1 === n ? t.split(from).join(to) : null);
const chain = (...steps) => (t) => steps.reduce((x, s) => (x === null ? null : s(x)), t);
const r = (from, to, n) => (t) => rep(t, from, to, n);
const append = (code) => (t) => t + NL + code + NL;
const imp = (line) => (t) => line + NL + t;

const E = "renderer-core/src/enriched.ts", L = "renderer-core/src/enrichment.ts", M = "renderer-core/src/model.ts";
const HE = "renderer-core/src/headless-enriched.ts", HC = "renderer-core/src/headless/core.ts";
const IMP_VERIFY = imp('import { verifyEnrichedScene as kVerifyEnrichedScene } from "isongraph-visualize-igdm-core/scene";');
const DERIVE = "const model = deriveModel({ scene, sceneSha256: bound.sceneSha256, layout: bound.layout, layoutSha256: bound.layoutSha256 }, s, () => em);";
const BIND = "  const bound = await bindEnrichedLayout(s, l);\n";
const BYTES = '  if (s.length > limits.maxSceneBytes || l.length > limits.maxLayoutBytes) throw new IgrError("RESOURCE_LIMIT", "BYTES_LIMIT");\n';
const LIMITS = "  const limits = resolveLimits(rawLimits);\n";
const NODE_UNITS = "units += n.label.length + n.category.length + hintUnits(n.display_label) + hintUnits(n.badge) + hintUnits(n.a11y_text);";
const EDGE_UNITS = "units += e.label.length + hintUnits(e.display_label) + hintUnits(e.a11y_text);";
const GROUP_UNITS = "units += hintUnits(g.display_label) + hintUnits(g.a11y_text);";
const HIDDEN_EDGES = 'edges: m.edges.filter((e, j) => em.edgeHints[j]!.visibility === "hidden")';
const NODE_INTERACTION = "interaction: { drilldown: dflt(i?.drilldown, false), expandable: dflt(i?.expandable, false), focusable: dflt(i?.focusable, true), selectable: dflt(i?.selectable, true) },";
const EDGE_INTERACTION = "interaction: { focusable: dflt(ei?.focusable, true), selectable: dflt(ei?.selectable, true) },";

/** design 45 Appendix C: the node and edge filters of initialEnrichedState after step 4b */
const NODES_4B = 'nodes: m.nodes.filter((n, i) => em.nodeHints[i]!.visibility === "hidden" || byGroup[i] === true).map((n) => copyNodeRef(n.ref)),';
const EDGES_4B = 'edges: m.edges.filter((e, j) => em.edgeHints[j]!.visibility === "hidden").map((e) => copyEdgeRef(e.ref)),';

/** [id, file (relative to the scratch packages/ directory), transform(text) -> text | null]: design 41 section 9, errata E-2 and E-4; design 43 section 18.1;
 * design 45 section 11 and Appendix C (N38 retired: its transform, the step-2 node filter, no longer applies). */
const MUTANTS = [
  ["N01", E, r('    role: dflt(roleOf(n.role), "neutral"),', '    role: dflt(n.role, "neutral"),')],
  ["N02", E, r('    role: dflt(roleOf(n.role), "neutral"),', '    role: n.role === undefined ? "neutral" : roleOf(n.role),')],
  ["N03", E, r("const ring = roleOf(n.ring);", "const ring = n.ring;")],
  ["N04", E, r("const a11yRole = roleOf(n.a11y_role);", "const a11yRole = n.a11y_role;")],
  ["N05", E, r('      role: dflt(roleOf(g.role), "neutral"),', '      role: dflt(g.role, "neutral"),')],
  ["N06", E, r('    role: dflt(roleOf(e.role), "neutral"),', '    role: dflt(e.role, "neutral"),')],
  ["N07", E, r('"emphasis-high", "emphasis-low"] as const;', '"emphasis-high"] as const;')],
  ["N08", E, r("const dflt = <T>(v: T | undefined, d: T): T => (v === undefined ? d : v);", "const dflt = <T>(v: T | undefined, _d: T): T => v as T;")],
  ["N09", E, r("expandable: dflt(i?.expandable, false), focusable: dflt(i?.focusable, true)", "expandable: dflt(i?.expandable, true), focusable: dflt(i?.focusable, true)")],
  ["N10", E, r(EDGE_INTERACTION, "interaction: { drilldown: false, expandable: false, focusable: dflt(ei?.focusable, true), selectable: dflt(ei?.selectable, true) },")],
  ["N11", E, r(NODE_INTERACTION, 'interaction: i === undefined ? { drilldown: false, expandable: false, focusable: true, selectable: true } : Object.fromEntries(Object.entries(i).filter(([k]) => !k.startsWith("x-"))),')],
  // N12 is a transform of the serializer: core keys are written from em.model after the hint record (audit F-03), so a hint key cannot replace one
  ["N12", L, r("label: n.label, ref: copyNodeRef(n.ref)", "label: em.nodeHints[i]!.display_label ?? n.label, ref: copyNodeRef(n.ref)")],
  ["N13", E, r("members: g.members.map((m) => at(nodeIndex, nodeKey(nodeRefFromWire({ id: m.id, type: m.type })))),", "members: g.members.map((m) => ({ id: m.id, type: m.type })),")],
  ["N14", E, r('if (g.parent !== undefined) out["parent"] = at(groupIndex, g.parent);', 'if (g.parent !== undefined) out["parent"] = g.parent;')],
  ["N15", E, r("    groups: modelGroups(groups, nodeIndex),", "    groups: [...modelGroups(groups, nodeIndex)].sort((a, b) => (a.intent < b.intent ? -1 : a.intent > b.intent ? 1 : 0)),")],
  ["N16", E, chain(
    r('      role: dflt(roleOf(g.role), "neutral"),', "      role: roleOf(g.role),"),
    r("      collapsed: dflt(g.collapsed, false),", "      collapsed: g.collapsed,"),
    r('      visibility: dflt(g.visibility as HintVisibility | undefined, "visible"),', "      visibility: g.visibility,"),
    r("      lod_min: dflt(g.lod_min, 0),", "      lod_min: g.lod_min,"))],
  ["N17", E, chain(
    r("sceneSha256: bound.sceneSha256, layout:", "sceneSha256: await kSha256Hex((await kVerifyEnrichedScene(s)).coreSceneBytes), layout:"),
    IMP_VERIFY, imp('import { sha256Hex as kSha256Hex } from "isongraph-visualize-scene-core/primitives";'))],
  ["N18", E, chain(
    r(BIND, "  const bound = await kBind(s, l);\n"),
    IMP_VERIFY, imp('import { bindLayout as kBindLayout } from "isongraph-visualize-layout-core";'),
    append("async function kBind(s: Uint8Array, l: Uint8Array) { const v = await kVerifyEnrichedScene(s); return kBindLayout(v.coreSceneBytes, l); }"))],
  ["N19", E, chain(r(", s, () => em);", ", (await kVerifyEnrichedScene(s)).coreSceneBytes, () => em);"), IMP_VERIFY)],
  ["N20", E, r("const hintUnits = (s: string | undefined): number => (s === undefined ? 0 : s.length);", "const hintUnits = (_s: string | undefined): number => 0;")],
  ["N21", E, r("(s === undefined ? 0 : s.length)", "(s === undefined ? 0 : [...s].length)")],
  ["N22", E, r(`  for (const g of groups) ${GROUP_UNITS}\n`, "")],
  ["N23", E, r(BYTES + BIND, BIND + BYTES)],
  ["N24", E, r(BIND, '  if ((JSON.parse(new TextDecoder().decode(s)) as { nodes: unknown[] }).nodes.length > limits.maxNodes) throw new IgrError("RESOURCE_LIMIT", "NODE_LIMIT");\n' + BIND)],
  ["N25", E, r(LIMITS + BYTES + BIND, BIND + LIMITS + BYTES)],
  ["N26", E, r("  Object.defineProperty(out, ENRICHED_BRAND,", '  if (scene.layout_intent !== undefined) out["layout_intent"] = scene.layout_intent;\n  Object.defineProperty(out, ENRICHED_BRAND,')],
  // E-4 (A-07): N27 is the single inverted condition, killed by GE01 and GC01
  ["N27", E, r('if (Object.hasOwn(scene, "extensions")) out["extensions"] = [...scene.extensions];', 'if (!Object.hasOwn(scene, "extensions")) out["extensions"] = ["igs-igdm/1"];')],
  ["N28", E, chain(
    r("  return h as unknown as NodeHints;", '  kCopyX(n, h); if (i !== undefined) kCopyX(i, h["interaction"] as Record<string, unknown>);\n  return h as unknown as NodeHints;'),
    r("  return h as unknown as EdgeHints;", '  kCopyX(e, h); if (ei !== undefined) kCopyX(ei, h["interaction"] as Record<string, unknown>);\n  return h as unknown as EdgeHints;'),
    r("    return out as unknown as ModelGroup;", "    kCopyX(g, out);\n    return out as unknown as ModelGroup;"),
    append('function kCopyX(from: object, to: Record<string, unknown>): void { for (const [k, v] of Object.entries(from)) if (k.startsWith("x-")) to[k] = v; }'))],
  ["N29", E, r("  const scene = bound.scene as EnrichedScene;\n", `  const kAll = bound.scene as EnrichedScene;
  const kKey = (x: { id: string; type: string }): string => x.type + "|" + x.id;
  const kHidden = new Set(kAll.nodes.filter((n) => n.visibility === "hidden").map((n) => kKey(n.ref)));
  const scene = { ...kAll, nodes: kAll.nodes.filter((n) => n.visibility !== "hidden"),
    edges: kAll.edges.filter((e) => e.visibility !== "hidden" && !kHidden.has(kKey(e.ref.src)) && !kHidden.has(kKey(e.ref.tgt))) } as EnrichedScene;
`)],
  ["N30", M, r("    degree[src]!++;\n    if (tgt !== src) degree[tgt]!++; // a self-loop counts once\n",
    '    if ((e as { visibility?: string }).visibility !== "hidden") { degree[src]!++; if (tgt !== src) degree[tgt]!++; }\n')],
  ["N31", L, r(`${HIDDEN_EDGES}.map((e) => copyEdgeRef(e.ref)),`, "edges: [],")],
  ["N32", L, chain(
    r('em.nodeHints[i]!.visibility === "hidden"', 'em.nodeHints[i]!.visibility !== "visible"'),
    r('em.edgeHints[j]!.visibility === "hidden"', 'em.edgeHints[j]!.visibility !== "visible"'))],
  // E-2 (A-03): killer GI02 only
  ["N33", L, r("return { ...s1, viewport: fitViewport(m, s1) };", "return { ...s1, viewport: s0.viewport };")],
  ["N34", L, r(HIDDEN_EDGES, 'edges: m.edges.filter((e, j) => em.edgeHints[j]!.visibility === "hidden" || em.nodeHints[e.src]!.visibility === "hidden" || em.nodeHints[e.tgt]!.visibility === "hidden")')],
  ["N35", M, chain(
    r("  const bound = await bindLayout(s, l);\n", "  const bound = await kBindEnrichedLayout(s, l);\n"),
    imp('import { bindEnrichedLayout as kBindEnrichedLayout } from "isongraph-visualize-layout-igdm";'))],
  ["N36", M, r("  try {\n    if (typeof v !== \"object\" || v === null) return false;\n    const m = v as Record<PropertyKey, unknown>;\n    if (!Object.prototype.hasOwnProperty.call(m, BRAND)",
    "  try {\n    if (typeof v !== \"object\" || v === null) return false;\n    const m = v as Record<PropertyKey, unknown>;\n    if (m[ENRICHED_BRAND] === true && m[\"igr_model\"] === \"igr-model/2\") return true;\n    if (!Object.prototype.hasOwnProperty.call(m, BRAND)")],
  ["N37", E, r("  Object.defineProperty(out, ENRICHED_BRAND,", '  out["presented_as"] = "unverified";\n  Object.defineProperty(out, ENRICHED_BRAND,')],
  ["N39", E, r("deriveModel({ scene, sceneSha256", "deriveModel({ scene: { ...scene, nodes: scene.nodes.map((n) => (n.display_label === undefined ? n : { ...n, label: n.display_label })) }, sceneSha256")],
  ["N40", E, r(" + hintUnits(n.badge)", "")],
  ["N41", E, r(EDGE_UNITS, "units += e.label.length;")],
  ["N42", E, r(" + hintUnits(n.a11y_text)", "")],
  ["N43", E, chain(
    r(NODE_UNITS, NODE_UNITS.slice(0, -1) + " + hintUnits(n.role) + hintUnits(n.ring) + hintUnits(n.a11y_role);"),
    r(EDGE_UNITS, EDGE_UNITS.slice(0, -1) + " + hintUnits(e.role);"),
    r(GROUP_UNITS, GROUP_UNITS.slice(0, -1) + " + hintUnits(g.role);"))],
  ["N44", E, r(DERIVE, DERIVE.replace(", s, () => em);", ", s);"))],
  ["N45", L, r("  if (!isRenderModel(model)) return undefined;\n", "")],
  ["N46", L, chain(
    r("  try {\n    const d = Object.getOwnPropertyDescriptor(model, ENRICHMENT);", "  {\n    const d = Object.getOwnPropertyDescriptor(model, ENRICHMENT);"),
    r("  } catch { return undefined; }\n}", "  }\n}"))],
  // design 43 section 18.1 (step 3a, OD-33 (a)): killer T-16
  ["N47", HE, r("  return em !== undefined ? initialEnrichedState(em, size) : initialState(m, size);", "  return initialState(m, size);")],
  // the default state is taken even when `initial` is given, for every factory other than createHeadlessRenderer's (whose default is initialState)
  ["N48", HC, chain(
    r("const next = snap === undefined ? defaultState(m, size) :", "const next = snap === undefined || defaultState !== kInitialState ? defaultState(m, size) :"),
    imp('import { initialState as kInitialState } from "../state.js";'))],
  // design 45 section 11.1 and Appendix C (step 4b): the group term of initialEnrichedState
  ["N49", L, r("  const byGroup = hiddenByGroup(em);\n", "  const byGroup: boolean[] = [];\n")],
  ["N50", L, r("    if (g !== -1) for", '    if (g !== -1 && groups[k]!.intent !== "hull") for')],
  ["N51", L, r("      g = p; seen++;\n", "      g = -1; break;\n")],
  ["N52", L, r("if (seen === MAX_GROUP_CHAIN ||", "if (seen === 2 ||")],
  ["N53", L, chain(
    r("const byGroup = new Array<boolean>(n).fill(false);", "const byGroup = new Array<boolean>(n).fill(true); const kAny = new Array<boolean>(n).fill(false);"),
    r("    if (g !== -1) for (const i of groups[k]!.members) if (isIndex(i, n)) byGroup[i] = true;", "    for (const i of groups[k]!.members) if (isIndex(i, n)) { kAny[i] = true; if (g === -1) byGroup[i] = false; }"),
    r("  return byGroup;\n", "  return byGroup.map((b, i) => b && kAny[i]!);\n"))],
  ["N54", L, r(NODES_4B, 'nodes: [...m.nodes.filter((n, i) => em.nodeHints[i]!.visibility === "hidden"), ...m.nodes.filter((n, i) => em.nodeHints[i]!.visibility !== "hidden" && byGroup[i] === true)].map((n) => copyNodeRef(n.ref)),')],
  ["N55", L, r(NODES_4B, 'nodes: [...m.nodes.filter((n, i) => em.nodeHints[i]!.visibility === "hidden"), ...m.nodes.filter((n, i) => byGroup[i] === true)].sort((a, b) => a.index - b.index).map((n) => copyNodeRef(n.ref)),')],
  ["N56", L, r("  return { ...s1, viewport: fitViewport(m, s1) };", '  const kOwn: SemanticState = { ...s0, hidden: { nodes: m.nodes.filter((n, i) => em.nodeHints[i]!.visibility === "hidden").map((n) => copyNodeRef(n.ref)), edges: s1.hidden.edges } };\n  return { ...s1, viewport: fitViewport(m, kOwn) };')],
  ["N57", L, r("const MAX_GROUP_CHAIN = 65;", "const MAX_GROUP_CHAIN = 64;")],
  ["N58", L, r(EDGES_4B, 'edges: m.edges.filter((e, j) => em.edgeHints[j]!.visibility === "hidden" || byGroup[e.src] === true || byGroup[e.tgt] === true).map((e) => copyEdgeRef(e.ref)),')],
  ["N59", L, r('const own = groups.map((g) => g.visibility === "hidden");', 'const own = groups.map((g) => g.visibility === "hidden" || g.visibility === "collapsed");')],
  ["N60", L, r('em.nodeHints[i]!.visibility === "hidden" || byGroup[i] === true', "byGroup[i] === true")],
  ["N61", L, r("if (isIndex(i, n)) byGroup[i] = true;", "byGroup[i] = true;")],
  ["N62", L, r("|| !isIndex(p, G)) {", "|| p === undefined) {")],
];

// MUTANTS.tsv: killers are row ids (G[A-Z]nn) and T-ids (T-nn), comma-separated. After ERRATA.tsv is applied (design 45 section 11.2: the id check
// comes after the errata), its ids minus the retired ones must be exactly the runner's: N01-N37, N39-N62.
const CORPUS_DIR = join(repoRoot, "fixtures/oracles-igr-igdm");
const fail = (m) => { console.error(m); process.exit(2); };
const ROW = /^G[A-Z]\d\d$/, TID = /^T-\d\d$/;
const tsv = readFileSync(join(CORPUS_DIR, "MUTANTS.tsv"), "utf8").split("\n").filter((l) => l !== "");
if (tsv.shift() !== "mutant\trule\tkillers") fail("MUTANTS.tsv: unexpected header");
const LISTED = new Map(tsv.map((l) => l.split("\t")).map(([id, , killers]) => [id, (killers ?? "").split(",").map((x) => x.trim()).filter(Boolean)]));
/** ERRATA.tsv (oracle author, append-only), when one exists: id, file, subject, correction ("killers: remove|add X,Y" or "retired"), reason. */
const ERRATA_FILE = join(CORPUS_DIR, "ERRATA.tsv");
const ERRATA_APPLIED = [];
const RETIRED = new Set();
if (existsSync(ERRATA_FILE)) {
  const lines = readFileSync(ERRATA_FILE, "utf8").split("\n").filter((l) => l !== "");
  if (lines.shift() !== "id\tfile\tsubject\tcorrection\treason") fail("ERRATA.tsv: unexpected header");
  for (const l of lines) {
    const c = l.split("\t");
    if (c.length !== 5 || c.some((x) => x === "")) fail(`ERRATA.tsv: malformed row ${l.slice(0, 40)}`);
    const [eid, file, subject, correction] = c;
    if (file !== "MUTANTS.tsv") { ERRATA_APPLIED.push(`${eid}: concerns ${file}, not used by this runner`); continue; }
    if (correction === "retired") { // design 45 OD-58 (a): MUTANTS.tsv still lists the subject; it leaves the strict-killer list and is not run
      if (!LISTED.has(subject)) fail(`ERRATA.tsv ${eid}: cannot retire ${subject}`);
      LISTED.delete(subject); RETIRED.add(subject);
      ERRATA_APPLIED.push(`${eid}: ${subject} retired`);
      continue;
    }
    const m = /^killers: (remove|add) ((?:G[A-Z]\d\d|T-\d\d)(?:,(?:G[A-Z]\d\d|T-\d\d))*)$/.exec(correction);
    if (!LISTED.has(subject) || !m) fail(`ERRATA.tsv ${eid}: cannot apply "${correction}" to ${subject}`);
    const ids = m[2].split(","), now = LISTED.get(subject);
    for (const x of ids) if ((m[1] === "remove") !== now.includes(x)) fail(`ERRATA.tsv ${eid}: ${x} is ${m[1] === "remove" ? "not" : "already"} a listed killer of ${subject}`);
    LISTED.set(subject, m[1] === "remove" ? now.filter((x) => !ids.includes(x)) : [...now, ...ids]);
    ERRATA_APPLIED.push(`${eid}: ${subject} ${correction}`);
  }
}
if (JSON.stringify([...LISTED.keys()]) !== JSON.stringify(MUTANTS.map((m) => m[0]))) fail("MUTANTS.tsv ids, minus those ERRATA.tsv retires, differ from the runner's N01-N37, N39-N62");
for (const [id, tokens] of LISTED) {
  if (tokens.length === 0) fail(`${id}: no listed killer`);
  for (const k of tokens) if (!ROW.test(k) && !TID.test(k)) fail(`${id}: killer "${k}" is neither a row id nor a T-id`);
}
for (const id of only) if (!LISTED.has(id)) fail(RETIRED.has(id) ? `mutant ${id} is retired by ERRATA.tsv` : `unknown mutant ${id}`);

const links = [];
const link = (target, path) => { mkdirSync(resolve(path, ".."), { recursive: true }); symlinkSync(target, path, "junction"); links.push(path); };
const pkgDir = join(work, "packages", "renderer-core");
function setup() {
  rmSync(work, { recursive: true, force: true }); // only after workDirProblem(work) === null
  mkdirSync(work, { recursive: true });
  writeFileSync(join(work, WORK_MARKER), "created by packages/renderer-core/scripts/mutants.mjs\n");
  mkdirSync(pkgDir, { recursive: true });
  for (const d of ["src", "test", "scripts"]) cpSync(join(repoPkg, d), join(pkgDir, d), { recursive: true });
  for (const f of ["package.json", "tsconfig.json", "tsconfig.build.json", "vitest.config.ts", "vitest.slow.config.ts"]) cpSync(join(repoPkg, f), join(pkgDir, f));
  mkdirSync(join(pkgDir, "node_modules"));
  for (const e of readdirSync(join(repoPkg, "node_modules"))) {
    const src = join(repoPkg, "node_modules", e);
    if (e.startsWith(".") && e !== ".bin") continue;
    if (statSync(src).isDirectory()) link(src, join(pkgDir, "node_modules", e));
  }
  for (const p of ["scene-core", "layout-core", "layout-igdm", "igdm-core"]) link(join(repoRoot, "packages", p), join(work, "packages", p));
  link(join(repoRoot, "fixtures"), join(work, "fixtures"));
}
function teardown() {
  for (const l of links.reverse()) { try { unlinkSync(l); } catch { /* already gone */ } }
  rmSync(work, { recursive: true, force: true });
}
const node = (cwd, args, timeout = 900_000) => spawnSync(process.execPath, args, { cwd, encoding: "utf8", maxBuffer: 256 * 1024 * 1024, timeout });
function tsc() {
  rmSync(join(pkgDir, "dist"), { recursive: true, force: true });
  const b = node(pkgDir, [join(pkgDir, "node_modules", "typescript", "bin", "tsc"), "-p", join(pkgDir, "tsconfig.build.json")]);
  return b.status === 0 ? null : (b.stdout + b.stderr).split("\n").filter((l) => l.trim() !== "").slice(0, 2).join(" | ");
}
/** One vitest run with the JSON reporter: { failed: [{ file, ancestors, title }], titles, total } or { error }. */
function vitest(args) {
  const json = join(work, "vitest.json");
  rmSync(json, { force: true });
  node(pkgDir, [join(pkgDir, "node_modules", "vitest", "vitest.mjs"), "run", ...args, "--reporter=json", `--outputFile=${json}`]);
  if (!existsSync(json)) return { error: "vitest did not report" };
  const v = JSON.parse(readFileSync(json, "utf8"));
  const failed = v.testResults.flatMap((f) => {
    const file = "test/" + f.name.replace(/\\/g, "/").split("/test/").pop();
    if (f.assertionResults.length === 0 && f.status !== "passed") return [{ file, ancestors: [], title: "(file failed to load)" }];
    return f.assertionResults.filter((a) => a.status === "failed").map((a) => ({ file, ancestors: a.ancestorTitles ?? [], title: a.title }));
  });
  const titles = v.testResults.flatMap((f) => f.assertionResults.map((a) => a.title));
  return { failed, titles, total: v.numTotalTests };
}
function stages() {
  const c = vitest([CORPUS_TEST]);
  if (c.error) return { error: `corpus stage: ${c.error}` };
  const rowOf = (t) => /^(G[A-Z]\d\d) /.exec(t.title)?.[1];
  const rows = c.failed.map(rowOf).filter(Boolean);
  const corpusProblems = c.failed.filter((t) => !rowOf(t)).map((t) => t.title);
  const corpusRowTests = c.titles.filter((t) => rowOf({ title: t })).length;
  const s = vitest(["--exclude", CORPUS_TEST]);
  if (s.error) return { error: `suite stage: ${s.error}` };
  const tids = [...new Set(s.failed.map((t) => tIdOf(t.ancestors)).filter(Boolean))].sort();
  const unattributed = s.failed.filter((t) => !tIdOf(t.ancestors)).map((t) => `${t.file}: ${t.ancestors[0] ?? ""} > ${t.title}`);
  return { rows, corpusProblems, corpusRowTests, tests: s.total, failed: s.failed, tids, unattributed };
}

{ const p = workDirProblem(work, repoRoot); if (p) fail(`refusing --work: ${p}`); }
if (!existsSync(join(repoPkg, "node_modules"))) fail("run npm ci first");
for (const p of ["scene-core", "layout-core", "igdm-core", "layout-igdm"]) if (!existsSync(join(repoRoot, "packages", p, "dist", "index.js"))) fail(`build ${p} first`);
for (const e of ERRATA_APPLIED) console.log(`erratum ${e}`);
setup();
const results = [];
let baselineOk = false;
try {
  const err = tsc();
  const base = err ? { error: `build failed: ${err}` } : stages();
  baselineOk = !base.error && base.rows.length === 0 && base.corpusProblems.length === 0 && base.failed.length === 0 && base.corpusRowTests === CORPUS_ROWS;
  if (!baselineOk) console.error(`BASELINE NOT GREEN (${base.error ?? `${base.rows.length} rows, ${base.corpusProblems.length} corpus problems, ${base.failed.length} tests failed, ${base.corpusRowTests} row tests`}): refusing to run mutants`);
  else {
    console.log(`baseline green: ${base.corpusRowTests} corpus rows, ${base.tests} other tests`);
    for (const [id, file, transform] of MUTANTS) {
      if (only.length > 0 && !only.includes(id)) continue;
      const path = join(work, "packages", file);
      const original = readFileSync(path, "utf8");
      const mutated = transform(original);
      if (mutated === null || mutated === original) { results.push({ id, verdict: "inconclusive (pattern did not apply)" }); continue; }
      try {
        writeFileSync(path, mutated);
        const e2 = tsc();
        if (e2) { results.push({ id, verdict: "inconclusive (build failed)", detail: e2 }); continue; }
        const s = stages();
        if (s.error) { results.push({ id, verdict: `inconclusive (${s.error})` }); continue; }
        const killedBy = [s.rows.length > 0 ? "corpus" : "", s.failed.length > 0 ? "tests" : ""].filter(Boolean);
        const listed = LISTED.get(id);
        const missed = listed.filter((k) => (ROW.test(k) ? !s.rows.includes(k) : !s.tids.includes(k)));
        const verdict = killedBy.length === 0 ? "SURVIVED" : missed.length === 0 ? `killed (${killedBy.join("+")})` : "killer-mismatch";
        results.push({ id, file, verdict, listed: listed.join(","), missed, rows: s.rows, tids: s.tids, unattributed: s.unattributed });
      } finally {
        writeFileSync(path, original);
      }
    }
  }
} finally { if (keep) console.log(`kept ${work}`); else teardown(); }

for (const x of results) {
  console.log([x.id, x.verdict, x.file ?? "", `listed: ${x.listed ?? "-"}`,
    x.rows ? `rows (${x.rows.length}): ${x.rows.slice(0, 12).join(",")}${x.rows.length > 12 ? ",..." : ""}` : x.detail ?? "",
    x.tids ? `T-ids: ${x.tids.join(",") || "-"}` : "",
    x.unattributed && x.unattributed.length > 0 ? `unattributed (${x.unattributed.length}): ${x.unattributed.slice(0, 2).join(" | ")}` : "",
    x.missed && x.missed.length > 0 ? `LISTED KILLERS NOT OBSERVED: ${x.missed.join(", ")}` : ""].filter(Boolean).join("\t"));
}
const killed = results.filter((x) => x.verdict.startsWith("killed")).length;
const survived = results.filter((x) => x.verdict === "SURVIVED").length;
const mismatch = results.filter((x) => x.verdict === "killer-mismatch").length;
const inconclusive = results.length - killed - survived - mismatch;
console.log(`${NL}${killed}/${results.length} mutants killed with all their listed killers; ${survived} survived; ${inconclusive} inconclusive; ${mismatch} killer-mismatch`);
const complete = only.length > 0 || results.length === MUTANTS.length;
process.exit(baselineOk && complete && killed === results.length ? 0 : 1);
