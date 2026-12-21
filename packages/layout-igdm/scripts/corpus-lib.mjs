// scripts/corpus-lib.mjs — runs every row of the DRAFT oracle corpus fixtures/oracles-igl-igdm/ (design 40 section 6) against a layout-igdm
// module object (the built dist, or src under vitest), with layout-core and igdm-core as linked. It only READS the corpus; a mismatch is
// reported, never "fixed". Claimed per row (design 40 section 6.2): the result bytes, or the error's class, code and reason (not path or detail).
// Besides each row it checks (section 6.6): SHA256SUMS and the .sha256 sidecars, the path rules, the pinned per-(group, op, outcome) counts, every
// EC restatement against the frozen oracles-igl/EXPECT.tsv (readings A-03, A-04 of AMBIGUITIES.md), the strip law on every positive EF/EL/EX
// row, and that every positive row's layout verifies and binds to its scene through bindEnrichedLayout. The corpus digest is not pinned (DRAFT).
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";

export const HEADER = ["id", "group", "op", "scene", "layout", "input", "expected", "error", "note"];
export const GROUP_COUNTS = { EF: 13, EL: 3, EX: 6, EB: 12, ES: 22, EO: 10, ER: 5, EC: 53 };
/** Pinned per-(group, op, outcome) counts; outcome is `bytes` (an expected layout path), `bound`, `reproduced`, `not-recomputable` or `error`. */
export const OUTCOME_COUNTS = {
  "EF force bytes": 13, "EL layout bytes": 1, "EL layout error": 2, "EX fixed bytes": 6, "EB bind bound": 4, "EB bind error": 8, "ES bind error": 12,
  "ES force error": 10, "EO force error": 4, "EO fixed error": 1, "EO bind error": 2, "EO layout error": 2, "EO repro error": 1, "ER repro reproduced": 1,
  "ER repro not-recomputable": 1, "ER repro error": 3, "EC force bytes": 17, "EC fixed bytes": 5, "EC force error": 16, "EC bind error": 6, "EC bind bound": 2,
  "EC core-bind error": 1, "EC core-force error": 1, "EC core-fixed error": 1, "EC core-layout error": 2, "EC core-repro error": 1, "EC layout error": 1,
};
/**
 * Row identity (audit 40 F-05): the exact ids of EXPECT.tsv, in order: each group's ids numbered from 01, groups in the order above. The DRAFT
 * digest is not pinned (design 40 section 6.6); this pin changes only when the oracle author appends rows (new ids, never reused).
 */
export const ROW_IDS = Object.entries(GROUP_COUNTS).flatMap(([g, n]) => Array.from({ length: n }, (_, i) => g + String(i + 1).padStart(2, "0")));
export const ROW_IDS_SHA256 = "e935f8e9de472b93ba04f27c0c1bfe9807c5ef2d55f690d9f84aa8881e6cacd2";
export const KNOWN_OPS = ["force", "layout", "fixed", "bind", "repro", "core-force", "core-layout", "core-fixed", "core-bind", "core-repro"];
const PREFIXES = ["scenes/", "positions/", "layouts/", "../oracles/", "../oracles-igl/"];
const INPUT_KEYS = { force: ["config", "options"], layout: ["options", "policy"], fixed: ["positions"], repro: ["options"], bind: [] };
const NONE = "-";
const sha256 = (b) => createHash("sha256").update(b).digest("hex");
const read = (p) => new Uint8Array(readFileSync(p));
const same = (a, b) => Buffer.from(a).equals(Buffer.from(b));
const utf8 = (b) => new TextDecoder().decode(b);
/** JSON with keys sorted at every level: a value comparison that ignores key order. */
const sorted = (v) => JSON.stringify(v, (_, x) => (x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, x[k]])) : x));
export const outcomeOf = (r) => (r.error !== NONE ? "error" : r.expected.endsWith(".json") ? "bytes" : r.expected);

function walk(dir, base = dir, out = []) {
  for (const f of readdirSync(dir)) {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) { if (relative(base, p) !== "tools") walk(p, base, out); } else out.push(relative(base, p).replace(/\\/g, "/"));
  }
  return out;
}

