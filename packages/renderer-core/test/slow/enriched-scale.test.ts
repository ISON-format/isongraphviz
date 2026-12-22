// T-12 (design 41 section 7, slow suite): a 200,000-node, 0-edge enriched scene (every node role "info", one hull group of all nodes) builds with
// raised limits without RangeError (audit C-1: nothing may spread or apply a node-sized array). The scene is built inline.
import { describe, expect, it } from "vitest";
import { canonicalBytes, compareNodeRef, nodeRefFromWire } from "isongraph-visualize-scene-core/primitives";
import { computeEnrichedFixedLayout } from "isongraph-visualize-layout-igdm";
import { buildEnrichedRenderModel, enrichedModelBytes, initialEnrichedState } from "../../src/enriched.js";
import { dec, read } from "../helpers.js";
import { CORPUS } from "../enrichedHelpers.js";

describe("T-12 scale: a 200,000-node enriched scene", () => {
  it("builds with raised limits; every hint and the one group are carried", async () => {
    const N = 200_000;
    const r6 = JSON.parse(dec(read(`${CORPUS}scenes/R6.scene.json`))) as Record<string, unknown>; // envelope: source, graph, extensions, enrichments
    const nodes = Array.from({ length: N }, (_, k) => ({ category: "p", label: String(k + 1), ref: { id: `i:${k + 1}`, type: "p" }, role: "info" }));
    nodes.sort((a, b) => compareNodeRef(nodeRefFromWire(a.ref), nodeRefFromWire(b.ref)));
    const scene = canonicalBytes({ ...r6, edges: [], nodes, groups: [{ id: "all", intent: "hull", members: nodes.map((n) => n.ref) }] } as never);
    const layout = (await computeEnrichedFixedLayout(scene, nodes.map((n, k) => ({ ref: n.ref, x: k % 1000, y: Math.floor(k / 1000) })))).layoutBytes;
    const big = 2 ** 31;
    const em = await buildEnrichedRenderModel(scene, layout, { limits: { maxNodes: N, maxSceneBytes: big, maxLayoutBytes: big, maxTotalLabelUnits: big } });
    expect(em.model.nodes).toHaveLength(N);
    expect(em.nodeHints).toHaveLength(N);
    expect(em.nodeHints.every((h) => h.role === "info")).toBe(true);
    expect(em.groups).toHaveLength(1);
    expect(em.groups[0]!.members).toHaveLength(N);
    expect(em.groups[0]!.members[N - 1]).toBe(N - 1);
    expect(enrichedModelBytes(em).length).toBeGreaterThan(N * 100);
    expect(initialEnrichedState(em, { width: 900, height: 600 }).hidden.nodes).toEqual([]);
  });
});
