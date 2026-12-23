// T-15 (design 43 rev 2 section 16, slow suite): scale and robustness of the enriched writer. Times are recorded, never asserted (no latency claim).
// A forgery made of plain data properties only is in scope; a forgery with accessors or a Proxy is out of scope (section 7.6) and not tested.
import { describe, expect, it } from "vitest";
import { IgrError, initialState, type RenderModel } from "isongraph-visualize-renderer-core";
import { buildEnrichedRenderModel, initialEnrichedState, isEnrichedRenderModel, type EnrichedRenderModel } from "isongraph-visualize-renderer-core/enriched";
import { canonicalBytes, sha256Hex } from "isongraph-visualize-scene-core/primitives";
import { computeFixedLayout } from "isongraph-visualize-layout-core";
import { readSvgIgdm, renderSvg, renderSvgDetailed } from "../../src/index.js";
import { E1, enriched } from "../igdm-helpers.js";

const R0 = [{ igdm_payload_sha256: "0".repeat(64), kind: "IGDC/1", payload_sha256: "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855" }];
const BIG = { limits: { maxSceneBytes: 67_108_864, maxLayoutBytes: 67_108_864 } };
const ROLES = ["active", "inactive", "selected", "warning", "negative", "positive", "info", "emphasis-high", "emphasis-low", "neutral"];

async function build(n: number, e: number, hints: (k: number) => Record<string, unknown>, groups: Record<string, unknown>[]): Promise<EnrichedRenderModel> {
  const id = (k: number): string => "s:n" + String(k).padStart(6, "0");
  const nodes = Array.from({ length: n }, (_, k) => ({ category: "t", label: id(k).slice(2), ref: { id: id(k), type: "t" } }));
  const edges: { label: string; ref: { ord: string; rel: string; src: { id: string; type: string }; tgt: { id: string; type: string } } }[] = [];
  for (let k = 0; k < e; k++) { const a = k % n, b = (a + 1 + Math.floor(k / n)) % n; edges.push({ label: "r", ref: { ord: "0", rel: "r", src: { ...nodes[a]!.ref }, tgt: { ...nodes[b]!.ref } } }); }
  edges.sort((x, y) => (x.ref.src.id < y.ref.src.id ? -1 : x.ref.src.id > y.ref.src.id ? 1 : x.ref.tgt.id < y.ref.tgt.id ? -1 : x.ref.tgt.id > y.ref.tgt.id ? 1 : 0));
  const coreScene = { address_scheme: "igs-addr/1", edges, graph: { directed: true, profile: "simple" }, igs: "IGS/1", nodes, source: { artifact_sha256: "2".repeat(64), serialization_profile: "ison-v1" } };
  const rich: Record<string, unknown> = { ...coreScene, nodes: nodes.map((x, k) => ({ ...x, ...hints(k) })), enrichments: R0, extensions: ["igs-igdm/1"] };
  if (groups.length > 0) rich["groups"] = groups;
  const coreBytes = canonicalBytes(coreScene as never), sceneBytes = canonicalBytes(rich as never);
  const lay = await computeFixedLayout(coreBytes, nodes.map((x, k) => ({ ref: x.ref, x: (k % 200) * 5, y: Math.floor(k / 200) * 5 })) as never);
  const layout = new TextDecoder().decode(lay.layoutBytes).replace(await sha256Hex(coreBytes), await sha256Hex(sceneBytes));
  return buildEnrichedRenderModel(sceneBytes, new TextEncoder().encode(layout), BIG);
}