/** SHA256SUMS lists exactly every file except tools/ and itself, every digest matches, and every .scene.sha256 / .layout.sha256 is its file's digest + LF. */
export function verifyCorpusSums(dir) {
  const problems = [];
  const listed = new Set();
  for (const line of readFileSync(join(dir, "SHA256SUMS"), "utf8").split("\n")) {
    if (line === "") continue;
    const m = /^([0-9a-f]{64}) [ *](.+)$/.exec(line);
    if (!m) { problems.push(`bad SHA256SUMS line ${line}`); continue; }
    listed.add(m[2]);
    let got;
    try { got = sha256(readFileSync(join(dir, m[2]))); } catch { problems.push(`missing ${m[2]}`); continue; }
    if (got !== m[1]) problems.push(`digest mismatch ${m[2]}`);
  }
  const files = walk(dir).filter((f) => f !== "SHA256SUMS");
  for (const f of files) if (!listed.has(f)) problems.push(`not in SHA256SUMS: ${f}`);
  for (const f of files.filter((x) => /\.(scene|layout)\.sha256$/.test(x))) {
    const target = f.replace(/\.sha256$/, ".json");
    if (readFileSync(join(dir, f), "utf8") !== sha256(readFileSync(join(dir, target))) + "\n") problems.push(`sidecar ${f} is not the digest of ${target} + LF`);
  }
  return problems;
}

export function readRows(dir) {
  const lines = readFileSync(join(dir, "EXPECT.tsv"), "utf8").split("\n");
  if (lines.at(-1) === "") lines.pop();
  const header = lines.shift().split("\t");
  if (JSON.stringify(header) !== JSON.stringify(HEADER)) throw new Error(`EXPECT.tsv header ${header.join(",")} != ${HEADER.join(",")}`);
  return lines.map((l) => {
    const cells = l.split("\t");
    if (cells.length !== HEADER.length) throw new Error(`EXPECT.tsv: ${cells.length} cells in ${l.slice(0, 40)}`);
    return Object.fromEntries(cells.map((c, i) => [HEADER[i], c]));
  });
}

/** Path rule of design 40 section 6.2: relative to the corpus directory, one of the allowed prefixes, no further `..`, no backslash. */
export function pathProblem(p) {
  const prefix = PREFIXES.find((x) => p.startsWith(x));
  if (prefix === undefined) return `path ${p} does not start with ${PREFIXES.join(" | ")}`;
  const rest = p.slice(prefix.length);
  if (rest === "" || rest.includes("\\") || rest.split("/").some((s) => s === ".." || s === "." || s === "")) return `path ${p} is not a plain relative path`;
  return null;
}

/** Shape checks of one row that do not need the API: op, paths, input keys. */
export function rowProblems(r) {
  const problems = [];
  if (!KNOWN_OPS.includes(r.op)) return [`unknown op ${r.op}`];
  if (!Object.hasOwn(GROUP_COUNTS, r.group) || !r.id.startsWith(r.group)) problems.push(`group ${r.group} does not fit id ${r.id}`);
  const base = r.op.replace(/^core-/, "");
  const paths = [r.scene];
  if (base === "bind" || base === "repro") paths.push(r.layout); else if (r.layout !== NONE) problems.push("layout given for an op that takes none");
  if (r.expected.endsWith(".json")) paths.push(r.expected);
  else if (![NONE, "bound", "reproduced", "not-recomputable"].includes(r.expected)) problems.push(`expected ${r.expected}`);
  if ((r.error === NONE) === (r.expected === NONE)) problems.push("exactly one of expected and error must be given");
  if (r.error !== NONE && !/^(IGS:)?[A-Z_]+\/[A-Z_]*$|^TypeError$/.test(r.error)) problems.push(`error ${r.error}`);
  let input = {};
  if (r.input !== NONE) {
    try { input = JSON.parse(r.input); } catch { return [...problems, "input is not JSON"]; }
    if (sorted(input) !== r.input) problems.push("input is not compact JSON with sorted keys");
  }
  const keys = Object.keys(input);
  for (const k of keys) if (!INPUT_KEYS[base].includes(k)) problems.push(`input key ${k} not allowed for ${r.op}`);
  if (base === "force" && !keys.includes("config")) problems.push("force without config");
  if (base === "layout" && !keys.includes("policy")) problems.push("layout without policy");
  if (base === "fixed") { if (typeof input.positions !== "string") problems.push("fixed without a positions path"); else paths.push(input.positions); }
  if (keys.includes("options") && (sorted(Object.keys(input.options)) !== sorted(["budget"]))) problems.push("options other than budget");
  for (const p of paths) { const x = pathProblem(p); if (x) problems.push(x); }
  return problems;
}

