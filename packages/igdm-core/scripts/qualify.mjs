// scripts/qualify.mjs [--check] — writes (or with --check only compares) test/QUALIFICATION.md (design 39 section 11.2) from the BUILT dist (npm run build first). Exit 1 when a pinned count
// differs or any claimed or cross-checked row fails. test/qualification.test.ts recomputes the record from src and requires this file to equal it.
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { canonicalBytes } from "isongraph-visualize-scene-core/primitives";
import { recordFacts } from "./qualify-facts.mjs";
import { countProblems, renderRecord, runQualification } from "./qualify-lib.mjs";

const pkg = fileURLToPath(new URL("..", import.meta.url));
const imp = (p) => import(pathToFileURL(join(pkg, p)).href);
const api = await imp("dist/index.js");
const { loads } = await imp("dist/ison/parse.js");
const address = await imp("dist/igdc/address.js");
const { pyRepr } = await imp("dist/ison/pyfloat.js");
const corpus = join(pkg, "..", "..", "fixtures", "oracles-igdm");
const res = await runQualification({ api, loads, address, canonicalBytes, pyRepr }, join(pkg, "test", "fixtures", "ext", "86c463f"), corpus);
const facts = await recordFacts(pkg, corpus, api, { canonicalBytes, pyRepr });
const text = renderRecord(res, facts);
const record = join(pkg, "test", "QUALIFICATION.md");
const check = process.argv.includes("--check");                                  // --check: compare with the committed record, write nothing
const problems = countProblems(res.rows).concat(res.rows.filter((r) => r.claimed !== false && !r.ok).map((r) => `${r.set} ${r.op} ${r.id}: ${r.problem}`));
if (check && readFileSync(record, "utf8") !== text) problems.push("test/QUALIFICATION.md differs from the generated record");
if (!check) writeFileSync(record, text);
for (const p of problems) console.log("FAIL " + p);
console.log(`${check ? "checked" : "wrote"} test/QUALIFICATION.md: ${res.rows.length} rows, ${res.rows.filter((r) => r.claimed === true).length} claimed, ${problems.length} problem(s)`);
process.exit(problems.length === 0 ? 0 : 1);
