// packages/igdm-core/src/igar/receipt.ts — IGAR/1 receipts: R0-R2 (`inspectReceipt`) and R3 (`checkSubject`); design 39 section 5.8,
// port of Ext `igar/receipt.py` and `igar/check.py`. Passing R0-R2 means a well-formed, self-consistent CLAIM, nothing more.
import { sha256Hex, snapshotBytes } from "isongraph-visualize-scene-core/primitives";
import { IgdmError } from "../errors.js";
import { type IgdmLimits, resolveLimits } from "../limits.js";
import type { IsonCell } from "../ison/document.js";
import { type BlockShape, readCanonical, StrictError, type StrictRow, writeModel } from "../ison/strict.js";

const FIELDS: readonly (readonly [string, string, readonly string[]])[] = [
  ["meta", "igar", ["receipt_spec"]],
  ["meta", "subject", ["binding_sha256", "igdc_sha256", "igdm_payload_sha256", "target_artifact_sha256"]],
  ["meta", "verifier", ["verifier", "verifier_version", "igx_spec", "igdm_spec", "igdc_spec", "profile_sha256", "core_commit", "runtime_ison_graph",
    "runtime_ison_py", "semantic_verification", "object_resolution"]],
  ["meta", "result", ["binding_schema", "payload_schema", "verification", "admission", "consumption"]],
  ["meta", "failure", ["check", "code", "field"]],
  ["meta", "admission", ["code", "step", "receipt_posture"]],
  ["meta", "consumption", ["code", "step", "field"]],
  ["table", "reasons", ["reason"]],
  ["table", "unrecognized", ["entry"]],
];
/** Receipt SHAPES order (Ext `igar/receipt.py`). */
export const RECEIPT_SHAPES: readonly BlockShape[] = FIELDS.map(([kind, name, fields]) => ({ kind, name, fields, singleRow: kind === "meta" }));

const HEX64 = /^[0-9a-f]{64}$/, HEX40 = /^[0-9a-f]{40}$/;
const CHECKS = ["V0", "V1", "V2", "V3", "V4", "V5", "D0", "D1", "D2", "D3", "D4"];
/** failing check -> (binding_schema, payload_schema, verification), IGAR section 2.2 (written out, not computed). */
const STATUS = new Map<string | null, readonly [string, string, string]>([
  [null, ["valid", "valid", "verified"]],
  ["V1", ["invalid", "not_evaluated", "not_evaluated"]],
  ["D1", ["valid", "invalid", "not_evaluated"]],
  ...(["V0", "V2", "V3", "V4", "V5", "D0"].map((c) => [c, ["valid", "not_evaluated", "rejected"]] as const)),
  ...(["D2", "D3", "D4"].map((c) => [c, ["valid", "valid", "rejected"]] as const)),
]);
/** Vocabularies are Maps and arrays, never plain objects: a lookup must not reach Object.prototype (audit F-03). */
const ADMISSION_STEP = new Map<string, string>([["STALE_BINDING", "A1"], ["IDENTITY_CLAIM_INADMISSIBLE", "A2"]]);
const POSTURES = ["OK", "CORE_LOSSY", "CORE_BLOCKING_DIVERGENCE", "INADMISSIBLE"];
const RESULT_VOCAB: readonly (readonly [string, readonly string[]])[] = Object.entries({
  binding_schema: ["valid", "invalid", "not_evaluated"], payload_schema: ["valid", "invalid", "not_evaluated"],
  verification: ["verified", "rejected", "not_evaluated"], admission: ["admitted", "denied", "not_evaluated"], consumption: ["derived", "failed", "absent"],
});

type Rec = Readonly<Record<string, string | null>>;
const MINT = Symbol("Receipt");
const RECEIPTS = new WeakSet<object>();

