// src/igdm.ts — the adapter of design 44 (OD-8 step 4) sections 6-8, 11-13: IGDM groups as IGLOD/1 groups (leaf sets, eligibility, the catalog),
// declared collapse as the initial state, `lod_min` as a level filter, group `visibility: "hidden"` as a declared-hidden list, and rule H-2 for
// aggregate glyphs. DRAFT until igs-igdm/1 freezes (design 40 OD-17); no conformance claim. With src/enriched.ts the only file that reads
// igs-igdm/1 names, and only `groups` (id, intent, members, parent, collapsed, visibility, lod_min, display_label never) and node and edge `lod_min`,
// from the object verifyEnrichedScene returns (design 44 section 1, Law 4).
import { bindEnrichedLayout } from "isongraph-visualize-layout-igdm";
import { groupsOf, verifyEnrichedScene } from "isongraph-visualize-igdm-core/scene";
import type { EnrichedScene, SceneGroup } from "isongraph-visualize-igdm-core/scene";
import type { Scene } from "isongraph-visualize-scene-core";
import { sha256Hex, snapshotBytes } from "isongraph-visualize-scene-core/primitives";
import { aggregatePreimage, idFromHex } from "./aggregate.js";
import { emptyState, replaceGroups } from "./builders.js";
import { LODError } from "./errors.js";
import { MAX_EDGES, MAX_GROUPS, MAX_INPUT_BYTES, MAX_MEMBER_ENTRIES, MAX_NODES, MAX_STATE_BYTES, resolveBudget, type BudgetOptions, type LodBudget } from "./limits.js";
import { checkViewShape } from "./mapping.js";
import { assembleCatalog } from "./rules.js";
import { keyOfRef } from "./sceneinfo.js";
import { canonicalOrder, checkIntegrity, checkLimits, parseSchema, serializeLODState, toTree } from "./state.js";
import type { EdgePolicy, LODState, LabelPolicy, View, WireEdgeAddress, WireNodeRef } from "./types.js";
import { lg } from "./work.js";

// ---------------------------------------------------------------- public types (section 4.1)

export interface EnrichedCatalogEntry {
  id: string; intent: "hull" | "hierarchy" | "collapse" | "aggregate";
  eligible: boolean; reason?: "HULL" | "SINGLE_LEAF";
  members?: WireNodeRef[];
  agg?: string;
  seeded: boolean;
}
export interface EnrichedGroupCatalog { scene_sha256: string; groups: EnrichedCatalogEntry[] }
export interface LevelFilter { lod_level: "IGLOD-LEVEL/1"; level: number; scene_sha256: string; nodes: WireNodeRef[]; edges: WireEdgeAddress[]; groups: string[] }
export interface DeclaredHidden { lod_hidden: "IGLOD-HIDDEN/1"; scene_sha256: string; groups: string[]; nodes: WireNodeRef[] }
export interface AggregateGlyphs { drawn: string[]; not_drawn: string[] }
type Opt = { budget?: Partial<LodBudget> };

/** Test seam (never used by the public API): extra ticks, so that the INTERNAL/WORK_MODEL path can be exercised (T-11). */
export interface IgdmHooks { bumpTicks?: (add: (k: number) => void) => void }

/** The domain of `lod_min` (39 section 6.2) and therefore of the host's level (section 8.1). */
export const MAX_LEVEL = 1024;
const ZERO64 = "0".repeat(64);
type Intent = EnrichedCatalogEntry["intent"];
type Rec = Record<string, unknown>;
const hasOwn = (o: object, k: string): boolean => Object.prototype.hasOwnProperty.call(o, k);
const isRec = (v: unknown): v is Rec => typeof v === "object" && v !== null && !Array.isArray(v);
const schema = (path: string, detail: string): LODError => new LODError("INVALID_LOD", "SCHEMA", path, detail);
const wire = (r: { id: string; type: string }): WireNodeRef => ({ id: r.id, type: r.type });
const wireEdge = (r: WireEdgeAddress): WireEdgeAddress => ({ ord: r.ord, rel: r.rel, src: wire(r.src), tgt: wire(r.tgt) });

