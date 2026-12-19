// packages/igdm-core/src/consumer.ts — host configuration once, per-input data per call (design 39 section 3.1, section 8), and the in-process
// enrichment receipt (section 7 (a)). The scene is a pure function of (graph bytes, hint bytes); admission flows only into the receipt.
import { compileScene, type SceneCompilation } from "isongraph-visualize-scene-core";
import { sha256Hex, snapshotBytes } from "isongraph-visualize-scene-core/primitives";
import { IgdmError, type IgdmErrorCode, type IgdmStep } from "./errors.js";
import { authorizeHints, type TrustedAdmission } from "./igar/authorize.js";
import { assertPins, assertPolicy, type DeliveryPins, type TrustPolicy } from "./igar/trust.js";
import { readHintSet } from "./igdc/hints.js";
import { HOST_DEFAULT_IGDM_LIMITS, type IgdmLimits, resolveLimits } from "./limits.js";
import { bindHints, buildEnrichedScene } from "./scene/build.js";
import { EXTENSION, type EnrichedScene } from "./scene/types.js";

export type Presentation = "authorized-only" | "allow-unverified";
export interface IgdmHostConfig { pins: DeliveryPins; policy: TrustPolicy; presentation: Presentation; limits?: Partial<IgdmLimits> }
export interface IgdmAdmissionData { receipt: Uint8Array; binding: Uint8Array; payload: Uint8Array }
export interface IgdmInput { hints: Uint8Array; admission?: IgdmAdmissionData }

export type IgdmConsumption =
  | { status: "absent"; core: SceneCompilation }
  | { status: "enriched"; core: SceneCompilation; scene: EnrichedScene; sceneBytes: Uint8Array; sceneSha256: string; receipt: EnrichmentReceipt; recordBytes: Uint8Array }
  | { status: "refused"; core: SceneCompilation; error: IgdmError };

export interface IgdmConsumer {
  consume(source: Uint8Array, profile: "ison-v1", input: IgdmInput | undefined): Promise<IgdmConsumption>;
}

export type Admission = "authorized" | "not_authorized" | "not_supplied";
interface ReceiptFields {
  extension: string; scene_sha256: string; core_scene_sha256: string; artifact_sha256: string; payload_sha256: string; igdm_payload_sha256: string;
  route: "B"; checks: readonly string[]; not_carried: readonly string[];
  admission: Admission; admission_failure: { code: IgdmErrorCode; step: IgdmStep; field: string | undefined } | undefined;
  evidence: TrustedAdmission | undefined; presented_as: "verified" | "unverified";
}

const MINT = Symbol("EnrichmentReceipt");
/** Every EnrichmentReceipt this module minted: the only inputs verificationLabel accepts. */
const RECEIPTS = new WeakSet<object>();

/**
 * What was checked and authorized for one consumption, in process only (section 7 (a), OD-11 A): #private fields behind getters, a throwing
 * toJSON and a module-private WeakSet brand. JSON.stringify of it (or of a whole IgdmConsumption) throws; structuredClone yields an
 * empty, unbranded object. A caller that wants to log the result logs `recordBytes`.
 */
/** Module-private reader of a receipt's admission (set by the class's static block): the label never goes through a redefinable getter (audit F-05). */
let admissionOf: (r: EnrichmentReceipt) => Admission;

