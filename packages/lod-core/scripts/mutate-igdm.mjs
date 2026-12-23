// scripts/mutate-igdm.mjs — the STRICT mutation harness of design 44 rev 4 section 17.2: mutants L01-L53 of section 17.1
// (fixtures/oracles-lod-igdm/MUTANTS.tsv), modelled on packages/renderer-svg/scripts/mutate-igdm.mjs. Each mutant is a list of exact-text patches
// of a lod-core src/ file (the table below; every patch must occur exactly `count` times, else the mutant is inconclusive, never "killed"). It is
// applied to a SANDBOX laid out as the repository, never inside it: packages/lod-core copied (src, test, scripts, package.json, tsconfig*.json,
// vitest.config.ts), its node_modules linked (a junction on Windows, a symlink elsewhere), and links to packages/scene-core, layout-core,
// layout-igdm, igdm-core, fixtures/ and docs/ (as scripts/mutation.mjs links its siblings). The repository is never written.
// After each mutant the copy is built (tsc -p tsconfig.build.json: a build error is inconclusive) and run through three stages:
//   (1) vitest (JSON reporter): the T-id of every failing test (the prefix of its top-level describe title, design 44 section 15);
//   (2) scripts/corpus-check.mjs --allow-skipped (fixtures/oracles-lod): its mismatching rows, attributed as `oracles-lod:<id>`;
//   (3) scripts/corpus-igdm.mjs (fixtures/oracles-lod-igdm): its MISMATCH rows by id.
// Verdicts: killed (every listed killer observed); killer-mismatch (something failed, but a listed killer was not observed: fails the run);
// SURVIVED; inconclusive (a patch did not apply exactly, the build failed, a stage crashed or timed out; never counted as killed). The unmutated
// copy must build and pass all three stages first (baseline). The ids must be exactly L01-L53, the same as MUTANTS.tsv's, with the same killers.
// Exit 0 only when every mutant is killed with all its listed killers.
//   node scripts/mutate-igdm.mjs [--work <dir>] [--jobs N] [--keep] [--check] [ID ...]      (--check: only verify that every patch applies)
import { spawn } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, symlinkSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, parse, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const NL = String.fromCharCode(10), CR = String.fromCharCode(13), TAB = String.fromCharCode(9);
const upper = (p) => p.replace(/^[a-z]:/, (d) => d.toUpperCase()); // Vite needs one spelling of the drive letter
const repoPkg = upper(fileURLToPath(new URL("..", import.meta.url))).replace(/[\\/]$/, "");
const repoRoot = resolve(repoPkg, "../..");
const argv = process.argv.slice(2);
const take = (name) => { const i = argv.indexOf(name); return i >= 0 ? argv.splice(i, 2)[1] : undefined; };
const work = upper(resolve(take("--work") ?? join(tmpdir(), `lod-core-igdm-mutants-${process.pid}`)));
const jobs = Math.max(1, Number(take("--jobs") ?? "2"));
const keep = argv.includes("--keep"), checkOnly = argv.includes("--check");
const only = argv.filter((a) => !a.startsWith("--"));
const fail = (m) => { console.error(m); process.exit(2); };
const WORK_MARKER = ".lod-core-igdm-mutants-workdir";

// ---------------------------------------------------------------- the L table (design 44 section 17.1), exact-text patches of src/ files
const P = (file, find, replace, count = 1) => ({ file, find, replace, count });
const IMPORT_LAYOUT_IGDM = 'import { bindEnrichedLayout } from "isongraph-visualize-layout-igdm";';
const IMPORT_IGDM_SCENE = 'import { verifyEnrichedScene } from "isongraph-visualize-igdm-core/scene";';
const IMPORT_GROUPS_SCENE = 'import { groupsOf, verifyEnrichedScene } from "isongraph-visualize-igdm-core/scene";';
const FOLLOWED = 'childIntent !== "hull" && (rootIntent === "hierarchy" || childIntent === "collapse" || childIntent === "aggregate");';
const DECLARED = '(g.collapsed === true || g.visibility === "collapsed")';
const CAT_VERIFY = "  const v = await verifyEnrichedScene(input);";
const LEVEL_CHECK = '  if (!isLevel(level)) throw new LODError("INVALID_POLICY", "INVALID_LEVEL", "level", "integer 0 .. 1024 expected");' + NL;
const FILTER_VERIFY = "  const { scene, sceneSha256 } = await verifyEnrichedScene(input);" + NL + "  limits(scene, budget);" + NL + "  const es = scene as unknown as EnrichedScene;" + NL + "  const nodes = ";
const NODES_FILTER = "const nodes = es.nodes.filter((x) => below(x.lod_min, level)).map((x) => wire(x.ref));";
const HIDDEN_HEAD = "  const budget = resolveBudget(options);" + NL + '  if (input.length > MAX_INPUT_BYTES) throw new LODError("RESOURCE_LIMIT", "INPUT_BYTES");' + NL
  + "  const { scene, sceneSha256 } = await verifyEnrichedScene(input);" + NL + "  limits(scene, budget);" + NL + "  const es = scene as unknown as EnrichedScene;" + NL + "  const gs = groupsOf(es);";
