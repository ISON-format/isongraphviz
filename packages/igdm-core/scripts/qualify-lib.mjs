// scripts/qualify-lib.mjs — the Route B qualification record of design 39 section 11.2 (IGDC/1 section 7, IGAR/1 section 8 gate item 3).
// Executes the vendored Ext manifests (vectors/igs-addr, igdc1, igar1 at 86c463f) by `op`; an unknown op/kind FAILS; per-(set, op, expect)
// counts are pinned so no row can be dropped silently; every claimed reject row must produce exactly its (code, step). Python-only rows are
// listed, not claimed. The manifests are read with the port's own ISON parser.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const sha = (b) => createHash("sha256").update(b).digest("hex");
export const EXT_COMMIT = "86c463f80e4fe223c81bd6a9eadf6a8b7cfec860";
export const PINNED = {
  "igs-addr": { vectors: 71, edges: 19, order: 33, edge_order: 11, twins: 8 },
  igdc1: { "consume:ok": 19, "consume:reject": 7, "verify:ok": 1, "verify:reject": 53, "derivation:reject": 6 },
  igar1: { "issue:ok": 14, "inspect:ok": 5, "inspect:reject": 38, "subject:ok": 2, "subject:reject": 6, "policy:ok": 1, "policy:reject": 8, "authorize:ok": 1,
    "authorize:reject": 10, "recompute:ok": 3, "recompute:reject": 7, "profile:ok": 3, "profile:reject": 14, "policyfile:ok": 2, "policyfile:reject": 8 },
};
const NOT_CLAIMED = {
  "igdc1:consume:reject": "IGX/1 / IGDM/1 verification of binding and payload (V*, D*, P0): Python reference only; Visualize never parses them",
  "igdc1:derivation:reject": "C4 derivation: Python reference only (IGDC section 4)",
  "igar1:recompute": "R6 recompute: Python reference only (IGAR section 3)",
  "igar1:profile": "IGAR-PROFILE/1 reading: R6 domain; Visualize never reads a verifier profile (design 5.8)",
};
const LIMIT_NAMES = { max_payload_bytes: "maxPayloadBytes", max_rows_per_table: "maxRowsPerTable", max_group_depth: "maxGroupDepth" };

function cellValue(c) {
  switch (c.t) { case "null": return null; case "int": return c.v; case "float": return c.v; case "nested": throw new Error("nested manifest cell"); default: return c.v; }
}
/** Rows of every table of a manifest, as plain objects (`int` cells stay bigint). */
function manifest(loads, path) {
  const doc = loads(readFileSync(path, "utf8"));
  const out = {};
  for (const b of doc.blocks) if (b.kind === "table") out[b.name] = b.rows.map((r) => Object.fromEntries([...r].map(([k, v]) => [k, cellValue(v)])));
  return out;
}
/** Typed literal of vectors/igs-addr (Ext `lit`): the TYPE is stated, never inferred from the digits. */
function lit(s) {
  const k = s.indexOf(":");
  const kind = s.slice(0, k), rest = s.slice(k + 1);
  switch (kind) {
    case "int": return BigInt(rest);
    case "str": return rest;
    case "bool": return rest === "true";
    case "float": return Number(rest);
    case "null": return null;
    case "surrogate": return String.fromCharCode(parseInt(rest, 16));
    case "tagged": return rest;
    case "tagged-lone": return "s:" + String.fromCharCode(parseInt(rest, 16));
    default: throw new Error(`unknown typed literal ${s}`);
  }
}
const nodeIdOf = (v) => (typeof v === "bigint" ? { kind: "int", value: v } : { kind: "str", value: v });
const sameTyped = (id, v) => (typeof v === "bigint" ? id.kind === "int" && id.value === v : typeof v === "string" && id.kind === "str" && id.value === v);

