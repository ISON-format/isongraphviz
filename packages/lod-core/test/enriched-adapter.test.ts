// Design 44 (OD-8 step 4) section 15: the inline tests of the adapter (src/igdm.ts) and of the counterparts' inputs. Every reference rule used here
// is written in test/igdm-helpers.ts from the design text (sections 6-8, 13), never imported from src/igdm.ts.
import { canonicalBytes, canonicalBytesSigned, sha256Hex, type CJValue } from "isongraph-visualize-scene-core/primitives";
import { verifyEnrichedScene } from "isongraph-visualize-igdm-core/scene";
import { describe, expect, it } from "vitest";
import {
  aggregateGlyphs, checkEnrichedViewConservation, deriveDeclaredHidden, deriveEnrichedView, deriveLevelFilter, enrichedGroupCatalog, initialEnrichedLODState,
  resolveEnrichedAggregateEdge, suggestEnrichedGroups,
} from "../src/enriched.js";
import type { EnrichedGroupCatalog, LevelFilter } from "../src/enriched.js";
import { enrichedGroupCatalogDetailed, initialEnrichedLODStateDetailed, workIgdm } from "../src/igdm.js";
import { collapseGroup, deriveAggregateId, expandGroup, serializeLODState, verifyLODState, LODError } from "../src/index.js";
import type { LODState, View, WireNodeRef } from "../src/index.js";
import { dec, errOf } from "./helpers.js";
import {
  ARGS, AUTHORED, LABEL, R0, call, cell, declaredRef, eligibleRef, laminarRef, layoutOf, naiveHidden, naiveLeafSet, randomSuite, readC, readF, rows, sceneOf,
  type RScene,
} from "./igdm-helpers.js";

const W = (): Uint8Array => sceneOf("W");
const LW = (): Uint8Array => layoutOf("W");
const SW = (): Uint8Array => readC("states/SW.state.json");
const LW03 = (): View => JSON.parse(dec(readC("expected/LW03.view.json")));
const sceneJson = (b: Uint8Array): RScene => JSON.parse(dec(b));
const refsAt = (s: RScene, ix: number[]): WireNodeRef[] => ix.map((i) => ({ id: s.nodes[i]!.ref.id, type: s.nodes[i]!.ref.type }));
const sab = (b: Uint8Array): Uint8Array => { const x = new Uint8Array(new SharedArrayBuffer(b.length)); x.set(b); return x; };
const SUITE_TIMEOUT = 300_000;

