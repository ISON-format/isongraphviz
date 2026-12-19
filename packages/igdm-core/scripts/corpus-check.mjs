// scripts/corpus-check.mjs — runs EVERY row of the independent oracle corpus fixtures/oracles-igdm/ against the BUILT dist (npm run build first).
// It only reads the corpus. Exit 0 only when SHA256SUMS verifies, the group counts are the pinned ones, every op is known and every row passes;
// nothing is ever skipped. Usage: node scripts/corpus-check.mjs [--corpus <dir>] [--dist <dir>] [--verbose] [--only ID,ID]
import { resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { GROUP_COUNTS, readRows, runCorpus, verifyCorpusSums } from "./corpus-lib.mjs";

const argv = process.argv.slice(2);
const opt = (name, dflt) => { const i = argv.indexOf(name); return i < 0 ? dflt : argv[i + 1]; };
const dir = resolve(opt("--corpus", fileURLToPath(new URL("../../../fixtures/oracles-igdm/", import.meta.url))));
const dist = resolve(opt("--dist", fileURLToPath(new URL("../dist/", import.meta.url))));
const verbose = argv.includes("--verbose");
const only = opt("--only", undefined)?.split(",");

const api = await import(pathToFileURL(resolve(dist, "index.js")).href);
const { pyRepr } = await import(pathToFileURL(resolve(dist, "ison/pyfloat.js")).href);
const { canonicalBytes } = await import("isongraph-visualize-scene-core/primitives");

let fail = false;
const sums = verifyCorpusSums(dir);
if (sums.length > 0) { fail = true; console.log(`SHA256SUMS: ${sums.length} problem(s)`); for (const p of sums.slice(0, 10)) console.log("  " + p); }
const counts = {};
for (const r of readRows(dir)) counts[r.group] = (counts[r.group] ?? 0) + 1;
if (!only && JSON.stringify(counts) !== JSON.stringify(GROUP_COUNTS)) { fail = true; console.log(`group counts ${JSON.stringify(counts)} != pinned ${JSON.stringify(GROUP_COUNTS)}`); }

const { results } = await runCorpus(api, { canonicalBytes, pyRepr }, dir, { only });
const bad = results.filter((r) => !r.ok);
const byGroup = {};
for (const r of results) { const g = (byGroup[r.group] ??= { rows: 0, ok: 0 }); g.rows++; if (r.ok) g.ok++; }
for (const r of bad) console.log(`MISMATCH ${r.id} (${r.op}): ${r.problems.join("; ")}`);
if (verbose) for (const r of results.filter((x) => x.ok)) console.log(`ok ${r.id}`);
console.log(Object.entries(byGroup).map(([g, c]) => `${g} ${c.ok}/${c.rows}`).join(", "));
console.log(`rows ${results.length}: ok ${results.length - bad.length}, mismatch ${bad.length}, skipped 0`);
process.exit(fail || bad.length > 0 ? 1 : 0);
