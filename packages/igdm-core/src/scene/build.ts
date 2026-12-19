// packages/igdm-core/src/scene/build.ts — binding a well-formed hint set to a compiled V1a scene (B0-B4, design 39 section 8) and the
// igs-igdm/1 mapping (B5, section 6). The build starts from the V1a Scene object and only ADDS reserved names (section 6.12).
import type { NodeRef, SceneCompilation, WireNodeRef } from "isongraph-visualize-scene-core";
import { canonicalBytes, type CJValue, compareNodeRef, compareUtf8, sha256Hex } from "isongraph-visualize-scene-core/primitives";
import { IgdmError } from "../errors.js";
import { compareTypedEdge, parseId } from "../igdc/address.js";
import type { HintSet } from "../igdc/hints.js";
import type { IsonCell } from "../ison/document.js";
import { relationViolation } from "./relations.js";
import { type EnrichedScene, type EnrichedSceneEdge, type EnrichedSceneNode, EXTENSION, type LayoutIntent, type LayoutNodeIntent, type SceneGroup } from "./types.js";

type Row = Readonly<Record<string, IsonCell>>;
const cell = (r: Row, k: string): IsonCell => r[k] ?? { t: "null" };
const s = (r: Row, k: string): string => (cell(r, k) as { v: string }).v;              // after C1: a string column
const present = (r: Row, k: string): boolean => cell(r, k).t !== "null";
const nodeRef = (type: string, tagged: string): NodeRef => ({ type, id: parseId(tagged) });
const wire = (type: string, tagged: string): WireNodeRef => ({ id: tagged, type });
const nodeKey = (type: string, tagged: string): string => JSON.stringify([type, tagged]);   // tagged ids are canonical after C2: typed equality
const memberKey = (r: Row): string => `${s(r, "group_id")}/${s(r, "node_type")}:${s(r, "node_id")}`;
const edgeField = (r: Row): string => `table.edges.${s(r, "source_type")}:${s(r, "source_id")}/${s(r, "relation")}/${s(r, "target_type")}:${s(r, "target_id")}/${s(r, "ordinal")}`;
const edgeKey = (st: string, sid: string, rel: string, tt: string, tid: string, ord: string): string => JSON.stringify([st, sid, rel, tt, tid, ord]);
const byCodePoints = (a: string, b: string): number => compareUtf8(a, b);

/** B0-B4, first failure wins. */
export function bindHints(core: SceneCompilation, h: HintSet): void {
  const m = h.meta;
  if (s(m, "target_serialization_profile") !== "ison-v1") throw new IgdmError("HINT_PROFILE_UNSUPPORTED", "B0", { reason: "SERIALIZATION_PROFILE", field: "meta.igdc.target_serialization_profile" });
  if (s(m, "target_multigraph") !== "false") throw new IgdmError("HINT_PROFILE_UNSUPPORTED", "B0", { reason: "MULTIGRAPH", field: "meta.igdc.target_multigraph" });
  if (s(m, "target_artifact_sha256") !== core.artifactSha256) throw new IgdmError("HINT_TARGET_MISMATCH", "B1", { field: "meta.igdc.target_artifact_sha256" });
  if ((s(m, "target_directed") === "true") !== core.scene.graph.directed) throw new IgdmError("HINT_FACT_MISMATCH", "B2", { reason: "DIRECTED", field: "meta.igdc.target_directed" });

  // B3: every node row, then every edge row, then every membership names exactly one scene object; each table in semantic order
  const sceneNodes = new Set(core.scene.nodes.map((n) => nodeKey(n.ref.type, n.ref.id)));
  const sceneEdges = new Set(core.scene.edges.map((e) => edgeKey(e.ref.src.type, e.ref.src.id, e.ref.rel, e.ref.tgt.type, e.ref.tgt.id, e.ref.ord)));
  const nodes = [...h.nodes].sort((a, b) => compareNodeRef(nodeRef(s(a, "node_type"), s(a, "node_id")), nodeRef(s(b, "node_type"), s(b, "node_id"))));
  for (const r of nodes) {
    if (!sceneNodes.has(nodeKey(s(r, "node_type"), s(r, "node_id")))) {
      throw new IgdmError("HINT_UNRESOLVED_ADDRESS", "B3", { reason: "NODE", field: `table.nodes.${s(r, "node_type")}:${s(r, "node_id")}` });
    }
  }
  const edgeAddr = (r: Row) => ({ src: nodeRef(s(r, "source_type"), s(r, "source_id")), rel: s(r, "relation"), tgt: nodeRef(s(r, "target_type"), s(r, "target_id")), ord: s(r, "ordinal") });
  const edges = [...h.edges].sort((a, b) => compareTypedEdge(edgeAddr(a), edgeAddr(b)));
  for (const r of edges) {
    if (!sceneEdges.has(edgeKey(s(r, "source_type"), s(r, "source_id"), s(r, "relation"), s(r, "target_type"), s(r, "target_id"), s(r, "ordinal")))) {
      throw new IgdmError("HINT_UNRESOLVED_ADDRESS", "B3", { reason: "EDGE", field: edgeField(r) });
    }
  }
  const members = [...h.members].sort((a, b) => byCodePoints(memberKey(a), memberKey(b)));
  for (const r of members) {
    if (!sceneNodes.has(nodeKey(s(r, "node_type"), s(r, "node_id")))) throw new IgdmError("HINT_UNRESOLVED_ADDRESS", "B3", { reason: "MEMBER", field: `table.members.${memberKey(r)}` });
  }

  // B4: IGDM's relation rules; memberships in key order, conflicts reported at the later membership; then reachability by group_id bytes
  const groups = [...h.groups].sort((a, b) => byCodePoints(s(a, "group_id"), s(b, "group_id")))
    .map((g) => ({ id: s(g, "group_id"), intent: s(g, "intent"), parent: present(g, "parent_group_id") ? s(g, "parent_group_id") : null }));
  const v = relationViolation(groups, members.map((r) => ({ gid: s(r, "group_id"), node: nodeKey(s(r, "node_type"), s(r, "node_id")) })));
  if (v !== null) {
    if (v.reason === "UNREACHABLE_GROUP") throw new IgdmError("HINT_RELATION_VIOLATION", "B4", { reason: v.reason, field: `table.groups.${v.group}` });
    const r = members.find((x) => s(x, "group_id") === v.membership.gid && nodeKey(s(x, "node_type"), s(x, "node_id")) === v.membership.node)!;
    throw new IgdmError("HINT_RELATION_VIOLATION", "B4", { reason: v.reason, field: `table.members.${memberKey(r)}` });
  }
}

