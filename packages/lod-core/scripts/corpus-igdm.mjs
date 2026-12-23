// scripts/corpus-igdm.mjs — the runner of the DRAFT oracle corpus fixtures/oracles-lod-igdm/ (design 44 rev 4 sections 16.6, 16.9) against the
// built dist (run `npm run build` first). It only READS the corpus and the corpora it reuses: a mismatch is reported, never "fixed".
// Before any row runs it checks: SHA256SUMS (every listed file, and no unlisted file outside tools/), the sidecar of every authored file, the
// SHA256SUMS of every reused corpus for each file it reads, the ordered id list and the per-(group, op, outcome) counts, known ops and path
// prefixes, and every LC restatement against ../oracles-lod/EXPECT.tsv. The LL inputs are rebuilt from the recipes of generated/GENERATED.tsv
// and their recorded size and SHA-256 asserted (so no row is skipped in a clean clone); positive LL results are compared by size and SHA-256.
// After the rows: S-1 on every positive view row that meets its conditions and S-2's divergence on LE13 (design 44 section 14).
// Output: one `MISMATCH\t<id>\t<detail>` line per failing row (the mutation harness attributes killers by these ids), then a summary.
// Usage: node scripts/corpus-igdm.mjs [corpusDir] [--verbose]       Exit 0 only when every check and all 164 rows pass.
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { canonicalBytesSigned, compareNodeRef, nodeRefFromWire } from "isongraph-visualize-scene-core/primitives";
import { verifyEnrichedScene } from "isongraph-visualize-igdm-core/scene";
import * as lod from "../dist/index.js";
import * as enr from "../dist/enriched.js";

const args = process.argv.slice(2);
const verbose = args.includes("--verbose");
const dir = resolve(args.find((a) => !a.startsWith("--")) ?? fileURLToPath(new URL("../../../fixtures/oracles-lod-igdm/", import.meta.url)));
const fixtures = resolve(dir, "..");
const NL = String.fromCharCode(10), TAB = String.fromCharCode(9);
const dec = (b) => new TextDecoder().decode(b);
const enc = (s) => new TextEncoder().encode(s);
const sha = (b) => createHash("sha256").update(b).digest("hex");
const canon = (v) => canonicalBytesSigned(v);
const problems = [];
const problem = (m) => problems.push(m);

// ---------------------------------------------------------------- integrity of what is read
const sums = (d) => {
  const p = join(d, "SHA256SUMS");
  const m = new Map();
  if (!existsSync(p)) return m;
  for (const l of readFileSync(p, "utf8").split(NL)) { const x = /^([0-9a-f]{64}) \*(.+)$/.exec(l); if (x) m.set(x[2], x[1]); }
  return m;
};
const own = sums(dir);
if (own.size === 0) problem("SHA256SUMS missing or empty");
for (const [p, h] of own) { const f = join(dir, p); if (!existsSync(f)) problem(`SHA256SUMS lists a missing file ${p}`); else if (sha(readFileSync(f)) !== h) problem(`SHA256SUMS: ${p} differs`); }
const walk = (d) => readdirSync(d).flatMap((e) => { const f = join(d, e); return statSync(f).isDirectory() ? walk(f) : [f]; });
for (const f of walk(dir)) {
  const p = relative(dir, f).replace(/\\/g, "/");
  if (p.startsWith("tools/") || p === "SHA256SUMS") continue;
  if (!own.has(p)) problem(`a file not listed in SHA256SUMS: ${p}`);
  const side = p.replace(/\.json$/, ".sha256");
  if (p.endsWith(".json") && !p.startsWith("generated/") && (!existsSync(join(dir, side)) || readFileSync(join(dir, side), "utf8") !== sha(readFileSync(f)) + NL)) problem(`sidecar of ${p} missing or wrong`);
}
const reused = new Map();
const PREFIXES = ["scenes/", "layouts/", "states/", "calls/", "expected/", "generated/", "../oracles/", "../oracles-lod/", "../oracles-igr-igdm/", "../oracles-igl-igdm/"];
/** Bytes of a cell path, hash-checked against the SHA256SUMS of the corpus that holds it. */
function read(p) {
  if (p === undefined || p === "-" || p === "") return undefined;
  if (!PREFIXES.some((x) => p.startsWith(x))) throw Object.assign(new Error(`unknown path prefix: ${p}`), { harness: true });
  if (p.startsWith("generated/")) return generatedInput(p);
  const b = new Uint8Array(readFileSync(join(dir, p)));
  if (p.startsWith("../")) {
    const [, corpus, ...rest] = p.split("/");
    if (!reused.has(corpus)) reused.set(corpus, sums(join(fixtures, corpus)));
    const want = reused.get(corpus).get(rest.join("/"));
    if (want !== undefined && want !== sha(b)) throw Object.assign(new Error(`${p} differs from its corpus's SHA256SUMS`), { harness: true });
    if (want === undefined) problem(`${p} is not listed in ${corpus}/SHA256SUMS`);
  }
  return b;
}

