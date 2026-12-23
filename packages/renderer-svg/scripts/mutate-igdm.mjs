// scripts/mutate-igdm.mjs — the STRICT mutation harness of design 43 rev 2 section 18.2: mutants J01-J62 of section 18.1
// (fixtures/oracles-svg-igdm/MUTANTS.tsv), modelled on packages/renderer-core/scripts/mutants.mjs. Each mutant is a list of exact-text patches of
// the renderer-svg src/ file that holds the code it changes (scripts/mutants-igdm-table.mjs; every patch must occur exactly `count` times). It is
// applied to a SANDBOX laid out as the repository, never inside it (scripts/workdir.mjs): packages/renderer-svg copied (src, test, scripts, demo
// without out/ and dist/, package.json, README.md, tsconfig*.json, vitest*.config.ts), its node_modules entries linked (junctions on Windows, symlinks elsewhere) to the installed
// ones, and links to packages/renderer-core and fixtures/. The repository is never written. After each mutant the copy is type-checked
// (tsc --noEmit -p tsconfig.json) and run through two stages:
//   (1) the corpus runners test/oracles-svg-igdm.test.ts and test/oracle.test.ts: the row ids whose test fails (each row test is titled by its id);
//       a row of oracles-svg is attributed as `oracles-svg:<id>` (design 43 section 18.2);
//   (2) the default vitest suite without the two runners and without the two harness self-checks (test/mutants-igdm-table.test.ts and
//       test/mutants-table.test.ts check that the patches apply to the UNMUTATED source, so they fail for every mutant and are no evidence; audit
//       F-07); the slow suite is not run (no listed killer lives there): the T-id of every failing test (the prefix of its top-level describe
//       title); a failing test without a T-id prefix is an unattributed kill.
// Verdicts: killed (every listed killer observed); killer-mismatch (killed, but a listed killer was not observed: fails the run); SURVIVED;
// inconclusive (a patch did not apply exactly, the type check failed, or a stage crashed; never counted as killed). The unmutated copy must type-check
// and pass both stages first (baseline). Strict killers: MUTANTS.tsv's (row ids, oracles-svg:<id> and T-ids); the ids must be exactly J01-J62.
// Exit 0 only when every mutant is killed with all its listed killers.
//   node scripts/mutate-igdm.mjs [--work <dir>] [--jobs N] [--keep] [ID ...]
import { spawn } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, symlinkSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { MUTANTS } from "./mutants-igdm-table.mjs";
import { tIdOf, WORK_MARKER, workDirProblem } from "./workdir.mjs";

const upper = (p) => p.replace(/^[a-z]:/, (d) => d.toUpperCase()); // Vite needs one spelling of the drive letter (scripts/vitest.mjs)
const repoPkg = upper(fileURLToPath(new URL("..", import.meta.url))).replace(/[\\/]$/, "");
const repoRoot = resolve(repoPkg, "../..");
const argv = process.argv.slice(2);
const take = (name) => { const i = argv.indexOf(name); return i >= 0 ? argv.splice(i, 2)[1] : undefined; };
const work = upper(resolve(take("--work") ?? join(tmpdir(), `renderer-svg-igdm-mutants-${process.pid}`)));
const jobs = Math.max(1, Number(take("--jobs") ?? "1"));
const keep = argv.includes("--keep");
const only = argv.filter((a) => a !== "--keep");
const IGDM_TEST = "test/oracles-svg-igdm.test.ts", SVG_TEST = "test/oracle.test.ts";
const SELF_CHECKS = ["test/mutants-igdm-table.test.ts", "test/mutants-table.test.ts"];
const IGDM_ROW_TESTS = 87; // 88 rows, SU09 in the slow suite
const fail = (m) => { console.error(m); process.exit(2); };

