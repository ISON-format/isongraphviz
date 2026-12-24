// src/enrichment.ts - igr-model/2 types and the light consumer-side functions (design 41 sections 3.1, 3.4, 3.5, 5.1). Subpath
// "isongraph-visualize-renderer-core/enrichment"; re-exported by "./enriched". Imports only renderer-core modules and scene-core/primitives: no
// layout-igdm or igdm-core code (R-24), so a renderer, companion or exporter that recognises enriched models bundles no extension code.
import { canonicalBytesSigned, type CJValue } from "isongraph-visualize-scene-core/primitives";
import { IgrError } from "./errors.js";
import { copyEdgeRef, copyNodeRef } from "./elements.js";
import { ENRICHED_BRAND, ENRICHMENT, isRenderModel } from "./model.js";
import { fitViewport } from "./reduce.js";
import { initialState } from "./state.js";
import type { RenderModel, SemanticState } from "./types.js";

export type HintRole = "neutral" | "active" | "inactive" | "selected" | "warning" | "negative" | "positive" | "info" | "emphasis-high" | "emphasis-low";
export type HintEmphasis = "none" | "low" | "medium" | "high";
export type HintVisibility = "visible" | "collapsed" | "hidden";

export interface NodeHints {
  /** = the index of model.nodes[i]; not in the bytes */
  readonly index: number;
  readonly role: HintRole; readonly emphasis: HintEmphasis; readonly visibility: HintVisibility; readonly lod_min: number;
  readonly interaction: { readonly drilldown: boolean; readonly expandable: boolean; readonly focusable: boolean; readonly selectable: boolean };
  readonly display_label?: string; readonly badge?: string; readonly ring?: HintRole; readonly a11y_role?: HintRole; readonly a11y_text?: string;
}
export interface EdgeHints {
  readonly index: number;
  readonly role: HintRole; readonly emphasis: HintEmphasis; readonly visibility: HintVisibility; readonly lod_min: number;
  readonly interaction: { readonly focusable: boolean; readonly selectable: boolean };
  readonly display_label?: string; readonly a11y_text?: string;
}
export interface ModelGroup {
  /** position in groups; not in the bytes */
  readonly index: number;
  readonly id: string; readonly intent: "hull" | "hierarchy" | "collapse" | "aggregate";
  /** node indexes into model.nodes, strictly ascending, may be empty */
  readonly members: readonly number[];
  /** index into groups of the parent group; absent for a root group */
  readonly parent?: number;
  readonly role: HintRole; readonly collapsed: boolean; readonly visibility: HintVisibility; readonly lod_min: number;
  readonly display_label?: string; readonly a11y_text?: string;
}
export interface EnrichedRenderModel {
  readonly igr_model: "igr-model/2";
  /**
   * An igr-model/1 model of the scene's core fields under the enriched scene identity (isRenderModel(model) is true). An IGR/1 consumer that has
   * not adopted igr-model/2 renders it as the projection and ignores every hint, including declared visibility "hidden" unless the host passes
   * initialEnrichedState(em, size) as loadScene's `initial`; do not export it with export-core before step 8; enrichmentOf(model) returns this
   * EnrichedRenderModel.
   */
  readonly model: RenderModel;
  /** present iff the scene declares it */
  readonly extensions?: readonly ["igs-igdm/1"];
  /** nodeHints[i] belongs to model.nodes[i] */
  readonly nodeHints: readonly NodeHints[];
  /** edgeHints[j] belongs to model.edges[j] */
  readonly edgeHints: readonly EdgeHints[];
  /** scene order (id, UTF-8 bytes) */
  readonly groups: readonly ModelGroup[];
}

const frozenArray = (v: unknown): v is readonly unknown[] => Array.isArray(v) && Object.isFrozen(v);

/**
 * Brand and shape check (design 41 section 5.1); never throws. True iff `v` carries the own igr-model/2 brand, is frozen, has igr_model
 * "igr-model/2", a `model` that isRenderModel accepts, frozen hint arrays parallel to its nodes and edges, a frozen `groups` array, and `extensions`
 * absent or a frozen ["igs-igdm/1"]. A structured clone is not one (the brand is not cloned). A guard against accident, not a trust token.
 */