// ---------------------------------------------------------------- the generated LL inputs (44 section 16.3; recipes of generated/GENERATED.tsv)
const R0 = '{"igdm_payload_sha256":"0000000000000000000000000000000000000000000000000000000000000000","kind":"IGDC/1","payload_sha256":"e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"}';
const pad = (i, k) => String(i).padStart(k, "0");
const sref = (id) => `{"id":${JSON.stringify(`s:${id}`)},"type":"t"}`;
/** The V1a compilation of `nodes.t` / `id` / one id per line, plus R0 and the groups (each already a canonical JSON text, in id order). */
function v1aEnriched(ids, groups) {
  const source = `nodes.t${NL}id${NL}${ids.map((x) => x + NL).join("")}`;
  const nodes = ids.map((x) => `{"category":"t","label":${JSON.stringify(x)},"ref":${sref(x)}}`).join(",");
  return enc(`{"address_scheme":"igs-addr/1","edges":[],"enrichments":[${R0}],"extensions":["igs-igdm/1"],"graph":{"directed":true,"profile":"simple"},"groups":[${groups.join(",")}],"igs":"IGS/1","nodes":[${nodes}],"source":{"artifact_sha256":"${sha(enc(source))}","serialization_profile":"ison-v1"}}`);
}
const group = (o) => `{${o.collapsed ? '"collapsed":true,' : ""}"id":"${o.id}","intent":"${o.intent}","members":[${o.members.map(sref).join(",")}]${o.parent ? `,"parent":"${o.parent}"` : ""}}`;
const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
const nId = (i) => `n${pad(i, 6)}`;
const pairs = (count, collapsed) => range(0, count - 1).map((j) => group({ id: `c${pad(j, 5)}`, intent: "collapse", collapsed, members: [nId(2 * j), nId(2 * j + 1)] }));
const chain = (k, ids, collapsed, lastFrom) => range(1, k).map((i) => group({ id: `g${i}`, intent: "hierarchy", collapsed, parent: i > 1 ? `g${i - 1}` : undefined,
  members: lastFrom === undefined ? (i === k ? ids : []) : i < k ? [ids[i - 1]] : ids.slice(lastFrom) }));
