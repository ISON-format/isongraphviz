// packages/igdm-core/src/igdc/hints.ts — IGDC/1 hint documents: C0-C3 (design 39 sections 5.4-5.7; port of Ext `igdc/hints.py`
// with the IGDM/1 field and reference rules it reuses).
import type { NodeRef } from "isongraph-visualize-scene-core";
import { IgdmError } from "../errors.js";
import { type IgdmLimits, resolveLimits } from "../limits.js";
import type { IsonCell } from "../ison/document.js";
import { pyRepr } from "../ison/pyfloat.js";
import { type BlockShape, readCanonical, StrictError, type StrictRow, writeModel } from "../ison/strict.js";
import { codePointLength, compareCodePoints } from "../ison/unicode.js";
import { edgeAddress, nodeAddress, parseId, TwinGuard, untagged } from "./address.js";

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
const X_COLUMNS = new Set(["role", "ring", "a11y_role", "shape_role", "pattern_role", "family"]);
export const X_TOKEN = /^x-[a-z0-9-]+$/;
export const KEY_TOKEN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;
const HEX64 = /^[0-9a-f]{64}$/;
const DECIMAL_LITERAL = /^-?[0-9]+(\.[0-9]+)?$/;
const BOOL_COLUMNS = new Set(["selectable", "focusable", "expandable", "drilldown", "layout_anchor", "collapsed"]);
const LOD_MAX = 1024n;
const BADGE_MAX = 16;

// ---------------------------------------------------------------- columns (IGDC section 2.1-2.2)
const NODE_HINTS = ["magnitude", "role", "shape_role", "emphasis", "badge", "ring", "label", "visibility", "lod_min", "selectable", "focusable",
  "expandable", "drilldown", "temporal_state", "temporal_order", "layout_rank", "layout_anchor", "a11y_text", "a11y_role"] as const;
const EDGE_HINTS = ["role", "pattern_role", "emphasis", "direction_display", "label", "visibility", "lod_min", "selectable", "focusable",
  "temporal_state", "temporal_order", "a11y_text"] as const;
const GROUP_HINTS = ["label", "role", "collapsed", "visibility", "lod_min", "a11y_text"] as const;
const X_SPLIT = { nodes: ["role", "ring", "a11y_role", "shape_role"], edges: ["role", "pattern_role"], groups: ["role"], layout: ["family"] } as const;
const expand = (cols: readonly string[], xs: readonly string[]): string[] => cols.flatMap((c) => (xs.includes(c) ? [c, `${c}_x`] : [c]));

export const META_COLUMNS = ["consumption_spec", "address_scheme", "igdm_payload_sha256", "target_artifact_sha256", "target_directed", "target_multigraph",
  "target_serialization_profile"] as const;
export const LAYOUT_COLUMNS = expand(["family", "direction", "stability"], X_SPLIT.layout);
export const NODE_COLUMNS = ["node_type", "node_id", ...expand(NODE_HINTS, X_SPLIT.nodes)];
export const EDGE_COLUMNS = ["source_type", "source_id", "relation", "target_type", "target_id", "ordinal", ...expand(EDGE_HINTS, X_SPLIT.edges)];
export const GROUP_COLUMNS = ["group_id", "intent", "parent_group_id", ...expand(GROUP_HINTS, X_SPLIT.groups)];
export const MEMBER_COLUMNS = ["group_id", "node_type", "node_id"] as const;

/** Ext `igdc/hints.py` SHAPES order: meta.igdc, meta.layout, table.nodes, table.edges, table.groups, table.members. */
export const IGDC_SHAPES: readonly BlockShape[] = [
  { kind: "meta", name: "igdc", fields: META_COLUMNS, singleRow: true }, { kind: "meta", name: "layout", fields: LAYOUT_COLUMNS, singleRow: true },
  { kind: "table", name: "nodes", fields: NODE_COLUMNS, singleRow: false }, { kind: "table", name: "edges", fields: EDGE_COLUMNS, singleRow: false },
  { kind: "table", name: "groups", fields: GROUP_COLUMNS, singleRow: false }, { kind: "table", name: "members", fields: MEMBER_COLUMNS, singleRow: false },
];

