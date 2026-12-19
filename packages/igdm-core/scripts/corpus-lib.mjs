// scripts/corpus-lib.mjs — runs every row of the independent oracle corpus fixtures/oracles-igdm/ (design 39 section 11.3) against an
// igdm-core module object (the built dist, or src under vitest). It only READS the corpus; a mismatch is reported, never "fixed".
// Claimed per row (corpus README): status, code, step, reason and every expected file; `field` only where field_claimed = yes.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";

export const CORPUS_DIGEST = "e55a27d15cdfcd82b27931b8fed544b8f008e5d8ca0dd19d6192fea3bf5eb1e2";
export const GROUP_COUNTS = { M: 19, H: 585, S: 61, A: 28, C: 68, V: 92 };
export const KNOWN_OPS = ["model", "read-hints", "read-receipt", "read-policy", "read-pins", "build-pins", "address", "qualify-policy", "consume", "api", "verify-scene"];

const NONE = "-";
const unescape = (s) => s.replace(/\\(\\|u[0-9a-fA-F]{4})/g, (_, x) => (x === "\\" ? "\\" : String.fromCharCode(parseInt(x.slice(1), 16))));
const sha256 = (b) => createHash("sha256").update(b).digest("hex");

/** Verify SHA256SUMS (every file) and the pinned digest of SHA256SUMS itself. Returns a list of problems (empty when intact). */
export function verifyCorpusSums(dir) {
  const problems = [];
  const sums = readFileSync(join(dir, "SHA256SUMS"));
  if (sha256(sums) !== CORPUS_DIGEST) problems.push(`sha256(SHA256SUMS) is ${sha256(sums)}, pinned ${CORPUS_DIGEST}`);
  for (const line of sums.toString("utf8").split("\n")) {
    if (line === "") continue;
    const m = /^([0-9a-f]{64}) [ *](.+)$/.exec(line);
    if (!m) { problems.push(`bad SHA256SUMS line ${line}`); continue; }
    let got;
    try { got = sha256(readFileSync(join(dir, m[2]))); } catch { problems.push(`missing ${m[2]}`); continue; }
    if (got !== m[1]) problems.push(`digest mismatch ${m[2]}`);
  }
  return problems;
}

export function readRows(dir) {
  const lines = readFileSync(join(dir, "EXPECT.tsv"), "utf8").split("\n").filter((l) => l.length > 0);
  const header = lines.shift().split("\t");
  return lines.map((l) => Object.fromEntries(l.split("\t").map((c, i) => [header[i], unescape(c)])));
}

/** Address literal kinds of vectors/igs-addr (design 5.6), plus the corpus's `tagged-digits:i:<n>` (i: followed by n digits). */
function literal(s) {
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
    case "tagged-digits": { const [p, n] = rest.split(":"); return `${p}:${"1".repeat(Number(n))}`; }
    default: throw new Error(`unknown literal kind ${kind}`);
  }
}

function modelJson(h, { canonicalBytes, pyRepr }) {
  const cell = (c) => {
    switch (c.t) {
      case "int": return { t: "int", v: c.v.toString() };
      case "float": return { t: "float", v: pyRepr(c.v), text: c.text };
      case "null": return { t: "null" };
      default: return { t: c.t, v: c.v };
    }
  };
  const row = (r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, cell(v)]));
  return canonicalBytes({ meta: row(h.meta), layout: row(h.layout), nodes: h.nodes.map(row), edges: h.edges.map(row), groups: h.groups.map(row), members: h.members.map(row) });
}

/**
 * Run every row. `api` is the igdm-core module; `helpers` = { canonicalBytes (scene-core IGS-CJ/1), pyRepr (the module's float repr, group M) }.
 * Returns { results: [{ id, group, ok, problems }], skipped: [] }: no row is ever skipped silently; an unknown op is a failure.
 */
export async function runCorpus(api, helpers, dir, { only } = {}) {
  const { canonicalBytes } = helpers;
  const rows = readRows(dir).filter((r) => !only || only.includes(r.id));
  const file = (p) => new Uint8Array(readFileSync(join(dir, p)));
  const results = [];
  for (const row of rows) {
    const problems = [];
    let out;
    try { out = await runRow(api, helpers, file, JSON.parse(readFileSync(join(dir, row.call), "utf8"))); }
    catch (e) { out = { status: "HARNESS", code: String(e?.message ?? e).slice(0, 200), files: {} }; }
    const want = (k) => (row[k] === NONE ? undefined : row[k]);
    const eq = (k, got) => { if ((got ?? undefined) !== want(k)) problems.push(`${k}: got ${JSON.stringify(got ?? NONE)} want ${JSON.stringify(row[k])}`); };
    eq("status", out.status);
    eq("code", out.code);
    eq("step", out.step);
    eq("reason", out.reason);
    if (row.field_claimed === "yes") eq("field", out.field);
    const expected = row.expected === NONE ? [] : row.expected.split(",");
    for (const p of expected) {
      const kind = p.split(".").slice(-2, -1)[0];
      const got = out.files?.[kind];
      if (got === undefined) { problems.push(`expected file ${p}: not produced`); continue; }
      if (Buffer.compare(Buffer.from(got), readFileSync(join(dir, p))) !== 0) problems.push(`expected file ${p}: bytes differ (got ${Buffer.from(got).toString("utf8").slice(0, 160)})`);
    }
    // a produced file the row does not list is not a claim (e.g. V05: the delegated V1a scene states no projection file)
    results.push({ id: row.id, group: row.group, op: JSON.parse(readFileSync(join(dir, row.call), "utf8")).op, ok: problems.length === 0, problems });
  }
  return { results };
}

