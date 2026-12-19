// scripts/mutants.mjs — the mutation matrix of design 39 section 11.4 (M01-M45) plus the oracle's D01, D02 (fixtures/oracles-igdm/MUTANTS.tsv):
// each mutant is applied to a SCRATCH COPY of this package's src, built, and run against the full corpus (scripts/corpus-check.mjs). The repository
// is never written. A baseline (unmutated) run must pass 768/768 first. Verdicts:
//   killed       : the build succeeded and at least one corpus row mismatched;
//   SURVIVED     : the build succeeded and every row passed;
//   inconclusive : the pattern did not apply exactly once, the build failed, or the corpus run crashed (never counted as killed).
// Exit 0 only when all 47 are killed (there are no declared equivalent mutants). Usage: node scripts/mutants.mjs [--work <dir>] [ID ...]
// Note M31: \p{Nd} differs from the pinned CPython 3.12 tables only on an engine whose Unicode is newer than 15.0 (Node 24: Unicode 17).
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const repoPkg = fileURLToPath(new URL("..", import.meta.url));
const corpus = resolve(repoPkg, "../../fixtures/oracles-igdm");
const argv = process.argv.slice(2);
const wi = argv.indexOf("--work");
const work = resolve(wi >= 0 ? argv.splice(wi, 2)[1] : join(tmpdir(), `igdm-core-mutants-${process.pid}`));
const only = argv;
const NL = "\n";