// ---------------------------------------------------------------- the raw typed-cell model (section 9)
export interface HintSet {
  readonly meta: Readonly<Record<string, IsonCell>>;
  readonly layout: Readonly<Record<string, IsonCell>>;
  readonly nodes: readonly Readonly<Record<string, IsonCell>>[];
  readonly edges: readonly Readonly<Record<string, IsonCell>>[];
  readonly groups: readonly Readonly<Record<string, IsonCell>>[];
  readonly members: readonly Readonly<Record<string, IsonCell>>[];
}

// ---------------------------------------------------------------- helpers
const c1 = (field: string, detail: string): IgdmError => new IgdmError("MALFORMED_CONSUMPTION", "C1", { field, detail });
function need(cond: boolean, field: string, detail: string): void { if (!cond) throw c1(field, detail); }
const isNull = (c: IsonCell): boolean => c.t === "null";
const isStr = (c: IsonCell): c is { t: "str"; v: string } => c.t === "str";
const strIs = (c: IsonCell, s: string): boolean => c.t === "str" && c.v === s;
const isKey = (c: IsonCell): boolean => c.t === "str" && KEY_TOKEN.test(c.v);
/** Python `str(value)` of a cell, as Ext's f-string field paths spell it. */
export function pyStr(c: IsonCell): string {
  switch (c.t) {
    case "null": return "None";
    case "bool": return c.v ? "True" : "False";
    case "int": return c.v.toString();
    case "float": return pyRepr(c.v);
    case "str": return c.v;
  }
}
const cell = (r: StrictRow, k: string): IsonCell => r[k] ?? { t: "null" };

/** Fold each `<c>`/`<c>_x` pair into `<c>` for IGDM's field rules, refusing every IGDC section 2.2 violation on the way. */
function merged(row: StrictRow, xcols: readonly string[], where: string): Record<string, IsonCell> {
  const out: Record<string, IsonCell> = { ...row };
  for (const c of xcols) {
    const v = cell(out, c), x = cell(out, `${c}_x`);
    delete out[c]; delete out[`${c}_x`];
    need(isNull(v) || isNull(x), `${where}.${c}`, `${c} and ${c}_x are both set`);
    if (!isNull(x)) { need(isStr(x) && X_TOKEN.test(x.v), `${where}.${c}_x`, "an x- token (x-[a-z0-9-]+)"); out[c] = x; }
    else { need(!(isStr(v) && X_TOKEN.test(v.v)), `${where}.${c}`, `an x- token belongs in ${c}_x`); out[c] = v; }
  }
  return out;
}

function vocab(v: IsonCell, col: string, where: string): void {
  if (isNull(v)) return;
  need(isStr(v), `${where}.${col}`, "string or null");
  const s = (v as { v: string }).v;
  if (VOCAB.get(col)!.includes(s)) return;
  if (X_COLUMNS.has(col) && X_TOKEN.test(s)) return;
  need(false, `${where}.${col}`, "outside the vocabulary");
}

const isCc = (cp: number): boolean => cp <= 0x1f || (cp >= 0x7f && cp <= 0x9f);
function badgeOk(s: string): boolean {
  const n = codePointLength(s);
  if (n < 1 || n > BADGE_MAX) return false;
  for (const ch of s) if (isCc(ch.codePointAt(0)!)) return false;
  return true;
}
function magnitudeOk(c: IsonCell): boolean {
  if (c.t === "int") return c.v >= 0n && c.v <= 1n && DECIMAL_LITERAL.test(c.v.toString());
  if (c.t === "float") return c.v >= 0 && c.v <= 1 && DECIMAL_LITERAL.test(pyRepr(c.v));
  return false;
}

/** IGDM `_untok` over the boolean columns (all of them first), then `_common_hints` per column in IGDM's order. */
function igdmRules(where: string, row: Record<string, IsonCell>, cols: readonly string[]): void {
  for (const col of cols) {
    if (!BOOL_COLUMNS.has(col)) continue;
    const v = cell(row, col);
    need(isNull(v) || strIs(v, "true") || strIs(v, "false"), `${where}.${col}`, 'boolean columns carry the string tokens "true" / "false"');
  }
  for (const col of cols) {
    const v = cell(row, col);
    if (VOCAB.has(col)) vocab(v, col, where);
    else if (col === "label" || col === "a11y_text") need(isNull(v) || (isStr(v) && v.v !== ""), `${where}.${col}`, "null or non-empty string");
    else if (BOOL_COLUMNS.has(col)) continue;
    else if (col === "lod_min") need(isNull(v) || (v.t === "int" && v.v >= 0n && v.v <= LOD_MAX), `${where}.${col}`, "INT64 in [0, 1024] or null");
    else if (col === "temporal_order" || col === "layout_rank") need(isNull(v) || (v.t === "int" && v.v >= 0n && v.v <= (1n << 63n) - 1n), `${where}.${col}`, "INT64 in [0, 2^63-1] or null");
    else if (col === "badge") need(isNull(v) || (isStr(v) && badgeOk(v.v)), `${where}.${col}`, "null or 1..16 Unicode scalar values, none in Cc");
    else if (col === "magnitude") need(isNull(v) || magnitudeOk(v), `${where}.${col}`, "numeric literal in [0, 1] (decimal form only) or null");
  }
}