// ---------------------------------------------------------------- B5: the igs-igdm/1 mapping (section 6)
const str = (r: Row, k: string): string | undefined => { const c = cell(r, k); return c.t === "str" ? c.v : undefined; };
const xOr = (r: Row, k: string): string | undefined => str(r, k) ?? str(r, `${k}_x`);
const tok = (r: Row, k: string): boolean | undefined => { const v = str(r, k); return v === undefined ? undefined : v === "true"; };
const lod = (r: Row): number | undefined => { const c = cell(r, "lod_min"); return c.t === "int" ? Number(c.v) : undefined; };
/** Sets only present values: an IGDC null produces no field, a non-null cell always one (OD-10 A). */
function put<T extends object>(o: T, k: string, v: unknown): void { if (v !== undefined) (o as Record<string, unknown>)[k] = v; }

function interaction(r: Row, keys: readonly string[]): Record<string, boolean> | undefined {
  const o: Record<string, boolean> = {};
  for (const k of keys) put(o, k, tok(r, k));
  return Object.keys(o).length > 0 ? o : undefined;                            // omitted when empty
}

const NOT_CARRIED = { nodes: ["magnitude", "shape_role", "temporal_state", "temporal_order"], edges: ["pattern_role", "direction_display", "temporal_state", "temporal_order"] } as const;

/** Section 6.8 / 7 (b): IGDC columns with a non-null value that igs-igdm/1 does not carry; an `_x` sibling counts under its base column. */
export function notCarried(h: HintSet): string[] {
  const out = new Set<string>();
  for (const [table, rows] of [["nodes", h.nodes], ["edges", h.edges]] as const) {
    for (const r of rows) for (const col of NOT_CARRIED[table]) if (present(r, col) || present(r, `${col}_x`)) out.add(`${table}.${col}`);
  }
  return [...out].sort(byCodePoints);
}

export interface Built { scene: EnrichedScene; sceneBytes: Uint8Array; sceneSha256: string; recordBytes: Uint8Array; notCarried: readonly string[] }