const longIds = (extra0) => range(0, 99_999).map((i) => { let s = `n${pad(i, 6)}`.padEnd(44, "x"); if ((i >= 5 && i <= 10_946) || (extra0 && i === 0)) s += "x"; return s; });
const fixedLayout = (sceneBytes) => {
  const s = JSON.parse(dec(sceneBytes));
  const nodes = s.nodes.map((x, i) => `{"ref":${JSON.stringify(x.ref)},"x":${1000 * i},"y":0}`).join(",");
  return enc(`{"address_scheme":"igs-addr/1","igl":"IGL/1","nodes":[${nodes}],"policy":{"algorithm":"igl-fixed/1","config":{},"family":"FIXED"},"scale":1000,"scene_sha256":"${sha(sceneBytes)}"}`);
};
const LAYOUT_RECIPE = "computeEnrichedFixedLayout(scene, node i at (i, 0) layout units) = igl-fixed/1, x = 1000*i, y = 0, scene_sha256 = SHA-256(scene)";
const RECIPES = {
  LL01: ["V1a(nodes.t; id; n000000..n040001) + R0 + groups c00000..c20000 collapse, c{j} = {s:n(2j), s:n(2j+1)}, no collapsed", () => v1aEnriched(range(0, 40_001).map(nId), pairs(20_001, false))],
  LL02: ["V1a(nodes.t; id; n000000..n039999) + R0 + groups c00000..c19999 collapse, c{j} = {s:n(2j), s:n(2j+1)}, no collapsed; hull a = {s:n000000, s:n000001}",
    () => v1aEnriched(range(0, 39_999).map(nId), [group({ id: "a", intent: "hull", members: [nId(0), nId(1)] }), ...pairs(20_000, false)])],
  LL03: ["V1a(nodes.t; id; n000000..n083333) + R0 + hierarchy g1..g6, g(i) parent g(i-1), members [] except g6 = every node", () => { const ids = range(0, 83_333).map(nId); return v1aEnriched(ids, chain(6, ids, false)); }],
  LL04: ["V1a(nodes.t; id; n000000..n099999) + R0 + hierarchy g1..g5, g(i) parent g(i-1), members [] except g5 = every node", () => { const ids = range(0, 99_999).map(nId); return v1aEnriched(ids, chain(5, ids, false)); }],
  LL05: ["V1a(nodes.t; id; id(i) = n + 6 digits of i, right-padded with x to 44 characters, one more x for i in 5..10946 and for i = 0, i = 0..99999) + R0 + hierarchy g1..g5 collapsed true, g(i) parent g(i-1), g(i<5) = {node i-1}, g5 = nodes 4..99999",
    () => { const ids = longIds(true); return v1aEnriched(ids, chain(5, ids, true, 4)); }],
  LL06: ["V1a(nodes.t; id; id(i) = n + 6 digits of i, right-padded with x to 44 characters, one more x for i in 5..10946, i = 0..99999) + R0 + hierarchy g1..g5 collapsed true, g(i) parent g(i-1), g(i<5) = {node i-1}, g5 = nodes 4..99999",
    () => { const ids = longIds(false); return v1aEnriched(ids, chain(5, ids, true, 4)); }],
  LL07: ["V1a(nodes.t; id; n000000..n040001) + R0 + groups c00000..c20000 collapse collapsed true, c{j} = {s:n(2j), s:n(2j+1)}", () => v1aEnriched(range(0, 40_001).map(nId), pairs(20_001, true))],
  LL08: ["V1a(nodes.t; id; n000000..n083335) + R0 + hierarchy g1..g6 collapsed true, g(i) parent g(i-1), g(i<6) = {node i-1}, g6 = nodes 5..83335",
    () => { const ids = range(0, 83_335).map(nId); return v1aEnriched(ids, chain(6, ids, true, 5)); }],
};
const genTable = new Map();
{
  const lines = readFileSync(join(dir, "generated/GENERATED.tsv"), "utf8").split(NL).filter((l) => l !== "");
  if (lines.shift() !== ["id", "role", "recipe", "bytes", "sha256"].join(TAB)) problem("GENERATED.tsv: unexpected header");
  for (const l of lines) { const [id, role, recipe, bytes, h] = l.split(TAB); genTable.set(`${id} ${role}`, { recipe, bytes: Number(bytes), sha: h }); }
  for (const [id, [recipe]] of Object.entries(RECIPES)) if (genTable.get(`${id} scene`)?.recipe !== recipe) problem(`GENERATED.tsv: the ${id} scene recipe is not the one this runner builds`);
  for (const [k, v] of genTable) if (k.endsWith(" layout") && v.recipe !== LAYOUT_RECIPE) problem(`GENERATED.tsv: the ${k} recipe is not the one this runner builds`);
}
const genCache = new Map();
function generatedInput(p) {
  const m = /^generated\/(LL\d\d)\.(scene|layout)\.json$/.exec(p);
  if (!m) throw Object.assign(new Error(`not a generated input: ${p}`), { harness: true });
  if (genCache.has(p)) return genCache.get(p);
  const scene = genCache.get(`generated/${m[1]}.scene.json`) ?? RECIPES[m[1]][1]();
  const bytes = m[2] === "scene" ? scene : fixedLayout(scene);
  const want = genTable.get(`${m[1]} ${m[2]}`);
  if (!want || bytes.length !== want.bytes || sha(bytes) !== want.sha) throw Object.assign(new Error(`${p}: rebuilt ${bytes.length} bytes ${sha(bytes)}, GENERATED.tsv says ${want?.bytes} ${want?.sha}`), { harness: true });
  genCache.clear(); // one row at a time: keep at most the scene and the layout of the current row
  genCache.set(`generated/${m[1]}.scene.json`, scene);
  genCache.set(p, bytes);
  return bytes;
}

