// packages/igdm-core/src/limits.ts — budgets (design 39 section 12, OD-15 B). DEFAULT_IGDM_LIMITS is Ext's ceiling: the RangeError bound, the default of
// the Ext-parity functions (readHintSet, inspectReceipt, TrustPolicy.fromIson, DeliveryPins.fromSha256Sums, authorizeHints) and fixed for
// verifyEnrichedScene. HOST_DEFAULT_IGDM_LIMITS is what createIgdmConsumer applies to every field the host omits.

export interface IgdmLimits { maxPayloadBytes: number; maxRowsPerTable: number; maxGroupDepth: number }

/** Ext's limits (IGDM section 3.3): the ceiling no host may exceed, and the default of the Ext-parity functions. */
export const DEFAULT_IGDM_LIMITS: Readonly<IgdmLimits> = Object.freeze({ maxPayloadBytes: 67_108_864, maxRowsPerTable: 1_048_576, maxGroupDepth: 64 });
/** The host default of createIgdmConsumer (OD-15 B, measured in section 12): 8 MiB; the other fields are Ext's. A host may raise it up to the ceiling. */
export const HOST_DEFAULT_IGDM_LIMITS: Readonly<IgdmLimits> = Object.freeze({ maxPayloadBytes: 8_388_608, maxRowsPerTable: 1_048_576, maxGroupDepth: 64 });

const KEYS = ["maxPayloadBytes", "maxRowsPerTable", "maxGroupDepth"] as const;

/**
 * `base` (default: the ceiling) overridden field by field by `partial`; every given value a non-negative safe integer no greater than the
 * ceiling DEFAULT_IGDM_LIMITS (RangeError above it); an omitted field keeps `base`'s value.
 */
export function resolveLimits(partial: Partial<IgdmLimits> | undefined, base: Readonly<IgdmLimits> = DEFAULT_IGDM_LIMITS): Readonly<IgdmLimits> {
  if (partial === undefined) return base;
  if (typeof partial !== "object" || partial === null) throw new TypeError("limits must be an object");
  const out: IgdmLimits = { ...base };
  for (const k of Object.keys(partial)) if (!(KEYS as readonly string[]).includes(k)) throw new TypeError(`unknown limit ${k}`);
  for (const k of KEYS) {
    const v = partial[k];
    if (v === undefined) continue;
    if (!Number.isSafeInteger(v) || v < 0) throw new TypeError(`limits.${k} must be a non-negative integer`);
    if (v > DEFAULT_IGDM_LIMITS[k]) throw new RangeError(`limits.${k} may not exceed Ext's ceiling ${DEFAULT_IGDM_LIMITS[k]}`);
    out[k] = v;
  }
  return Object.freeze(out);
}
