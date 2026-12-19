// scripts/differential.mjs — the seeded differential tier (design 39 section 11.3 group D): documents generated within and around the three
// schemas (random cell spellings from a hazard alphabet that includes post-Unicode-15.0 digits, PYSPACE/JavaScript whitespace differences,
// quoting hazards and line-end hazards), each run through Ext's reader on the reference CPython (tools/ext_verdicts.py) and through the
// built port; (code, step) must agree. Offline only: needs CPython 3.12 + ison-py 1.2.0 and an Ext source tree. Not part of npm test or CI.
// Usage: node scripts/differential.mjs --ext <isongraph-ext/src> [--python "py -3.12"] [--n 3000] <seed> [<seed> ...]
// Exit 0 only when every case agrees; an Ext crash (uncaught exception, no code) is reported separately and is not an agreement.
import { spawnSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const argv = process.argv.slice(2);
const opt = (name, dflt) => { const i = argv.indexOf(name); if (i < 0) return dflt; const v = argv[i + 1]; argv.splice(i, 2); return v; };
const ext = opt("--ext", undefined);
const python = opt("--python", process.platform === "win32" ? "py -3.12" : "python3.12").split(" ");
const n = Number(opt("--n", "3000"));
const seeds = argv.map(Number);
if (!ext || seeds.length === 0 || seeds.some((s) => !Number.isInteger(s))) { console.error("usage: node scripts/differential.mjs --ext <isongraph-ext/src> [--n N] <seed> ..."); process.exit(2); }

const pkg = fileURLToPath(new URL("..", import.meta.url));
const api = await import(pathToFileURL(join(pkg, "dist", "index.js")).href);
const V = join(pkg, "test", "fixtures", "ext", "86c463f", "vectors");
const bases = [
  ...readdirSync(join(V, "igdc1", "hints")).filter((f) => f.startsWith("ok--")).map((f) => ({ kind: "hints", text: readFileSync(join(V, "igdc1", "hints", f), "utf8") })),
  ...readdirSync(join(V, "igar1", "receipts")).filter((f) => f.startsWith("ok--")).map((f) => ({ kind: "receipt", text: readFileSync(join(V, "igar1", "receipts", f), "utf8") })),
  ...["accept.policy.ison", "permissive.policy.ison"].map((f) => ({ kind: "policy", text: readFileSync(join(V, "igar1", "policies", f), "utf8") })),
];
const ALPHA = ["0", "1", "9", "_", ".", "e", "E", "+", "-", "i", "n", "f", "a", "t", "y", "x", " ", "\t", "\u00a0", "\u0085", "\u001c", "\u001d", "\u001e", "\u001f",
  "\ufeff", "\u2028", "\u3000", "\u0663", "\uff11", "\u{10d40}", "\u{1ccf0}", "\u{1e5f1}", "#", ":", '"', "\\", "|", "~", "\u03a3", "\u0130", "\u{1f600}"];
const WORDS = ["true", "false", "null", "~", "inf", "nan", "Infinity", "1e3", "+5", ".5", "5.", "1_0", "-0", "-0.0", "0.10", "1.0", "0.00001", "9007199254740993",
  "9223372036854775808", "a.b", "#c", ":x", "::x", ":x:", "---", "i:007", "s:", "x-y", "x-Y",
  ...Object.getOwnPropertyNames(Object.prototype)];                                 // JavaScript prototype names as cell values (audit F-03, F-07)
const TYPES = ["int", "INT", "str", "computed", "float", "x", "\u03a3"];

function prng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function spelling(r) {
  let s = r() < 0.3 ? WORDS[Math.floor(r() * WORDS.length)] : "";
  const len = 1 + Math.floor(r() * 4);
  for (let i = 0; i < len && (s === "" || r() < 0.5); i++) s += ALPHA[Math.floor(r() * ALPHA.length)];
  if (r() < 0.5) s = `"${s.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
  return s;
}
/** One mutation of a canonical base document: a cell, a field line edge, a line end, a row order, or nothing (the base itself). */
function mutate(text, r) {
  const lines = text.split("\n");
  const pick = () => Math.floor(r() * lines.length);
  const op = Math.floor(r() * 9);
  if (op === 0 || op === 1 || op === 2) {                                   // a cell of a row line
    const i = pick();
    const toks = lines[i].split(" ");
    toks[Math.floor(r() * toks.length)] = spelling(r);
    lines[i] = toks.join(" ");
  } else if (op === 3) {                                                    // a field line gets a whitespace-like code point at one end
    const i = lines.findIndex((l, k) => k > 0 && /^[a-z]+\.[a-z]+$/.test(lines[k - 1] ?? "") && r() < 0.5);
    const c = ALPHA[16 + Math.floor(r() * 12)];
    if (i > 0) lines[i] = r() < 0.5 ? c + lines[i] : lines[i] + c;
  } else if (op === 4) {                                                    // a line end hazard
    const i = pick();
    lines[i] += ["\r", " ", "\u00a0", "\u001f", "\ufeff", "\u0085"][Math.floor(r() * 6)];
  } else if (op === 6 || op === 7) {                                         // a field line gets a typed or a repeated declaration (audit F-02, F-07)
    const idx = lines.map((l, k) => (k > 0 && /^[a-z]+\.[a-z]+$/.test(lines[k - 1] ?? "") ? k : -1)).filter((k) => k > 0);
    if (idx.length > 0) {
      const i = idx[Math.floor(r() * idx.length)];
      const toks = lines[i].split(" ");
      const j = Math.floor(r() * toks.length);
      const typed = (t) => `${t.split(":")[0]}:${TYPES[Math.floor(r() * TYPES.length)]}`;
      if (op === 6) toks[j] = typed(toks[j]);
      else toks.splice(j + (r() < 0.5 ? 1 : 0), 0, r() < 0.5 ? toks[j] : typed(toks[j]));
      lines[i] = toks.join(" ");
      if (op === 7) for (let k = i + 1; k < lines.length && lines[k] !== ""; k++) { const c = lines[k].split(" "); if (j < c.length) { c.splice(j, 0, c[j]); lines[k] = c.join(" "); } }
    }
  } else if (op === 5) {                                                    // swap two adjacent lines (row order, block order)
    const i = Math.max(1, pick());
    [lines[i - 1], lines[i]] = [lines[i], lines[i - 1]];
  }
  return lines.join("\n");
}

const portVerdict = (kind, bytes) => {
  try {
    if (kind === "hints") api.readHintSet(bytes); else if (kind === "receipt") api.inspectReceipt(bytes); else api.TrustPolicy.fromIson(bytes);
    return "ok";
  } catch (e) { if (e instanceof api.IgdmError) return `${e.code} ${e.step}`; throw e; }
};

let fail = false;
for (const seed of seeds) {
  const r = prng(seed);
  const dir = mkdtempSync(join(tmpdir(), "igdm-diff-"));
  try {
    const batch = [];
    for (let k = 0; k < n; k++) {
      const base = bases[Math.floor(r() * bases.length)];
      const path = join(dir, `${k}.ison`);
      writeFileSync(path, mutate(base.text, r), "utf8");
      batch.push({ id: k, kind: base.kind, path });
    }
    writeFileSync(join(dir, "batch.json"), JSON.stringify(batch));
    const py = spawnSync(python[0], [...python.slice(1), "-P", "-E", resolve(pkg, "tools", "ext_verdicts.py"), resolve(ext), join(dir, "batch.json"), join(dir, "out.json")], { encoding: "utf8" });
    if (py.status !== 0) { console.error(`seed ${seed}: the Ext reference did not run: ${py.stderr.split("\n").slice(-3).join(" ")}`); process.exit(2); }
    const ref = JSON.parse(readFileSync(join(dir, "out.json"), "utf8"));
    let agree = 0, crash = 0;
    const hist = {};
    const diffs = [];
    for (const x of ref) {
      const mine = portVerdict(batch[x.id].kind, new Uint8Array(readFileSync(batch[x.id].path)));
      if (x.crash) { crash++; continue; }
      const theirs = x.ok ? "ok" : `${x.code} ${x.step}`;
      hist[theirs] = (hist[theirs] ?? 0) + 1;
      if (mine === theirs) agree++; else diffs.push(`${x.id} (${batch[x.id].kind}): port ${mine}, Ext ${theirs}`);
    }
    console.log(`seed ${seed}: ${n} cases, ${agree} agree, ${diffs.length} disagree, ${crash} Ext crashes`);
    console.log("  Ext verdicts: " + Object.entries(hist).sort().map(([k, v]) => `${k} ${v}`).join(", "));
    for (const d of diffs.slice(0, 20)) console.log("  " + d);
    if (diffs.length > 0) fail = true;
  } finally { rmSync(dir, { recursive: true, force: true }); }
}
process.exit(fail ? 1 : 0);
