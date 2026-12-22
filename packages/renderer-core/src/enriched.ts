// src/enriched.ts - buildEnrichedRenderModel (design 41 sections 3.2, 3.3, 3.7, 5.2, 5.3; OD-26 (a1), OD-27 (i)(a)). Subpath
// "isongraph-visualize-renderer-core/enriched": Visualize-level, DRAFT until igs-igdm/1 freezes (design 40 OD-17); no IGR/1 conformance claim for
// enriched scenes. buildRenderModel with three changes: bindEnrichedLayout in place of bindLayout, a label budget that also counts the hint strings,
// and the hints of section 3.3 derived once, here, from the verified scene (Law 5). No new error code or reason. No verification status (OD-24).
import { groupsOf } from "isongraph-visualize-igdm-core/scene";
import type { EnrichedScene, EnrichedSceneEdge, EnrichedSceneNode, SceneGroup } from "isongraph-visualize-igdm-core/scene";
import { bindEnrichedLayout } from "isongraph-visualize-layout-igdm";
import { nodeKey, nodeRefFromWire, snapshotBytes } from "isongraph-visualize-scene-core/primitives";
import { IgrError } from "./errors.js";
import { resolveLimits } from "./limits.js";
import { deepFreeze, deriveModel, ENRICHED_BRAND } from "./model.js";
import type { RenderLimits } from "./types.js";
import type { EdgeHints, EnrichedRenderModel, HintEmphasis, HintRole, HintVisibility, ModelGroup, NodeHints } from "./enrichment.js";

export { enrichedModelBytes, enrichmentOf, initialEnrichedState, isEnrichedRenderModel } from "./enrichment.js";
export type { EdgeHints, EnrichedRenderModel, HintEmphasis, HintRole, HintVisibility, ModelGroup, NodeHints } from "./enrichment.js";

/** The ten ROLE tokens of design 39 section 6.2, copied from igdm-core src/vocabulary.ts (its ./scene subpath does not export them; T-10 pins the copy). */
const ROLES = ["neutral", "active", "inactive", "selected", "warning", "negative", "positive", "info", "emphasis-high", "emphasis-low"] as const;

/** role?(x): x when it is one of the ten ROLE tokens, else absent. On a verified scene any other value is an x- token (39 section 6.10). */
const roleOf = (x: string | undefined): HintRole | undefined => ((ROLES as readonly (string | undefined)[]).includes(x) ? (x as HintRole) : undefined);
/** An IGS/1 section 6 default for an absent value. */
const dflt = <T>(v: T | undefined, d: T): T => (v === undefined ? d : v);
/** UTF-16 units of an optional hint string (section 3.7). */
const hintUnits = (s: string | undefined): number => (s === undefined ? 0 : s.length);

function nodeHints(n: EnrichedSceneNode, index: number): NodeHints {
  const i = n.interaction;
  const h: Record<string, unknown> = {
    index,
    role: dflt(roleOf(n.role), "neutral"),
    emphasis: dflt(n.emphasis as HintEmphasis | undefined, "none"),
    visibility: dflt(n.visibility as HintVisibility | undefined, "visible"),
    lod_min: dflt(n.lod_min, 0),
    interaction: { drilldown: dflt(i?.drilldown, false), expandable: dflt(i?.expandable, false), focusable: dflt(i?.focusable, true), selectable: dflt(i?.selectable, true) },
  };
  if (n.display_label !== undefined) h["display_label"] = n.display_label;
  if (n.badge !== undefined) h["badge"] = n.badge;
  const ring = roleOf(n.ring);
  if (ring !== undefined) h["ring"] = ring;
  const a11yRole = roleOf(n.a11y_role);
  if (a11yRole !== undefined) h["a11y_role"] = a11yRole;
  if (n.a11y_text !== undefined) h["a11y_text"] = n.a11y_text;
  return h as unknown as NodeHints;
}

function edgeHints(e: EnrichedSceneEdge, index: number): EdgeHints {
  const ei = e.interaction;
  const h: Record<string, unknown> = {
    index,
    role: dflt(roleOf(e.role), "neutral"),
    emphasis: dflt(e.emphasis as HintEmphasis | undefined, "none"),
    visibility: dflt(e.visibility as HintVisibility | undefined, "visible"),
    lod_min: dflt(e.lod_min, 0),
    interaction: { focusable: dflt(ei?.focusable, true), selectable: dflt(ei?.selectable, true) },
  };
  if (e.display_label !== undefined) h["display_label"] = e.display_label;
  if (e.a11y_text !== undefined) h["a11y_text"] = e.a11y_text;
  return h as unknown as EdgeHints;
}