describe("T-04 inputs: snapshots, read-once options and args, levels a call file cannot carry", () => {
  type Call = (s: Uint8Array) => Promise<unknown>;
  const view = LW03();
  const calls: Array<[string, Call]> = [
    ["deriveEnrichedView", (s) => deriveEnrichedView(s, LW(), SW())], ["suggestEnrichedGroups", (s) => suggestEnrichedGroups(s, [{ rule: "pendant-fold/1", min_leaves: 2 }])],
    ["resolveEnrichedAggregateEdge", (s) => resolveEnrichedAggregateEdge(s, view, view.aggregate_edges[0]!)], ["checkEnrichedViewConservation", (s) => checkEnrichedViewConservation(s, view)],
    ["enrichedGroupCatalog", (s) => enrichedGroupCatalog(s)], ["initialEnrichedLODState", (s) => initialEnrichedLODState(s, LW(), ARGS)],
    ["deriveLevelFilter", (s) => deriveLevelFilter(s, 0)], ["deriveDeclaredHidden", (s) => deriveDeclaredHidden(s)],
  ];
  it("every async function: a non-Uint8Array or a SharedArrayBuffer-backed scene is a TypeError", async () => {
    for (const [n, f] of calls) {
      await expect(f("x" as never), n).rejects.toThrow(TypeError);
      await expect(f(Array.from(W()) as never), n).rejects.toThrow(TypeError);
      await expect(f(sab(W())), n).rejects.toThrow(TypeError);
    }
    await expect(deriveEnrichedView(W(), sab(LW()), SW())).rejects.toThrow(TypeError);
    await expect(deriveEnrichedView(W(), LW(), sab(SW()))).rejects.toThrow(TypeError);
    await expect(initialEnrichedLODState(W(), sab(LW()), ARGS)).rejects.toThrow(TypeError);
    await expect(initialEnrichedLODState(W(), "x" as never, ARGS)).rejects.toThrow(TypeError);
  });
  it("caller bytes mutated right after the call change nothing", async () => {
    for (const [n, f] of calls) {
      const ref = await f(W());
      const mine = W();
      const p = f(mine);
      mine.fill(0x20);
      expect(await p, n).toEqual(ref);
    }
    const l = LW();
    const p = initialEnrichedLODState(W(), l, ARGS);
    l.fill(0x20);
    expect(serializeLODState(await p)).toEqual(readC("expected/LW02.state.json"));
  });
  it("options.budget and args mutated right after the call change nothing; the budget, args.label_policy and args.zoom_milli are read once", async () => {
    const budget = { maxNodes: 7 };
    const p = enrichedGroupCatalog(W(), { budget });
    budget.maxNodes = 1;
    expect(canonicalBytes((await p) as unknown as CJValue)).toEqual(readC("expected/LW01.catalog.json"));
    const lp = { ...LABEL };
    const args = { label_policy: lp, zoom_milli: 500 };
    const q = initialEnrichedLODState(W(), LW(), args);
    lp.short_degree = 6; args.zoom_milli = -1;
    expect(serializeLODState(await q)).toEqual(readC("expected/LW02.state.json"));
    let reads = { budget: 0, label_policy: 0, zoom_milli: 0 };
    const opts = { get budget() { reads.budget++; return { maxNodes: 7 }; } };
    const ga = { get label_policy() { reads.label_policy++; return LABEL; }, get zoom_milli() { reads.zoom_milli++; return 500; } };
    expect(serializeLODState(await initialEnrichedLODState(W(), LW(), ga as never, opts))).toEqual(readC("expected/LW02.state.json"));
    expect(reads).toEqual({ budget: 1, label_policy: 1, zoom_milli: 1 });
    for (const [n, f] of [["catalog", () => enrichedGroupCatalog(W(), opts)], ["level", () => deriveLevelFilter(W(), 0, opts)], ["hidden", () => deriveDeclaredHidden(W(), opts)]] as const) {
      reads = { budget: 0, label_policy: 0, zoom_milli: 0 };
      await f();
      expect(reads.budget, n).toBe(1);
    }
  });
  it("the four counterparts: options.budget mutated right after the call changes nothing, and a getter on options.budget is read once (audit F-03)", async () => {
    const view = LW03();
    const counterparts: Array<[string, (o: { budget?: unknown }) => Promise<unknown>]> = [
      ["deriveEnrichedView", (o) => deriveEnrichedView(W(), LW(), SW(), o as never)],
      ["suggestEnrichedGroups", (o) => suggestEnrichedGroups(W(), [{ rule: "pendant-fold/1", min_leaves: 2 }], o as never)],
      ["resolveEnrichedAggregateEdge", (o) => resolveEnrichedAggregateEdge(W(), view, view.aggregate_edges[0]!, o as never)],
      ["checkEnrichedViewConservation", (o) => checkEnrichedViewConservation(W(), view, o as never)],
    ];
    for (const [n, f] of counterparts) {
      const ref = await f({ budget: { maxNodes: 7 } });
      const budget = { maxNodes: 7 };
      const p = f({ budget });
      budget.maxNodes = 1; // would be NODE_LIMIT if read after the first await
      expect(await p, n).toEqual(ref);
      let reads = 0;
      const opts = { get budget() { reads++; return { maxNodes: 7 }; } };
      expect(await f(opts), n).toEqual(ref);
      expect(reads, n).toBe(1);
    }
  });
  it("deriveLevelFilter: NaN, Infinity, -Infinity, 2**53 and -0 are INVALID_POLICY/INVALID_LEVEL; 0 and 1024 pass", async () => {
    for (const v of [NaN, Infinity, -Infinity, 2 ** 53, -0, 1.5, -1, 1025, "1", null, undefined, 1n]) expect(await errOf(() => deriveLevelFilter(W(), v as never)), String(v)).toBe("INVALID_POLICY/INVALID_LEVEL");
    for (const v of [0, 1024]) expect((await deriveLevelFilter(W(), v)).level).toBe(v);
  });
  it("initialEnrichedLODState: an extra args key gives the same state as without it; args that are not an object are INVALID_LOD/SCHEMA", async () => {
    const st = await initialEnrichedLODState(W(), LW(), { ...ARGS, "x-extra": { a: 1 }, other: () => 1 } as never);
    expect(serializeLODState(st)).toEqual(readC("expected/LW02.state.json"));
    for (const a of [null, [], 1, "x", true]) expect(await errOf(() => initialEnrichedLODState(W(), LW(), a as never)), JSON.stringify(a)).toBe("INVALID_LOD/SCHEMA");
    const cyclic: Record<string, unknown> = { ...LABEL }; cyclic["self"] = cyclic;
    expect(await errOf(() => initialEnrichedLODState(W(), LW(), { label_policy: cyclic, zoom_milli: 500 } as never))).toBe("INVALID_LOD/SCHEMA");
  });
});