/** EC01-EC46 restate frozen oracles-igl rows (design 40 section 6.2; AMBIGUITIES.md A-03, A-04): every restatement must parse to the frozen value. */
export function restatementProblems(dir, rows) {
  const frozenDir = resolve(dir, "../oracles-igl");
  const fl = readFileSync(join(frozenDir, "EXPECT.tsv"), "utf8").replace(/\n$/, "").split("\n");
  const fh = fl.shift().split("\t");
  const frozen = fl.map((l) => Object.fromEntries(l.split("\t").map((c, i) => [fh[i], c ?? ""])));
  const byId = new Map(frozen.map((f) => [f.id, f]));
  const problems = [];
  const ec = rows.filter((r) => r.group === "EC" && Number(r.id.slice(2)) <= 46);
  const order = frozen.filter((f) => ["force", "fixed", "scene", "bind"].includes(f.group)).map((f) => f.id);
  if (JSON.stringify(ec.map((r) => r.note)) !== JSON.stringify(order)) problems.push(`EC01-EC46 notes are not the frozen F, X, S, B rows in order`);
  const here = (p) => resolve(dir, p), there = (p) => resolve(frozenDir, p);
  for (const r of ec) {
    const f = byId.get(r.note);
    const bad = (what) => problems.push(`${r.id} (${r.note}): ${what}`);
    if (!f) { bad("no such frozen row"); continue; }
    const op = { force: "force", scene: "force", fixed: "fixed", bind: "bind" }[f.group];
    if (r.op !== op) bad(`op ${r.op}, frozen group ${f.group}`);
    if (here(r.scene) !== there(f.scene)) bad(`scene ${r.scene} != frozen ${f.scene}`);
    const input = r.input === NONE ? undefined : JSON.parse(r.input);
    if (op === "force") { if (sorted(input) !== sorted({ config: JSON.parse(f.input) })) bad(`input ${r.input} != {"config": frozen ${f.input}}`); }
    else if (op === "fixed") { if (Object.keys(input ?? {}).join() !== "positions" || here(input.positions) !== there(f.input)) bad(`positions ${r.input} != frozen ${f.input}`); }
    else if (r.input !== NONE || f.input !== "") bad("bind input");
    if (op === "bind") {
      if (here(r.layout) !== there(f.expected_layout)) bad(`layout ${r.layout} != frozen ${f.expected_layout}`);
      if (r.expected !== (f.error ? NONE : "bound")) bad(`expected ${r.expected}`);
    } else {
      if (r.layout !== NONE) bad("layout given");
      if (f.error ? r.expected !== NONE : here(r.expected) !== there(f.expected_layout)) bad(`expected ${r.expected} != frozen ${f.expected_layout}`);
    }
    if (r.error !== (f.error || NONE)) bad(`error ${r.error} != frozen ${f.error}`);
  }
  return problems;
}

function verdictOf(e, api) {
  if (e instanceof api.LayoutError) return `${e.code}/${e.reason ?? ""}`;
  if (e instanceof api.IgsError) return `IGS:${e.code}/${e.reason ?? ""}`;
  if (e instanceof TypeError) return "TypeError";
  return `unexpected ${e && e.name ? e.name : typeof e}: ${e && e.message ? e.message : String(e)}`;
}

