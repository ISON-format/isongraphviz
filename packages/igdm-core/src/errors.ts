// packages/igdm-core/src/errors.ts — the one error shape igdm-core raises (design 39 section 5.9, section 8, section 9).
// S0 failures are scene-core's IgsError, rethrown unchanged; environment failures are scene-core's HashUnavailableError.

export type IgdmStep = "A0" | "C0" | "C1" | "C2" | "C3" | "R0" | "R1" | "R2" | "R3" | "R4" | "R5" | "B0" | "B1" | "B2" | "B3" | "B4";

export type IgdmErrorCode =
  | "MALFORMED_CONSUMPTION" | "DATAMATICS_LIMIT_EXCEEDED" | "INVALID_ADDRESS" | "TWIN_IDS" | "UNRESOLVED_REFERENCE" | "GROUP_CYCLE"     // IGDC C0-C3
  | "MALFORMED_RECEIPT" | "INCONSISTENT_RECEIPT" | "RECEIPT_LIMIT_EXCEEDED" | "RECEIPT_SUBJECT_MISMATCH"                                 // IGAR R0-R5
  | "RECEIPT_POLICY_UNSATISFIED" | "RECEIPT_NOT_PINNED" | "MALFORMED_POLICY" | "MALFORMED_PINS"
  | "HINTS_NOT_AUTHORIZED" | "HINT_PROFILE_UNSUPPORTED" | "HINT_TARGET_MISMATCH" | "HINT_FACT_MISMATCH"                               // V1b
  | "HINT_UNRESOLVED_ADDRESS" | "HINT_RELATION_VIOLATION";

export class IgdmError extends Error {
  readonly code: IgdmErrorCode;
  readonly step: IgdmStep;
  /** Used only by V1b's own codes (section 8). */
  readonly reason: string | undefined;
  /** Ext's field path where the port reproduces it; claimed only on the corpus rows marked field_claimed (section 5.9). */
  readonly field: string | undefined;
  /** Prose outside the contract. */
  readonly detail: string | undefined;
  constructor(code: IgdmErrorCode, step: IgdmStep, opts: { reason?: string; field?: string; detail?: string } = {}) {
    super([step, code, opts.reason, opts.field, opts.detail].filter((x): x is string => x !== undefined).join(" | "));
    this.name = "IgdmError";
    this.code = code;
    this.step = step;
    this.reason = opts.reason;
    this.field = opts.field;
    this.detail = opts.detail;
  }
}