describe("T-07 catalog consistency S-3 on every LG and LS row", () => {
  it("each eligible entry's agg is deriveAggregateId of its members; each seeded state's collapsed equals the seeded entries' members", async () => {
    let lg = 0, ls = 0;
    for (const r of rows()) {
      if (r.error !== "-") continue;
      if (r.group === "LG") {
        const cat = await enrichedGroupCatalog(cell(r.scene)!);
        for (const g of cat.groups) if (g.eligible) expect(g.agg, `${r.id} ${g.id}`).toBe(await deriveAggregateId(cat.scene_sha256, g.members!));
        lg++;
      } else if (r.group === "LS" || (r.group === "LH" && r.op === "initial")) {
        const c = call(r)!;
        const st = await initialEnrichedLODState(cell(r.scene)!, cell(r.layout)!, c.args as never);
        const cat = await enrichedGroupCatalog(cell(r.scene)!);
        const want = new Map<string, WireNodeRef[]>();
        for (const g of cat.groups) if (g.seeded) want.set(JSON.stringify(g.members), g.members!);
        const sorted = (await verifyLODState(serializeLODState({ ...st, collapsed: [...want.values()].map((members) => ({ members })) }))).state.collapsed;
        expect(st.collapsed, r.id).toEqual(sorted);
        ls++;
      }
    }
    expect([lg, ls]).toEqual([21, 23]);
  });
});

describe("T-08 leaf sets by brute force on 500 random valid enriched scenes", () => {
  it("leaf sets, eligibility, seeded and the laminarity verdict of the declared catalog agree with a naive closure", async () => {
    let groups = 0, overlapping = 0;
    for (const r of await randomSuite()) {
      const s = r.scene;
      const cat = await enrichedGroupCatalog(r.sceneBytes);
      const gs = s.groups ?? [];
      expect(cat.groups.map((g) => g.id)).toEqual(gs.map((g) => g.id));
      for (let i = 0; i < gs.length; i++) {
        const g = gs[i]!, e = cat.groups[i]!;
        const leaf = naiveLeafSet(s, g.id);
        expect(e.eligible, g.id).toBe(eligibleRef(s, g));
        if (e.eligible) expect(e.members).toEqual(refsAt(s, leaf));
        else expect(e.reason).toBe(g.intent === "hull" ? "HULL" : "SINGLE_LEAF");
        expect(e.seeded).toBe(e.eligible && declaredRef(g));
        groups++;
      }
      const declared = gs.filter((g) => eligibleRef(s, g) && declaredRef(g)).map((g) => naiveLeafSet(s, g.id));
      const verdict = await errOf(() => initialEnrichedLODState(r.sceneBytes, r.layoutBytes, ARGS));
      if (laminarRef(declared)) expect(verdict, dec(r.sceneBytes)).toBe("no error");
      else { expect(verdict).toBe("INVALID_GROUP/OVERLAPPING_GROUPS"); overlapping++; }
    }
    expect(groups).toBeGreaterThan(1500);
    expect(overlapping).toBeGreaterThan(0);
  }, SUITE_TIMEOUT);
});