const MARK = "    for (const m of gs[g]!.members) hiddenNode[index.get(keyOfRef(m))!] = 1;";
const NODES_OUT = "if (hiddenNode[i] === 1) nodes.push(wire(es.nodes[i]!.ref));";
const JUDGE = "  const judged = judgeArgs(tree);" + NL;
const BIND = "  const bound = await bindEnrichedLayout(s, l);" + NL;
const CATALOG = "  const catalog = assembleCatalog(bound.sceneSha256, t.refs, [declaredLists]);" + NL + "  const groups = catalog.groups;";
const FRESH = "new Int32Array(tb.n).fill(-1), 0, new IgdmMeter()";

const MUTANTS = [
  { id: "L01", patches: [P("enriched.ts", IMPORT_LAYOUT_IGDM, IMPORT_LAYOUT_IGDM + NL + 'import { bindLayout } from "isongraph-visualize-layout-core";'), P("enriched.ts", "deriveWith(bindEnrichedLayout,", "deriveWith(bindLayout,")] },
  { id: "L02", patches: [P("derive.ts", 'import { bindLayout } from "isongraph-visualize-layout-core";', 'import { bindLayout } from "isongraph-visualize-layout-core";' + NL + IMPORT_LAYOUT_IGDM), P("derive.ts", "return deriveWith(bindLayout,", "return deriveWith(bindEnrichedLayout,")] },
  { id: "L03", patches: [P("enriched.ts", IMPORT_IGDM_SCENE, IMPORT_IGDM_SCENE + NL + 'import { verifyScene } from "isongraph-visualize-scene-core";'), P("enriched.ts", "suggestWith(verifyEnrichedScene,", "suggestWith(verifyScene,")] },
  { id: "L04", patches: [P("rules.ts", 'import { verifyScene } from "isongraph-visualize-scene-core";', 'import { verifyScene } from "isongraph-visualize-scene-core";' + NL + IMPORT_IGDM_SCENE), P("rules.ts", "return suggestWith(verifyScene,", "return suggestWith(verifyEnrichedScene,")] },
  { id: "L05", patches: [P("enriched.ts", IMPORT_IGDM_SCENE, IMPORT_IGDM_SCENE + NL + 'import { verifyScene } from "isongraph-visualize-scene-core";'), P("enriched.ts", "resolveAggregateEdgeWith(verifyEnrichedScene,", "resolveAggregateEdgeWith(verifyScene,"), P("enriched.ts", "checkViewConservationWith(verifyEnrichedScene,", "checkViewConservationWith(verifyScene,")] },
  { id: "L06", patches: [P("mapping.ts", 'import { verifyScene } from "isongraph-visualize-scene-core";', 'import { verifyScene } from "isongraph-visualize-scene-core";' + NL + IMPORT_IGDM_SCENE), P("mapping.ts", "return resolveAggregateEdgeWith(verifyScene,", "return resolveAggregateEdgeWith(verifyEnrichedScene,"), P("mapping.ts", "return checkViewConservationWith(verifyScene,", "return checkViewConservationWith(verifyEnrichedScene,")] },
  { id: "L07", patches: [P("igdm.ts", "    for (let i = ch.length - 1; i >= 0; i--) { const c = ch[i]!; if (followed(t.intent[g]!, t.intent[c]!)) stack.push(c); }" + NL, "")] },
  { id: "L08", patches: [P("igdm.ts", FOLLOWED, "childIntent === rootIntent;")] },
  { id: "L09", patches: [P("igdm.ts", '    if (t.intent[g] === "hull") { groups.push({ ...base, eligible: false, reason: "HULL", seeded: false }); continue; }' + NL, ""), P("igdm.ts", 'for (const g of T) if (t.intent[g] !== "hull") out.set(', "for (const g of T) out.set(")] },
  { id: "L10", patches: [P("igdm.ts", "if (L.length < 2) {", "if (L.length < 1) {"), P("igdm.ts", "if (L.length >= 2) declaredLists.push(L);", "if (L.length >= 1) declaredLists.push(L);")] },
  { id: "L11", patches: [P("igdm.ts", 'if (g.intent === "aggregate") return true;', 'if (g.intent === "aggregate") return g.collapsed === true;')] },
  { id: "L12", patches: [P("igdm.ts", DECLARED, "(g.collapsed === true)")] },
  { id: "L13", patches: [P("igdm.ts", DECLARED + ";", DECLARED + ' && g.visibility !== "hidden";')] },
  { id: "L14", patches: [P("igdm.ts", CATALOG, "  const groups = declaredLists.map((L) => ({ members: L.map((i) => t.refs[i]!) }));")] },
  { id: "L15", patches: [P("igdm.ts", CATALOG, "  const kept: number[][] = [];" + NL
    + '  for (const L of declaredLists) { try { assembleCatalog(bound.sceneSha256, t.refs, [[...kept, L]]); kept.push(L); } catch (e) { if (!(e instanceof LODError) || e.reason !== "OVERLAPPING_GROUPS") throw e; } }' + NL
    + "  const catalog = assembleCatalog(bound.sceneSha256, t.refs, [kept]);" + NL + "  const groups = catalog.groups;")] },
  { id: "L16", patches: [P("igdm.ts", CATALOG, CATALOG.replace("  const groups = catalog.groups;", "  const groups = catalog.groups.map((gr) => { const c = candidates.find((x) => { const L = leaves.get(x)!; return L.length === gr.members.length && L.every((i, k) => t.refs[i]!.id === gr.members[k]!.id && t.refs[i]!.type === gr.members[k]!.type); }); const lab = c === undefined ? undefined : t.raw[c]!.display_label; return lab === undefined ? gr : { ...gr, label: lab }; });"))] },
  { id: "L17", patches: [P("igdm.ts", "aggregatePreimage(sceneSha256, e.members!)", "aggregatePreimage(await sha256Hex(v.coreSceneBytes), e.members!)")] },
  { id: "L18", patches: [P("igdm.ts", "  out.sort((a, b) => a - b);" + NL, "")] },
  { id: "L19", patches: [P("igdm.ts", "(lodMin ?? 0) > level;", "(lodMin ?? 0) >= level;")] },
  { id: "L20", patches: [P("igdm.ts", NODES_FILTER, "const tb = groupTable(scene, new IgdmMeter());" + NL
    + "  const cascade = new Set<number>();" + NL
    + '  for (let g = 0; g < tb.G; g++) if (below(tb.raw[g]!.lod_min, level)) for (const i of tb.intent[g] === "hull" ? tb.members[g]! : leafSet(tb, g, ' + FRESH + ")) cascade.add(i);" + NL
    + "  const nodes = es.nodes.filter((x, i) => below(x.lod_min, level) || cascade.has(i)).map((x) => wire(x.ref));")] },
  { id: "L21", patches: [P("igdm.ts", "const edges = es.edges.filter((x) => below(x.lod_min, level))", "const edges = es.edges.filter((x) => below(x.lod_min, level) || nodes.some((r) => keyOfRef(r) === keyOfRef(x.ref.src) || keyOfRef(r) === keyOfRef(x.ref.tgt)))")] },
  { id: "L22", patches: [P("igdm.ts", NODES_FILTER, 'const nodes = es.nodes.filter((x) => below(x.lod_min, level) || x.visibility === "hidden").map((x) => wire(x.ref));')] },
  { id: "L23", patches: [P("igdm.ts", "v >= 0 && v <= MAX_LEVEL;", "v >= -1 && v <= MAX_LEVEL + 1;")] },
  { id: "L24", patches: [P("igdm.ts", LEVEL_CHECK, ""), P("igdm.ts", FILTER_VERIFY, FILTER_VERIFY.replace("  limits(scene, budget);" + NL, "  limits(scene, budget);" + NL + LEVEL_CHECK))] },
  { id: "L25", patches: [P("igdm.ts", JUDGE, ""), P("igdm.ts", BIND, BIND + JUDGE)] },
  { id: "L26", patches: [P("igdm.ts", '    if (t.intent[g] === "hull") { groups.push(', '    if (t.intent[g] === "hull") { if (++eligibleCount > MAX_GROUPS) throw new LODError("RESOURCE_LIMIT", "GROUP_LIMIT"); groups.push(')] },
  { id: "L27", patches: [P("igdm.ts", "if (entries > MAX_MEMBER_ENTRIES)", "if (entries >= MAX_MEMBER_ENTRIES)")] },
  { id: "L28", patches: [P("igdm.ts", "const W = termOf(t, counts(t, meter), candidates);", "const W = termOf(t, counts(t, meter), candidates.filter((g) => leafSet(t, g, new Int32Array(t.n).fill(-1), 0, new IgdmMeter()).length >= 2));")] },
  { id: "L29", patches: [P("igdm.ts", '  if (W > BigInt(budget.maxWork)) throw new LODError("RESOURCE_LIMIT", "WORK_LIMIT");' + NL + "  const leaves = leafSets(t, all, meter);", "  const leaves = leafSets(t, all, meter);")] },
  { id: "L30", patches: [P("igdm.ts", IMPORT_LAYOUT_IGDM, IMPORT_LAYOUT_IGDM + NL + 'import { bindLayout } from "isongraph-visualize-layout-core";'), P("igdm.ts", "await bindEnrichedLayout(s, l);", "await bindLayout(s, l);")] },
  { id: "L31", patches: [P("igdm.ts", IMPORT_GROUPS_SCENE, IMPORT_GROUPS_SCENE + NL + 'import { verifyScene } from "isongraph-visualize-scene-core";'), P("igdm.ts", CAT_VERIFY, "  const v = await verifyScene(input);"),
    P("igdm.ts", FILTER_VERIFY, FILTER_VERIFY.replace("await verifyEnrichedScene(input)", "await verifyScene(input)"))] },
  { id: "L32", patches: [P("index.ts", 'export type * from "./types.js";', 'export type * from "./types.js";' + NL + 'export * from "./enriched.js";')] },
  { id: "L33", patches: [P("igdm.ts", '  if (serializeLODState(state).length > MAX_STATE_BYTES) throw new LODError("RESOURCE_LIMIT", "STATE_BYTES");' + NL, "")] },
  { id: "L34", patches: [P("igdm.ts", FOLLOWED, '(childIntent === "hull" && rootIntent !== "hierarchy") || (' + FOLLOWED.slice(0, -1) + ");")] },
  { id: "L35", patches: [P("igdm.ts", FOLLOWED, 'childIntent !== "hull";')] },
  { id: "L36", patches: [P("igdm.ts", '  if (!isRec(args)) throw schema("args", "object expected");' + NL, "")] },
  { id: "L37", patches: [P("igdm.ts", DECLARED, '(g.collapsed === true || (g.collapsed !== false && g.visibility === "collapsed"))')] },
  { id: "L38", patches: [P("igdm.ts", FOLLOWED, '(rootIntent === "hierarchy" || childIntent !== "hull") && (rootIntent === "hierarchy" || childIntent === "collapse" || childIntent === "aggregate");')] },
  { id: "L39", patches: [P("igdm.ts", FOLLOWED, FOLLOWED.slice(0, -1) + ' && !(rootIntent === "hierarchy" && childIntent === "aggregate");')] },
  { id: "L40", patches: [P("igdm.ts", "if (followed(t.intent[g]!, t.intent[c]!))", "if (followed(t.intent[x]!, t.intent[c]!))")] },
  { id: "L41", patches: [P("igdm.ts", MARK, '    if (gs[g]!.visibility === "hidden") for (const m of gs[g]!.members) hiddenNode[index.get(keyOfRef(m))!] = 1;')] },
  { id: "L42", patches: [P("igdm.ts", "  const index = new Map<string, number>();" + NL + "  es.nodes.forEach(", '  for (let g = 0; g < gs.length; g++) if (gs[g]!.intent === "hull" && gs[g]!.visibility !== "hidden") memo[g] = 0;' + NL + "  const index = new Map<string, number>();" + NL + "  es.nodes.forEach(")] },
  { id: "L43", patches: [P("igdm.ts", NODES_OUT, 'if (hiddenNode[i] === 1 && es.nodes[i]!.visibility !== "visible") nodes.push(wire(es.nodes[i]!.ref));')] },
  { id: "L44", patches: [P("igdm.ts", "  const nodes: WireNodeRef[] = [];" + NL + "  for (let i = 0; i < es.nodes.length; i++)", '  for (const g of gs) if (g.visibility === "visible") for (const m of g.members) hiddenNode[index.get(keyOfRef(m))!] = 0;' + NL + "  const nodes: WireNodeRef[] = [];" + NL + "  for (let i = 0; i < es.nodes.length; i++)")] },
  { id: "L45", patches: [P("igdm.ts", NODES_OUT, 'if (hiddenNode[i] === 1 || es.nodes[i]!.visibility === "hidden") nodes.push(wire(es.nodes[i]!.ref));')] },
  { id: "L46", patches: [P("igdm.ts", MARK, '    if (gs[g]!.visibility === "hidden") { const tb = groupTable(scene, new IgdmMeter()); for (const i of tb.intent[g] === "hull" ? tb.members[g]! : leafSet(tb, g, ' + FRESH + ")) hiddenNode[i] = 1; }")] },
  { id: "L47", patches: [P("igdm.ts", "    groups.push(gs[g]!.id);", '    if (gs[g]!.visibility === "hidden") groups.push(gs[g]!.id);')] },
  { id: "L48", patches: [P("igdm.ts", HIDDEN_HEAD, "  const { scene, sceneSha256 } = await verifyEnrichedScene(input);" + NL + "  const budget = resolveBudget(options);" + NL + '  if (input.length > MAX_INPUT_BYTES) throw new LODError("RESOURCE_LIMIT", "INPUT_BYTES");' + NL
    + "  limits(scene, budget);" + NL + "  const es = scene as unknown as EnrichedScene;" + NL + "  const gs = groupsOf(es);")] },
  { id: "L49", patches: [P("igdm.ts", "M.some((g) => !hiddenGroups.has(g) && !belowGroups.has(g))", "M.every((g) => !hiddenGroups.has(g) && !belowGroups.has(g))")] },
  { id: "L50", patches: [P("igdm.ts", "!hiddenGroups.has(g) && !belowGroups.has(g)", "!hiddenGroups.has(g)")] },
  { id: "L51", patches: [P("igdm.ts", "!hiddenGroups.has(g) && !belowGroups.has(g)", "!belowGroups.has(g)")] },
  { id: "L52", patches: [P("igdm.ts", "(g1 && g2 ? out.drawn", "(g2 ? out.drawn")] },
  { id: "L53", patches: [P("igdm.ts", NODES_OUT, 'if (hiddenNode[i] === 1 && es.nodes[i]!.visibility !== "hidden") nodes.push(wire(es.nodes[i]!.ref));')] },
];