function detailOf(d) {
  const out = { flags: new Set() };
  for (let item of (d ?? "").split(";")) {
    item = item.trim();
    const head = item.split(":")[0];
    if ((head === "limits" || head === "pins") && item.includes(":")) out[head] = item.slice(head.length + 1);
    else if (item.includes("=")) out[item.slice(0, item.indexOf("="))] = item.slice(item.indexOf("=") + 1);
    else if (item === "igdc") out.flags.add("igdc");
  }
  return out;
}
function limitsOf(d) {
  if (d.limits === undefined) return undefined;
  const [name, num] = d.limits.split("=");
  if (!(name in LIMIT_NAMES)) throw new Error(`unknown limit ${name}`);
  return { [LIMIT_NAMES[name]]: Number(num) };
}

/** Runs `fn`; a reject row passes iff an IgdmError with exactly (code, step) is raised. Returns null when the row passed, else a problem. */
async function outcome(api, fn, expect, code, step) {
  try { await fn(); } catch (e) {
    if (expect === "ok") return `raised ${e instanceof api.IgdmError ? `${e.code} ${e.step}` : String(e)}`;
    if (!(e instanceof api.IgdmError)) return `raised ${String(e)}, not an IgdmError`;
    return e.code === code && e.step === step ? null : `got ${e.code} ${e.step}, want ${code} ${step}`;
  }
  return expect === "ok" ? null : `passed, want ${code} ${step}`;
}

/**
 * mods = { api, loads, address: { nodeAddress, edgeAddress, TwinGuard }, canonicalBytes, pyRepr }; extDir = .../ext/86c463f; corpusDir for
 * the group M cross-reference of `consume · ok`. Returns { rows: [{ set, op, expect, id, claimed, ok, problem }] }.
 */