/** A receipt that passed R0-R2: a well-formed, self-consistent claim. It is not evidence that the claim is true or bound or delivered. */
export class Receipt {
  readonly subject: Rec;
  readonly verifier: Rec;
  readonly result: Rec;
  readonly failure: Rec;
  readonly admission: Rec;
  readonly consumption: Rec;
  readonly reasons: readonly string[];
  readonly unrecognized: readonly string[];
  /** @internal minted only by inspectReceipt */
  constructor(token: symbol, blocks: Readonly<Record<string, Rec>>, reasons: readonly string[], unrecognized: readonly string[]) {
    if (token !== MINT) throw new TypeError("a Receipt is created only by inspectReceipt");
    this.subject = blocks["subject"]!; this.verifier = blocks["verifier"]!; this.result = blocks["result"]!;
    this.failure = blocks["failure"]!; this.admission = blocks["admission"]!; this.consumption = blocks["consumption"]!;
    this.reasons = Object.freeze([...reasons]); this.unrecognized = Object.freeze([...unrecognized]);
    Object.freeze(this);
    RECEIPTS.add(this);
  }
}

Object.freeze(Receipt.prototype);
Object.freeze(Receipt);

export function assertReceipt(r: unknown, name = "receipt"): asserts r is Receipt {
  if (typeof r !== "object" || r === null || !RECEIPTS.has(r)) throw new TypeError(`${name} must be a Receipt returned by inspectReceipt`);
}

/** True when the receipt RECORDS a passed verification. A claim only; never trust. */
export const passed = (r: Receipt): boolean => r.result["binding_schema"] === "valid" && r.result["payload_schema"] === "valid" && r.result["verification"] === "verified";

const r1 = (field: string, detail: string): IgdmError => new IgdmError("MALFORMED_RECEIPT", "R1", { field, detail });
const r2 = (field: string, detail: string): IgdmError => new IgdmError("INCONSISTENT_RECEIPT", "R2", { field, detail });
const str = (c: IsonCell | undefined): string | undefined => (c !== undefined && c.t === "str" ? c.v : undefined);
const isNull = (c: IsonCell | undefined): boolean => c === undefined || c.t === "null";
const nonEmptyOrNull = (c: IsonCell | undefined): boolean => isNull(c) || (str(c) ?? "") !== "";
const hexOk = (c: IsonCell | undefined, re: RegExp): boolean => { const s = str(c); return s !== undefined && re.test(s); };

/** Ext `Receipt._check_shape`, in Ext's order. */
function checkShape(b: (n: string) => StrictRow, reasons: readonly IsonCell[], unrecognized: readonly IsonCell[]): void {
  const s = b("subject"), v = b("verifier"), res = b("result"), f = b("failure"), a = b("admission");
  for (const col of ["binding_sha256", "igdm_payload_sha256", "target_artifact_sha256"]) if (!hexOk(s[col], HEX64)) throw r1(`meta.subject.${col}`, "64 lowercase hex");
  if (!(isNull(s["igdc_sha256"]) || hexOk(s["igdc_sha256"], HEX64))) throw r1("meta.subject.igdc_sha256", "null or 64 lowercase hex");
  for (const [col, lit] of [["verifier", "isongraph-ext"], ["igx_spec", "IGX/1"], ["igdm_spec", "IGDM/1"], ["igdc_spec", "IGDC/1"]] as const) {
    if (str(v[col]) !== lit) throw r1(`meta.verifier.${col}`, `must be ${lit}`);
  }
  if (!hexOk(v["profile_sha256"], HEX64)) throw r1("meta.verifier.profile_sha256", "64 lowercase hex (never null)");
  for (const col of ["verifier_version", "runtime_ison_graph", "runtime_ison_py"]) if ((str(v[col]) ?? "") === "") throw r1(`meta.verifier.${col}`, "non-empty string");
  if (!(isNull(v["core_commit"]) || hexOk(v["core_commit"], HEX40))) throw r1("meta.verifier.core_commit", "null or 40 lowercase hex");
  const sem = v["semantic_verification"], obj = v["object_resolution"];
  if (!(isNull(sem) || str(sem) === "full" || str(sem) === "limited") || !(isNull(obj) || str(obj) === "full" || str(obj) === "skipped")) {
    throw r1("meta.verifier", "semantic_verification/object_resolution outside vocabulary");
  }
  for (const [col, allowed] of RESULT_VOCAB) { const x = str(res[col]); if (x === undefined || !allowed.includes(x)) throw r1(`meta.result.${col}`, "outside the vocabulary"); }
  if (!isNull(f["check"]) && !CHECKS.includes(str(f["check"]) ?? "")) throw r1("meta.failure.check", "not a known check");
  for (const [blk, cols] of [["failure", ["code", "field"]], ["consumption", ["code", "step", "field"]], ["admission", ["code"]]] as const) {
    for (const col of cols) if (!nonEmptyOrNull(b(blk)[col])) throw r1(`meta.${blk}.${col}`, "null or non-empty string");
  }
  const step = a["step"], posture = a["receipt_posture"];
  if (!(isNull(step) || str(step) === "A1" || str(step) === "A2") || !(isNull(posture) || POSTURES.includes(str(posture) ?? ""))) {
    throw r1("meta.admission", "step/receipt_posture outside vocabulary");
  }
  if (!isNull(a["code"]) && !ADMISSION_STEP.has(str(a["code"]) ?? "")) throw r1("meta.admission.code", "not a known admission code");
  for (const x of [...reasons, ...unrecognized]) if ((str(x) ?? "") === "") throw r1("table", "rows must be non-empty strings");
}