/** Strip law (design 40 section 5.6 item 3): the enriched bytes with the 64-hex scene hash replaced by the projection's are layout-core's output for the projection. */
async function stripLawProblems(r, input, sceneBytes, got, mods) {
  const { core, igdm } = mods;
  const v = await igdm.verifyEnrichedScene(sceneBytes);
  if (!Object.hasOwn(v.scene, "extensions")) return ["strip law: the scene is not enriched"];
  const proj = sha256(v.coreSceneBytes);
  const h = got.sceneSha256;
  if (h !== v.sceneSha256 || proj === h) return [`strip law: hashes enriched ${h} projection ${proj}`];
  let twin;
  if (r.op === "force") twin = await core.computeForceLayout(v.coreSceneBytes, input.config, input.options);
  else if (r.op === "layout") twin = await core.computeLayout(v.coreSceneBytes, input.policy, input.options);
  else twin = await core.computeFixedLayout(v.coreSceneBytes, input.positionsValue);
  const t = utf8(got.layoutBytes);
  const tail = `"scene_sha256":"${h}"}`;
  if (t.split(h).length !== 2 || !t.endsWith(tail)) return ["strip law: the enriched hash is not exactly once, at the tail"];
  const replaced = t.slice(0, t.length - 2 - 64) + proj + '"}';
  if (utf8(twin.layoutBytes) !== replaced || twin.sceneSha256 !== proj) return ["strip law: layout-core's output for the projection is not the enriched bytes with the hash replaced"];
  return [];
}

/** Runs one row. `mods` = { api (layout-igdm), core (layout-core), igdm (igdm-core) }. */
export async function runRow(mods, dir, r) {
  const { api, core } = mods;
  const problems = rowProblems(r);
  if (problems.length > 0) return problems;
  const at = (p) => resolve(dir, p);
  const sceneBytes = read(at(r.scene));
  const input = r.input === NONE ? {} : JSON.parse(r.input);
  if (typeof input.positions === "string") input.positionsValue = JSON.parse(readFileSync(at(input.positions), "utf8"));
  const layoutBytes = r.layout === NONE ? undefined : read(at(r.layout));
  const call = {
    force: () => api.computeEnrichedForceLayout(sceneBytes, input.config, input.options),
    layout: () => api.computeEnrichedLayout(sceneBytes, input.policy, input.options),
    fixed: () => api.computeEnrichedFixedLayout(sceneBytes, input.positionsValue),
    bind: () => api.bindEnrichedLayout(sceneBytes, layoutBytes),
    repro: () => api.verifyEnrichedReproducible(sceneBytes, layoutBytes, input.options),
    "core-force": () => core.computeForceLayout(sceneBytes, input.config, input.options),
    "core-layout": () => core.computeLayout(sceneBytes, input.policy, input.options),
    "core-fixed": () => core.computeFixedLayout(sceneBytes, input.positionsValue),
    "core-bind": () => core.bindLayout(sceneBytes, layoutBytes),
    "core-repro": () => core.verifyReproducible(sceneBytes, layoutBytes, input.options),
  }[r.op];
  let got, err, threw = false;
  try { got = await call(); } catch (e) { threw = true; err = e; }
  if (r.error !== NONE) {
    if (!threw) return [`expected ${r.error}, got a result`];
    const v = verdictOf(err, api);
    return v === r.error ? [] : [`expected ${r.error}, got ${v}`];
  }
  if (threw) return [`expected ${r.expected}, got ${verdictOf(err, api)}`];
  const out = [];
  const sceneSha = sha256(sceneBytes);
  if (r.expected.endsWith(".json")) {
    const want = read(at(r.expected));
    if (!same(got.layoutBytes, want)) out.push(`bytes differ from ${r.expected}`);
    const sidecar = readFileSync(at(r.expected.replace(/\.json$/, ".sha256")), "utf8").trim();
    if (got.layoutSha256 !== sidecar || got.layoutSha256 !== sha256(got.layoutBytes)) out.push("layoutSha256");
    if (got.sceneSha256 !== sceneSha || got.layout.scene_sha256 !== sceneSha) out.push("sceneSha256 is not the SHA-256 of the scene bytes");
    if (["EF", "EL", "EX"].includes(r.group)) out.push(...(await stripLawProblems(r, input, sceneBytes, got, mods))); // independent of the bytes check
  } else if (r.expected === "bound") {
    if (got.sceneSha256 !== sceneSha || got.layout.scene_sha256 !== sceneSha || got.layoutSha256 !== sha256(layoutBytes)) out.push("bound result hashes");
  } else if (got !== r.expected) out.push(`expected ${r.expected}, got ${String(got)}`);
  // every positive row's layout verifies and binds to its scene through bindEnrichedLayout
  const layout = r.expected.endsWith(".json") ? read(at(r.expected)) : layoutBytes;
  try {
    await core.verifyLayout(layout);
    const b = await api.bindEnrichedLayout(sceneBytes, layout);
    if (b.sceneSha256 !== sceneSha) out.push("binds to another hash");
  } catch (e) { out.push(`the layout does not verify and bind: ${verdictOf(e, api)}`); }
  return out;
}