export class EnrichmentReceipt {
  static { admissionOf = (r) => r.#f.admission; }
  readonly #f: Readonly<ReceiptFields>;
  /** @internal minted only by consume */
  constructor(token: symbol, fields: ReceiptFields) {
    if (token !== MINT) throw new TypeError("an EnrichmentReceipt is created only by consume");
    this.#f = Object.freeze({ ...fields });
    Object.freeze(this);
    RECEIPTS.add(this);
  }
  get record_spec(): "igs-igdm-record/1" { return "igs-igdm-record/1"; }
  get extension(): string { return this.#f.extension; }
  get scene_sha256(): string { return this.#f.scene_sha256; }
  get core_scene_sha256(): string { return this.#f.core_scene_sha256; }
  get artifact_sha256(): string { return this.#f.artifact_sha256; }
  get payload_sha256(): string { return this.#f.payload_sha256; }
  get igdm_payload_sha256(): string { return this.#f.igdm_payload_sha256; }
  get route(): "B" { return this.#f.route; }
  get checks(): readonly string[] { return this.#f.checks; }
  get not_carried(): readonly string[] { return this.#f.not_carried; }
  get admission(): Admission { return this.#f.admission; }
  get admission_failure(): { code: IgdmErrorCode; step: IgdmStep; field: string | undefined } | undefined { return this.#f.admission_failure; }
  get evidence(): TrustedAdmission | undefined { return this.#f.evidence; }
  get presented_as(): "verified" | "unverified" { return this.#f.presented_as; }
  toJSON(): never { throw new TypeError("EnrichmentReceipt is not serializable; log recordBytes instead"); }
}

Object.freeze(EnrichmentReceipt.prototype);
Object.freeze(EnrichmentReceipt);

/** The one function a UI may use to show a verification label. Throws TypeError for any object this module did not mint. */
export function verificationLabel(r: EnrichmentReceipt): "verified" | "unverified" {
  if (typeof r !== "object" || r === null || !RECEIPTS.has(r)) throw new TypeError("verificationLabel accepts only an EnrichmentReceipt minted by consume");
  return admissionOf(r) === "authorized" ? "verified" : "unverified";
}

const isBytes = (v: unknown): v is Uint8Array => v instanceof Uint8Array;

/** Host configuration is copied and frozen here; pins and policy are never taken from per-input data (section 3.1). */
export function createIgdmConsumer(config: IgdmHostConfig): IgdmConsumer {
  if (typeof config !== "object" || config === null) throw new TypeError("createIgdmConsumer needs a host configuration");
  const { pins, policy, presentation, limits } = config;                          // read ONCE; only these copies are validated and kept (audit F-06)
  assertPins(pins);
  assertPolicy(policy);
  if (presentation !== "authorized-only" && presentation !== "allow-unverified") throw new TypeError('presentation must be "authorized-only" or "allow-unverified" (no default, OD-3)');
  const host = Object.freeze({ pins, policy, presentation, limits: resolveLimits(limits, HOST_DEFAULT_IGDM_LIMITS) });   // OD-15 B: omitted fields from the 8 MiB host default

  async function consume(source: Uint8Array, profile: "ison-v1", input: IgdmInput | undefined): Promise<IgdmConsumption> {
    // every input is snapshotted before the first await
    if (!isBytes(source)) throw new TypeError("source must be a Uint8Array");
    const src = snapshotBytes(source);
    if (input !== undefined && input !== null && (typeof input !== "object" || !isBytes(input.hints))) throw new TypeError("input.hints must be a Uint8Array");
    const hints = input == null ? undefined : snapshotBytes(input.hints);
    const adm = input?.admission;
    if (adm !== undefined && adm !== null && !(isBytes(adm.receipt) && isBytes(adm.binding) && isBytes(adm.payload))) throw new TypeError("admission needs receipt, binding and payload bytes");
    const admission = adm == null ? undefined : { receipt: snapshotBytes(adm.receipt), binding: snapshotBytes(adm.binding), payload: snapshotBytes(adm.payload) };

    const core = await compileScene(src, profile);                                       // S0: an IgsError is rethrown unchanged
    if (hints === undefined) return { status: "absent", core };                           // no igdm-core serializer runs (section 6.12)
    const refused = (error: IgdmError): IgdmConsumption => ({ status: "refused", core, error });

    // H: the hint byte budget, on the length only, before anything hashes or reads the hint bytes
    if (hints.length > host.limits.maxPayloadBytes) {
      return refused(new IgdmError("DATAMATICS_LIMIT_EXCEEDED", "C0", { field: "max_payload_bytes", detail: `${hints.length} bytes > ${host.limits.maxPayloadBytes}` }));
    }
    // A: authorization (the hint bytes are only hashed here); A0: authorized-only needs admission data
    let evidence: TrustedAdmission | undefined;
    let failure: IgdmError | undefined;
    if (admission !== undefined) {
      try {
        evidence = await authorizeHints(admission.receipt, { pins: host.pins, policy: host.policy, limits: host.limits, target: src, binding: admission.binding, payload: admission.payload, igdc: hints });
      } catch (e) {
        if (!(e instanceof IgdmError)) throw e;
        if (host.presentation === "authorized-only") return refused(e);
        failure = e;
      }
    } else if (host.presentation === "authorized-only") {
      return refused(new IgdmError("HINTS_NOT_AUTHORIZED", "A0", { reason: "NO_RECEIPT", detail: "authorized-only and no admission data" }));
    }
    // C0-C3, then B0-B4
    let built;
    try {
      const h = readHintSet(hints, { limits: host.limits });
      bindHints(core, h);
      built = await buildEnrichedScene(core, h, await sha256Hex(hints));
    } catch (e) {
      if (e instanceof IgdmError) return refused(e);
      throw e;
    }
    const authorized = evidence !== undefined;
    const receipt = new EnrichmentReceipt(MINT, {
      extension: EXTENSION, scene_sha256: built.sceneSha256, core_scene_sha256: core.sceneSha256, artifact_sha256: core.artifactSha256,
      payload_sha256: built.scene.enrichments[0].payload_sha256, igdm_payload_sha256: built.scene.enrichments[0].igdm_payload_sha256, route: "B",
      checks: Object.freeze(["C0", "C1", "C2", "C3", "B0", "B1", "B2", "B3", "B4"]), not_carried: built.notCarried,
      admission: authorized ? "authorized" : admission === undefined ? "not_supplied" : "not_authorized",
      admission_failure: failure === undefined ? undefined : Object.freeze({ code: failure.code, step: failure.step, field: failure.field }),
      evidence, presented_as: authorized ? "verified" : "unverified",
    });
    return { status: "enriched", core, scene: built.scene, sceneBytes: built.sceneBytes, sceneSha256: built.sceneSha256, receipt, recordBytes: built.recordBytes };
  }
  return Object.freeze({ consume });
}