const errOut = (api, e) => {
  if (e instanceof api.IgdmError) return { status: "reject", code: e.code, step: e.step, reason: e.reason, field: e.field };
  if (e instanceof api.IgsError) return { status: "reject", code: e.code, reason: e.reason };
  if (e instanceof TypeError) return { status: "throws", code: "TypeError" };
  throw e;
};

async function host(api, file, h) {
  let pins;
  if (h.pins.file !== undefined) pins = api.DeliveryPins.fromSha256Sums(file(h.pins.file), h.pins.names);
  else pins = api.DeliveryPins.of(...h.pins.digests);
  const config = { pins, policy: api.TrustPolicy.fromIson(file(h.policy)), presentation: h.presentation };
  if (h.limits !== undefined) config.limits = h.limits;
  return config;
}

async function consume(api, file, call) {
  const consumer = api.createIgdmConsumer(await host(api, file, call.host));
  let input;
  if (call.input !== null) {
    input = { ...call.input, hints: file(call.input.hints) };      // extra per-input keys (e.g. smuggled `pins`, A19) are passed through as given
    if (call.input.admission === null) delete input.admission;
    else input.admission = { receipt: file(call.input.admission.receipt), binding: file(call.input.admission.binding), payload: file(call.input.admission.payload) };
  }
  return consumer.consume(file(call.source), call.profile, input);
}

async function runRow(api, helpers, file, call) {
  const { canonicalBytes } = helpers;
  const ok = (files = {}) => ({ status: "ok", files });
  switch (call.op) {
    case "model": return ok({ model: modelJson(api.readHintSet(file(call.hints)), helpers) });
    case "read-hints": try { api.readHintSet(file(call.hints), call.limits ? { limits: call.limits } : undefined); return ok(); } catch (e) { return errOut(api, e); }
    case "read-receipt": try { api.inspectReceipt(file(call.receipt), call.limits ? { limits: call.limits } : undefined); return ok(); } catch (e) { return errOut(api, e); }
    case "read-policy": try { api.TrustPolicy.fromIson(file(call.policy)); return ok(); } catch (e) { return errOut(api, e); }
    case "read-pins": try { api.DeliveryPins.fromSha256Sums(file(call.pins), call.names, call.limits ? { limits: call.limits } : undefined); return ok(); } catch (e) { return errOut(api, e); }
    case "build-pins": try { api.buildReceiptPins(file(call.pins), call.shipped); return ok(); } catch (e) { return errOut(api, e); }
    case "address": try {
      const v = literal(call.literal);
      if (call.fn === "parseId") { const id = api.parseId(v); return ok({ value: canonicalBytes({ kind: id.kind, value: id.value.toString() }) }); }
      if (call.fn === "tagId") return ok({ value: canonicalBytes({ tag: api.tagId(v) }) });
      throw new Error(`unknown address fn ${call.fn}`);
    } catch (e) { return errOut(api, e); }
    case "qualify-policy": try { api.qualifyPolicy(api.inspectReceipt(file(call.receipt)), api.TrustPolicy.fromIson(file(call.policy))); return ok(); } catch (e) { return errOut(api, e); }
    case "verify-scene": try { const r = await api.verifyEnrichedScene(file(call.scene)); return ok({ core: r.coreSceneBytes }); } catch (e) { return errOut(api, e); }
    case "consume": {
      let c;
      try { c = await consume(api, file, call); }
      catch (e) {
        if (e instanceof api.IgsError) return { status: "throws", code: e.code, step: "S0", reason: e.reason };
        throw e;
      }
      if (c.status === "absent") return { status: "absent", files: { core: c.core.sceneBytes } };
      if (c.status === "refused") return { status: "refused", code: c.error.code, step: c.error.step, reason: c.error.reason, field: c.error.field };
      const r = c.receipt;
      const facts = { admission: r.admission, label: api.verificationLabel(r), presented_as: r.presented_as };
      if (r.admission_failure !== undefined) facts.admission_failure = { code: r.admission_failure.code, step: r.admission_failure.step };
      return { status: "enriched", files: { scene: c.sceneBytes, record: c.recordBytes, receipt: canonicalBytes(facts) } };
    }
    case "api": {
      const c = await consume(api, file, call.consume);
      // the case must run on a real enriched consumption: a refusal would make the expected TypeError vacuous (audit F-07)
      if (c.status !== "enriched") throw new Error(`api case ${call.case}: consume returned ${c.status}, not enriched`);
      if (call.case === "stringify-admission" && c.receipt.evidence === undefined) throw new Error("api case stringify-admission: no evidence (not authorized)");
      try {
        switch (call.case) {
          case "label-lookalike": api.verificationLabel(JSON.parse(new TextDecoder().decode(file(call.object)))); break;
          case "label-clone": api.verificationLabel(structuredClone(c.receipt)); break;
          case "stringify-consumption": JSON.stringify(c); break;
          case "stringify-admission": JSON.stringify(c.receipt.evidence); break;
          default: throw new Error(`unknown api case ${call.case}`);
        }
        return ok();
      } catch (e) { return errOut(api, e); }
    }
    default: throw new Error(`unknown op ${call.op}`);
  }
}