// ---- MUTANTS.tsv: the ids must be exactly J01-J62, in order; killers are row ids, oracles-svg:<id> or T-ids ---------------------------------
const CORPUS_DIR = join(repoRoot, "fixtures", "oracles-svg-igdm");
const ROW = /^S[A-Z]\d\d$/, XROW = /^oracles-svg:[A-Z]\d\d$/, TID = /^T-\d\d$/;
const tsv = readFileSync(join(CORPUS_DIR, "MUTANTS.tsv"), "utf8").split("\n").filter((l) => l !== "");
if (tsv.shift() !== "mutant\trule\tkillers") fail("MUTANTS.tsv: unexpected header");
const LISTED = new Map(tsv.map((l) => l.split("\t")).map(([id, , killers]) => [id, (killers ?? "").split(",").map((x) => x.trim()).filter(Boolean)]));
const EXPECTED_IDS = Array.from({ length: 62 }, (_, i) => `J${String(i + 1).padStart(2, "0")}`);
if (JSON.stringify([...LISTED.keys()]) !== JSON.stringify(EXPECTED_IDS)) fail("MUTANTS.tsv ids are not exactly J01-J62");
if (JSON.stringify(MUTANTS.map((m) => m.id)) !== JSON.stringify(EXPECTED_IDS)) fail("scripts/mutants-igdm-table.mjs ids are not exactly J01-J62");
if (existsSync(join(CORPUS_DIR, "ERRATA.tsv"))) fail("fixtures/oracles-svg-igdm/ERRATA.tsv exists: this runner does not apply errata yet (teach it, do not ignore them)");
for (const [id, tokens] of LISTED) {
  if (tokens.length === 0) fail(`${id}: no listed killer`);
  for (const k of tokens) if (!ROW.test(k) && !XROW.test(k) && !TID.test(k)) fail(`${id}: killer "${k}" is neither a row id, an oracles-svg:<id> nor a T-id`);
}
for (const id of only) if (!LISTED.has(id)) fail(`unknown mutant ${id}`);

// ---- the sandbox -----------------------------------------------------------------------------------------------------------------------------
const links = [];
const link = (target, path) => { mkdirSync(resolve(path, ".."), { recursive: true }); symlinkSync(target, path, "junction"); links.push(path); };
function setupSandbox(dir) {
  const pkgDir = join(dir, "packages", "renderer-svg");
  mkdirSync(pkgDir, { recursive: true });
  for (const d of ["src", "test", "scripts"]) cpSync(join(repoPkg, d), join(pkgDir, d), { recursive: true });
  cpSync(join(repoPkg, "demo"), join(pkgDir, "demo"), { recursive: true, filter: (from) => !/[\\/]demo[\\/](out|dist)([\\/]|$)/.test(from) }); // read by the file greps of test/surface.test.ts
  for (const f of readdirSync(repoPkg)) if (f === "package.json" || f === "README.md" || /^tsconfig.*\.json$/.test(f) || /^vitest.*\.config\.ts$/.test(f)) cpSync(join(repoPkg, f), join(pkgDir, f));
  mkdirSync(join(pkgDir, "node_modules"));
  for (const e of readdirSync(join(repoPkg, "node_modules"))) {
    const src = join(repoPkg, "node_modules", e);
    if (e.startsWith(".") && e !== ".bin") continue;
    if (statSync(src).isDirectory()) link(src, join(pkgDir, "node_modules", e));
  }
  link(join(repoRoot, "packages", "renderer-core"), join(dir, "packages", "renderer-core"));
  link(join(repoRoot, "fixtures"), join(dir, "fixtures"));
  return pkgDir;
}
function teardown() {
  for (const l of links.reverse()) { try { unlinkSync(l); } catch { /* already gone */ } } // links first: never recurse into the repository
  rmSync(work, { recursive: true, force: true });
}