describe("T-09 level filter properties", () => {
  it("filter(l+1) is a subset of filter(l); filter(1024) is empty; an object is listed iff its own lod_min exceeds the level (no cascade)", async () => {
    const scenes: Array<[string, Uint8Array]> = [...AUTHORED.map((n) => [n, sceneOf(n)] as [string, Uint8Array]), ...(await randomSuite()).slice(0, 120).map((r, i) => [`random ${i}`, r.sceneBytes] as [string, Uint8Array])];
    for (const [name, b] of scenes) {
      const s = sceneJson(b);
      let prev: LevelFilter | undefined;
      for (const l of [0, 1, 2, 3, 4, 5, 7, 1023, 1024]) {
        const f = await deriveLevelFilter(b, l);
        expect(f.nodes, `${name} ${l}`).toEqual(s.nodes.filter((x) => (x.lod_min ?? 0) > l).map((x) => x.ref));
        expect(f.edges).toEqual(s.edges.filter((x) => (x.lod_min ?? 0) > l).map((x) => x.ref));
        expect(f.groups).toEqual((s.groups ?? []).filter((g) => (g.lod_min ?? 0) > l).map((g) => g.id));
        if (prev !== undefined) for (const k of ["nodes", "edges", "groups"] as const) for (const x of f[k]) expect(prev[k]).toContainEqual(x);
        if (l === 1024) expect([f.nodes, f.edges, f.groups]).toEqual([[], [], []]);
        prev = f;
      }
    }
  }, SUITE_TIMEOUT);
});

describe("T-11 work meter: ticks of class igdm never exceed W_igdm", () => {
  it("on every LG/LS vector and the T-08 suite; W_igdm of W is 168 (catalog) and 144 (initial state); an exceedance is INTERNAL/WORK_MODEL", async () => {
    const wc = await enrichedGroupCatalogDetailed(W());
    const wi = await initialEnrichedLODStateDetailed(W(), LW(), ARGS);
    expect([wc.W, wi.W]).toEqual([168n, 144n]);
    let n = 0;
    for (const r of rows()) {
      if (r.error !== "-" || !(r.group === "LG" || r.group === "LS")) continue;
      if (r.op === "catalog") { const d = await enrichedGroupCatalogDetailed(cell(r.scene)!); expect(BigInt(d.ticks) <= d.W, r.id).toBe(true); n++; }
      if (r.op === "initial") { const d = await initialEnrichedLODStateDetailed(cell(r.scene)!, cell(r.layout)!, call(r)!.args as never); expect(BigInt(d.ticks) <= d.W, r.id).toBe(true); n++; }
    }
    expect(n).toBe(43);
    for (const r of await randomSuite()) {
      const d = await enrichedGroupCatalogDetailed(r.sceneBytes);
      expect(BigInt(d.ticks) <= d.W).toBe(true);
      const t = await initialEnrichedLODStateDetailed(r.sceneBytes, r.layoutBytes, ARGS).catch((e: unknown) => e);
      if (!(t instanceof LODError)) { const x = t as { ticks: number; W: bigint }; expect(BigInt(x.ticks) <= x.W).toBe(true); }
    }
    expect(await errOf(() => enrichedGroupCatalogDetailed(W(), undefined, { bumpTicks: (add) => add(1_000) }))).toBe("INTERNAL/WORK_MODEL");
    expect(await errOf(() => initialEnrichedLODStateDetailed(W(), LW(), ARGS, undefined, { bumpTicks: (add) => add(1_000) }))).toBe("INTERNAL/WORK_MODEL");
    expect(typeof workIgdm).toBe("function");
  }, SUITE_TIMEOUT);
});

