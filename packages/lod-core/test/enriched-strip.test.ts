// Design 44 section 14, S-1 and S-2: the strip law for views of accepted enriched scenes, with the map M written here from the design text
// (hashes replaced, aggregate ids recomputed over the enriched hash, aggregates and children re-sorted, undirected bundles re-oriented, bundles
// re-sorted by the new ranks), never imported from src.
import { canonicalBytesSigned, compareNodeRef, nodeRefFromWire, sha256Hex, type CJValue } from "isongraph-visualize-scene-core/primitives";
import { verifyEnrichedScene } from "isongraph-visualize-igdm-core/scene";
import { describe, expect, it } from "vitest";
import { deriveEnrichedView } from "../src/enriched.js";
import { deriveAggregateId, deriveView, serializeLODState, serializeView, verifyLODState } from "../src/index.js";
import type { View, ViewRef, WireNodeRef } from "../src/index.js";
import { cell, rows } from "./igdm-helpers.js";
import { dec } from "./helpers.js";

const S1_ROWS = ["LW03", "LE01", "LE02", "LE03", "LE04", "LE05", "LE06", "LE07", "LE08", "LE09", "LE10", "LE11", "LE12", "LE14", "LE15", "LO07"];

/** M of section 14. The ids of nested (not emitted) aggregates in children[] are recomputed from the state's groups: id over H(P) -> id over H(E). */
async function M(vp: View, hP: string, hE: string, hL: string, hS: string, groups: ReadonlyArray<{ members: WireNodeRef[] }>): Promise<View> {
  const v = JSON.parse(JSON.stringify(vp)) as View;
  v.scene_sha256 = hE; v.layout_sha256 = hL; v.state_sha256 = hS;
  const map = new Map<string, string>();
  for (const g of groups) map.set(await deriveAggregateId(hP, g.members), await deriveAggregateId(hE, g.members));
  for (const a of v.aggregates) {
    const leaves: WireNodeRef[] = [...a.hidden, ...(a.exposed ?? [])].sort((x, y) => compareNodeRef(nodeRefFromWire(x), nodeRefFromWire(y)));
    expect(map.get(a.id)).toBe(await deriveAggregateId(hE, leaves));
  }
  for (const a of v.aggregates) { a.id = map.get(a.id)!; if (a.children) a.children = a.children.map((c) => map.get(c)!).sort(); }
  v.aggregates.sort((x, y) => (x.id < y.id ? -1 : x.id > y.id ? 1 : 0));
  return { ...v, aggregate_edges: reorder(v, map) };
}
/** Ranks (29 section 7.2): scene nodes by scene order (visible and hidden together are the scene's nodes), then emitted aggregates n + j by new id. */
function reorder(v: View, map: Map<string, string>): View["aggregate_edges"] {
  const n = v.nodes.length + v.aggregates.reduce((s, a) => s + a.hidden.length, 0);
  const nodeRanks = [...v.nodes.map((x) => x.ref), ...v.aggregates.flatMap((a) => a.hidden)]
    .sort((x, y) => compareNodeRef(nodeRefFromWire(x), nodeRefFromWire(y)));
  const rankOfNode = new Map(nodeRanks.map((r, i) => [JSON.stringify([r.type, r.id]), i] as const));
  const aggRank = new Map(v.aggregates.map((a, j) => [a.id, n + j] as const));
  const rank = (r: ViewRef): number => ("agg" in r ? aggRank.get(r.agg)! : rankOfNode.get(JSON.stringify([r.type, r.id]))!);
  const out = v.aggregate_edges.map((b) => {
    const src: ViewRef = "agg" in b.src ? { agg: map.get(b.src.agg)! } : b.src;
    const tgt: ViewRef = "agg" in b.tgt ? { agg: map.get(b.tgt.agg)! } : b.tgt;
    return !v.directed && rank(src) > rank(tgt) ? { ...b, src: tgt, tgt: src } : { ...b, src, tgt };
  });
  out.sort((x, y) => rank(x.src) - rank(y.src) || rank(x.tgt) - rank(y.tgt));
  return out;
}

describe("T-06 strip law S-1 (and S-2's divergence on LE13)", () => {
  const strip = async (id: string): Promise<{ enriched: Uint8Array; mapped: Uint8Array }> => {
    const r = rows().find((x) => x.id === id)!;
    const E = cell(r.scene)!, LE = cell(r.layout)!, SE = cell(r.state)!;
    const { coreSceneBytes: P } = await verifyEnrichedScene(E);
    const hP = await sha256Hex(P);
    const lp = JSON.parse(dec(LE)); lp.scene_sha256 = hP;
    const LP = canonicalBytesSigned(lp as CJValue);
    const hLP = await sha256Hex(LP);
    const sp = (await verifyLODState(SE)).state;
    const SP = serializeLODState({ ...sp, scene_sha256: hP, layout_sha256: hLP });
    const VP = (await deriveView(P, LP, SP)).view;
    const enriched = (await deriveEnrichedView(E, LE, SE)).viewBytes;
    const mapped = serializeView(await M(VP, hP, await sha256Hex(E), await sha256Hex(LE), await sha256Hex(SE), sp.collapsed));
    return { enriched, mapped };
  };
  it("M(deriveView of the projection) equals deriveEnrichedView byte for byte on the 16 rows that meet S-1's conditions", async () => {
    for (const id of S1_ROWS) {
      const { enriched, mapped } = await strip(id);
      expect(dec(mapped), id).toBe(dec(enriched));
    }
  });
  it("LE13 (two aggregates under a binding cap): the enriched view and M of the projection's view elide different items", async () => {
    const { enriched, mapped } = await strip("LE13");
    const a = JSON.parse(dec(enriched)) as View, b = JSON.parse(dec(mapped)) as View;
    expect(a.elided).not.toEqual(b.elided);
    expect(a.elided).toEqual({ items: 2, rel_counts: [{ count: 1, rel: "q" }, { count: 4, rel: "r" }], scene_edges: 5 });
  });
});