// ---- one run ------------------------------------------------------------------------------------------------------------------------------
function nodeAsync(cwd, args, timeout = 1_200_000) {
  return new Promise((res) => {
    const child = spawn(process.execPath, args, { cwd, stdio: ["ignore", "pipe", "pipe"] });
    let out = "";
    child.stdout.on("data", (d) => { out += d; });
    child.stderr.on("data", (d) => { out += d; });
    const timer = setTimeout(() => child.kill("SIGKILL"), timeout);
    child.on("close", (status) => { clearTimeout(timer); res({ status, out }); });
  });
}
async function typecheck(pkgDir) {
  const b = await nodeAsync(pkgDir, [join(pkgDir, "node_modules", "typescript", "bin", "tsc"), "--noEmit", "-p", join(pkgDir, "tsconfig.json")]);
  return b.status === 0 ? null : b.out.split("\n").filter((l) => l.trim() !== "").slice(0, 2).join(" | ");
}
/** One vitest run with the JSON reporter: { failed: [{ file, ancestors, title }], titles: [{ file, title }], total } or { error }. */
async function vitest(pkgDir, tag, args) {
  const json = join(pkgDir, `..`, `..`, `vitest-${tag}.json`);
  rmSync(json, { force: true });
  await nodeAsync(pkgDir, [join(pkgDir, "node_modules", "vitest", "vitest.mjs"), "run", ...args, "--reporter=json", `--outputFile=${json}`]);
  if (!existsSync(json)) return { error: "vitest did not report" };
  const v = JSON.parse(readFileSync(json, "utf8"));
  const fileOf = (f) => "test/" + f.name.replace(/\\/g, "/").split("/test/").pop();
  const failed = v.testResults.flatMap((f) => {
    if (f.assertionResults.length === 0 && f.status !== "passed") return [{ file: fileOf(f), ancestors: [], title: "(file failed to load)" }];
    return f.assertionResults.filter((a) => a.status === "failed").map((a) => ({ file: fileOf(f), ancestors: a.ancestorTitles ?? [], title: a.title }));
  });
  const titles = v.testResults.flatMap((f) => f.assertionResults.map((a) => ({ file: fileOf(f), title: a.title })));
  return { failed, titles, total: v.numTotalTests };
}
const igdmRowOf = (t) => (t.file === IGDM_TEST ? /^(S[A-Z]\d\d)\b/.exec(t.title)?.[1] : undefined);
const svgRowOf = (t) => (t.file === SVG_TEST ? /^([A-Z]\d\d)\b/.exec(t.title)?.[1] : undefined);
async function stages(pkgDir) {
  const c = await vitest(pkgDir, "corpus", [IGDM_TEST, SVG_TEST]);
  if (c.error) return { error: `corpus stage: ${c.error}` };
  const rows = [];
  for (const t of c.failed) { const a = igdmRowOf(t), b = svgRowOf(t); if (a) rows.push(a); else if (b) rows.push(`oracles-svg:${b}`); }
  const corpusProblems = c.failed.filter((t) => !igdmRowOf(t) && !svgRowOf(t)).map((t) => `${t.file}: ${t.title}`);
  const igdmRowTests = c.titles.filter((t) => igdmRowOf(t)).length;
  const s = await vitest(pkgDir, "suite", ["--exclude", IGDM_TEST, "--exclude", SVG_TEST, ...SELF_CHECKS.flatMap((f) => ["--exclude", f])]);
  if (s.error) return { error: `suite stage: ${s.error}` };
  const tids = [...new Set(s.failed.map((t) => tIdOf(t.ancestors)).filter(Boolean))].sort();
  const unattributed = s.failed.filter((t) => !tIdOf(t.ancestors)).map((t) => `${t.file}: ${t.ancestors[0] ?? ""} > ${t.title}`);
  return { rows: [...new Set(rows)], corpusProblems, igdmRowTests, tests: s.total, failed: s.failed, tids, unattributed };
}

/** Applies a mutant's patches to the sandbox src/ (null when a patch does not occur exactly `count` times). */
function applyPatches(pkgDir, m) {
  const originals = new Map();
  for (const p of m.patches) {
    const file = join(pkgDir, "src", p.file);
    if (!originals.has(file)) originals.set(file, readFileSync(file, "utf8"));
    const text = readFileSync(file, "utf8");
    const n = text.split(p.find).length - 1;
    if (n !== p.count || p.find === p.replace) { for (const [f, t] of originals) writeFileSync(f, t); return null; }
    writeFileSync(file, text.split(p.find).join(p.replace));
  }
  return () => { for (const [f, t] of originals) writeFileSync(f, t); };
}