describe("T-13 x- keys are ignored", () => {
  it("x- keys on every group, member ref, node, edge and in layout_intent of W change only the hash-derived values", async () => {
    const s = JSON.parse(dec(W())) as Record<string, unknown> & RScene;
    for (const g of s.groups!) { (g as unknown as Record<string, unknown>)["x-g"] = { a: [1] }; g.members = g.members.map((m) => ({ ...m, "x-m": 1 })); }
    for (const x of s.nodes) (x as unknown as Record<string, unknown>)["x-n"] = "n";
    for (const e of s.edges) (e as unknown as Record<string, unknown>)["x-e"] = true;
    s["layout_intent"] = { "x-li": { deep: [1, 2] } };
    const X = canonicalBytes(s as CJValue);
    const { sceneSha256: hX } = await verifyEnrichedScene(X);
    const strip = (c: EnrichedGroupCatalog): unknown => c.groups.map(({ agg: _a, ...rest }) => rest);
    const a = await enrichedGroupCatalog(W()), b = await enrichedGroupCatalog(X);
    expect(b.scene_sha256).toBe(hX);
    expect(strip(b)).toEqual(strip(a));
    for (const e of b.groups) if (e.eligible) expect(e.agg).toBe(await deriveAggregateId(hX, e.members!));
    const lx = JSON.parse(dec(LW())); lx.scene_sha256 = hX;
    const stX = await initialEnrichedLODState(X, canonicalBytesSigned(lx as CJValue), ARGS);
    const stW = await initialEnrichedLODState(W(), LW(), ARGS);
    expect(stX.collapsed).toEqual(stW.collapsed);
    for (const l of [0, 1, 2, 3]) {
      const fa = await deriveLevelFilter(W(), l), fb = await deriveLevelFilter(X, l);
      expect([fb.nodes, fb.edges, fb.groups]).toEqual([fa.nodes, fa.edges, fa.groups]);
    }
    const ha = await deriveDeclaredHidden(W()), hb = await deriveDeclaredHidden(X);
    expect([hb.groups, hb.nodes]).toEqual([ha.groups, ha.nodes]);
  });
});

describe("T-15 the root builders on enriched states", () => {
  it("verifyLODState(serializeLODState(initialEnrichedLODState(W))) round-trips; expandGroup/collapseGroup with catalog targets round-trip (RT2)", async () => {
    const st = await initialEnrichedLODState(W(), LW(), ARGS);
    const bytes = serializeLODState(st);
    expect((await verifyLODState(bytes)).state).toEqual(st);
    const cat = await enrichedGroupCatalog(W());
    for (const g of cat.groups.filter((x) => x.seeded)) {
      for (const target of [{ agg: g.agg! }, { members: g.members! }]) {
        const { state, removed } = await expandGroup(st, target);
        expect(removed.members).toEqual(g.members);
        expect(serializeLODState(collapseGroup(state, removed))).toEqual(bytes);
      }
    }
  });
});

describe("T-16 host rule H-1 (informative)", () => {
  const ownHidden = (s: RScene): WireNodeRef[] => s.nodes.filter((x) => x.visibility === "hidden").map((x) => x.ref);
  const key = (r: WireNodeRef): string => r.id; // one node per id in these scenes
  const union = (...ls: WireNodeRef[][]): Set<string> => new Set(ls.flat().map(key));
  it("R3: raising the level from 0 to 1 must not show the declared-hidden s:alice; a user show of s:bob at level 0 has no effect", async () => {
    const R3 = readF("oracles-igr-igdm/scenes/R3.scene.json");
    const s = sceneJson(R3);
    const B = ownHidden(s);
    expect(B.map(key)).toContain("s:alice");
    const f0 = await deriveLevelFilter(R3, 0), f1 = await deriveLevelFilter(R3, 1);
    const eff0 = union(B, f0.nodes), eff1 = union(B, f1.nodes);
    expect(eff0.has("s:alice") && eff1.has("s:alice")).toBe(true);
    const diff = f0.nodes.filter((r) => !f1.nodes.some((x) => key(x) === key(r))).map(key);
    expect(diff).toContain("s:alice"); // a host that showed the difference would reveal it
    const bob = B.filter((r) => r.id !== "s:bob");
    expect(f0.nodes.map(key)).toContain("s:bob");
    expect(union(bob, f0.nodes).has("s:bob")).toBe(true); // the filter still lists it (lod_min 1024)
  });
  it("HG: B contains deriveDeclaredHidden's six nodes; a user show of s:a removes it from B and from the effective set at level 1024", async () => {
    const HG = sceneOf("HG");
    const h = await deriveDeclaredHidden(HG);
    expect(h.nodes.length).toBe(6);
    const B = [...ownHidden(sceneJson(HG)), ...h.nodes];
    const shown = B.filter((r) => r.id !== "s:a");
    const f = await deriveLevelFilter(HG, 1024);
    const empty = (await deriveEnrichedView(HG, layoutOf("HG"), serializeLODState({ ...(await initialEnrichedLODState(HG, layoutOf("HG"), ARGS)), collapsed: [] }))).view;
    const eff = union(shown, f.nodes, ...empty.aggregates.map((a) => a.hidden));
    expect(eff.has("s:a")).toBe(false);
    expect(eff.has("s:b")).toBe(true);
  });
});