/** [id, file (under src/), from, to] or [id, file, fn(text) -> text]. Each `from` must occur exactly once. */
const MUTANTS = [
  ["M01", "ison/parse.ts", 'return { t: "int", v: BigInt(s) };', 'return { t: "int", v: BigInt(Number(s)) };'],
  ["M02", "ison/write.ts", "|| floatAccepts(s) ||", "|| /^-?\\d+(\\.\\d+)?$/.test(s) ||"],
  ["M03", "ison/write.ts", 'case "float": return pyRepr(v.v);' + NL + '    case "bool": return v.v ? "true" : "false";' + NL + '    case "ref": return v.type ? `Reference(',
    'case "float": return String(v.v);' + NL + '    case "bool": return v.v ? "true" : "false";' + NL + '    case "ref": return v.type ? `Reference('],
  ["M04", "ison/strict.ts", 'new TextDecoder("utf-8", { fatal: true, ignoreBOM: true })', 'new TextDecoder("utf-8", { fatal: true })'],
  ["M05", "ison/strict.ts", '  if (text.includes("\\r")) throw new StrictError("bytes", "malformed", "canonical_form", "CR present; the canonical writer emits LF only");' + NL, ""],
  ["M06", "ison/write.ts", '  if (b.summary !== null) lines.push("---", b.summary);', ""],
  ["M07", "ison/strict.ts", "    if (repeated.size > 0) throw shapeFail(", "    if (repeated.size < 0) throw shapeFail("],
  ["M08", "ison/parse.ts", "const type = pyLower(text.slice(k + 1));", "const type = text.slice(k + 1);"],
  ["M09", "ison/parse.ts", "if (digits > MAX_INT_DIGITS) throw", "if (digits < 0) throw"],
  ["M10", "igdc/address.ts", "if (isPySpace(c) || c === 0x3a", "if (/\\s/.test(s[i]!) || c === 0x3a"],
  ["M11", "igdc/address.ts", "if (!g.directed && compareNodeRef(src.ref, tgt.ref) > 0)",
    "if (!g.directed && (src.ref.type < tgt.ref.type ? -1 : src.ref.type > tgt.ref.type ? 1 : src.ref.id.kind !== tgt.ref.id.kind ? (src.ref.id.kind === \"int\" ? -1 : 1) : (src.ref.id.value as any) < (tgt.ref.id.value as any) ? -1 : (src.ref.id.value as any) > (tgt.ref.id.value as any) ? 1 : 0) > 0)"],
  ["M12", "igdc/hints.ts", "    twins.see(ref, `${w}.node_id`);" + NL + "    members.push(", "    members.push("],
  ["M13", "igdc/address.ts", "if (!g.directed && compareNodeRef(src.ref, tgt.ref) > 0)", "if (false && !g.directed && compareNodeRef(src.ref, tgt.ref) > 0)"],
  ["M14", "ison/pyfloat.ts", "if (e >= -4 && e < 16) {", "if (e >= -6 && e < 16) {"],
  ["M15", "ison/pyfloat.ts", (t) => t.replace("    if (d >= 0) { t += String.fromCharCode(0x30 + d); continue; }" + NL, "").split("(?:_?[0-9])").join("(?:[0-9])")],
  ["M16", "igar/authorize.ts", (t) => {
    const line = "  const r = inspectReceipt(raw, { limits });                                     // R0-R2" + NL;
    const pin = "  const digest = await sha256Hex(raw);" + NL;
    return t.replace(line, "").replace(pin, line + pin);
  }],
  ["M17", "igar/receipt.ts", "} else if (named === null || (await sha256Hex(igdc)) !== named) {", "} else if (named !== null && (await sha256Hex(igdc)) !== named) {"],
  ["M18", "igar/trust.ts", '  if (!passed(r)) throw no("verification", "a rejection receipt is evidence of rejection, never of approval");' + NL, ""],
  ["M19", "consumer.ts", "    const authorized = evidence !== undefined;" + NL,
    "    const authorized = evidence !== undefined;" + NL + '    if (authorized) { (built.scene as any)["x-verified"] = true; built.sceneBytes = new TextEncoder().encode(JSON.stringify(built.scene)); }' + NL],
  ["M20", "consumer.ts", 'if (hints === undefined) return { status: "absent", core };',
    'if (hints === undefined) return { status: "absent", core: { ...core, sceneBytes: new TextEncoder().encode(JSON.stringify({ ...core.scene, extensions: ["igs-igdm/1"], enrichments: [] })) } };'],
  ["M21", "scene/build.ts", '    put(n, "display_label", str(r, "label"));' + NL, '    put(n, "display_label", str(r, "label"));' + NL + '    put(n, "label", str(r, "label"));' + NL],
  ["M22", "scene/build.ts", "if (rank.t === \"int\") entry.rank = rank.v.toString();", "if (rank.t === \"int\") (entry as any).rank = Number(rank.v);"],
  ["M23", "consumer.ts", 'return r.admission === "authorized" ? "verified" : "unverified";', 'return r.admission !== "not_supplied" ? "verified" : "unverified";'],
  ["M24", "scene/build.ts", '  if (s(m, "target_artifact_sha256") !== core.artifactSha256) throw new IgdmError("HINT_TARGET_MISMATCH", "B1", { field: "meta.igdc.target_artifact_sha256" });' + NL, ""],
  ["M25", "scene/build.ts", '    if (!sceneNodes.has(nodeKey(s(r, "node_type"), s(r, "node_id")))) throw new IgdmError("HINT_UNRESOLVED_ADDRESS", "B3", { reason: "MEMBER", field: `table.members.${memberKey(r)}` });' + NL, ""],
  ["M26", "scene/relations.ts", '    if (excl.length > 1) return { reason: "COLLAPSE_EXCLUSIVITY", membership: excl[1]! };' + NL, ""],
  ["M27", "scene/build.ts", '.map((m) => wire(s(m, "node_type"), s(m, "node_id"))).sort(byNodeOrder);', '.map((m) => wire(s(m, "node_type"), s(m, "node_id")));'],
  ["M28", "scene/build.ts", "=> str(r, k) ?? str(r, `${k}_x`);", "=> str(r, k) ?? (str(r, `${k}_x`) !== undefined ? \"neutral\" : undefined);"],
  ["M29", "scene/build.ts", "for (const k of keys) put(o, k, tok(r, k));", "for (const k of keys) put(o, k, tok(r, k) ?? (k === \"selectable\" ? true : undefined));"],
  ["M30", "scene/build.ts", '  if (nc.length > 0) record["not_carried"] = nc;' + NL, ""],
  ["M31", "ison/pyfloat.ts", "const d = decimalValue(cp);", "const d = /\\p{Nd}/u.test(ch) ? Math.max(decimalValue(cp), 0) : -1;"],
  ["M32", "ison/strict.ts", "  const out = new Map<string, StrictRow[]>();" + NL,
    "  for (const where of allowed.keys()) if (!found.has(where)) throw shapeFail(where, \"missing block\");" + NL + "  const out = new Map<string, StrictRow[]>();" + NL],
  ["M33", "igdc/hints.ts", "const groups = [...groupRows].sort((a, b) => compareCodePoints(a.id, b.id));", "const groups = [...groupRows];"],
  ["M34", "igdc/address.ts", 'if (typeof tagged !== "string" || hasLoneSurrogate(tagged)) throw', 'if (typeof tagged !== "string") throw'],
  ["M35", "consumer.ts", "receipt, recordBytes: built.recordBytes };",
    "receipt, recordBytes: new TextEncoder().encode(new TextDecoder().decode(built.recordBytes).replace(/^\\{/, `{\"admission\":\"${receipt.admission}\",`)) };"],
  ["M36", "consumer.ts", (t) => t.replace("import { assertPins, assertPolicy, type DeliveryPins, type TrustPolicy }", "import { assertPins, assertPolicy, DeliveryPins, type TrustPolicy }")
    .replace("{ pins: host.pins, policy: host.policy,", "{ pins: (input as any).pins ? DeliveryPins.of(...(input as any).pins) : host.pins, policy: host.policy,")],
  ["M37", "consumer.ts", "    // A: authorization (the hint bytes are only hashed here)",
    '    if (host.presentation === "authorized-only") { try { readHintSet(hints, { limits: host.limits }); } catch (e) { if (e instanceof IgdmError) return refused(e); throw e; } }' + NL + "    // A: authorization (the hint bytes are only hashed here)"],
  ["M38", "scene/verify.ts", "const keys = Object.keys(r).sort();", 'const keys = Object.keys(r).filter((k) => !k.startsWith("x-")).sort();'],
  ["M39", "scene/verify.ts", '!Array.isArray(parsed["extensions"]) || parsed["extensions"].length === 0) {', '!Array.isArray(parsed["extensions"])) {'],
  ["M40", "igar/trust.ts", "isPySpace(m[2]!.codePointAt(0)!)", "/^\\s/.test(m[2]!)"],
  ["M41", "consumer.ts", "if (typeof r !== \"object\" || r === null || !RECEIPTS.has(r)) throw", "if (typeof r !== \"object\" || r === null || (!RECEIPTS.has(r) && !(\"presented_as\" in r))) throw"],
  ["M42", "consumer.ts", 'toJSON(): never { throw new TypeError("EnrichmentReceipt is not serializable; log recordBytes instead"); }', "toJSON(): unknown { return { admission: this.admission }; }"],
  ["M43", "consumer.ts", "if (typeof r !== \"object\" || r === null || !RECEIPTS.has(r)) throw", "if (typeof r !== \"object\" || r === null) throw"],
  ["M44", "consumer.ts", (t) => {
    const a = t.indexOf("    // H: the hint byte budget");
    const b = t.indexOf("    // A: authorization");
    const c = t.indexOf("    // C0-C3, then B0-B4");
    if (a < 0 || b < 0 || c < 0) return t;
    return t.slice(0, a) + t.slice(b, c) + t.slice(a, b) + t.slice(c);
  }],
  ["M45", "igar/trust.ts", "DeliveryPins.fromSha256Sums(pinFile, shipped as string[]);",
    'DeliveryPins.fromSha256Sums(pinFile, new TextDecoder().decode(pinFile).split("\\n").filter((l) => l !== "").map((l) => l.slice(66)));'],
  ["D01", "ison/pyfloat.ts", (t) => t.replace('import { decimalValue, isFloatSpace } from "./unicode.js";', 'import { decimalValue, isPySpace } from "./unicode.js";').replace("if (isFloatSpace(cp))", "if (isPySpace(cp))")],
  ["D02", "ison/parse.ts", "block.fieldInfo = fieldsOf(lines[i]!);", "block.fieldInfo = fieldsOf(pyStrip(lines[i]!));"],
];