export function isEnrichedRenderModel(v: unknown): v is EnrichedRenderModel {
  try {
    if (typeof v !== "object" || v === null) return false;
    const m = v as Record<PropertyKey, unknown>;
    if (!Object.prototype.hasOwnProperty.call(m, ENRICHED_BRAND) || m[ENRICHED_BRAND] !== true || !Object.isFrozen(m)) return false;
    if (m["igr_model"] !== "igr-model/2") return false;
    const model = m["model"];
    if (!isRenderModel(model)) return false;
    const nodeHints = m["nodeHints"], edgeHints = m["edgeHints"], groups = m["groups"];
    if (!frozenArray(nodeHints) || !frozenArray(edgeHints) || !frozenArray(groups)) return false;
    if (nodeHints.length !== model.nodes.length || edgeHints.length !== model.edges.length) return false;
    if (Object.prototype.hasOwnProperty.call(m, "extensions")) {
      const x = m["extensions"];
      if (!frozenArray(x) || x.length !== 1 || x[0] !== "igs-igdm/1") return false;
    }
    return true;
  } catch { return false; }
}

const notAModel = (): IgrError => new IgrError("INVALID_INPUT", "NOT_A_RENDER_MODEL");

/** Plain-data copy of a model value for the canonical writer: arrays and objects copied, `undefined` members omitted (absent, never null). */
const data = (v: unknown): CJValue => {
  if (Array.isArray(v)) return v.map(data);
  if (typeof v === "object" && v !== null) {
    const out: Record<string, CJValue> = {};
    for (const k of Object.keys(v)) { const x = (v as Record<string, unknown>)[k]; if (x !== undefined) out[k] = data(x); }
    return out;
  }
  return v as CJValue;
};
/** Every own enumerable key of a hint record or group except `index` (positions are never serialized, section 3.5). */
const record = (h: object): Record<string, CJValue> => { const out = data(h) as Record<string, CJValue>; delete out["index"]; return out; };
/** The keys of an EnrichedRenderModel that are not copied as such into the bytes (section 3.5 writes them from model and the hint arrays). */
const COMPOSED = ["igr_model", "model", "nodeHints", "edgeHints", "groups"];
/** The igr-model/1 keys of section 3.5, written from `model` only: a key of that name elsewhere in an accepted object is ignored (audit F-03). */
const CORE_KEYS = ["artifact_sha256", "bounds", "categories", "directed", "edges", "igr_model", "layout_sha256", "nodes", "scale", "scene_sha256"];

/**
 * The canonical bytes of igr-model/2 (design 41 section 3.5): canonicalBytesSigned (IGR-CJ/1) of the igr-model/1 keys with exactly their modelBytes
 * values (always written from `model`: a hint record or a top-level key of the same name never replaces one, audit F-03), each node and edge merged
 * with its hint record, `groups` (always present), `extensions` when present (as every other own enumerable key of em), `igr_model` "igr-model/2". `index`
 * is never serialized; optional keys are absent, never null. INVALID_INPUT/NOT_A_RENDER_MODEL unless isEnrichedRenderModel(em).
 */
export function enrichedModelBytes(em: EnrichedRenderModel): Uint8Array {
  if (!isEnrichedRenderModel(em)) throw notAModel();
  const m = em.model;
  const v: Record<string, CJValue> = {
    artifact_sha256: m.artifactSha256, categories: [...m.categories], directed: m.directed,
    edges: m.edges.map((e, j) => ({ ...record(em.edgeHints[j]!), label: e.label, ref: copyEdgeRef(e.ref) as unknown as CJValue, src: e.src, tgt: e.tgt })),
    groups: em.groups.map(record),
    igr_model: em.igr_model, layout_sha256: m.layoutSha256,
    nodes: m.nodes.map((n, i) => ({ ...record(em.nodeHints[i]!), category: n.category, degree: n.degree, label: n.label, ref: copyNodeRef(n.ref) as unknown as CJValue, x: n.x, y: n.y })),
    scale: m.scale, scene_sha256: m.sceneSha256,
  };
  if (m.bounds) v["bounds"] = { ...m.bounds };
  for (const k of Object.keys(em)) if (!COMPOSED.includes(k) && !CORE_KEYS.includes(k)) v[k] = data((em as unknown as Record<string, unknown>)[k]);
  return canonicalBytesSigned(v);
}

/** A group and at most 64 ancestors: igdm-core's group depth limit (64, root at depth 0) plus one (design 45 section 4.2). */
const MAX_GROUP_CHAIN = 65;