/** B5: map, canonicalize (scene-core's IGS-CJ/1), hash; then the serialized igs-igdm-record/1. */
export async function buildEnrichedScene(core: SceneCompilation, h: HintSet, hintSha256: string): Promise<Built> {
  const scene = structuredClone(core.scene) as unknown as EnrichedScene;
  const nodeIndex = new Map(scene.nodes.map((n, i) => [nodeKey(n.ref.type, n.ref.id), i]));
  const edgeIndex = new Map(scene.edges.map((e, i) => [edgeKey(e.ref.src.type, e.ref.src.id, e.ref.rel, e.ref.tgt.type, e.ref.tgt.id, e.ref.ord), i]));
  for (const r of h.nodes) {
    const n: EnrichedSceneNode = scene.nodes[nodeIndex.get(nodeKey(s(r, "node_type"), s(r, "node_id")))!]!;
    put(n, "display_label", str(r, "label"));
    put(n, "role", xOr(r, "role"));
    put(n, "ring", xOr(r, "ring"));
    put(n, "a11y_role", xOr(r, "a11y_role"));
    put(n, "emphasis", str(r, "emphasis"));
    put(n, "badge", str(r, "badge"));
    put(n, "visibility", str(r, "visibility"));
    put(n, "lod_min", lod(r));
    put(n, "interaction", interaction(r, ["selectable", "focusable", "expandable", "drilldown"]));
    put(n, "a11y_text", str(r, "a11y_text"));
  }
  for (const r of h.edges) {
    const e: EnrichedSceneEdge = scene.edges[edgeIndex.get(edgeKey(s(r, "source_type"), s(r, "source_id"), s(r, "relation"), s(r, "target_type"), s(r, "target_id"), s(r, "ordinal")))!]!;
    put(e, "display_label", str(r, "label"));
    put(e, "role", xOr(r, "role"));
    put(e, "emphasis", str(r, "emphasis"));
    put(e, "visibility", str(r, "visibility"));
    put(e, "lod_min", lod(r));
    put(e, "interaction", interaction(r, ["selectable", "focusable"]));
    put(e, "a11y_text", str(r, "a11y_text"));
  }
  const byNodeOrder = (a: WireNodeRef, b: WireNodeRef): number => compareNodeRef(nodeRef(a.type, a.id), nodeRef(b.type, b.id));
  const membersOf = new Map<string, WireNodeRef[]>();                             // one pass over the memberships: linear, not groups x members (audit F-04)
  for (const m of h.members) {
    const gid = s(m, "group_id");
    const list = membersOf.get(gid);
    if (list) list.push(wire(s(m, "node_type"), s(m, "node_id"))); else membersOf.set(gid, [wire(s(m, "node_type"), s(m, "node_id"))]);
  }
  const groups: SceneGroup[] = h.groups.map((g) => {
    const gid = s(g, "group_id");
    const members = (membersOf.get(gid) ?? []).sort(byNodeOrder);
    const out: SceneGroup = { id: gid, intent: s(g, "intent") as SceneGroup["intent"], members };
    put(out, "parent", str(g, "parent_group_id"));
    put(out, "display_label", str(g, "label"));
    put(out, "role", xOr(g, "role"));
    put(out, "collapsed", tok(g, "collapsed"));
    put(out, "visibility", str(g, "visibility"));
    put(out, "lod_min", lod(g));
    put(out, "a11y_text", str(g, "a11y_text"));
    return out;
  }).sort((a, b) => byCodePoints(a.id, b.id));
  const layout: LayoutIntent = {};
  put(layout, "family", xOr(h.layout, "family"));
  put(layout, "direction", str(h.layout, "direction"));
  put(layout, "stability", str(h.layout, "stability"));
  const entries: LayoutNodeIntent[] = [];
  for (const r of h.nodes) {
    const rank = cell(r, "layout_rank"), anchor = tok(r, "layout_anchor");
    if (rank.t === "null" && anchor === undefined) continue;
    const entry: LayoutNodeIntent = { ref: wire(s(r, "node_type"), s(r, "node_id")) };
    if (rank.t === "int") entry.rank = rank.v.toString();                     // canonical decimal string, never a JSON number (section 6.7)
    put(entry, "anchor", anchor);
    entries.push(entry);
  }
  if (entries.length > 0) layout.nodes = entries.sort((a, b) => byNodeOrder(a.ref, b.ref));
  scene.extensions = [EXTENSION];
  scene.enrichments = [{ kind: "IGDC/1", payload_sha256: hintSha256, igdm_payload_sha256: s(h.meta, "igdm_payload_sha256") }];
  if (groups.length > 0) scene.groups = groups;
  if (Object.keys(layout).length > 0) scene.layout_intent = layout;
  const sceneBytes = canonicalBytes(scene as unknown as CJValue);
  const sceneSha256 = await sha256Hex(sceneBytes);
  const nc = notCarried(h);
  const record: Record<string, CJValue> = {
    record_spec: "igs-igdm-record/1", extension: EXTENSION, scene_sha256: sceneSha256, core_scene_sha256: core.sceneSha256,
    artifact_sha256: core.artifactSha256, payload_sha256: hintSha256, igdm_payload_sha256: s(h.meta, "igdm_payload_sha256"), route: "B",
    checks: ["C0", "C1", "C2", "C3", "B0", "B1", "B2", "B3", "B4"],
  };
  if (nc.length > 0) record["not_carried"] = nc;
  return { scene, sceneBytes, sceneSha256, recordBytes: canonicalBytes(record), notCarried: Object.freeze(nc) };
}