// ---------------------------------------------------------------- MUTANTS.tsv: exactly L01-L53, killers are row ids, oracles-lod:<id> or T-ids
const CORPUS_DIR = join(repoRoot, "fixtures", "oracles-lod-igdm");
const ROW = /^L[A-Z]\d\d$/, XROW = /^oracles-lod:[A-Za-z0-9]+$/, TID = /^T-\d\d$/;
const tsv = readFileSync(join(CORPUS_DIR, "MUTANTS.tsv"), "utf8").split(NL).map((l) => l.replace(CR, "")).filter((l) => l !== "");
if (tsv.shift() !== ["mutant", "rule", "killers"].join(TAB)) fail("MUTANTS.tsv: unexpected header");
const LISTED = new Map(tsv.map((l) => l.split(TAB)).map(([id, , killers]) => [id, (killers ?? "").split(",").map((x) => x.trim()).filter(Boolean)]));
const EXPECTED_IDS = Array.from({ length: 53 }, (_, i) => `L${String(i + 1).padStart(2, "0")}`);
if (JSON.stringify([...LISTED.keys()]) !== JSON.stringify(EXPECTED_IDS)) fail("MUTANTS.tsv ids are not exactly L01-L53");
if (JSON.stringify(MUTANTS.map((m) => m.id)) !== JSON.stringify(EXPECTED_IDS)) fail("the harness table ids are not exactly L01-L53");
for (const [id, tokens] of LISTED) {
  if (tokens.length === 0) fail(`${id}: no listed killer`);
  for (const k of tokens) if (!ROW.test(k) && !XROW.test(k) && !TID.test(k)) fail(`${id}: killer "${k}" is neither a row id, an oracles-lod:<id> nor a T-id`);
}
for (const id of only) if (!LISTED.has(id)) fail(`unknown mutant ${id}`);