describe("T-15 scale and robustness (slow)", () => {
  it("20,000 nodes and 40,000 edges, every node with role, emphasis, ring and badge, one hull of every node: rendered within the default limits", async () => {
    const n = 20_000;
    const all = Array.from({ length: n }, (_, k) => ({ id: "s:n" + String(k).padStart(6, "0"), type: "t" }));
    const em = await build(n, 40_000, (k) => ({ badge: String(k % 100), emphasis: ["low", "medium", "high"][k % 3], ring: ROLES[k % 10], role: ROLES[(k + 3) % 10] }), [{ id: "all", intent: "hull", members: all }]);
    const s = initialEnrichedState(em, { width: 900, height: 600 });
    const t0 = Date.now();
    const r = renderSvgDetailed(em.model, s, { igdm: true });
    const ms = Date.now() - t0;
    const ro = readSvgIgdm(r.svg);
    expect(ro.nodes).toHaveLength(n);
    expect(ro.edges).toHaveLength(40_000);
    expect(ro.hulls).toHaveLength(1);
    expect(r.svg.length).toBeLessThan(67_108_864);
    console.log(`[T-15] 20,000 nodes / 40,000 edges enriched document: ${r.bytes} bytes in ${ms} ms (recorded, not asserted)`);
  });
  it("10,000 one-member hull groups: every hull drawn; the walk is linear (time recorded)", async () => {
    const n = 10_000;
    const groups = Array.from({ length: n }, (_, k) => ({ id: "g" + String(k).padStart(6, "0"), intent: "hull", members: [{ id: "s:n" + String(k).padStart(6, "0"), type: "t" }] }));
    const em = await build(n, 0, () => ({}), groups);
    const s = initialState(em.model, { width: 900, height: 600 });
    const t0 = Date.now();
    const svg = renderSvg(em.model, s, { igdm: true });
    console.log(`[T-15] 10,000 one-member hulls: ${Date.now() - t0} ms (recorded, not asserted)`);
    expect(readSvgIgdm(svg).hulls).toHaveLength(n);
  });
  it("a forged EnrichedRenderModel of plain data properties (parent cycle, out-of-range and fractional members, wrong-typed hints): terminates, at most an IgrError, cycle members drawn once", async () => {
    const em = await enriched(E1.scene, E1.layout);
    const ENRICHED = Symbol.for("isongraph.igr.model/2"), ENRICHMENT = Symbol.for("isongraph.igr.model.enrichment/2");
    const d = Object.getOwnPropertyDescriptors(em.model) as Record<PropertyKey, PropertyDescriptor>;
    delete d[ENRICHMENT];
    const model = Object.defineProperties({}, d) as RenderModel;
    const forged: Record<PropertyKey, unknown> = {
      igr_model: "igr-model/2", model, extensions: Object.freeze(["igs-igdm/1"]),
      nodeHints: Object.freeze([Object.freeze({ index: 0, role: 7, emphasis: "x", ring: {}, badge: 5, display_label: ["x"] }), Object.freeze({ index: 1, role: "warning", display_label: "ok", badge: "b" })]),
      edgeHints: Object.freeze([Object.freeze({ index: 0, role: "nope", emphasis: 3, display_label: null })]),
      groups: Object.freeze([
        Object.freeze({ intent: "hull", visibility: "visible", members: Object.freeze([0, 99, -1, 1.5, "1", 2 ** 53]), parent: 1 }),
        Object.freeze({ intent: "hull", visibility: "visible", members: Object.freeze([1, 1, 0]), parent: 0 }),
        Object.freeze({ intent: "hull", members: Object.freeze([1]), parent: 2 }),
        null, 3, Object.freeze({ intent: "hull", visibility: "visible", members: "0", parent: -1 }),
      ]),
    };
    Object.defineProperty(forged, ENRICHED, { value: true, enumerable: false });
    Object.freeze(forged);
    Object.defineProperty(model, ENRICHMENT, { get: () => forged, enumerable: false });
    Object.freeze(model);
    expect(isEnrichedRenderModel(forged)).toBe(true);
    const s = initialState(model, { width: 900, height: 600 });
    let svg = "";
    try { svg = renderSvg(model, s, { igdm: true }); } catch (e) { expect(e).toBeInstanceOf(IgrError); }
    expect(svg).toContain('data-igr-svg="igr-svg-igdm/1"');
    const ro = readSvgIgdm(svg);
    expect(ro.hulls).toHaveLength(3);
    for (const h of ro.hulls.slice(0, 2)) expect(h.d).toBe("M 32.072 193.6 L 867.928 406.4");
    expect(ro.nodes[0]).toMatchObject({ label: "1" });
    expect(ro.nodes[0]!.role).toBeUndefined();
    expect(ro.nodes[0]!.ring).toBeUndefined();
    expect(ro.nodes[0]!.badge).toBeUndefined();
    expect(ro.nodes[1]).toMatchObject({ role: "warning", label: "ok", badge: "b" });
    expect(ro.edges[0]!.role).toBeUndefined();
    expect(ro.edges[0]!.emphasis).toBeUndefined();
    expect(ro.edges[0]!.label).toBe("KNOWS");
  });
});