export async function runCorpus(mods, dir, opts = {}) {
  const { rows } = selectRows(readRows(dir), opts.only);
  const results = [];
  for (const r of rows) {
    let problems;
    try { problems = await runRow(mods, dir, r); } catch (e) { problems = [`runner error: ${e && e.stack ? e.stack.split("\n")[0] : String(e)}`]; }
    results.push({ id: r.id, group: r.group, op: r.op, ok: problems.length === 0, problems });
  }
  return { results };
}

/** The ids of `rows` must be exactly ROW_IDS, in order (and ROW_IDS must hash to its pin). */
export function idProblems(rows) {
  const problems = [];
  if (sha256(ROW_IDS.join("\n")) !== ROW_IDS_SHA256) problems.push("ROW_IDS does not match its pinned SHA-256");
  const ids = rows.map((r) => r.id);
  if (ids.join("\n") !== ROW_IDS.join("\n")) {
    const i = ids.findIndex((id, k) => id !== ROW_IDS[k]);
    problems.push(`row ids differ from the pinned list (${ids.length} rows, pinned ${ROW_IDS.length}; first difference at row ${i < 0 ? ids.length + 1 : i + 1}: ${ids[i] ?? "-"} vs ${ROW_IDS[i < 0 ? ids.length : i] ?? "-"})`);
  }
  return problems;
}

/** --only: the named rows (every name must be a row id; an empty list is refused) and the number of rows not run. */
export function selectRows(rows, only) {
  if (only === undefined) return { rows, skipped: 0 };
  if (only.length === 0) throw new Error("--only needs at least one row id");
  const known = new Set(rows.map((r) => r.id));
  const unknown = only.filter((id) => !known.has(id));
  if (unknown.length > 0) throw new Error(`--only: no such row id: ${unknown.join(",")}`);
  const picked = rows.filter((r) => only.includes(r.id));
  return { rows: picked, skipped: rows.length - picked.length };
}

/** Problems with the corpus as a whole: sums, counts, row ids, restatements. */
export function corpusProblems(dir) {
  const rows = readRows(dir);
  const problems = verifyCorpusSums(dir).map((p) => `SHA256SUMS: ${p}`);
  const g = {}, o = {};
  for (const r of rows) { g[r.group] = (g[r.group] ?? 0) + 1; const k = `${r.group} ${r.op} ${outcomeOf(r)}`; o[k] = (o[k] ?? 0) + 1; }
  if (sorted(g) !== sorted(GROUP_COUNTS)) problems.push(`group counts ${JSON.stringify(g)} != pinned ${JSON.stringify(GROUP_COUNTS)}`);
  if (sorted(o) !== sorted(OUTCOME_COUNTS)) problems.push(`(group, op, outcome) counts ${JSON.stringify(o)} != pinned`);
  if (new Set(rows.map((r) => r.id)).size !== rows.length) problems.push("duplicate ids");
  problems.push(...idProblems(rows));
  for (const r of rows) for (const p of rowProblems(r)) problems.push(`${r.id}: ${p}`);
  problems.push(...restatementProblems(dir, rows));
  return problems;
}
