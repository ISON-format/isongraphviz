// packages/igdm-core/src/vocabulary.ts — the IGDM vocabularies and token rules shared by the IGDC reader (igdc/hints.ts, C1) and the scene
// verifier (scene/verify.ts), and the code-point length. Moved here unchanged from igdc/hints.ts and ison/unicode.ts (design 40, OD-20) so the
// `./scene` subpath loads neither the CPython Unicode tables nor the ISON reader. Imports nothing.

// ---------------------------------------------------------------- vocabularies (IGDM section 1.1-1.2)
export const ROLES = ["neutral", "active", "inactive", "selected", "warning", "negative", "positive", "info", "emphasis-high", "emphasis-low"] as const;
/** Vocabularies are a Map, never a plain object: a lookup must not reach Object.prototype (audit F-03). */
const VOCAB: ReadonlyMap<string, readonly string[]> = new Map(Object.entries({
  role: ROLES, ring: ROLES, a11y_role: ROLES,
  shape_role: ["circle", "square", "diamond", "hexagon", "triangle", "pill", "document", "person", "process"],
  pattern_role: ["solid", "dashed", "dotted", "double"],
  emphasis: ["none", "low", "medium", "high"],
  visibility: ["visible", "collapsed", "hidden"],
  direction_display: ["forward", "backward", "both", "none"],
  temporal_state: ["introduced", "changed", "removed", "steady"],
  intent: ["hull", "hierarchy", "collapse", "aggregate"],
  family: ["force", "layered", "radial", "grid", "geographic", "manual"],
  direction: ["TB", "BT", "LR", "RL"],
  stability: ["stable", "free"],
}));
export const VOCABULARY: ReadonlyMap<string, readonly string[]> = VOCAB;
export const X_TOKEN = /^x-[a-z0-9-]+$/;
export const KEY_TOKEN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;

/** Number of Unicode scalar values (Python len of a well-formed str). Needs no table. */
export function codePointLength(s: string): number { let n = 0; for (const _ of s) n++; return n; }