// ---------------------------------------------------------------- the group table of a verified scene (section 6.1)

interface GroupTable {
  n: number; G: number; refs: WireNodeRef[];
  ids: string[]; intent: Intent[]; parent: Int32Array; children: number[][]; members: number[][]; raw: readonly SceneGroup[];
}
/** The work meter of class `igdm` (section 11): one tick per elementary step of the terms of W_igdm. Never an input of any result. */
class IgdmMeter { ticks = 0; add(k = 1): void { this.ticks += k; } }

/** Node index, child lists (scene order), parents and direct members as node indices. Groups come in scene order (ids ascending, 39 section 6.9). */
function groupTable(scene: Scene, meter: IgdmMeter): GroupTable {
  const n = scene.nodes.length;
  const index = new Map<string, number>();
  const refs: WireNodeRef[] = new Array(n);
  for (let i = 0; i < n; i++) { const r = scene.nodes[i]!.ref; refs[i] = wire(r); index.set(keyOfRef(r), i); meter.add(1); }
  const raw = groupsOf(scene as unknown as EnrichedScene);
  const G = raw.length;
  const byId = new Map<string, number>();
  for (let g = 0; g < G; g++) { byId.set(raw[g]!.id, g); meter.add(1); }
  const parent = new Int32Array(G).fill(-1);
  const children: number[][] = Array.from({ length: G }, () => []);
  const members: number[][] = new Array(G);
  for (let g = 0; g < G; g++) {
    const p = raw[g]!.parent;
    if (p !== undefined) { const pi = byId.get(p)!; parent[g] = pi; children[pi]!.push(g); }
    meter.add(1);
    members[g] = raw[g]!.members.map((m) => { meter.add(1); return index.get(keyOfRef(m))!; }); // a member names its node by (type, id) only
  }
  return { n, G, refs, ids: raw.map((g) => g.id), intent: raw.map((g) => g.intent), parent, children, members, raw };
}

/** cnt(g) = |D(g)| + the cnt of every child, any intent (section 11; corpus C-17), children before parents: one pass in decreasing depth. */
function counts(t: GroupTable, meter: IgdmMeter): Float64Array {
  const depth = new Int32Array(t.G).fill(-1);
  for (let g = 0; g < t.G; g++) {
    const path: number[] = [];
    let x = g;
    while (x >= 0 && depth[x]! < 0) { path.push(x); x = t.parent[x]!; }
    let d = x < 0 ? -1 : depth[x]!;
    for (let i = path.length - 1; i >= 0; i--) depth[path[i]!] = ++d;
  }
  const order = Array.from({ length: t.G }, (_, g) => g).sort((a, b) => depth[b]! - depth[a]!);
  const cnt = new Float64Array(t.G);
  for (const g of order) { cnt[g] = cnt[g]! + t.members[g]!.length; if (t.parent[g]! >= 0) cnt[t.parent[g]!] = cnt[t.parent[g]!]! + cnt[g]!; meter.add(1); }
  return cnt;
}

/** W_igdm(T) = 4n + 3 G_s + D_s + C_T (6 + 2 lg(|T| + 1)) of section 11 (PROVISIONAL, UNMEASURED as a bound on time), in BigInt. */
export function workIgdm(n: number, G: number, Ds: number, CT: number, T: number): bigint {
  return 4n * BigInt(n) + 3n * BigInt(G) + BigInt(Ds) + BigInt(CT) * BigInt(6 + 2 * lg(T + 1));
}
function termOf(t: GroupTable, cnt: Float64Array, T: readonly number[]): bigint {
  let Ds = 0;
  for (const m of t.members) Ds += m.length;
  let CT = 0;
  for (const g of T) CT += cnt[g]!;
  return workIgdm(t.n, t.G, Ds, CT, T.length);
}

// ---------------------------------------------------------------- leaf sets (section 6.2)

/** Section 6.2: a link to the child of intent `childIntent` is followed iff the child is not a hull and, when the ROOT of the walk is a collapse or aggregate group, the child is one too. */
const followed = (rootIntent: Intent, childIntent: Intent): boolean => childIntent !== "hull" && (rootIntent === "hierarchy" || childIntent === "collapse" || childIntent === "aggregate");