/** Groups in scene order; members as node indexes (scene order, so ascending: 39 section 6.9); parent as a group index (section 3.3). */
function modelGroups(groups: readonly SceneGroup[], nodeIndex: ReadonlyMap<string, number>): ModelGroup[] {
  const groupIndex = new Map(groups.map((g, k) => [g.id, k] as const));
  const at = <T>(m: ReadonlyMap<string, T>, k: string): T => {
    const v = m.get(k);
    if (v === undefined) throw new Error("renderer-core internal error: an unresolvable group member or parent after verification"); // unreachable (39 section 6.11 step 5)
    return v;
  };
  return groups.map((g, index) => {
    const out: Record<string, unknown> = {
      index, id: g.id, intent: g.intent,
      members: g.members.map((m) => at(nodeIndex, nodeKey(nodeRefFromWire({ id: m.id, type: m.type })))),
      role: dflt(roleOf(g.role), "neutral"),
      collapsed: dflt(g.collapsed, false),
      visibility: dflt(g.visibility as HintVisibility | undefined, "visible"),
      lod_min: dflt(g.lod_min, 0),
    };
    if (g.parent !== undefined) out["parent"] = at(groupIndex, g.parent);
    if (g.display_label !== undefined) out["display_label"] = g.display_label;
    if (g.a11y_text !== undefined) out["a11y_text"] = g.a11y_text;
    return out as unknown as ModelGroup;
  });
}

/**
 * Visualize-level enriched ingestion; DRAFT until igs-igdm/1 freezes (design 40 OD-17); no IGR/1 conformance claim for enriched scenes.
 *
 * buildRenderModel with bindEnrichedLayout (layout-igdm) in place of bindLayout. Returns a deep-frozen EnrichedRenderModel (igr-model/2) whose
 * `model` is the igr-model/1 model of the core fields bound to the enriched scene and layout hashes, plus the hints of design 41 section 3.3.
 * Errors, first failure wins (section 5.3): TypeError (either snapshot), options SCHEMA / UNREADABLE, resolveLimits, BYTES_LIMIT,
 * bindEnrichedLayout's errors unchanged, NODE_LIMIT, EDGE_LIMIT, LABEL_LIMIT (core strings plus every display_label, badge and a11y_text).
 * Only options.limits is read; any other key is ignored, as buildRenderModel ignores it (no verification label here: OD-24).
 */
export async function buildEnrichedRenderModel(sceneBytes: Uint8Array, layoutBytes: Uint8Array, options?: { limits?: Partial<RenderLimits> }): Promise<EnrichedRenderModel> {
  const s = snapshotBytes(sceneBytes); // both snapshots and the options read happen before the first await
  const l = snapshotBytes(layoutBytes);
  if (options !== undefined && (typeof options !== "object" || options === null)) throw new IgrError("INVALID_INPUT", "SCHEMA", "options", "object expected");
  let rawLimits: unknown;
  try { rawLimits = options === undefined ? undefined : options.limits; } catch { throw new IgrError("INVALID_INPUT", "UNREADABLE", "options.limits", "a property could not be read"); }
  const limits = resolveLimits(rawLimits);
  if (s.length > limits.maxSceneBytes || l.length > limits.maxLayoutBytes) throw new IgrError("RESOURCE_LIMIT", "BYTES_LIMIT");
  const bound = await bindEnrichedLayout(s, l);
  const scene = bound.scene as EnrichedScene;
  const groups = groupsOf(scene);
  if (scene.nodes.length > limits.maxNodes) throw new IgrError("RESOURCE_LIMIT", "NODE_LIMIT");
  if (scene.edges.length > limits.maxEdges) throw new IgrError("RESOURCE_LIMIT", "EDGE_LIMIT");
  let units = 0;
  for (const n of scene.nodes) units += n.label.length + n.category.length + hintUnits(n.display_label) + hintUnits(n.badge) + hintUnits(n.a11y_text);
  for (const e of scene.edges) units += e.label.length + hintUnits(e.display_label) + hintUnits(e.a11y_text);
  for (const g of groups) units += hintUnits(g.display_label) + hintUnits(g.a11y_text);
  if (units > limits.maxTotalLabelUnits) throw new IgrError("RESOURCE_LIMIT", "LABEL_LIMIT");

  let em: EnrichedRenderModel | undefined;
  const model = deriveModel({ scene, sceneSha256: bound.sceneSha256, layout: bound.layout, layoutSha256: bound.layoutSha256 }, s, () => em);
  const nodeIndex = new Map(model.nodes.map((n) => [nodeKey(nodeRefFromWire(n.ref)), n.index] as const));
  const out: Record<string, unknown> = {
    igr_model: "igr-model/2", model,
    nodeHints: scene.nodes.map(nodeHints),
    edgeHints: scene.edges.map(edgeHints),
    groups: modelGroups(groups, nodeIndex),
  };
  if (Object.hasOwn(scene, "extensions")) out["extensions"] = [...scene.extensions];
  Object.defineProperty(out, ENRICHED_BRAND, { value: true, enumerable: false });
  em = deepFreeze(out) as unknown as EnrichedRenderModel;
  return em;
}