// ---------------------------------------------------------------- the sandbox (never the repository)
function workDirProblem(d, root) {
  if (parse(d).root === d) return `${d} is a filesystem root`;
  const rel = relative(resolve(root), d);
  if (rel === "" || (!rel.startsWith("..") && !parse(rel).root)) return `${d} is the repository or inside it`;
  if (!existsSync(d)) return null;
  if (!statSync(d).isDirectory()) return `${d} is not a directory`;
  const entries = readdirSync(d);
  if (entries.length === 0 || entries.includes(WORK_MARKER)) return null;
  return `${d} is not empty and was not created by this runner (no ${WORK_MARKER})`;
}
const links = [];
const link = (target, path) => { mkdirSync(resolve(path, ".."), { recursive: true }); symlinkSync(target, path, "junction"); links.push(path); };
function setupSandbox(dir) {
  const pkgDir = join(dir, "packages", "lod-core");
  mkdirSync(pkgDir, { recursive: true });
  for (const d of ["src", "test", "scripts"]) cpSync(join(repoPkg, d), join(pkgDir, d), { recursive: true });
  for (const f of readdirSync(repoPkg)) if (f === "package.json" || /^tsconfig.*\.json$/.test(f) || /^vitest.*\.config\.ts$/.test(f)) cpSync(join(repoPkg, f), join(pkgDir, f));
  link(join(repoPkg, "node_modules"), join(pkgDir, "node_modules"));
  for (const p of ["scene-core", "layout-core", "layout-igdm", "igdm-core"]) link(join(repoRoot, "packages", p), join(dir, "packages", p));
  link(join(repoRoot, "fixtures"), join(dir, "fixtures"));
  if (existsSync(join(repoRoot, "docs"))) link(join(repoRoot, "docs"), join(dir, "docs"));
  return pkgDir;
}
function teardown() {
  for (const l of links.reverse()) { try { unlinkSync(l); } catch { /* already gone */ } } // links first: never recurse into the repository
  rmSync(work, { recursive: true, force: true });
}