/**
 * L(g) by the normative walk: depth first from g, a group's direct members before its children, children in scene order, a node kept at its first
 * visit; then sorted by scene index. Iterative (no input depth can overflow a stack), with a per-walk node mark. Never called for a hull.
 */
function leafSet(t: GroupTable, g: number, mark: Int32Array, stamp: number, meter: IgdmMeter): number[] {
  const out: number[] = [];
  const stack = [g];
  while (stack.length > 0) {
    const x = stack.pop()!;
    for (const v of t.members[x]!) {
      meter.add(1); // membership visit
      if (mark[v] !== stamp) { mark[v] = stamp; out.push(v); meter.add(2); } // mark, output entry
    }
    const ch = t.children[x]!;
    for (let i = ch.length - 1; i >= 0; i--) { const c = ch[i]!; if (followed(t.intent[g]!, t.intent[c]!)) stack.push(c); }
  }
  out.sort((a, b) => a - b);
  return out;
}
function leafSets(t: GroupTable, T: readonly number[], meter: IgdmMeter): Map<number, number[]> {
  const mark = new Int32Array(t.n).fill(-1);
  const out = new Map<number, number[]>();
  for (const g of T) if (t.intent[g] !== "hull") out.set(g, leafSet(t, g, mark, g, meter));
  return out;
}

/** Section 7.1: aggregate always; collapse and hierarchy when `collapsed: true` or `visibility: "collapsed"` (an "or"); hidden does not matter. */
function declared(g: SceneGroup): boolean {
  if (g.intent === "aggregate") return true;
  return (g.intent === "collapse" || g.intent === "hierarchy") && (g.collapsed === true || g.visibility === "collapsed");
}

const limits = (scene: Scene, budget: LodBudget): void => {
  if (scene.nodes.length > Math.min(budget.maxNodes, MAX_NODES)) throw new LODError("RESOURCE_LIMIT", "NODE_LIMIT");
  if (scene.edges.length > Math.min(budget.maxEdges, MAX_EDGES)) throw new LODError("RESOURCE_LIMIT", "EDGE_LIMIT");
};
const finishMeter = (meter: IgdmMeter, W: bigint, hooks: IgdmHooks | undefined): void => {
  hooks?.bumpTicks?.((k) => meter.add(k));
  if (BigInt(meter.ticks) > W) throw new LODError("INTERNAL", "WORK_MODEL", undefined, `igdm: ${meter.ticks} > ${W}`);
};

// ---------------------------------------------------------------- enrichedGroupCatalog (sections 6, 11, 12)

export async function enrichedGroupCatalog(sceneBytes: Uint8Array, options?: Opt): Promise<EnrichedGroupCatalog> {
  return (await enrichedGroupCatalogDetailed(sceneBytes, options)).catalog;
}