const links = [];
const link = (target, path) => { symlinkSync(target, path, "junction"); links.push(path); };
function setup() {
  rmSync(work, { recursive: true, force: true });
  mkdirSync(work, { recursive: true });
  for (const d of ["src", "scripts"]) cpSync(join(repoPkg, d), join(work, d), { recursive: true });
  for (const f of ["package.json", "tsconfig.json", "tsconfig.build.json"]) cpSync(join(repoPkg, f), join(work, f));
  link(join(repoPkg, "node_modules"), join(work, "node_modules"));
}
function teardown() {
  for (const l of links) { try { unlinkSync(l); } catch { /* already gone */ } }
  rmSync(work, { recursive: true, force: true });
}
function buildAndRun() {
  rmSync(join(work, "dist"), { recursive: true, force: true });
  const b = spawnSync(process.execPath, [join(work, "node_modules", "typescript", "bin", "tsc"), "-p", join(work, "tsconfig.build.json")], { cwd: work, encoding: "utf8" });
  if (b.status !== 0) return { verdict: "inconclusive (build failed)", detail: (b.stdout + b.stderr).split("\n")[0] };
  const r = spawnSync(process.execPath, [join(work, "scripts", "corpus-check.mjs"), "--corpus", corpus, "--dist", join(work, "dist")], { cwd: work, encoding: "utf8", maxBuffer: 64 * 1024 * 1024, timeout: 600_000 });
  const out = (r.stdout ?? "") + (r.stderr ?? "");
  const m = /rows (\d+): ok (\d+), mismatch (\d+), skipped (\d+)/.exec(out);
  if (!m) return { verdict: "inconclusive (no corpus summary)", detail: out.split("\n").slice(-3).join(" | ") };
  const killers = [...out.matchAll(/^MISMATCH (\S+)/gm)].map((x) => x[1]);
  return { verdict: Number(m[3]) > 0 ? "killed" : r.status === 0 ? "SURVIVED" : "inconclusive (corpus check failed)", rows: Number(m[1]), mismatch: Number(m[3]), killers };
}