// ---------------------------------------------------------------- one run
function nodeAsync(cwd, args, timeout = 1_200_000) {
  return new Promise((res) => {
    const child = spawn(process.execPath, args, { cwd, stdio: ["ignore", "pipe", "pipe"] });
    let out = "";
    child.stdout.on("data", (d) => { out += d; });
    child.stderr.on("data", (d) => { out += d; });
    let timedOut = false;
    const timer = setTimeout(() => { timedOut = true; child.kill("SIGKILL"); }, timeout);
    child.on("close", (status) => { clearTimeout(timer); res({ status, out, timedOut }); });
  });
}
async function build(pkgDir) {
  const b = await nodeAsync(pkgDir, [join(pkgDir, "node_modules", "typescript", "bin", "tsc"), "-p", join(pkgDir, "tsconfig.build.json")]);
  return b.status === 0 ? null : b.out.split(NL).filter((l) => l.trim() !== "").slice(0, 2).join(" | ");
}
const tIdOf = (ancestors) => { const m = /^(T-\d\d)(?:\s|$)/.exec(ancestors[0] ?? ""); return m ? m[1] : undefined; };
async function vitest(pkgDir, tag) {
  const json = join(pkgDir, "..", "..", `vitest-${tag}.json`);
  rmSync(json, { force: true });
  const r = await nodeAsync(pkgDir, [join(pkgDir, "node_modules", "vitest", "vitest.mjs"), "run", "--reporter=json", `--outputFile=${json}`]);
  if (r.timedOut) return { error: "vitest timed out" };
  if (!existsSync(json)) return { error: "vitest did not report" };
  const v = JSON.parse(readFileSync(json, "utf8"));
  const fileOf = (f) => "test/" + f.name.replace(/\\/g, "/").split("/test/").pop();
  const failed = v.testResults.flatMap((f) => {
    if (f.assertionResults.length === 0 && f.status !== "passed") return [{ file: fileOf(f), ancestors: [], title: "(file failed to load)" }];
    return f.assertionResults.filter((a) => a.status === "failed").map((a) => ({ file: fileOf(f), ancestors: a.ancestorTitles ?? [], title: a.title }));
  });
  return { failed, total: v.numTotalTests };
}
async function runner(pkgDir, script, extra, pattern) {
  const r = await nodeAsync(pkgDir, [join(pkgDir, "scripts", script), ...extra]);
  if (r.timedOut) return { error: `${script} timed out` };
  const rows = [...r.out.matchAll(pattern)].map((m) => m[1]);
  const summary = /^rows \d+: ok \d+/m.test(r.out);
  if (!summary) return { error: `${script} crashed: ${r.out.split(NL).filter((l) => l.trim() !== "").slice(-2).join(" | ").slice(0, 300)}` };
  const problems = [...r.out.matchAll(/^PROBLEM\t(.+)$/gm)].map((m) => m[1]);
  return { rows, problems, status: r.status };
}
async function stages(pkgDir) {
  const s = await vitest(pkgDir, parse(resolve(pkgDir, "..", "..")).base);
  if (s.error) return { error: s.error };
  const old = await runner(pkgDir, "corpus-check.mjs", ["--allow-skipped"], /^(?:BYTES-MISMATCH|ERROR-MISMATCH|UNEXPECTED-ERROR|HASH-MISMATCH)\t(\S+)/gm);
  if (old.error) return { error: old.error };
  const neu = await runner(pkgDir, "corpus-igdm.mjs", [], /^MISMATCH\t(\S+)/gm);
  if (neu.error) return { error: neu.error };
  const tids = [...new Set(s.failed.map((t) => tIdOf(t.ancestors)).filter(Boolean))].sort();
  const unattributed = s.failed.filter((t) => !tIdOf(t.ancestors)).map((t) => `${t.file}: ${t.ancestors[0] ?? ""} > ${t.title}`);
  const rows = [...new Set([...old.rows.map((x) => `oracles-lod:${x}`), ...neu.rows])];
  return { rows, tids, unattributed, failed: s.failed, tests: s.total, problems: [...old.problems, ...neu.problems] };
}
/** Applies a mutant's patches to the sandbox src/ (LF-normalized, as scripts/mutation.mjs does), or returns null when one does not occur exactly `count` times. */
function applyPatches(pkgDir, m) {
  const originals = new Map();
  const restore = () => { for (const [f, t] of originals) writeFileSync(f, t); };
  for (const p of m.patches) {
    const file = join(pkgDir, "src", p.file);
    if (!originals.has(file)) originals.set(file, readFileSync(file, "utf8"));
    const text = readFileSync(file, "utf8").split(CR + NL).join(NL);
    const n = text.split(p.find).length - 1;
    if (n !== p.count || p.find === p.replace) { restore(); return null; }
    writeFileSync(file, text.split(p.find).join(p.replace));
  }
  return restore;
}
async function runMutant(pkgDir, m) {
  const restore = applyPatches(pkgDir, m);
  if (restore === null) return { id: m.id, verdict: "inconclusive (a patch did not apply exactly)" };
  try {
    if (checkOnly) return { id: m.id, verdict: "applies" };
    const e = await build(pkgDir);
    if (e) return { id: m.id, verdict: "inconclusive (build failed)", detail: e };
    const s = await stages(pkgDir);
    if (s.error) return { id: m.id, verdict: `inconclusive (${s.error})` };
    const listed = LISTED.get(m.id);
    const missed = listed.filter((k) => (TID.test(k) ? !s.tids.includes(k) : !s.rows.includes(k)));
    const anything = s.rows.length > 0 || s.failed.length > 0 || s.problems.length > 0;
    const verdict = !anything ? "SURVIVED" : missed.length === 0 ? "killed" : "killer-mismatch";
    return { id: m.id, verdict, listed: listed.join(","), missed, rows: s.rows, tids: s.tids, unattributed: s.unattributed };
  } finally { restore(); }
}