/** The same call with the work meter and W_igdm exposed (T-11). */
export async function enrichedGroupCatalogDetailed(sceneBytes: Uint8Array, options?: BudgetOptions, hooks?: IgdmHooks): Promise<{ catalog: EnrichedGroupCatalog; ticks: number; W: bigint }> {
  const input = snapshotBytes(sceneBytes); // synchronous, first
  const budget = resolveBudget(options);
  if (input.length > MAX_INPUT_BYTES) throw new LODError("RESOURCE_LIMIT", "INPUT_BYTES");
  const v = await verifyEnrichedScene(input);
  const { scene, sceneSha256 } = v;
  limits(scene, budget);
  const meter = new IgdmMeter();
  const t = groupTable(scene, meter);
  const all = Array.from({ length: t.G }, (_, g) => g);
  const W = termOf(t, counts(t, meter), all);
  if (W > BigInt(budget.maxWork)) throw new LODError("RESOURCE_LIMIT", "WORK_LIMIT");
  const leaves = leafSets(t, all, meter);
  const groups: EnrichedCatalogEntry[] = [];
  let eligibleCount = 0, entries = 0;
  for (let g = 0; g < t.G; g++) {
    const base = { id: t.ids[g]!, intent: t.intent[g]! };
    if (t.intent[g] === "hull") { groups.push({ ...base, eligible: false, reason: "HULL", seeded: false }); continue; }
    const L = leaves.get(g)!;
    if (L.length < 2) { groups.push({ ...base, eligible: false, reason: "SINGLE_LEAF", seeded: false }); continue; }
    if (++eligibleCount > MAX_GROUPS) throw new LODError("RESOURCE_LIMIT", "GROUP_LIMIT");
    entries += L.length;
    if (entries > MAX_MEMBER_ENTRIES) throw new LODError("RESOURCE_LIMIT", "MEMBER_LIMIT");
    groups.push({ ...base, eligible: true, members: L.map((i) => t.refs[i]!), seeded: declared(t.raw[g]!) });
  }
  for (const e of groups) {
    if (!e.eligible) continue;
    meter.add(e.members!.length); // hash: at most one block per entry (an entry is at least 24 bytes)
    e.agg = idFromHex(await sha256Hex(aggregatePreimage(sceneSha256, e.members!)));
  }
  finishMeter(meter, W, hooks);
  return { catalog: { scene_sha256: sceneSha256, groups: groups.map(entryOut) }, ticks: meter.ticks, W };
}
/** Keys in sorted order (the corpus compares canonical bytes, which sort anyway). */
const entryOut = (e: EnrichedCatalogEntry): EnrichedCatalogEntry => {
  const o: EnrichedCatalogEntry = e.eligible ? { agg: e.agg!, eligible: true, id: e.id, intent: e.intent, members: e.members!, seeded: e.seeded } : { eligible: false, id: e.id, intent: e.intent, reason: e.reason!, seeded: false };
  return o;
};

// ---------------------------------------------------------------- initialEnrichedLODState (sections 7, 11, 12)

export async function initialEnrichedLODState(sceneBytes: Uint8Array, layoutBytes: Uint8Array, args: { label_policy: LabelPolicy; zoom_milli: number; edge_policy?: EdgePolicy }, options?: Opt): Promise<LODState> {
  return (await initialEnrichedLODStateDetailed(sceneBytes, layoutBytes, args, options)).state;
}

/** The same call with the work meter and W_igdm exposed (T-11). */
export async function initialEnrichedLODStateDetailed(sceneBytes: Uint8Array, layoutBytes: Uint8Array, args: unknown, options?: BudgetOptions, hooks?: IgdmHooks): Promise<{ state: LODState; ticks: number; W: bigint }> {
  const s = snapshotBytes(sceneBytes); // both snapshots first, synchronous
  const l = snapshotBytes(layoutBytes);
  if (!isRec(args)) throw schema("args", "object expected");
  const own = (k: string): unknown => (hasOwn(args as Rec, k) ? (args as Rec)[k] : undefined); // each read once; any other key is ignored, as emptyState ignores it
  const a = { label_policy: own("label_policy"), zoom_milli: own("zoom_milli"), edge_policy: own("edge_policy") };
  const o: Rec = { collapsed: [], label_policy: a.label_policy, layout_sha256: ZERO64, lod: "IGLOD/1", pinned: [], scene_sha256: ZERO64, zoom_milli: a.zoom_milli };
  if (a.edge_policy !== undefined) o["edge_policy"] = a.edge_policy;
  const tree = toTree(o); // the owned copy (29 section 11 caller-graph rules: cyclic SCHEMA, VISIT_LIMIT)
  const budget = resolveBudget(options);
  const judged = judgeArgs(tree);
  if (s.length + l.length > MAX_INPUT_BYTES) throw new LODError("RESOURCE_LIMIT", "INPUT_BYTES");
  const bound = await bindEnrichedLayout(s, l);
  const scene = bound.scene as Scene;
  limits(scene, budget);
  const meter = new IgdmMeter();
  const t = groupTable(scene, meter);
  const candidates: number[] = [];
  for (let g = 0; g < t.G; g++) if (declared(t.raw[g]!)) candidates.push(g);
  const W = termOf(t, counts(t, meter), candidates);
  if (W > BigInt(budget.maxWork)) throw new LODError("RESOURCE_LIMIT", "WORK_LIMIT");
  const leaves = leafSets(t, candidates, meter);
  const declaredLists: number[][] = [];
  for (const g of candidates) { const L = leaves.get(g)!; if (L.length >= 2) declaredLists.push(L); }
  let entries = 0;
  for (const L of declaredLists) entries += L.length;
  meter.add(entries * lg(candidates.length + 1)); // the sort of the declared lists
  const catalog = assembleCatalog(bound.sceneSha256, t.refs, [declaredLists]);
  const groups = catalog.groups;
  const state = replaceGroups(emptyState({ sceneSha256: bound.sceneSha256, layoutSha256: bound.layoutSha256, label_policy: judged.label_policy, zoom_milli: judged.zoom_milli, edge_policy: judged.edge_policy }), groups);
  if (serializeLODState(state).length > MAX_STATE_BYTES) throw new LODError("RESOURCE_LIMIT", "STATE_BYTES");
  finishMeter(meter, W, hooks);
  return { state, ticks: meter.ticks, W };
}