async function runMutant(pkgDir, m) {
  const restore = applyPatches(pkgDir, m);
  if (restore === null) return { id: m.id, verdict: "inconclusive (a patch did not apply exactly)" };
  try {
    const e = await typecheck(pkgDir);
    if (e) return { id: m.id, verdict: "inconclusive (type check failed)", detail: e };
    const s = await stages(pkgDir);
    if (s.error) return { id: m.id, verdict: `inconclusive (${s.error})` };
    const killedBy = [s.rows.length > 0 ? "corpus" : "", s.failed.length > 0 ? "tests" : ""].filter(Boolean);
    const listed = LISTED.get(m.id);
    const missed = listed.filter((k) => (TID.test(k) ? !s.tids.includes(k) : !s.rows.includes(k)));
    // SURVIVED: nothing failed at all; killer-mismatch: something failed but a listed killer was not observed (both fail the run)
    const verdict = killedBy.length === 0 && s.corpusProblems.length === 0 ? "SURVIVED" : missed.length === 0 && killedBy.length > 0 ? `killed (${killedBy.join("+")})` : "killer-mismatch";
    return { id: m.id, verdict, listed: listed.join(","), missed, rows: s.rows, tids: s.tids, unattributed: s.unattributed, corpusProblems: s.corpusProblems };
  } finally { restore(); }
}

{ const p = workDirProblem(work, repoRoot); if (p) fail(`refusing --work: ${p}`); }
if (!existsSync(join(repoPkg, "node_modules"))) fail("run npm ci first");
if (!existsSync(join(repoRoot, "packages", "renderer-core", "dist", "headless-enriched.js"))) fail("build renderer-core first");
rmSync(work, { recursive: true, force: true }); // only after workDirProblem(work) === null
mkdirSync(work, { recursive: true });
writeFileSync(join(work, WORK_MARKER), "created by packages/renderer-svg/scripts/mutate-igdm.mjs\n");
const results = [];
let baselineOk = false;
const t0 = Date.now();
try {
  const sandboxes = Array.from({ length: jobs }, (_, k) => setupSandbox(join(work, `s${k + 1}`)));
  const e = await typecheck(sandboxes[0]);
  const base = e ? { error: `type check failed: ${e}` } : await stages(sandboxes[0]);
  baselineOk = !base.error && base.rows.length === 0 && base.corpusProblems.length === 0 && base.failed.length === 0 && base.igdmRowTests === IGDM_ROW_TESTS;
  if (!baselineOk) console.error(`BASELINE NOT GREEN (${base.error ?? `${base.rows.length} rows, ${base.corpusProblems.length} corpus problems, ${base.failed.length} tests failed, ${base.igdmRowTests} igdm row tests`}): refusing to run mutants`);
  else {
    console.log(`baseline green: ${base.igdmRowTests} oracles-svg-igdm row tests and the oracles-svg runner, ${base.tests} other tests (${Math.round((Date.now() - t0) / 1000)} s)`);
    const todo = MUTANTS.filter((m) => only.length === 0 || only.includes(m.id));
    let next = 0;
    await Promise.all(sandboxes.map(async (pkgDir) => {
      while (next < todo.length) {
        const m = todo[next++];
        const r = await runMutant(pkgDir, m);
        results.push(r);
        console.log(`${r.id} ${r.verdict}${r.missed && r.missed.length > 0 ? ` LISTED KILLERS NOT OBSERVED: ${r.missed.join(",")}` : ""}`);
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
    x.missed && x.missed.length > 0 ? `LISTED KILLERS NOT OBSERVED: ${x.missed.join(", ")}` : ""].filter(Boolean).join("\t"));
}
const killed = results.filter((x) => x.verdict.startsWith("killed")).length;
const survived = results.filter((x) => x.verdict === "SURVIVED").length;
const mismatch = results.filter((x) => x.verdict === "killer-mismatch").length;
const inconclusive = results.length - killed - survived - mismatch;
console.log(`\n${killed}/${results.length} J mutants killed with all their listed killers; ${survived} survived; ${inconclusive} inconclusive; ${mismatch} killer-mismatch (${Math.round((Date.now() - t0) / 1000)} s)`);
const complete = only.length > 0 || results.length === MUTANTS.length;
process.exit(baselineOk && complete && killed === results.length ? 0 : 1);
