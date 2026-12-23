// Helpers of the design 44 (OD-8 step 4) inline tests: the corpus fixtures/oracles-lod-igdm (read only), brute-force reference rules written
// from the design text (never imported from src/igdm.ts), and the seeded generator of random valid igs-igdm/1 scenes of T-08.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { canonicalBytes, type CJValue } from "isongraph-visualize-scene-core/primitives";
import { verifyEnrichedScene } from "isongraph-visualize-igdm-core/scene";
import { dec, enc, mkLayout, mkScene, type EdgeSpec } from "./helpers.js";

export const FIX = fileURLToPath(new URL("../../../fixtures/", import.meta.url));
export const CORPUS = join(FIX, "oracles-lod-igdm");
export const readC = (p: string): Uint8Array => new Uint8Array(readFileSync(join(CORPUS, p)));
export const readF = (p: string): Uint8Array => new Uint8Array(readFileSync(join(FIX, p)));

export interface Row { id: string; group: string; op: string; scene: string; layout: string; state: string; input: string; expected: string; error: string; note: string }
let rowsCache: Row[] | undefined;
export function rows(): Row[] {
  rowsCache ??= (() => {
    const lines = dec(readC("EXPECT.tsv")).split("\n").filter((l) => l !== "");
    const head = lines.shift()!.split("\t");
    return lines.map((l) => { const f = l.split("\t"); return Object.fromEntries(head.map((h, i) => [h, f[i] ?? "-"])) as unknown as Row; });
  })();
  return rowsCache;
}
export const cell = (p: string): Uint8Array | undefined => (p === "-" || p === "" ? undefined : readC(p));
/** The call file of a row, parsed (the level and initial files are raw JSON; JSON.parse keeps -0 as -0). */
export const call = (r: Row): { api: string; args: Record<string, unknown> | null; options?: { budget?: Record<string, number> } } | undefined => {
  const b = cell(r.input);
  return b === undefined ? undefined : JSON.parse(dec(b));
};

/** The authored scenes of the corpus and the reused ones (name -> path relative to the corpus). */
export const AUTHORED = ["W", "NS", "OV", "OVh", "DU", "VC", "AG", "HU", "XK", "HX", "AGH", "CH", "CV", "HCH", "HHX", "HHA", "HG", "HGO", "DUH", "TC", "UD", "C16", "C17"];
export const sceneOf = (name: string): Uint8Array => readC(`scenes/${name}.scene.json`);
export const layoutOf = (name: string): Uint8Array => readC(`layouts/L${name}.layout.json`);
export const LABEL = { full_degree: 5, full_zoom_milli: 2000, short_degree: 3, short_zoom_milli: 1000 };
export const ARGS = { label_policy: LABEL, zoom_milli: 500 };

// ------------------------------------------------------------------ reference rules, written from design 44 sections 6-8 and 13

export interface RGroup { id: string; intent: string; members: { id: string; type: string }[]; parent?: string; collapsed?: boolean; visibility?: string; lod_min?: number; display_label?: string }
export interface RScene { nodes: { ref: { id: string; type: string }; lod_min?: number; visibility?: string }[]; edges: { ref: { ord: string; rel: string; src: { id: string; type: string }; tgt: { id: string; type: string } }; lod_min?: number }[]; groups?: RGroup[] }
const key = (r: { id: string; type: string }): string => `${r.type}\u0000${r.id}`;