/** `args` judged by emptyState's rules (schema, limits, integrity and policy of a state) with 64 x "0" as placeholder hashes (section 12). */
function judgeArgs(tree: unknown): LODState {
  const st = canonicalOrder(parseSchema(tree));
  checkLimits(st);
  checkIntegrity(st);
  return st;
}

// ---------------------------------------------------------------- deriveLevelFilter (section 8.1)

/** An integer 0 ... 1024; `-0`, fractions, non-numbers, NaN and unsafe integers are not levels. */
const isLevel = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v) && !Object.is(v, -0) && v >= 0 && v <= MAX_LEVEL;
/** An object is below the level iff its own `lod_min` is present and greater than the level; absent is level 0 (IGS/1 section 6). */
const below = (lodMin: number | undefined, level: number): boolean => (lodMin ?? 0) > level;

export async function deriveLevelFilter(sceneBytes: Uint8Array, level: number, options?: Opt): Promise<LevelFilter> {
  const input = snapshotBytes(sceneBytes); // synchronous, first
  if (!isLevel(level)) throw new LODError("INVALID_POLICY", "INVALID_LEVEL", "level", "integer 0 .. 1024 expected");
  const budget = resolveBudget(options);
  if (input.length > MAX_INPUT_BYTES) throw new LODError("RESOURCE_LIMIT", "INPUT_BYTES");
  const { scene, sceneSha256 } = await verifyEnrichedScene(input);
  limits(scene, budget);
  const es = scene as unknown as EnrichedScene;
  const nodes = es.nodes.filter((x) => below(x.lod_min, level)).map((x) => wire(x.ref));
  const edges = es.edges.filter((x) => below(x.lod_min, level)).map((x) => wireEdge(x.ref));
  const groups = groupsOf(es).filter((g) => below(g.lod_min, level)).map((g) => g.id);
  return { edges, groups, level, lod_level: "IGLOD-LEVEL/1", nodes, scene_sha256: sceneSha256 };
}

// ---------------------------------------------------------------- deriveDeclaredHidden (section 8.3; OD-48 (b), OD-54 (a1), OD-55 (b))