/** Ext `Receipt.check_consistency` (R2), in Ext's order. */
function checkConsistency(r: Receipt): void {
  const { result: res, failure: f, admission: a, consumption: c, verifier: v, subject: s } = r;
  const chk = f["check"] ?? null;
  const want = STATUS.get(chk);
  if (want === undefined) throw r2("meta.failure.check", "unknown check");
  if (res["binding_schema"] !== want[0] || res["payload_schema"] !== want[1] || res["verification"] !== want[2]) throw r2("meta.result", "statuses do not match failure.check");
  if ((f["code"] === null) !== (chk === null) || (f["field"] === null) !== (chk === null)) throw r2("meta.failure", "code and field are non-null exactly when check is non-null");
  const verified = chk === null;
  if ((v["core_commit"] === null) !== (chk === "V1")) throw r2("meta.verifier.core_commit", "null exactly when the binding failed to parse (V1)");
  if ((v["semantic_verification"] === null) === verified || (v["object_resolution"] === null) === verified) throw r2("meta.verifier", "non-null exactly when verification passed");
  if (!verified) {
    if (res["admission"] !== "not_evaluated" || Object.values(a).some((x) => x !== null) || r.reasons.length > 0 || r.unrecognized.length > 0) {
      throw r2("meta.admission", "admission, reasons and unrecognized are empty unless verification passed");
    }
  } else {
    if ((a["code"] === null) !== (a["step"] === null) || (a["code"] !== null && ADMISSION_STEP.get(a["code"]!) !== a["step"])) throw r2("meta.admission", "code and step must be a matching pair or both null");
    const denied = a["code"] !== null;
    if (res["admission"] !== (denied ? "denied" : "admitted")) throw r2("meta.result.admission", "denied exactly when meta.admission.code is set");
    if (a["receipt_posture"] === null || denied !== (a["receipt_posture"] === "INADMISSIBLE")) throw r2("meta.admission.receipt_posture", "INADMISSIBLE exactly when denied");
  }
  const igdc = s["igdc_sha256"], ccode = c["code"];
  if ((c["step"] === null) !== (ccode === null) || (c["field"] === null) !== (ccode === null)) throw r2("meta.consumption", "code, step and field are all null or all set");
  const expected = igdc !== null ? "derived" : ccode !== null ? "failed" : "absent";
  if (igdc !== null && ccode !== null) throw r2("meta.consumption", "a hint set cannot be both derived and failed");
  if (res["consumption"] !== expected) throw r2("meta.result.consumption", `expected ${expected}`);
  if (expected !== "absent" && !verified) throw r2("meta.result.consumption", "derivation needs a passed verification");
  if (expected === "derived" && v["object_resolution"] !== "full") throw r2("meta.verifier.object_resolution", "an IGDC/1 hint set needs full object resolution");
}

const plain = (row: StrictRow): Rec => Object.freeze(Object.fromEntries(Object.entries(row).map(([k, c]) => [k, c.t === "str" ? c.v : null])));

