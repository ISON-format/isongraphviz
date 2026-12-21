// Verbatim copies (design 40 section 4.2, OD-19 C'') of top-level declarations of packages/layout-core/src/policy.ts, force.ts and fixed.ts at commit 1749315;
// layout-core is frozen and not edited. Renew this copy whenever test/copied.test.ts (source identity) fails; never edit a declaration here by hand.
import { DEFAULT_FORCE_BUDGET, LayoutError } from "isongraph-visualize-layout-core";
import type { FamilyName, FixedPosition, ForceBudget, Policy } from "isongraph-visualize-layout-core";

// from policy.ts
export const QUALIFIED_ALGORITHM = { FORCE: "igl-force/1", FIXED: "igl-fixed/1" } as const;
const ALL_FAMILIES: readonly string[] = ["FORCE", "FIXED", "HIERARCHICAL", "RADIAL", "COMPOUND", "STABLE"];
const UNQUALIFIED: readonly string[] = ["HIERARCHICAL", "RADIAL", "COMPOUND", "STABLE"];
const KNOWN_ALGORITHMS = new Set<string>(Object.values(QUALIFIED_ALGORITHM));
const FORCE_KEYS = ["height", "iterations", "margin", "seed", "width"];
const MAX_I32 = 2 ** 31 - 1;
const MAX_U32 = 2 ** 32 - 1;

const bad = (reason: string, path?: string, detail?: string): LayoutError => new LayoutError("INVALID_POLICY", reason, path, detail);

/** Reads every own enumerable property exactly once. */
function readOnce(o: unknown, path: string): Map<string, unknown> {
  if (typeof o !== "object" || o === null || Array.isArray(o)) throw bad("SCHEMA", path, "object expected");
  const m = new Map<string, unknown>();
  for (const k of Object.keys(o)) m.set(k, (o as Record<string, unknown>)[k]);
  return m;
}

function integer(m: Map<string, unknown>, key: string, min: number, max: number): number {
  const v = m.get(key);
  if (typeof v !== "number" || !Number.isInteger(v) || v < min || v > max) throw bad("INVALID_VALUE", `policy.config.${key}`);
  return v + 0; // -0 -> 0
}

function validate(input: unknown): Policy {
  const top = readOnce(input, "policy");
  for (const k of top.keys()) if (k !== "algorithm" && k !== "config" && k !== "family") throw bad("UNKNOWN_KEY", `policy.${k}`);
  for (const k of ["algorithm", "config", "family"]) if (!top.has(k)) throw bad("MISSING_KEY", `policy.${k}`);

  const family = top.get("family");
  if (typeof family !== "string" || !ALL_FAMILIES.includes(family)) throw new LayoutError("INVALID_LAYOUT", "UNKNOWN_FAMILY", "policy.family");
  if (UNQUALIFIED.includes(family)) throw new LayoutError("UNSUPPORTED_FAMILY", undefined, "policy.family", family);
  const algorithm = top.get("algorithm");
  if (typeof algorithm !== "string") throw bad("INVALID_VALUE", "policy.algorithm");
  if (algorithm !== QUALIFIED_ALGORITHM[family as "FORCE" | "FIXED"]) throw bad(KNOWN_ALGORITHMS.has(algorithm) ? "ALGORITHM_FAMILY_MISMATCH" : "UNKNOWN_ALGORITHM", "policy.algorithm", algorithm);

  const cfg = readOnce(top.get("config"), "policy.config");
  if (family === "FIXED") {
    for (const k of cfg.keys()) throw bad("UNKNOWN_KEY", `policy.config.${k}`);
    return { family: "FIXED", algorithm, config: {} };
  }
  for (const k of cfg.keys()) if (!FORCE_KEYS.includes(k)) throw bad("UNKNOWN_KEY", `policy.config.${k}`);
  for (const k of FORCE_KEYS) if (!cfg.has(k)) throw bad("MISSING_KEY", `policy.config.${k}`);
  const width = integer(cfg, "width", 1, MAX_I32);
  const height = integer(cfg, "height", 1, MAX_I32);
  const margin = integer(cfg, "margin", 0, MAX_I32);
  const iterations = integer(cfg, "iterations", 0, MAX_I32);
  const seed = integer(cfg, "seed", 0, MAX_U32);
  if (width <= 2 * margin || height <= 2 * margin) throw bad("MARGIN_TOO_LARGE", "policy.config.margin");
  return { family: family as FamilyName, algorithm, config: { height, iterations, margin, seed, width } };
}

export function validatePolicy(input: unknown): Policy {
  try {
    return validate(input);
  } catch (e) {
    if (e instanceof LayoutError) throw e;
    throw bad("UNREADABLE", undefined, e instanceof Error ? e.message : String(e));
  }
}

// from force.ts
export function resolveBudget(b: unknown): ForceBudget {
  if (b === undefined) return { ...DEFAULT_FORCE_BUDGET };
  if (typeof b !== "object" || b === null) throw new LayoutError("INVALID_POLICY", "INVALID_BUDGET");
  const out: ForceBudget = { ...DEFAULT_FORCE_BUDGET };
  const given = b as Record<string, unknown>;
  for (const k of Object.keys(given)) if (k !== "maxNodes" && k !== "maxWork") throw new LayoutError("INVALID_POLICY", "INVALID_BUDGET", `budget.${k}`);
  for (const k of ["maxNodes", "maxWork"] as const) {
    const v = given[k]; // read once
    if (v === undefined) continue;
    if (typeof v !== "number" || !Number.isSafeInteger(v) || v <= 0) throw new LayoutError("INVALID_POLICY", "INVALID_BUDGET", `budget.${k}`);
    out[k] = v;
  }
  return out;
}

// from fixed.ts
const schema = (path: string, detail: string): LayoutError => new LayoutError("INVALID_LAYOUT", "SCHEMA", path, detail);

/** Owned copy; every caller property is read exactly once, synchronously. */
export function snapshotPositions(positions: readonly FixedPosition[]): FixedPosition[] {
  if (!Array.isArray(positions)) throw schema("positions", "array expected");
  const out: FixedPosition[] = [];
  const length = positions.length;
  for (let i = 0; i < length; i++) {
    const p: unknown = positions[i];
    if (typeof p !== "object" || p === null) throw schema(`positions[${i}]`, "object expected");
    const rec = p as Record<string, unknown>;
    const refRaw = rec["ref"], x = rec["x"], y = rec["y"];
    if (typeof refRaw !== "object" || refRaw === null) throw schema(`positions[${i}].ref`, "object expected");
    const id = (refRaw as Record<string, unknown>)["id"], type = (refRaw as Record<string, unknown>)["type"];
    if (typeof id !== "string" || typeof type !== "string") throw schema(`positions[${i}].ref`, "string id and type expected");
    if (typeof x !== "number" || typeof y !== "number") throw new LayoutError("INVALID_COORDINATE", "NOT_FINITE", `positions[${i}]`);
    out.push({ ref: { id, type }, x, y });
  }
  return out;
}