// ---------------------------------------------------------------- EXPECT.tsv: structure, pins, LC restatements
const lines = readFileSync(join(dir, "EXPECT.tsv"), "utf8").split(NL).filter((l) => l !== "");
const HEADER = ["id", "group", "op", "scene", "layout", "state", "input", "expected", "error", "note"];
if (lines.shift() !== HEADER.join(TAB)) problem("EXPECT.tsv: unexpected header");
const rows = lines.map((l) => Object.fromEntries(HEADER.map((h, i) => [h, l.split(TAB)[i] ?? "-"])));
const ids = (p, a, b) => range(a, b).map((i) => `${p}${pad(i, 2)}`);
const ORDER = [...ids("LW", 1, 4), ...ids("LE", 1, 14), ...ids("LG", 1, 23), ...ids("LS", 1, 29), ...ids("LF", 1, 19), ...ids("LR", 1, 6), ...ids("LM", 1, 7), ...ids("LB", 1, 4),
  ...ids("LX", 1, 6), ...ids("LC", 1, 8), ...ids("LO", 1, 17), ...ids("LH", 1, 10), "LS30", "LE15", ...ids("LA", 1, 7), ...ids("LL", 1, 8)];
if (JSON.stringify(rows.map((r) => r.id)) !== JSON.stringify(ORDER)) problem("EXPECT.tsv: the ordered id list is not the pinned one (164 ids of 44 section 16.4)");
const COUNTS = {
  "LA glyphs ok": 7, "LB ops ok": 4, "LC edge ok": 1, "LC suggest ok": 1, "LC view error": 2, "LC view ok": 4, "LE view ok": 14, "LF level error": 7, "LF level ok": 12,
  "LG catalog error": 2, "LG catalog ok": 21, "LH hidden error": 3, "LH hidden ok": 7, "LH initial ok": 1, "LH view ok": 1, "LL catalog error": 2, "LL catalog ok": 2,
  "LL initial error": 3, "LL initial ok": 1, "LM conserve error": 1, "LM conserve ok": 1, "LM edge ok": 2, "LM project ok": 1, "LM resolve error": 1, "LM resolve ok": 1,
  "LO catalog error": 4, "LO catalog ok": 1, "LO initial error": 4, "LO initial ok": 1, "LO level error": 2, "LO view error": 4, "LO view ok": 1, "LR suggest error": 2,
  "LR suggest ok": 4, "LS initial error": 7, "LS initial ok": 22, "LW catalog ok": 1, "LW initial ok": 1, "LW level ok": 1, "LW view ok": 1, "LX core-conserve error": 1,
  "LX core-edge error": 1, "LX core-suggest error": 1, "LX core-view error": 2, "LX view error": 1,
};
const counts = {};
for (const r of rows) { const k = `${r.group} ${r.op} ${r.error === "-" ? "ok" : "error"}`; counts[k] = (counts[k] ?? 0) + 1; if ((r.expected === "-") === (r.error === "-")) problem(`${r.id}: exactly one of expected and error must be set`); }
if (JSON.stringify(Object.entries(counts).sort()) !== JSON.stringify(Object.entries(COUNTS).sort())) problem(`per-(group, op, outcome) counts differ from the pinned ones: ${JSON.stringify(counts)}`);
const OPS = ["view", "hidden", "glyphs", "suggest", "edge", "conserve", "catalog", "initial", "level", "ops", "project", "resolve", "core-view", "core-suggest", "core-edge", "core-conserve"];
for (const r of rows) {
  if (!OPS.includes(r.op)) problem(`${r.id}: unknown op ${r.op}`);
  for (const c of ["scene", "layout", "state", "input", "expected"]) if (r[c] !== "-" && !PREFIXES.some((x) => r[c].startsWith(x))) problem(`${r.id}: unknown path prefix ${r[c]}`);
}
{
  const ol = readFileSync(join(fixtures, "oracles-lod", "EXPECT.tsv"), "utf8").split(/\r?\n/).filter((l) => l !== "");
  const oh = ol.shift().split(TAB);
  const old = new Map(ol.map((l) => { const f = l.split(TAB); return [f[0], Object.fromEntries(oh.map((h, i) => [h, f[i] ?? ""]))]; }));
  const via = (p) => (p === "-" || p === "" ? "-" : `../oracles-lod/${p}`);
  for (const r of rows.filter((x) => x.group === "LC")) {
    const m = /restates oracles-lod (\S+)/.exec(r.note);
    const o = m && old.get(m[1]);
    if (!o) { problem(`${r.id}: no oracles-lod row named in its note`); continue; }
    for (const c of ["scene", "layout", "state", "input", "expected"]) if (r[c] !== via(o[c])) problem(`${r.id}: ${c} ${r[c]} is not oracles-lod ${m[1]}'s ${o[c]}`);
    if ((r.error === "-" ? "" : r.error) !== (o.error ?? "")) problem(`${r.id}: error ${r.error} is not oracles-lod ${m[1]}'s ${o.error}`);
  }
}