/** R0 (bytes, budget, canonical form), R1 (shape and fields, then the second canonical check), R2 (consistency). Synchronous, pure. */
export function inspectReceipt(bytes: Uint8Array, opts?: { limits?: Partial<IgdmLimits> }): Receipt {
  if (!(bytes instanceof Uint8Array)) throw new TypeError("bytes must be a Uint8Array");
  const limits = resolveLimits(opts?.limits);
  let text: string, blocks: Map<string, StrictRow[]>;
  try { ({ text, blocks } = readCanonical(bytes, RECEIPT_SHAPES, { maxBytes: limits.maxPayloadBytes, maxRows: limits.maxRowsPerTable })); }
  catch (e) {
    if (!(e instanceof StrictError)) throw e;
    const step = e.stage === "bytes" ? "R0" : "R1";
    if (e.kind === "limit") throw new IgdmError("RECEIPT_LIMIT_EXCEEDED", step, { field: e.field === "size" ? "max_payload_bytes" : e.field, detail: e.detail });
    throw new IgdmError("MALFORMED_RECEIPT", step, { field: e.field, detail: e.detail });
  }
  const one = (n: string): StrictRow => blocks.get(`meta.${n}`)![0]!;
  if (str(one("igar")["receipt_spec"]) !== "IGAR/1") throw r1("meta.igar.receipt_spec", "must be IGAR/1");
  const reasons = blocks.get("table.reasons")!.map((x) => x["reason"]!);
  const unrecognized = blocks.get("table.unrecognized")!.map((x) => x["entry"]!);
  checkShape(one, reasons, unrecognized);
  const again = writeModel(RECEIPT_SHAPES.map((shape) => ({ shape, rows: blocks.get(`${shape.kind}.${shape.name}`)! })));
  if (again !== text) throw new IgdmError("MALFORMED_RECEIPT", "R0", { field: "canonical_form", detail: "not the canonical writer's output for this receipt" });
  const recs: Record<string, Rec> = {};
  for (const n of ["subject", "verifier", "result", "failure", "admission", "consumption"]) recs[n] = plain(one(n));
  const r = new Receipt(MINT, recs, reasons.map((x) => str(x)!), unrecognized.map((x) => str(x)!));
  checkConsistency(r);
  return r;
}

const isBytes = (v: unknown): v is Uint8Array => v instanceof Uint8Array;

/**
 * R3: the receipt is about EXACTLY these bytes. Every argument is required (a missing one is a TypeError, never a skipped check);
 * `igdc: null` means "I hold no hint document", and the receipt must then name none.
 */
export async function checkSubject(r: Receipt, s: { target: Uint8Array; binding: Uint8Array; payload: Uint8Array; igdc: Uint8Array | null }): Promise<void> {
  assertReceipt(r);
  if (typeof s !== "object" || s === null) throw new TypeError("subject bytes are required");
  for (const name of ["target", "binding", "payload"] as const) if (!isBytes(s[name])) throw new TypeError(`${name} must be a Uint8Array`);
  if (s.igdc !== null && !isBytes(s.igdc)) throw new TypeError("igdc must be a Uint8Array or null");
  const target = snapshotBytes(s.target), binding = snapshotBytes(s.binding), payload = snapshotBytes(s.payload);
  const igdc = s.igdc === null ? null : snapshotBytes(s.igdc);
  for (const [col, data] of [["target_artifact_sha256", target], ["binding_sha256", binding], ["igdm_payload_sha256", payload]] as const) {
    if ((await sha256Hex(data)) !== r.subject[col]) throw new IgdmError("RECEIPT_SUBJECT_MISMATCH", "R3", { field: `meta.subject.${col}`, detail: "the receipt is not about the bytes supplied" });
  }
  const named = r.subject["igdc_sha256"] ?? null;
  if (igdc === null) {
    if (named !== null) throw new IgdmError("RECEIPT_SUBJECT_MISMATCH", "R3", { field: "meta.subject.igdc_sha256", detail: "the receipt names a hint document the caller did not supply" });
  } else if (named === null || (await sha256Hex(igdc)) !== named) {
    throw new IgdmError("RECEIPT_SUBJECT_MISMATCH", "R3", { field: "meta.subject.igdc_sha256", detail: "the receipt does not name the hint document supplied" });
  }
}