describe("T-17 declared hidden (OD-48 (b)) by brute force", () => {
  it("every authored scene and the T-08 suite: deriveDeclaredHidden equals the reference rule; own visibility never lists a node by itself", async () => {
    const scenes: Array<[string, Uint8Array]> = [...AUTHORED.map((n) => [n, sceneOf(n)] as [string, Uint8Array]), ...(await randomSuite()).map((r, i) => [`random ${i}`, r.sceneBytes] as [string, Uint8Array])];
    let listed = 0;
    for (const [name, b] of scenes) {
      const s = sceneJson(b);
      const h = await deriveDeclaredHidden(b);
      const ref = naiveHidden(s);
      expect(h.groups, name).toEqual(ref.groups);
      expect(h.nodes, name).toEqual(refsAt(s, ref.nodes));
      expect(h.lod_hidden).toBe("IGLOD-HIDDEN/1");
      expect(h.scene_sha256).toBe(await sha256Hex(b));
      listed += h.nodes.length;
    }
    expect(listed).toBeGreaterThan(100);
  }, SUITE_TIMEOUT);
  it("adding or removing a group's visibility: visible changes nothing but the scene hash", async () => {
    for (const name of ["HG", "W", "DU"]) {
      const s = JSON.parse(dec(sceneOf(name))) as Record<string, unknown> & RScene;
      for (const g of s.groups!) { if (g.visibility === "visible") delete g.visibility; else if (g.visibility === undefined) g.visibility = "visible"; }
      const X = canonicalBytes(s as CJValue);
      const a = await deriveDeclaredHidden(sceneOf(name)), b = await deriveDeclaredHidden(X);
      expect([b.groups, b.nodes], name).toEqual([a.groups, a.nodes]);
      expect(b.scene_sha256).not.toBe(a.scene_sha256);
    }
  });
});