/** Section 6.2 by naive recursion: L(g) = D(g) and the leaf sets reached through followed links; returned as sorted node indices. */
export function naiveLeafSet(s: RScene, gid: string): number[] {
  const gs = s.groups ?? [];
  const root = gs.find((g) => g.id === gid)!;
  const idx = new Map(s.nodes.map((n, i) => [key(n.ref), i] as const));
  const out = new Set<number>();
  const follow = (c: RGroup): boolean => c.intent !== "hull" && (root.intent === "hierarchy" || c.intent === "collapse" || c.intent === "aggregate");
  const go = (g: RGroup): void => {
    for (const m of g.members) out.add(idx.get(key(m))!);
    for (const c of gs) if (c.parent === g.id && follow(c)) go(c);
  };
  go(root);
  return [...out].sort((a, b) => a - b);
}
export const eligibleRef = (s: RScene, g: RGroup): boolean => g.intent !== "hull" && naiveLeafSet(s, g.id).length >= 2;
export const declaredRef = (g: RGroup): boolean => g.intent === "aggregate" || ((g.intent === "collapse" || g.intent === "hierarchy") && (g.collapsed === true || g.visibility === "collapsed"));

/** Section 8.3 by brute force: a group is hidden iff an ancestor-or-self declares hidden; a node iff it is a direct member of such a group. */
export function naiveHidden(s: RScene): { groups: string[]; nodes: number[] } {
  const gs = s.groups ?? [];
  const byId = new Map(gs.map((g) => [g.id, g] as const));
  const hidden = (g: RGroup): boolean => { for (let c: RGroup | undefined = g; c !== undefined; c = c.parent === undefined ? undefined : byId.get(c.parent)) if (c.visibility === "hidden") return true; return false; };
  const idx = new Map(s.nodes.map((n, i) => [key(n.ref), i] as const));
  const hg = gs.filter(hidden);
  const nodes = new Set<number>();
  for (const g of hg) for (const m of g.members) nodes.add(idx.get(key(m))!);
  return { groups: hg.map((g) => g.id), nodes: [...nodes].sort((a, b) => a - b) };
}

/** Pairwise laminarity of a family of index lists (equal lists counted once). */
export function laminarRef(lists: number[][]): boolean {
  const sets = lists.map((l) => new Set(l));
  for (let i = 0; i < sets.length; i++) for (let j = i + 1; j < sets.length; j++) {
    const a = sets[i]!, b = sets[j]!;
    const inter = [...a].filter((x) => b.has(x)).length;
    if (inter === 0) continue;
    if (inter === a.size || inter === b.size) continue;
    return false;
  }
  return true;
}

// ------------------------------------------------------------------ the seeded generator of T-08