/** True when v is an integer index into an array of length n (as renderer-svg's hull walk reads member indexes). */
const isIndex = (v: unknown, n: number): v is number => typeof v === "number" && Number.isInteger(v) && v >= 0 && v < n;

/**
 * byGroup[i] is true when model node i is a direct member of a group hidden by declaration: that group or one of its ancestors through
 * `parent` (any intent, hulls included, through any intent) has visibility "hidden" (design 44 section 8.3, OD-48 (b), OD-55 (b);
 * design 45 section 4). A chain visits at most MAX_GROUP_CHAIN groups and ends at a parent that is not a group index; a member that is not a
 * node index is ignored; so a forged plain-data em (design 45 section 4.4) terminates with a result that does not depend on group order.
 */
function hiddenByGroup(em: EnrichedRenderModel): boolean[] {
  const groups = em.groups, G = groups.length, n = em.nodeHints.length;
  const own = groups.map((g) => g.visibility === "hidden");
  const parent = groups.map((g) => g.parent);
  const byGroup = new Array<boolean>(n).fill(false);
  for (let k = 0; k < G; k++) {
    let g = k, seen = 1;
    while (!own[g]) {
      const p = parent[g];
      if (seen === MAX_GROUP_CHAIN || !isIndex(p, G)) { g = -1; break; }
      g = p; seen++;
    }
    if (g !== -1) for (const i of groups[k]!.members) if (isIndex(i, n)) byGroup[i] = true;
  }
  return byGroup;
}

/**
 * The initial runtime state of an enriched model (design 41 section 3.4 with erratum E-6; design 45 section 4), composed of existing IGR/1
 * functions only: initialState(em.model, size); then `hidden.nodes` = every node whose OWN declared visibility is "hidden" or that is a direct
 * member of a group hidden by declaration (the group or an ancestor through `parent`, of any intent, has visibility "hidden"), once each, in scene
 * order, and `hidden.edges` = every edge whose OWN declared visibility is "hidden", in scene order (an edge hidden only by the cascade of an
 * endpoint is not listed; `collapsed` and a group's "collapsed" are not applied: LOD, step 4); then the viewport fitted (fitViewport, default
 * padding) over the effectively visible nodes, unchanged when none is visible. Hosts pass it as loadScene's `initial`, so that declared-hidden
 * elements start hidden; the user may change it. Errors: NOT_A_RENDER_MODEL, then initialState's size checks. For a forged em made of plain data
 * (groups entries plain objects, members arrays) it terminates and throws nothing else; accessor or Proxy forgeries are out of scope.
 */
export function initialEnrichedState(em: EnrichedRenderModel, size: { width: number; height: number }): SemanticState {
  if (!isEnrichedRenderModel(em)) throw notAModel();
  const m = em.model;
  const s0 = initialState(m, size);
  const byGroup = hiddenByGroup(em);
  const s1: SemanticState = {
    ...s0,
    hidden: {
      nodes: m.nodes.filter((n, i) => em.nodeHints[i]!.visibility === "hidden" || byGroup[i] === true).map((n) => copyNodeRef(n.ref)),
      edges: m.edges.filter((e, j) => em.edgeHints[j]!.visibility === "hidden").map((e) => copyEdgeRef(e.ref)),
    },
  };
  return { ...s1, viewport: fitViewport(m, s1) };
}

/**
 * The EnrichedRenderModel whose `model` is `model`, else undefined; never throws (design 41 section 5.1). The hook through which an adoption step
 * lets an existing entry point that receives only em.model find the hints (section 1.1). It (1) returns undefined unless isRenderModel(model)
 * (which never invokes an accessor), (2) inside try/catch reads the own descriptor of the enrichment key and, if it is an accessor, calls its getter
 * once, (3) returns the result only if it is an EnrichedRenderModel whose `model` is `model`. Works across bundled copies (Symbol.for keys).
 */
export function enrichmentOf(model: unknown): EnrichedRenderModel | undefined {
  if (!isRenderModel(model)) return undefined;
  try {
    const d = Object.getOwnPropertyDescriptor(model, ENRICHMENT);
    if (d === undefined || typeof d.get !== "function") return undefined;
    const result: unknown = d.get.call(model);
    return isEnrichedRenderModel(result) && result.model === model ? result : undefined; // inside the try: a hostile result cannot throw out (audit F-04)
  } catch { return undefined; }
}