const nodeWhere = (r: StrictRow): string => `table.nodes.${pyStr(cell(r, "node_type"))}:${pyStr(cell(r, "node_id"))}`;
const edgeWhere = (r: StrictRow): string =>
  `table.edges.${pyStr(cell(r, "source_type"))}:${pyStr(cell(r, "source_id"))}/${pyStr(cell(r, "relation"))}/${pyStr(cell(r, "target_type"))}:${pyStr(cell(r, "target_id"))}/${pyStr(cell(r, "ordinal"))}`;
const memberWhere = (r: StrictRow): string => `table.members.${pyStr(cell(r, "group_id"))}/${pyStr(cell(r, "node_type"))}:${pyStr(cell(r, "node_id"))}`;

/** Ext `HintSet._check_fields`, in Ext's order (section 5.5 "Field rules"). */
function checkFields(h: HintSet): void {
  const m = h.meta;
  need(strIs(cell(m, "consumption_spec"), "IGDC/1"), "meta.igdc.consumption_spec", "must be IGDC/1");
  need(strIs(cell(m, "address_scheme"), "igs-addr/1"), "meta.igdc.address_scheme", "must be igs-addr/1");
  for (const col of ["igdm_payload_sha256", "target_artifact_sha256"]) {
    const v = cell(m, col);
    need(isStr(v) && HEX64.test(v.v), `meta.igdc.${col}`, "64 lowercase hex");
  }
  need(strIs(cell(m, "target_serialization_profile"), "ison-v1") || strIs(cell(m, "target_serialization_profile"), "isonl-v1"), "meta.igdc.target_serialization_profile", "not one of ison-v1, isonl-v1");
  for (const col of ["target_directed", "target_multigraph"]) need(strIs(cell(m, col), "true") || strIs(cell(m, col), "false"), `meta.igdc.${col}`, 'the string token "true" or "false"');
  const lay = merged(h.layout, X_SPLIT.layout, "meta.layout");
  for (const col of ["family", "direction", "stability"]) vocab(cell(lay, col), col, "meta.layout");
  need(isNull(cell(lay, "direction")) || !isNull(cell(lay, "family")), "meta.layout.direction", "direction needs a family");
  for (const r of h.nodes) {
    const w = nodeWhere(r);
    need(isStr(cell(r, "node_type")) && isStr(cell(r, "node_id")), w, "node_type and node_id are strings");
    igdmRules(w, merged(r, X_SPLIT.nodes, w), NODE_HINTS);
  }
  for (const r of h.edges) {
    const w = edgeWhere(r);
    for (const c of ["source_type", "source_id", "relation", "target_type", "target_id", "ordinal"]) need(isStr(cell(r, c)), `${w}.${c}`, "a string");
    igdmRules(w, merged(r, X_SPLIT.edges, w), EDGE_HINTS);
  }
  for (const r of h.groups) {
    const w = `table.groups.${pyStr(cell(r, "group_id"))}`;
    const g = merged(r, X_SPLIT.groups, w);
    need(isKey(cell(r, "group_id")), `${w}.group_id`, "key token");
    need(isNull(cell(r, "parent_group_id")) || isKey(cell(r, "parent_group_id")), `${w}.parent_group_id`, "null or key token");
    vocab(cell(r, "intent"), "intent", w);
    need(!isNull(cell(r, "intent")), `${w}.intent`, "required");
    igdmRules(w, g, GROUP_HINTS);
  }
  for (const r of h.members) {
    const w = memberWhere(r);
    need(isKey(cell(r, "group_id")) && isStr(cell(r, "node_type")) && isStr(cell(r, "node_id")), w, "group_id key token; node_type and node_id strings");
  }
}

