// packages/igdm-core/src/igar/authorize.ts — `authorizeHints`, the ONLY authorization, and its in-process `TrustedAdmission`
// (design 39 section 5.8; port of Ext `trust.authorize_hints` / `TrustedAdmission`).
import { sha256Hex, snapshotBytes } from "isongraph-visualize-scene-core/primitives";
import { IgdmError } from "../errors.js";
import { type IgdmLimits, resolveLimits } from "../limits.js";
import { checkSubject, inspectReceipt } from "./receipt.js";
import { assertPins, assertPolicy, type DeliveryPins, isPinned, qualifyPolicy, type TrustPolicy } from "./trust.js";

const MINT = Symbol("TrustedAdmission");
/** Every TrustedAdmission this module minted (the brand; section 5.8 "JavaScript mechanism"). */
const ADMISSIONS = new WeakSet<object>();

interface AdmissionFields {
  receipt_sha256: string; target_artifact_sha256: string; binding_sha256: string; igdm_payload_sha256: string; igdc_sha256: string;
  profile_sha256: string; verifier: string; verifier_version: string; core_commit: string | null;
}

/**
 * In-process evidence that authorizeHints established every condition for THESE bytes. Not serializable, never persisted or transmitted
 * (IGAR section 4.2, section 6 rule 6): data in #private fields behind getters, toJSON throws, and a module-private WeakSet brand that every
 * function taking a TrustedAdmission checks. A guard against accident, not a security boundary.
 */
export class TrustedAdmission {
  readonly #f: Readonly<AdmissionFields>;
  /** @internal minted only by authorizeHints */
  constructor(token: symbol, fields: AdmissionFields) {
    if (token !== MINT) throw new TypeError("TrustedAdmission is issued only by authorizeHints");
    this.#f = Object.freeze({ ...fields });
    Object.freeze(this);
    ADMISSIONS.add(this);
  }
  get receipt_sha256(): string { return this.#f.receipt_sha256; }
  get target_artifact_sha256(): string { return this.#f.target_artifact_sha256; }
  get binding_sha256(): string { return this.#f.binding_sha256; }
  get igdm_payload_sha256(): string { return this.#f.igdm_payload_sha256; }
  get igdc_sha256(): string { return this.#f.igdc_sha256; }
  get profile_sha256(): string { return this.#f.profile_sha256; }
  get verifier(): string { return this.#f.verifier; }
  get verifier_version(): string { return this.#f.verifier_version; }
  get core_commit(): string | null { return this.#f.core_commit; }
  toJSON(): never { throw new TypeError("TrustedAdmission is not serializable"); }
}

export function isTrustedAdmission(v: unknown): v is TrustedAdmission { return typeof v === "object" && v !== null && ADMISSIONS.has(v); }
export function assertTrustedAdmission(v: unknown): asserts v is TrustedAdmission {
  if (!isTrustedAdmission(v)) throw new TypeError("not a TrustedAdmission issued by authorizeHints");
}

const isBytes = (v: unknown): v is Uint8Array => v instanceof Uint8Array;

/**
 * The only operation that authorizes use of a hint document. Every argument is required; `igdc` is the hint document held.
 * First failure wins, nothing unpinned is parsed: size budget (R0) -> R5 delivery pin -> R0-R2 -> R3 subject -> R4 policy.
 */
export async function authorizeHints(receipt: Uint8Array, a: {
  pins: DeliveryPins; target: Uint8Array; binding: Uint8Array; payload: Uint8Array; igdc: Uint8Array; policy: TrustPolicy; limits?: Partial<IgdmLimits>;
}): Promise<TrustedAdmission> {
  if (typeof a !== "object" || a === null) throw new TypeError("authorizeHints needs its arguments");
  assertPins(a.pins);
  assertPolicy(a.policy);
  const limits = resolveLimits(a.limits);
  for (const [name, v] of [["receipt", receipt], ["target", a.target], ["binding", a.binding], ["payload", a.payload], ["igdc", a.igdc]] as const) {
    if (!isBytes(v)) throw new TypeError(`${name} must be a Uint8Array`);
  }
  const raw = snapshotBytes(receipt), target = snapshotBytes(a.target), binding = snapshotBytes(a.binding), payload = snapshotBytes(a.payload), igdc = snapshotBytes(a.igdc);
  if (raw.length > limits.maxPayloadBytes) throw new IgdmError("RECEIPT_LIMIT_EXCEEDED", "R0", { field: "max_payload_bytes", detail: `${raw.length} bytes > ${limits.maxPayloadBytes}` });
  const digest = await sha256Hex(raw);
  if (!isPinned(a.pins, digest)) throw new IgdmError("RECEIPT_NOT_PINNED", "R5", { field: "receipt", detail: "these receipt bytes are not in the host's pinned delivery set" });
  const r = inspectReceipt(raw, { limits });                                     // R0-R2
  await checkSubject(r, { target, binding, payload, igdc });                     // R3
  qualifyPolicy(r, a.policy);                                                    // R4
  const s = r.subject, v = r.verifier;
  return new TrustedAdmission(MINT, {
    receipt_sha256: digest, target_artifact_sha256: s["target_artifact_sha256"]!, binding_sha256: s["binding_sha256"]!,
    igdm_payload_sha256: s["igdm_payload_sha256"]!, igdc_sha256: s["igdc_sha256"]!, profile_sha256: v["profile_sha256"]!,
    verifier: v["verifier"]!, verifier_version: v["verifier_version"]!, core_commit: v["core_commit"] ?? null,
  });
}

Object.freeze(TrustedAdmission.prototype);
Object.freeze(TrustedAdmission);
