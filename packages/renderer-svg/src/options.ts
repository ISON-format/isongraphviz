// src/options.ts - SvgOptions and their validation (design 2.1 steps 2 and 3).
import { IgrError } from "isongraph-visualize-renderer-core";
import { DEFAULT_SVG_LIMITS } from "./constants.js";
import { ID_PREFIX } from "./ids.js";

export interface SvgOptions {
  idPrefix?: string;
  style?: boolean;
  labels?: boolean;
  edgeLabels?: boolean;
  xmlDeclaration?: boolean;
  maxDrawnLabelUnits?: number;
  maxSvgBytes?: number;
  /**
   * Default false. When true, and the model is the `model` of an EnrichedRenderModel built from an igs-igdm/1 scene (`enrichmentOf` answers and
   * the scene declares `extensions`), the document is `igr-svg-igdm/1` (design 43): hulls, role and emphasis classes, hint rings, badges and
   * `display_label` texts are drawn. For every other model the output is `igr-svg/1`, byte for byte, whatever this option says. DRAFT, no
   * conformance claim. Known gaps until `igr-a11y/2`: the drawn `display_label` is not in the accessible name (WCAG 2.5.3 label in name), and
   * roles, rings and badges reach no assistive technology (they are visual only).
   */
  igdm?: boolean;
}

export interface ResolvedOptions {
  idPrefix: string; style: boolean; labels: boolean; edgeLabels: boolean; xmlDeclaration: boolean; maxDrawnLabelUnits: number; maxSvgBytes: number; igdm: boolean;
}

/** The alphabetical order of 2.1 step 3. */
const KEYS = ["edgeLabels", "idPrefix", "igdm", "labels", "maxDrawnLabelUnits", "maxSvgBytes", "style", "xmlDeclaration"] as const;
const MAX_LIMIT = 2 ** 31;

const bad = (reason: string, path: string, detail?: string): IgrError => new IgrError("INVALID_INPUT", reason, path, detail);

function limitNumber(v: unknown, path: string): number {
  if (typeof v !== "number") throw bad("SCHEMA", path, "number expected");
  if (!Number.isFinite(v)) throw bad("NOT_FINITE", path);
  if (!Number.isInteger(v)) throw bad("INVALID_VALUE", path);
  if (v < 0 || v > MAX_LIMIT) throw bad("OUT_OF_RANGE", path);
  return v === 0 ? 0 : v;
}

function flag(v: unknown, path: string): boolean {
  if (typeof v !== "boolean") throw bad("SCHEMA", path, "boolean expected");
  return v;
}

/** Steps 2 and 3 of 2.1: a plain object (or undefined), a subset of the eight keys (the seven of 2.1 and igdm, design 43 section 15), each present value valid; each property is read once. */
export function resolveOptions(options: unknown): ResolvedOptions {
  const out: ResolvedOptions = { idPrefix: "igr", style: true, labels: true, edgeLabels: true, xmlDeclaration: false, maxDrawnLabelUnits: DEFAULT_SVG_LIMITS.maxDrawnLabelUnits, maxSvgBytes: DEFAULT_SVG_LIMITS.maxSvgBytes, igdm: false };
  if (options === undefined) return out;
  if (typeof options !== "object" || options === null || Array.isArray(options)) throw bad("SCHEMA", "options", "object expected");
  const proto: unknown = Object.getPrototypeOf(options);
  if (proto !== Object.prototype && proto !== null) throw bad("SCHEMA", "options", "plain object expected");
  const raw: Record<string, unknown> = {};
  const given: string[] = [];
  for (const k of Object.keys(options)) {
    const v: unknown = (options as Record<string, unknown>)[k];
    if (v === undefined) continue; // an own property whose value is undefined is absent
    given.push(k);
    raw[k] = v;
  }
  for (const k of given) if (!(KEYS as readonly string[]).includes(k)) throw bad("SCHEMA", `options.${k}`, "unknown option");
  for (const k of KEYS) {
    if (!(k in raw)) continue;
    const v = raw[k];
    const path = `options.${k}`;
    switch (k) {
      case "edgeLabels": out.edgeLabels = flag(v, path); break;
      case "idPrefix":
        if (typeof v !== "string") throw bad("SCHEMA", path, "string expected");
        if (!ID_PREFIX.test(v)) throw bad("INVALID_VALUE", path, "does not match /^[a-z][a-z0-9-]{0,31}$/");
        out.idPrefix = v;
        break;
      case "igdm": out.igdm = flag(v, path); break;
      case "labels": out.labels = flag(v, path); break;
      case "maxDrawnLabelUnits": out.maxDrawnLabelUnits = limitNumber(v, path); break;
      case "maxSvgBytes": out.maxSvgBytes = limitNumber(v, path); break;
      case "style": out.style = flag(v, path); break;
      case "xmlDeclaration": out.xmlDeclaration = flag(v, path); break;
    }
  }
  return out;
}