describe("T-18 H-2: aggregateGlyphs", () => {
  const ref = (view: View, cat: EnrichedGroupCatalog, hiddenGroups: string[], filterGroups: string[], base: WireNodeRef[]): { drawn: string[]; not_drawn: string[] } => {
    const B = new Set(base.map((r) => `${r.type} ${r.id}`));
    const out = { drawn: [] as string[], not_drawn: [] as string[] };
    for (const a of view.aggregates) {
      const g1 = [...a.hidden, ...(a.exposed ?? [])].some((r) => !B.has(`${r.type} ${r.id}`));
      const M = cat.groups.filter((g) => g.eligible && g.agg === a.id).map((g) => g.id);
      const g2 = M.length === 0 || M.some((g) => !hiddenGroups.includes(g) && !filterGroups.includes(g));
      (g1 && g2 ? out.drawn : out.not_drawn).push(a.id);
    }
    return out;
  };
  it("equals the brute-force G1 and G2 on every LA row and on views of the T-08 suite with random bases and levels", async () => {
    for (const r of rows().filter((x) => x.group === "LA")) {
      const c = call(r)!.args as { level: number; base: { nodes: WireNodeRef[] } };
      const view = (await deriveEnrichedView(cell(r.scene)!, cell(r.layout)!, cell(r.state)!)).view;
      const cat = await enrichedGroupCatalog(cell(r.scene)!), h = await deriveDeclaredHidden(cell(r.scene)!), f = await deriveLevelFilter(cell(r.scene)!, c.level);
      const got = aggregateGlyphs(view, cat, h, f, c.base);
      expect(got, r.id).toEqual(ref(view, cat, h.groups, f.groups, c.base.nodes));
      expect(canonicalBytes(got as unknown as CJValue), r.id).toEqual(readC(r.expected));
    }
    let seen = 0, drawnSeen = 0, notSeen = 0;
    let k = 0;
    for (const rr of await randomSuite()) {
      const st = await initialEnrichedLODState(rr.sceneBytes, rr.layoutBytes, ARGS).catch(() => undefined);
      if (st === undefined || st.collapsed.length === 0) continue;
      const view = (await deriveEnrichedView(rr.sceneBytes, rr.layoutBytes, serializeLODState(st))).view;
      const cat = await enrichedGroupCatalog(rr.sceneBytes), h = await deriveDeclaredHidden(rr.sceneBytes);
      const level = k % 5;
      const f = await deriveLevelFilter(rr.sceneBytes, level);
      const base = rr.scene.nodes.filter((_, i) => (i + k) % 3 === 0).map((x) => x.ref);
      k++;
      const got = aggregateGlyphs(view, cat, h, f, { nodes: base });
      expect(got).toEqual(ref(view, cat, h.groups, f.groups, base));
      seen += view.aggregates.length; drawnSeen += got.drawn.length; notSeen += got.not_drawn.length;
    }
    expect(seen).toBeGreaterThan(50);
    expect(drawnSeen > 0 && notSeen > 0).toBe(true);
  }, SUITE_TIMEOUT);
  it("its three error cases, in order: view shape, base shape, then any scene hash other than the view's", async () => {
    const view = LW03();
    const cat = await enrichedGroupCatalog(W()), h = await deriveDeclaredHidden(W()), f = await deriveLevelFilter(W(), 0);
    const other = await deriveLevelFilter(readF("oracles-lod/scenes/w.scene.json"), 0);
    const e = (fn: () => unknown): string => { try { fn(); return "no error"; } catch (x) { return x instanceof LODError ? `${x.code}/${x.reason}` : `other ${String(x)}`; } };
    expect(e(() => aggregateGlyphs({ ...view, nodes: 1 } as never, cat, h, other, null as never))).toBe("INVALID_LOD/SCHEMA");
    for (const b of [null, [], {}, { nodes: 1 }, { nodes: [1] }, { nodes: [{ id: "s:a" }] }]) expect(e(() => aggregateGlyphs(view, cat, h, other, b as never)), JSON.stringify(b)).toBe("INVALID_LOD/SCHEMA");
    expect(e(() => aggregateGlyphs(view, cat, h, other, { nodes: [] }))).toBe("STATE_MISMATCH/SCENE");
    expect(e(() => aggregateGlyphs(view, { ...cat, scene_sha256: "0".repeat(64) }, h, f, { nodes: [] }))).toBe("STATE_MISMATCH/SCENE");
    expect(e(() => aggregateGlyphs(view, cat, { ...h, scene_sha256: "0".repeat(64) }, f, { nodes: [] }))).toBe("STATE_MISMATCH/SCENE");
    expect(e(() => aggregateGlyphs(view, cat, h, f, { nodes: [] }))).toBe("no error");
  });
  it("is synchronous and pure: it reads only its arguments (deeply frozen inputs work, nothing is mutated, equal inputs give equal outputs)", async () => {
    const freeze = <T>(o: T): T => { if (typeof o === "object" && o !== null) { for (const v of Object.values(o)) freeze(v); Object.freeze(o); } return o; };
    const view = freeze(LW03());
    const cat = freeze(await enrichedGroupCatalog(W())), h = freeze(await deriveDeclaredHidden(W())), f = freeze(await deriveLevelFilter(W(), 2));
    const base = freeze({ nodes: [] as WireNodeRef[] });
    const r = aggregateGlyphs(view, cat, h, f, base);
    expect(r instanceof Promise).toBe(false);
    expect(r).toEqual({ drawn: [view.aggregates[0]!.id], not_drawn: [] });
    expect(aggregateGlyphs(view, cat, h, f, base)).toEqual(r);
  });
});

void R0; void LABEL; void (null as unknown as LODState);