const sv = (r: StrictRow, k: string): string => (cell(r, k) as { v: string }).v;     // after C1 every address column is a string

/** C2 (addresses, row by row) then C3 (references), Ext `HintSet.check` (sections 5.6, 5.7). */
function checkAddresses(h: HintSet, limits: Readonly<IgdmLimits>): void {
  const directed = sv(h.meta, "target_directed") === "true", multigraph = sv(h.meta, "target_multigraph") === "true";
  const twins = new TwinGuard();
  const parsed = (field: string, type: string, tagged: string): NodeRef => {
    try { return { type, id: parseId(tagged) }; }
    catch (e) { if (e instanceof IgdmError) throw new IgdmError(e.code, "C2", { field, detail: e.detail }); throw e; }
  };
  /** Ext `addressed`: a bare column name in an address error becomes the row-key path `<w>.<column>` (IGDC section 4). */
  const addressed = <T>(w: string, make: () => T): T => {
    try { return make(); }
    catch (e) { if (e instanceof IgdmError) throw new IgdmError(e.code, "C2", { field: `${w}.${e.field}`, detail: e.detail }); throw e; }
  };
  const typeOk = (w: string, ref: NodeRef): void => { addressed(w, () => nodeAddress(ref.type, ref.id)); };
  const refKey = (ref: NodeRef): string => JSON.stringify([ref.type, ref.id.kind, untagged(ref.id)]);
  const dup = (seen: Set<string>, key: string, field: string, what: string): void => {
    if (seen.has(key)) throw new IgdmError("INVALID_ADDRESS", "C2", { field, detail: `duplicate ${what}` });
    seen.add(key);
  };
  const seenN = new Set<string>();
  for (const r of h.nodes) {
    const w = nodeWhere(r);
    const ref = parsed(`${w}.node_id`, sv(r, "node_type"), sv(r, "node_id"));
    typeOk(w, ref);
    dup(seenN, refKey(ref), `${w}.node_id`, "node row");
    twins.see(ref, `${w}.node_id`);
  }
  const seenE = new Set<string>();
  for (const r of h.edges) {
    const w = edgeWhere(r);
    const src = parsed(`${w}.source_id`, sv(r, "source_type"), sv(r, "source_id"));
    const tgt = parsed(`${w}.target_id`, sv(r, "target_type"), sv(r, "target_id"));
    const rel = sv(r, "relation"), ord = sv(r, "ordinal");
    addressed(w, () => edgeAddress({ srcType: src.type, srcId: src.id, rel, tgtType: tgt.type, tgtId: tgt.id, ord }, { directed, multigraph }));
    dup(seenE, JSON.stringify([refKey(src), rel, refKey(tgt), ord]), `${w}.relation`, "edge row");
    twins.see(src, `${w}.source_id`);
    twins.see(tgt, `${w}.target_id`);
  }
  const seenG = new Set<string>();
  for (const r of h.groups) dup(seenG, sv(r, "group_id"), `table.groups.${sv(r, "group_id")}.group_id`, "group id");
  const seenM = new Set<string>();
  const members: { gid: string; ref: NodeRef }[] = [];
  for (const r of h.members) {
    const w = memberWhere(r);
    const ref = parsed(`${w}.node_id`, sv(r, "node_type"), sv(r, "node_id"));
    typeOk(w, ref);
    dup(seenM, JSON.stringify([sv(r, "group_id"), refKey(ref)]), `${w}.node_id`, "membership");
    twins.see(ref, `${w}.node_id`);
    members.push({ gid: sv(r, "group_id"), ref });
  }
  checkReferences(h.groups.map((g) => ({ id: sv(g, "group_id"), parent: isNull(cell(g, "parent_group_id")) ? null : sv(g, "parent_group_id") })), members, limits);
}