{ const p = workDirProblem(work, repoRoot); if (p) fail(`refusing --work: ${p}`); }
if (!existsSync(join(repoPkg, "node_modules"))) fail("run npm ci first");
for (const p of ["layout-igdm", "igdm-core"]) if (!existsSync(join(repoRoot, "packages", p, "dist", "index.js"))) fail(`build ${p} first`);
rmSync(work, { recursive: true, force: true }); // only after workDirProblem(work) === null
mkdirSync(work, { recursive: true });
writeFileSync(join(work, WORK_MARKER), "created by packages/lod-core/scripts/mutate-igdm.mjs" + NL);
const results = [];
let baselineOk = checkOnly;
const t0 = Date.now();
try {
  const sandboxes = Array.from({ length: checkOnly ? 1 : jobs }, (_, k) => setupSandbox(join(work, `s${k + 1}`)));
  if (!checkOnly) {
    const e = await build(sandboxes[0]);
    const base = e ? { error: `build failed: ${e}` } : await stages(sandboxes[0]);
    baselineOk = !base.error && base.rows.length === 0 && base.failed.length === 0 && base.problems.length === 0;
    if (!baselineOk) console.error(`BASELINE NOT GREEN (${base.error ?? `${base.rows.length} rows, ${base.failed.length} tests failed, ${base.problems.length} problems: ${[...base.rows, ...base.problems].slice(0, 4).join(" | ")}`}): refusing to run mutants`);
    else {
      console.log(`baseline green: ${base.tests} tests, both corpus runners (${Math.round((Date.now() - t0) / 1000)} s)`);
      for (const sb of sandboxes.slice(1)) { const b = await build(sb); if (b) { baselineOk = false; console.error(`sandbox build failed: ${b}`); } }
    }
  }
  if (baselineOk) {
    const todo = MUTANTS.filter((m) => only.length === 0 || only.includes(m.id));
    let next = 0;
    await Promise.all(sandboxes.map(async (pkgDir) => {
      while (next < todo.length) {
        const m = todo[next++];
        const r = await runMutant(pkgDir, m);
        results.push(r);
        console.log(`${r.id} ${r.verdict}${r.missed && r.missed.length > 0 ? ` LISTED KILLERS NOT OBSERVED: ${r.missed.join(",")}` : ""}${r.detail ? ` ${r.detail}` : ""}`);
      }
    }));
  }
} finally { if (keep) console.log(`kept ${work}`); else teardown(); }