export async function runQualification(mods, extDir, corpusDir) {
  const { api, loads, address } = mods;
  const rows = [];
  const add = (set, op, expect, id, claimed, problem, reason) => rows.push({ set, op, expect, id, claimed, ok: problem === null, problem, reason });

  // ---------------------------------------------------------------- igs-addr (142 rows, all claimed)
  const A = join(extDir, "vectors", "igs-addr");
  const T = manifest(loads, join(A, "manifest.ison"));
  for (const r of T.vectors) {
    const rej = r.expect.startsWith("reject:") ? r.expect.slice(7) : null;
    let fn;
    if (r.kind === "tag") fn = () => {
      const v = lit(r.input), got = api.tagId(v);
      if (rej === null) { if (got !== r.expect) throw new Error(`tag ${got}`); if (!sameTyped(api.parseId(r.expect), v)) throw new Error("not lossless"); }
    };
    else if (r.kind === "parse") fn = () => { const got = api.parseId(lit(r.input)); if (rej === null && !sameTyped(got, lit(r.expect))) throw new Error("value differs"); };
    else if (r.kind === "node_type") fn = () => address.nodeAddress(lit(r.input), 1n);
    else if (r.kind === "relation") fn = () => address.edgeAddress({ srcType: "t", srcId: 1n, rel: lit(r.input), tgtType: "t", tgtId: 2n, ord: "0" }, { directed: true, multigraph: false });
    else { add("igs-addr", `vectors/${r.kind}`, rej ? "reject" : "ok", r.id, true, `unknown kind ${r.kind}`); continue; }
    add("igs-addr", `vectors/${r.kind}`, rej ? "reject" : "ok", r.id, true, await outcome(api, fn, rej ? "reject" : "ok", rej, "C2"));
  }
  for (const r of T.edges) {
    const rej = r.expect.startsWith("reject:") ? r.expect.slice(7) : null;
    const fn = () => {
      const got = address.edgeAddress({ srcType: r.source_type, srcId: lit(r.source_id), rel: r.relation, tgtType: r.target_type, tgtId: lit(r.target_id), ord: r.ordinal },
        { directed: r.directed === "true", multigraph: r.multigraph === "true" });
      if (rej === null && (got.srcTagged !== r.expect_source || got.tgtTagged !== r.expect_target || got.ord !== r.ordinal)) throw new Error("addresses differ");
    };
    add("igs-addr", "edges", rej ? "reject" : "ok", r.id, true, await outcome(api, fn, rej ? "reject" : "ok", rej, "C2"));
  }
  const grouped = (list) => { const m = new Map(); for (const r of list) { if (!m.has(r.id)) m.set(r.id, []); m.get(r.id).push(r); } return m; };
  const cp = (a, b) => Buffer.compare(Buffer.from(a, "utf8"), Buffer.from(b, "utf8"));       // code-point (UTF-8 byte) order of the text
  for (const [id, list] of grouped(T.order)) {
    let problem = null;
    try {
      const items = list.map((r) => ({ type: r.node_type, tagged: api.tagId(lit(r.node_id)), pos: Number(r.position) }));
      const sem = [...items].reverse().sort((a, b) => api.compareTypedNode({ type: a.type, id: api.parseId(a.tagged) }, { type: b.type, id: api.parseId(b.tagged) }));
      if (sem.map((x) => x.pos).join() !== items.map((_, i) => i).join()) problem = "semantic order differs from the stated positions";
      const trap = [...new Set(list.map((r) => r.trap))];
      const same = (o) => o.map((x) => x.pos).join() === sem.map((x) => x.pos).join();
      if (trap.length !== 1) problem ??= "several traps";
      else if (trap[0] === "text" && same([...items].sort((a, b) => cp(a.type, b.type) || cp(a.tagged, b.tagged)))) problem ??= "text order equals semantic order";
      else if (trap[0] === "utf16" && same([...items].sort((a, b) => (a.type < b.type ? -1 : a.type > b.type ? 1 : a.tagged < b.tagged ? -1 : a.tagged > b.tagged ? 1 : 0)))) problem ??= "UTF-16 order equals semantic order";
      else if (!["text", "utf16", "none"].includes(trap[0])) problem ??= `unknown trap ${trap[0]}`;
    } catch (e) { problem = String(e); }
    for (const r of list) add("igs-addr", "order", "ok", `${id}#${r.position}`, true, problem);
  }
  for (const [id, list] of grouped(T.edge_order)) {
    let problem = null;
    try {
      const items = list.map((r) => ({ e: { src: { type: r.source_type, id: api.parseId(api.tagId(lit(r.source_id))) }, rel: r.relation,
        tgt: { type: r.target_type, id: api.parseId(api.tagId(lit(r.target_id))) }, ord: r.ordinal }, pos: Number(r.position) }));
      const sem = [...items].reverse().sort((a, b) => api.compareTypedEdge(a.e, b.e));
      if (sem.map((x) => x.pos).join() !== items.map((_, i) => i).join()) problem = "semantic edge order differs from the stated positions";
    } catch (e) { problem = String(e); }
    for (const r of list) add("igs-addr", "edge_order", "ok", `${id}#${r.position}`, true, problem);
  }
  for (const r of T.twins) {
    const rej = r.expect.startsWith("reject:") ? r.expect.slice(7) : null;
    const g = new address.TwinGuard();
    const fn = () => { g.see({ type: r.type_a, id: nodeIdOf(lit(r.id_a)) }, "a"); g.see({ type: r.type_b, id: nodeIdOf(lit(r.id_b)) }, "b"); };
    add("igs-addr", "twins", rej ? "reject" : "ok", r.id, true, await outcome(api, fn, rej ? "reject" : "ok", rej, "C2"));
  }

  // ---------------------------------------------------------------- igdc1 (verify 54 and consume·ok 19 claimed; consume·reject 7, derivation 6 listed)
  const C = join(extDir, "vectors", "igdc1");
  const cread = (p) => new Uint8Array(readFileSync(join(C, p)));
  const mRows = new Map();
  for (const line of readFileSync(join(corpusDir, "EXPECT.tsv"), "utf8").split("\n").slice(1)) {
    const c = line.split("\t");
    if (c[1] === "M") mRows.set(c[12], c[10]);
  }
  for (const r of manifest(loads, join(C, "manifest.ison")).vectors) {
    const lim = limitsOf(detailOf(r.detail));
    const opts = lim ? { limits: lim } : undefined;
    if (r.op === "verify") add("igdc1", "verify", r.expect, r.id, true, await outcome(api, () => api.readHintSet(cread(r.hints), opts), r.expect, r.code, r.step));
    else if (r.op === "consume" && r.expect === "ok") {
      const fn = () => {
        const h = api.readHintSet(cread(r.hints), opts);
        const expected = mRows.get(r.id);
        if (expected === undefined) throw new Error(`no group M row for ${r.id}`);
        const cell = (c) => (c.t === "int" ? { t: "int", v: c.v.toString() } : c.t === "float" ? { t: "float", v: mods.pyRepr(c.v), text: c.text } : c.t === "null" ? { t: "null" } : { t: c.t, v: c.v });
        const row = (x) => Object.fromEntries(Object.entries(x).map(([k, v]) => [k, cell(v)]));
        const got = mods.canonicalBytes({ meta: row(h.meta), layout: row(h.layout), nodes: h.nodes.map(row), edges: h.edges.map(row), groups: h.groups.map(row), members: h.members.map(row) });
        if (Buffer.compare(Buffer.from(got), readFileSync(join(corpusDir, expected))) !== 0) throw new Error("typed-cell model differs from ison-py's (group M)");
      };
      add("igdc1", "consume", "ok", r.id, true, await outcome(api, fn, "ok"));
    } else if ((r.op === "consume" && r.expect === "reject") || r.op === "derivation") add("igdc1", r.op, r.expect, r.id, false, null, NOT_CLAIMED[`igdc1:${r.op}:${r.expect}`]);
    else add("igdc1", r.op, r.expect, r.id, true, `unknown op ${r.op}`);
  }

  // ---------------------------------------------------------------- igar1 (inspect, subject, policy, policyfile, authorize claimed; issue cross-checked)
  const G = join(extDir, "vectors", "igar1");
  const rd = (p) => (p === null ? null : new Uint8Array(readFileSync(join(G, p))));
  for (const r of manifest(loads, join(G, "manifest.ison")).vectors) {
    const d = detailOf(r.detail);
    const lim = limitsOf(d);
    const opts = lim ? { limits: lim } : undefined;
    let fn = null;
    switch (r.op) {
      case "inspect": fn = () => api.inspectReceipt(rd(r.receipt), opts); break;
      case "subject": fn = () => api.checkSubject(api.inspectReceipt(rd(r.receipt)), { target: rd(r.target), binding: rd(r.binding), payload: rd(r.payload), igdc: rd(r.igdc) }); break;
      case "policy": fn = () => api.qualifyPolicy(api.inspectReceipt(rd(r.receipt)), api.TrustPolicy.fromIson(rd(r.policy))); break;
      case "policyfile": fn = () => api.TrustPolicy.fromIson(rd(r.policy), opts); break;
      case "authorize": fn = () => {
        const raw = rd(r.receipt);
        const pins = { receipt: api.DeliveryPins.of(sha(raw)), other: api.DeliveryPins.of("a".repeat(64)), empty: api.DeliveryPins.of() }[d.pins];
        if (pins === undefined) throw new Error(`unknown pins ${d.pins}`);
        return api.authorizeHints(raw, { pins, target: rd(r.target), binding: rd(r.binding), payload: rd(r.payload), igdc: rd(r.igdc), policy: api.TrustPolicy.fromIson(rd(r.policy)), limits: lim });
      }; break;
      case "issue": fn = () => api.checkSubject(api.inspectReceipt(rd(r.receipt)), { target: rd(r.target), binding: rd(r.binding), payload: rd(r.payload), igdc: rd(r.igdc) }); break;
      case "recompute": case "profile": add("igar1", r.op, r.expect, r.id, false, null, NOT_CLAIMED[`igar1:${r.op}`]); continue;
      default: add("igar1", r.op, r.expect, r.id, true, `unknown op ${r.op}`); continue;
    }
    add("igar1", r.op, r.expect, r.id, r.op === "issue" ? "cross-check" : true, await outcome(api, fn, r.expect, r.code, r.step));
  }
  return { rows };
}