export async function deriveDeclaredHidden(sceneBytes: Uint8Array, options?: Opt): Promise<DeclaredHidden> {
  const input = snapshotBytes(sceneBytes); // synchronous, first
  const budget = resolveBudget(options);
  if (input.length > MAX_INPUT_BYTES) throw new LODError("RESOURCE_LIMIT", "INPUT_BYTES");
  const { scene, sceneSha256 } = await verifyEnrichedScene(input);
  limits(scene, budget);
  const es = scene as unknown as EnrichedScene;
  const gs = groupsOf(es);
  const byId = new Map(gs.map((g, i) => [g.id, i] as const));
  const parentOf = (g: number): number => { const p = gs[g]!.parent; return p === undefined ? -1 : byId.get(p)!; };
  // one memoized pass: hidden(g) = own(g) or hidden(parent(g)); a walk stops at the first resolved group, then memoizes every group on it
  const memo = new Int8Array(gs.length).fill(-1);
  for (let g = 0; g < gs.length; g++) {
    const path: number[] = [];
    let x = g, val = 0;
    while (x >= 0) {
      if (memo[x]! >= 0) { val = memo[x]!; break; }
      if (gs[x]!.visibility === "hidden") { val = 1; break; }
      path.push(x);
      x = parentOf(x);
    }
    if (x >= 0 && memo[x]! < 0) memo[x] = val;
    for (const p of path) memo[p] = val;
  }
  const index = new Map<string, number>();
  es.nodes.forEach((x, i) => index.set(keyOfRef(x.ref), i));
  const hiddenNode = new Uint8Array(es.nodes.length);
  const groups: string[] = [];
  for (let g = 0; g < gs.length; g++) {
    if (memo[g] !== 1) continue;
    groups.push(gs[g]!.id);
    for (const m of gs[g]!.members) hiddenNode[index.get(keyOfRef(m))!] = 1; // a node's own visibility neither adds nor removes it
  }
  const nodes: WireNodeRef[] = [];
  for (let i = 0; i < es.nodes.length; i++) if (hiddenNode[i] === 1) nodes.push(wire(es.nodes[i]!.ref));
  return { groups, lod_hidden: "IGLOD-HIDDEN/1", nodes, scene_sha256: sceneSha256 };
}

// ---------------------------------------------------------------- aggregateGlyphs: rule H-2 (section 13)

const sceneOf = (v: unknown): unknown => (isRec(v) ? v["scene_sha256"] : undefined);
const listOf = (v: unknown, k: string, path: string): unknown[] => {
  const x = isRec(v) ? v[k] : undefined;
  if (!Array.isArray(x)) throw schema(`${path}.${k}`, "array expected");
  return x;
};

/**
 * H-2: the glyph of an emitted aggregate `a` is drawn iff (G1) some leaf (hidden or exposed) is not in the base set B, and (G2) no IGDM group maps
 * to `a` or some mapped group is neither hidden by declaration nor below the level. Pure and synchronous; reads only its arguments.
 */
export function aggregateGlyphs(view: View, catalog: EnrichedGroupCatalog, hidden: DeclaredHidden, filter: LevelFilter, base: { nodes: WireNodeRef[] }): AggregateGlyphs {
  let owned: unknown;
  try { owned = structuredClone(view); } catch { throw schema("view", "not a plain object"); }
  const v = checkViewShape(owned);
  if (!isRec(base) || !hasOwn(base, "nodes") || !Array.isArray(base.nodes)) throw schema("base.nodes", "array of node references expected");
  const B = new Set<string>();
  base.nodes.forEach((r, i) => {
    if (!isRec(r) || Object.keys(r).sort().join(",") !== "id,type" || typeof r["id"] !== "string" || typeof r["type"] !== "string") throw schema(`base.nodes[${i}]`, "{id, type} expected");
    B.add(keyOfRef(r as WireNodeRef));
  });
  for (const [name, x] of [["catalog", catalog], ["hidden", hidden], ["filter", filter]] as const) if (sceneOf(x) !== v.scene_sha256) throw new LODError("STATE_MISMATCH", "SCENE", `${name}.scene_sha256`);
  const mapped = new Map<string, string[]>();
  for (const e of listOf(catalog, "groups", "catalog") as EnrichedCatalogEntry[]) if (isRec(e) && e.eligible === true && typeof e.agg === "string") { const l = mapped.get(e.agg); if (l) l.push(e.id); else mapped.set(e.agg, [e.id]); }
  const hiddenGroups = new Set(listOf(hidden, "groups", "hidden") as string[]);
  const belowGroups = new Set(listOf(filter, "groups", "filter") as string[]);
  const out: AggregateGlyphs = { drawn: [], not_drawn: [] };
  for (const a of v.aggregates) {
    const g1 = [...a.hidden, ...(a.exposed ?? [])].some((r) => !B.has(keyOfRef(r)));
    const M = mapped.get(a.id) ?? [];
    const g2 = M.length === 0 || M.some((g) => !hiddenGroups.has(g) && !belowGroups.has(g));
    (g1 && g2 ? out.drawn : out.not_drawn).push(a.id);
  }
  return out;
}