// ---------------------------------------------------------------- the rows
const errString = (e) => {
  if (e instanceof lod.LODError) return `${e.code}/${e.reason ?? ""}`;
  if (e instanceof lod.IgsError) return `IGS:${e.code}/${e.reason ?? ""}`;
  if (e instanceof lod.LayoutError) return `LAYOUT:${e.code}/${e.reason ?? ""}`;
  if (e instanceof TypeError) return "TypeError";
  return `OTHER:${e?.name}:${String(e?.message).slice(0, 200)}`;
};
const findBundle = (view, a) => view.aggregate_edges?.find?.((b) => JSON.stringify(b.src) === JSON.stringify(a.src) && JSON.stringify(b.tgt) === JSON.stringify(a.tgt)) ?? { src: a.src, tgt: a.tgt };

async function run(r) {
  const scene = read(r.scene), layout = read(r.layout), state = read(r.state);
  const callBytes = read(r.input);
  const c = callBytes ? JSON.parse(dec(callBytes)) : { args: {} };
  const a = c.args, options = c.options;
  const derived = async () => (await enr.deriveEnrichedView(scene, layout, state)).view;
  switch (r.op) {
    case "view": return (await enr.deriveEnrichedView(scene, layout, state, options)).viewBytes;
    case "hidden": return canon(await enr.deriveDeclaredHidden(scene, options));
    case "glyphs": {
      const view = await derived();
      return canon(enr.aggregateGlyphs(view, await enr.enrichedGroupCatalog(scene), await enr.deriveDeclaredHidden(scene), await enr.deriveLevelFilter(scene, a.level), a.base));
    }
    case "suggest": return canon(await enr.suggestEnrichedGroups(scene, a.rules, options));
    case "edge": { const view = a.view ?? (await derived()); return canon({ edges: await enr.resolveEnrichedAggregateEdge(scene, view, findBundle(view, a), options) }); }
    case "conserve": { await enr.checkEnrichedViewConservation(scene, a.view ?? (await derived()), options); return canon({ ok: true }); }
    case "catalog": return canon(await enr.enrichedGroupCatalog(scene, options));
    case "initial": return lod.serializeLODState(await enr.initialEnrichedLODState(scene, layout, a, options));
    case "level": return canon(await enr.deriveLevelFilter(scene, a.level, options));
    case "ops": {
      let s = JSON.parse(dec(state));
      let wrapper;
      for (const op of a.ops) {
        wrapper = undefined;
        const x = op.args ?? {};
        switch (op.api) {
          case "collapseGroup": s = lod.collapseGroup(s, x.group); break;
          case "expandGroup": { const e = await lod.expandGroup(s, x.target); s = e.state; wrapper = e.removed; break; }
          case "replaceGroups": s = lod.replaceGroups(s, x.groups); break;
          case "setPinned": s = lod.setPinned(s, x.refs); break;
          case "withZoom": s = lod.withZoom(s, x.zoom_milli); break;
          case "withLayout": s = lod.withLayout(s, x.layout_sha256); break;
          default: throw Object.assign(new Error(`unknown builder ${op.api}`), { harness: true });
        }
      }
      return wrapper !== undefined ? canon({ removed: wrapper, state: s }) : lod.serializeLODState(s);
    }
    case "project": return canon({ refs: lod.projectToView(await derived(), a.refs) });
    case "resolve": return canon({ refs: lod.resolveFromView(await derived(), a.refs) });
    case "core-view": return (await lod.deriveView(scene, layout, state, options)).viewBytes;
    case "core-suggest": return canon(await lod.suggestGroups(scene, a.rules, options));
    case "core-edge": { const view = a.view; return canon({ edges: await lod.resolveAggregateEdge(scene, view, findBundle(view, a), options) }); }
    case "core-conserve": { await lod.checkViewConservation(scene, a.view, options); return canon({ ok: true }); }
    default: throw Object.assign(new Error(`unknown op ${r.op}`), { harness: true });
  }
}

