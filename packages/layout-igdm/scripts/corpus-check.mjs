// scripts/corpus-check.mjs — runs EVERY row of the DRAFT oracle corpus fixtures/oracles-igl-igdm/ (design 40 section 6) against the BUILT dist
// (npm run build first), with layout-core and igdm-core as linked in node_modules. It only reads the corpus. Exit 0 only when SHA256SUMS and the
// sidecars verify, the pinned counts hold, every path, op and EC restatement is right and every row passes; nothing is ever skipped.
// --only with an unknown id, or with no id, exits 2 before running anything (audit 40 F-06); a partial run prints how many rows it skipped.
// Usage: node scripts/corpus-check.mjs [--corpus <dir>] [--dist <dir>] [--verbose] [--only ID,ID]
import { resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { corpusProblems, readRows, runCorpus, selectRows } from "./corpus-lib.mjs";

const argv = process.argv.slice(2);
const opt = (name, dflt) => { const i = argv.indexOf(name); return i < 0 ? dflt : argv[i + 1]; };
const dir = resolve(opt("--corpus", fileURLToPath(new URL("../../../fixtures/oracles-igl-igdm/", import.meta.url))));
const dist = resolve(opt("--dist", fileURLToPath(new URL("../dist/", import.meta.url))));
const verbose = argv.includes("--verbose");
const only = argv.includes("--only") ? (opt("--only", "") ?? "").split(",").filter((x) => x !== "") : undefined;
let skipped;
try { ({ skipped } = selectRows(readRows(dir), only)); } catch (e) { console.error(e instanceof Error ? e.message : String(e)); process.exit(2); }

const api = await import(pathToFileURL(resolve(dist, "index.js")).href);
const core = await import("isongraph-visualize-layout-core");
const igdm = await import("isongraph-visualize-igdm-core");

const whole = corpusProblems(dir);
for (const p of whole) console.log(`CORPUS ${p}`);
const { results } = await runCorpus({ api, core, igdm }, dir, { only });
const bad = results.filter((r) => !r.ok);
const byGroup = {};
for (const r of results) { const g = (byGroup[r.group] ??= { rows: 0, ok: 0 }); g.rows++; if (r.ok) g.ok++; }
for (const r of bad) console.log(`MISMATCH ${r.id} (${r.op}): ${r.problems.join("; ")}`);
if (verbose) for (const r of results.filter((x) => x.ok)) console.log(`ok ${r.id}`);
console.log(Object.entries(byGroup).map(([g, c]) => `${g} ${c.ok}/${c.rows}`).join(", "));
console.log(`rows ${results.length}: ok ${results.length - bad.length}, mismatch ${bad.length}, skipped ${skipped}${whole.length > 0 ? `; ${whole.length} corpus problem(s)` : ""}`);
if (skipped > 0) console.log(`PARTIAL RUN (--only): ${skipped} rows were not run`);
process.exit(whole.length > 0 || bad.length > 0 ? 1 : 0);