if (!existsSync(join(repoPkg, "node_modules"))) { console.error("run npm ci first"); process.exit(2); }
setup();
const results = [];
let baselineOk = false;
try {
  const base = buildAndRun();
  baselineOk = base.verdict === "SURVIVED" && base.rows === 768;
  if (!baselineOk) { console.error(`BASELINE NOT GREEN (${base.verdict}, ${base.mismatch ?? "?"} mismatches): refusing to run mutants`); }
  else {
    console.log(`baseline green: ${base.rows}/768 rows`);
    for (const [id, file, from, to] of MUTANTS) {
      if (only.length > 0 && !only.includes(id)) continue;
      const path = join(work, "src", file);
      const original = readFileSync(path, "utf8");
      let mutated;
      if (typeof from === "function") mutated = from(original);
      else {
        const count = original.split(from).length - 1;
        if (count !== 1) { results.push([id, `inconclusive (pattern occurs ${count} times)`, ""]); continue; }
        mutated = original.replace(from, () => to);
      }
      if (mutated === original) { results.push([id, "inconclusive (mutation changed nothing)", ""]); continue; }
      try {
        writeFileSync(path, mutated);
        const r = buildAndRun();
        results.push([id, r.verdict, r.killers ? `${r.mismatch} rows: ${r.killers.slice(0, 8).join(",")}` : r.detail ?? ""]);
      } finally { writeFileSync(path, original); }
    }
  }
} finally { teardown(); }

for (const r of results) console.log(r.join("\t"));
const killed = results.filter((r) => r[1] === "killed").length;
const survived = results.filter((r) => r[1] === "SURVIVED").length;
const inconclusive = results.length - killed - survived;
console.log(`${NL}${killed}/${results.length} mutants killed; ${survived} survived; ${inconclusive} inconclusive`);
const complete = only.length > 0 || results.length === MUTANTS.length;
process.exit(baselineOk && complete && killed === results.length ? 0 : 1);