const results = new Map();
const tally = { ok: 0, mismatch: 0 };
const t0 = Date.now();
if (problems.length === 0) {
  for (const r of rows) {
    let got, err;
    try { got = await run(r); } catch (e) { err = e; }
    let detail;
    if (err?.harness) { problem(`${r.id}: ${err.message}`); detail = `harness: ${err.message}`; }
    else if (r.error !== "-") { const g = err === undefined ? "no error" : errString(err); if (g !== r.error) detail = `want ${r.error}  got ${g}`; }
    else if (err !== undefined) detail = `unexpected error ${errString(err)}`;
    else if (r.expected.startsWith("generated/")) {
      const m = /^generated\/(LL\d\d)\./.exec(r.expected);
      const want = genTable.get(`${m?.[1]} expected`);
      if (!want || got.length !== want.bytes || sha(got) !== want.sha) detail = `got ${got.length} bytes ${sha(got)}; GENERATED.tsv says ${want?.bytes} ${want?.sha}`;
    } else {
      const want = read(r.expected);
      if (dec(got) !== dec(want)) {
        const x = dec(got), y = dec(want);
        let i = 0;
        while (i < x.length && i < y.length && x[i] === y[i]) i++;
        detail = `bytes differ (got ${got.length}, want ${want.length}) at ${i}: got ${JSON.stringify(x.slice(Math.max(0, i - 30), i + 50))} want ${JSON.stringify(y.slice(Math.max(0, i - 30), i + 50))}`;
      }
    }
    results.set(r.id, detail === undefined ? "ok" : detail);
    if (detail === undefined) tally.ok++; else tally.mismatch++;
    if (verbose) console.log(`${detail === undefined ? "ok" : "MISMATCH"}${TAB}${r.id}${detail ? TAB + detail : ""}`);
    genCache.clear();
  }
}

