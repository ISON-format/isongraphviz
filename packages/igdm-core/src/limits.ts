// packages/igdm-core/src/limits.ts — budgets (design 39 section 12). Provisional and unmeasured; a deployment may only lower them.

export interface IgdmLimits { maxPayloadBytes: number; maxRowsPerTable: number; maxGroupDepth: number }

export const DEFAULT_IGDM_LIMITS: Readonly<IgdmLimits> = Object.freeze({ maxPayloadBytes: 67_108_864, maxRowsPerTable: 1_048_576, maxGroupDepth: 64 });

const KEYS = ["maxPayloadBytes", "maxRowsPerTable", "maxGroupDepth"] as const;

/** Defaults overridden by `partial`; every value a non-negative safe integer no greater than its default (limits may only be lowered). */
export function resolveLimits(partial: Partial<IgdmLimits> | undefined): Readonly<IgdmLimits> {
  if (partial === undefined) return DEFAULT_IGDM_LIMITS;
  if (typeof partial !== "object" || partial === null) throw new TypeError("limits must be an object");
  const out: IgdmLimits = { ...DEFAULT_IGDM_LIMITS };
  for (const k of Object.keys(partial)) if (!(KEYS as readonly string[]).includes(k)) throw new TypeError(`unknown limit ${k}`);
  for (const k of KEYS) {
    const v = partial[k];
    if (v === undefined) continue;
    if (!Number.isSafeInteger(v) || v < 0) throw new TypeError(`limits.${k} must be a non-negative integer`);
    if (v > DEFAULT_IGDM_LIMITS[k]) throw new RangeError(`limits.${k} may only be lowered from the default ${DEFAULT_IGDM_LIMITS[k]}`);
    out[k] = v;
  }
  return Object.freeze(out);
}