results.sort((a, b) => a.id.localeCompare(b.id, "en", { numeric: true }));
console.log("");
for (const x of results) {
  console.log([x.id, x.verdict, `listed: ${x.listed ?? "-"}`,
    x.rows ? `rows (${x.rows.length}): ${x.rows.slice(0, 12).join(",")}${x.rows.length > 12 ? ",..." : ""}` : x.detail ?? "",
    x.tids ? `T-ids: ${x.tids.join(",") || "-"}` : "",
    x.unattributed && x.unattributed.length > 0 ? `unattributed (${x.unattributed.length}): ${x.unattributed.slice(0, 2).join(" | ")}` : "",
    x.missed && x.missed.length > 0 ? `LISTED KILLERS NOT OBSERVED: ${x.missed.join(", ")}` : ""].filter(Boolean).join(TAB));
}
const good = results.filter((x) => x.verdict === (checkOnly ? "applies" : "killed")).length;
const survived = results.filter((x) => x.verdict === "SURVIVED").length;
const mismatch = results.filter((x) => x.verdict === "killer-mismatch").length;
const inconclusive = results.length - good - survived - mismatch;
console.log(checkOnly ? `${NL}${good}/${results.length} L mutants apply exactly` : `${NL}${good}/${results.length} L mutants killed with all their listed killers; ${survived} survived; ${inconclusive} inconclusive; ${mismatch} killer-mismatch (${Math.round((Date.now() - t0) / 1000)} s)`);
const complete = only.length > 0 || results.length === MUTANTS.length;
process.exit(baselineOk && complete && good === results.length ? 0 : 1);