/** C3: IGDM's `check_references` over groups sorted by group_id bytes and members by "<gid>/<type>:<untagged id>" bytes (section 5.7). */
function checkReferences(groupRows: { id: string; parent: string | null }[], memberRows: { gid: string; ref: NodeRef }[], limits: Readonly<IgdmLimits>): void {
  const groups = [...groupRows].sort((a, b) => compareCodePoints(a.id, b.id));
  const mkey = (m: { gid: string; ref: NodeRef }): string => `${m.gid}/${m.ref.type}:${untagged(m.ref.id)}`;
  const members = [...memberRows].sort((a, b) => compareCodePoints(mkey(a), mkey(b)));
  const parent = new Map(groups.map((g) => [g.id, g.parent]));
  for (const g of groups) {
    if (g.parent !== null && !parent.has(g.parent)) throw new IgdmError("UNRESOLVED_REFERENCE", "C3", { field: `table.groups.${g.id}.parent_group_id`, detail: "unknown group" });
  }
  for (const m of members) {
    if (!parent.has(m.gid)) throw new IgdmError("UNRESOLVED_REFERENCE", "C3", { field: `table.members.${mkey(m)}.group_id`, detail: "unknown group" });
  }
  const state = new Map<string, 0 | 1>();                                   // 0 on the current path, 1 done; iterative
  for (const g of groups) {
    if (state.has(g.id)) continue;
    const path: string[] = [];
    let cur: string | null = g.id;
    while (cur !== null && !state.has(cur)) { state.set(cur, 0); path.push(cur); cur = parent.get(cur) ?? null; }
    if (cur !== null && state.get(cur) === 0) {
      const cycle = path.slice(path.indexOf(cur));
      const first = cycle.reduce((a, b) => (compareCodePoints(b, a) < 0 ? b : a));
      throw new IgdmError("GROUP_CYCLE", "C3", { field: `table.groups.${first}.parent_group_id`, detail: "group is its own ancestor" });
    }
    for (const id of path) state.set(id, 1);
  }
  const depth = new Map<string, number>();
  for (const g of groups) {
    const path: string[] = [];
    let cur: string | null = g.id;
    while (cur !== null && !depth.has(cur)) { path.push(cur); cur = parent.get(cur) ?? null; }
    let d = cur !== null ? depth.get(cur)! : -1;
    for (let i = path.length - 1; i >= 0; i--) depth.set(path[i]!, ++d);
    if (depth.get(g.id)! > limits.maxGroupDepth) throw new IgdmError("DATAMATICS_LIMIT_EXCEEDED", "C3", { field: "max_group_depth", detail: `group ${g.id} nests deeper than ${limits.maxGroupDepth}` });
  }
}

function fromStrict(e: StrictError): IgdmError {
  const step = e.stage === "bytes" ? "C0" : "C1";
  if (e.kind === "limit") return new IgdmError("DATAMATICS_LIMIT_EXCEEDED", step, { field: e.field === "size" ? "max_payload_bytes" : e.field, detail: e.detail });
  return new IgdmError("MALFORMED_CONSUMPTION", step, { field: e.field, detail: e.detail });
}

/** C0-C3 over the exact hint-document bytes: synchronous and pure. A document that passes is a well-formed hint set, not a verified one. */
export function readHintSet(bytes: Uint8Array, opts?: { limits?: Partial<IgdmLimits> }): HintSet {
  if (!(bytes instanceof Uint8Array)) throw new TypeError("bytes must be a Uint8Array");
  const limits = resolveLimits(opts?.limits);
  let text: string, blocks: Map<string, StrictRow[]>;
  try { ({ text, blocks } = readCanonical(bytes, IGDC_SHAPES, { maxBytes: limits.maxPayloadBytes, maxRows: limits.maxRowsPerTable })); }
  catch (e) { if (e instanceof StrictError) throw fromStrict(e); throw e; }
  const h: HintSet = Object.freeze({
    meta: blocks.get("meta.igdc")![0]!, layout: blocks.get("meta.layout")![0]!,
    nodes: Object.freeze(blocks.get("table.nodes")!), edges: Object.freeze(blocks.get("table.edges")!),
    groups: Object.freeze(blocks.get("table.groups")!), members: Object.freeze(blocks.get("table.members")!),
  });
  checkFields(h);
  const again = writeModel([
    { shape: IGDC_SHAPES[0]!, rows: [h.meta] }, { shape: IGDC_SHAPES[1]!, rows: [h.layout] }, { shape: IGDC_SHAPES[2]!, rows: h.nodes },
    { shape: IGDC_SHAPES[3]!, rows: h.edges }, { shape: IGDC_SHAPES[4]!, rows: h.groups }, { shape: IGDC_SHAPES[5]!, rows: h.members },
  ]);
  if (again !== text) throw new IgdmError("MALFORMED_CONSUMPTION", "C0", { field: "canonical_form", detail: "not the canonical writer's output for this hint set" });
  checkAddresses(h, limits);
  return h;
}