/** mulberry32 */
export function prng(seed: number): () => number {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export const R0 = { igdm_payload_sha256: "0".repeat(64), kind: "IGDC/1", payload_sha256: "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855" };
const INTENTS = ["hull", "hierarchy", "collapse", "aggregate"] as const;
const VIS = [undefined, undefined, "visible", "hidden", "collapsed"] as const;

export interface Random { sceneBytes: Uint8Array; layoutBytes: Uint8Array; scene: RScene }

/**
 * A random valid igs-igdm/1 scene: a random core scene of 3-12 nodes, a parent forest of 0-9 groups of depth at most 6, memberships that respect
 * 39 section 6.4 by construction (at most one direct collapse/aggregate group per node; a node's direct hierarchy groups on one ancestor chain;
 * every group reaches a member), random `collapsed`, `visibility` and `lod_min` on groups, nodes and edges. Every scene is accepted by the real
 * verifyEnrichedScene (asserted by the caller through `randomSuite`).
 */
export async function randomScene(rnd: () => number): Promise<Random> {
  const pick = <T>(xs: readonly T[]): T => xs[Math.floor(rnd() * xs.length)]!;
  const n = 3 + Math.floor(rnd() * 10);
  const ids = Array.from({ length: n }, (_, i) => (i % 3 === 0 ? `i:${i + 1}` : `s:n${i}`));
  const edges: EdgeSpec[] = [];
  for (let k = Math.floor(rnd() * 2 * n); k > 0; k--) edges.push([pick(ids), pick(["r", "q"]), pick(ids)]);
  const core = JSON.parse(dec(mkScene({ nodes: ids, edges }))) as Record<string, unknown> & RScene;
  const G = Math.floor(rnd() * 10);
  const gs: Array<RGroup & { depth: number }> = [];
  for (let i = 0; i < G; i++) {
    const cands = gs.filter((g) => g.depth < 6);
    const parent = cands.length > 0 && rnd() < 0.6 ? pick(cands) : undefined;
    const g: RGroup & { depth: number } = { id: `g${i}`, intent: pick(INTENTS), members: [], depth: parent === undefined ? 0 : parent.depth + 1 };
    if (parent !== undefined) g.parent = parent.id;
    gs.push(g);
  }
  const byId = new Map(gs.map((g) => [g.id, g] as const));
  const ancestorOrSelf = (a: string, b: string): boolean => { for (let c: string | undefined = b; c !== undefined; c = byId.get(c)?.parent) if (c === a) return true; return false; };
  const of = new Map<number, RGroup[]>();
  const canJoin = (v: number, g: RGroup): boolean => {
    const mine = of.get(v) ?? [];
    if (mine.includes(g)) return false;
    if (g.intent === "collapse" || g.intent === "aggregate") return !mine.some((h) => h.intent === "collapse" || h.intent === "aggregate");
    if (g.intent === "hierarchy") return mine.filter((h) => h.intent === "hierarchy").every((h) => ancestorOrSelf(h.id, g.id) || ancestorOrSelf(g.id, h.id));
    return true;
  };
  const join = (v: number, g: RGroup): void => { g.members.push(core.nodes[v]!.ref); of.set(v, [...(of.get(v) ?? []), g]); };
  for (let v = 0; v < n; v++) for (const g of gs) if (rnd() < 0.25 && canJoin(v, g)) join(v, g);
  // every group reaches a member: a leaf group (no child) without members gets one, or becomes a hull
  for (const g of gs) {
    if (gs.some((c) => c.parent === g.id) || g.members.length > 0) continue;
    const free = Array.from({ length: n }, (_, v) => v).filter((v) => canJoin(v, g));
    if (free.length === 0) g.intent = "hull";
    join(free.length > 0 ? pick(free) : Math.floor(rnd() * n), g);
  }
  const order = new Map(core.nodes.map((x, i) => [key(x.ref), i] as const));
  const groups = gs.map(({ depth: _d, ...g }) => {
    const out: RGroup = { ...g, members: [...g.members].sort((a, b) => order.get(key(a))! - order.get(key(b))!) };
    if (rnd() < 0.4) out.collapsed = rnd() < 0.7;
    const vis = pick(VIS);
    if (vis !== undefined) out.visibility = vis;
    if (rnd() < 0.4) out.lod_min = Math.floor(rnd() * 5);
    return out;
  }).sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  for (const x of core.nodes) { if (rnd() < 0.3) x.lod_min = Math.floor(rnd() * 5); const vv = pick(VIS); if (vv !== undefined) x.visibility = vv; }
  for (const e of core.edges) if (rnd() < 0.3) e.lod_min = Math.floor(rnd() * 5);
  const sceneObj: Record<string, unknown> = { ...core, enrichments: [R0], extensions: ["igs-igdm/1"] };
  if (groups.length > 0) sceneObj["groups"] = groups;
  const sceneBytes = canonicalBytes(sceneObj as CJValue);
  return { sceneBytes, layoutBytes: await mkLayout(sceneBytes), scene: JSON.parse(dec(sceneBytes)) as RScene };
}

let suite: Promise<Random[]> | undefined;
/** The T-08 suite: 500 random valid enriched scenes (seed 44), each checked by the real verifyEnrichedScene. */
export function randomSuite(): Promise<Random[]> {
  suite ??= (async () => {
    const rnd = prng(44);
    const out: Random[] = [];
    for (let i = 0; i < 500; i++) {
      const r = await randomScene(rnd);
      await verifyEnrichedScene(r.sceneBytes); // throws when the generator broke a 39 section 6.4 rule
      out.push(r);
    }
    return out;
  })();
  return suite;
}

export const textOf = (b: Uint8Array): string => dec(b);
export const bytesOf = (s: string): Uint8Array => enc(s);