// ---------------------------------------------------------------- S-1 / S-2 (design 44 section 14; the map M written from the text)
const S1_ROWS = ["LW03", "LE01", "LE02", "LE03", "LE04", "LE05", "LE06", "LE07", "LE08", "LE09", "LE10", "LE11", "LE12", "LE14", "LE15", "LO07"];
const cmpRef = (x, y) => compareNodeRef(nodeRefFromWire(x), nodeRefFromWire(y));
/** M; the ids of nested (not emitted) aggregates in children[] come from the state's groups: id over H(P) -> id over H(E). */
async function mapM(vp, hP, hE, hL, hS, groups) {
  const v = JSON.parse(JSON.stringify(vp));
  v.scene_sha256 = hE; v.layout_sha256 = hL; v.state_sha256 = hS;
  const map = new Map();
  for (const g of groups) map.set(await lod.deriveAggregateId(hP, g.members), await lod.deriveAggregateId(hE, g.members));
  for (const a of v.aggregates) if (map.get(a.id) !== await lod.deriveAggregateId(hE, [...a.hidden, ...(a.exposed ?? [])].sort(cmpRef))) throw new Error(`S-1: ${a.id} is not the id of a state group`);
  for (const a of v.aggregates) { a.id = map.get(a.id); if (a.children) a.children = a.children.map((x) => map.get(x)).sort(); }
  v.aggregates.sort((x, y) => (x.id < y.id ? -1 : x.id > y.id ? 1 : 0));
  const n = v.nodes.length + v.aggregates.reduce((s, a) => s + a.hidden.length, 0);
  const nodeRank = new Map([...v.nodes.map((x) => x.ref), ...v.aggregates.flatMap((a) => a.hidden)].sort(cmpRef).map((x, i) => [JSON.stringify([x.type, x.id]), i]));
  const aggRank = new Map(v.aggregates.map((a, j) => [a.id, n + j]));
  const rank = (x) => ("agg" in x ? aggRank.get(x.agg) : nodeRank.get(JSON.stringify([x.type, x.id])));
  v.aggregate_edges = v.aggregate_edges.map((b) => {
    const src = "agg" in b.src ? { agg: map.get(b.src.agg) } : b.src, tgt = "agg" in b.tgt ? { agg: map.get(b.tgt.agg) } : b.tgt;
    return !v.directed && rank(src) > rank(tgt) ? { ...b, src: tgt, tgt: src } : { ...b, src, tgt };
  }).sort((x, y) => rank(x.src) - rank(y.src) || rank(x.tgt) - rank(y.tgt));
  return v;
}
async function strip(id) {
  const r = rows.find((x) => x.id === id);
  const E = read(r.scene), LE = read(r.layout), SE = read(r.state);
  const P = (await verifyEnrichedScene(E)).coreSceneBytes;
  const lp = JSON.parse(dec(LE)); lp.scene_sha256 = sha(P);
  const LP = canon(lp);
  const sp = (await lod.verifyLODState(SE)).state;
  const SP = lod.serializeLODState({ ...sp, scene_sha256: sha(P), layout_sha256: sha(LP) });
  const VP = (await lod.deriveView(P, LP, SP)).view;
  return { enriched: dec((await enr.deriveEnrichedView(E, LE, SE)).viewBytes), mapped: dec(lod.serializeView(await mapM(VP, sha(P), sha(E), sha(LE), sha(SE), sp.collapsed))) };
}
if (problems.length === 0) {
  for (const id of S1_ROWS) {
    try { const s = await strip(id); if (s.enriched !== s.mapped && results.get(id) === "ok") { results.set(id, "S-1 fails: M(projection's view) differs"); tally.ok--; tally.mismatch++; } }
    catch (e) { if (results.get(id) === "ok") { results.set(id, `S-1: ${errString(e)}`); tally.ok--; tally.mismatch++; } }
  }
  try { const s = await strip("LE13"); if (s.enriched === s.mapped && results.get("LE13") === "ok") { results.set("LE13", "S-2: no divergence"); tally.ok--; tally.mismatch++; } }
  catch (e) { if (results.get("LE13") === "ok") { results.set("LE13", `S-2: ${errString(e)}`); tally.ok--; tally.mismatch++; } }
}

console.log(`corpus ${dir}`);
for (const p of problems) console.log(`PROBLEM${TAB}${p}`);
for (const [id, d] of results) if (d !== "ok") console.log(`MISMATCH${TAB}${id}${TAB}${d}`);
console.log(`rows ${rows.length}: ok ${tally.ok}, mismatch ${tally.mismatch}, not run ${rows.length - tally.ok - tally.mismatch}; problems ${problems.length} (${Math.round((Date.now() - t0) / 1000)} s)`);
process.exit(problems.length === 0 && tally.mismatch === 0 && tally.ok === rows.length ? 0 : 1);