/** Pinned per-(set, op, expect) counts: a missing or extra row is a failure. */
export function countProblems(rows) {
  const problems = [];
  const got = { "igs-addr": {}, igdc1: {}, igar1: {} };
  for (const r of rows) {
    const key = r.set === "igs-addr" ? r.op.split("/")[0] : `${r.op}:${r.expect}`;
    got[r.set][key] = (got[r.set][key] ?? 0) + 1;
  }
  for (const [set, want] of Object.entries(PINNED)) if (JSON.stringify(Object.entries(got[set]).sort()) !== JSON.stringify(Object.entries(want).sort())) problems.push(`${set}: counts ${JSON.stringify(got[set])} != pinned ${JSON.stringify(want)}`);
  return problems;
}

/** The record test/QUALIFICATION.md, deterministic text. */
export function renderRecord({ rows }, facts) {
  const L = [];
  const claimed = rows.filter((r) => r.claimed === true), cross = rows.filter((r) => r.claimed === "cross-check"), listed = rows.filter((r) => r.claimed === false);
  const failed = claimed.concat(cross).filter((r) => !r.ok);
  const tally = new Map();
  for (const r of rows) {
    const k = `${r.set} | ${r.op} | ${r.expect}`;
    const t = tally.get(k) ?? { claim: r.claimed === true ? "claimed" : r.claimed === false ? "not claimed" : "cross-check", n: 0, pass: 0, fail: 0 };
    t.n++; if (r.claimed !== false) { if (r.ok) t.pass++; else t.fail++; }
    tally.set(k, t);
  }
  L.push("# Route B qualification record — `isongraph-visualize-igdm-core`", "");
  L.push("Generated by `scripts/qualify-lib.mjs` (`test/qualification.test.ts` asserts this file equals the generated text). Design 39 section 11.2; IGDC/1 section 7; IGAR/1 section 8 gate item 3.", "");
  L.push("| Fact | Value |", "|---|---|");
  L.push("| Route | B (TypeScript reader of IGDC/1 hint documents and IGAR/1 receipts; no Python at run time) |");
  L.push(`| Ext commit of the vectors | \`${EXT_COMMIT}\` (copied byte for byte from \`fixtures/oracles-igdm/ext/86c463f/\`) |`);
  L.push("| Reference interpreter | CPython 3.12 (unicodedata 15.0.0), OD-14 |");
  L.push(`| sha256 of \`src/ison/unicode-cpython312.ts\` | \`${facts.tablesSha}\` |`);
  for (const [set, d] of Object.entries(facts.sums)) L.push(`| \`vectors/${set}/SHA256SUMS\` sha256 | \`${d}\` |`);
  L.push("", "## Per-(set, op, expect) counts", "", "| Set | Op | Expect | Claim | Rows | Passed | Failed |", "|---|---|---|---|---|---|---|");
  for (const [k, t] of [...tally].sort((a, b) => (a[0] < b[0] ? -1 : 1))) {
    const [set, op, expect] = k.split(" | ");
    L.push(`| ${set} | ${op} | ${expect} | ${t.claim} | ${t.n} | ${t.claim === "not claimed" ? "-" : t.pass} | ${t.claim === "not claimed" ? "-" : t.fail} |`);
  }
  L.push("", `Totals: **${claimed.length} rows claimed** (${claimed.filter((r) => r.ok).length} passed, ${claimed.filter((r) => !r.ok).length} failed), ${cross.length} cross-checked (${cross.filter((r) => r.ok).length} passed: the expected receipt of each \`issue\` row passes R0-R3; issuing is not claimed), ${listed.length} not claimed; ${rows.length} rows.`);
  L.push("", failed.length === 0 ? "**Every claimed row passes: \"IGDC/1 consumption complete\" and \"browser admission complete\" may be claimed for Route B at this pin.**" : `**${failed.length} claimed row(s) FAIL: no completeness claim is made.**`);
  if (failed.length > 0) { L.push(""); for (const r of failed) L.push(`- FAIL ${r.set} ${r.op} ${r.id}: ${r.problem}`); }
  L.push("", "## Not claimed (Python reference only)", "", "| Set | Op | Expect | Id | Reason |", "|---|---|---|---|---|");
  for (const r of listed) L.push(`| ${r.set} | ${r.op} | ${r.expect} | \`${r.id}\` | ${r.reason} |`);
  L.push("", "## The reader's own rows", "");
  L.push(`- Hazard rows (group H of \`fixtures/oracles-igdm\`, corpus digest \`${facts.corpusDigest}\`): ${facts.h.ok} of ${facts.h.rows} pass.`);
  L.push(`- Differential tier (group D): ${facts.d}`);
  L.push("");
  return L.join("\n");
}
