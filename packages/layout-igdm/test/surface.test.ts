// Inline tests of design 40 section 5.8 (not corpus rows): the public surface, TypeError on non-bytes, the snapshot table, IgsError identity,
// the trailing-hash rebind, pre-validated policies, and the status line of section 5.1 (OD-16 (b), OD-25).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import * as igdm from "isongraph-visualize-igdm-core";
import * as core from "isongraph-visualize-layout-core";
import * as scene from "isongraph-visualize-scene-core";
import { describe, expect, it } from "vitest";
import { validatePolicy } from "../src/copied-from-layout-core.js";
import { rebind } from "../src/enriched.js";
import * as api from "../src/index.js";
import {
  CORE_CFG, CORPUS, E1, E1_SHA, EF01, EX05_POSITIONS, F01, F01_POLICY, O1, O1_SHA, S12X, X01_POSITIONS, enc, read, same, sha, text, verdictOf,
} from "./helpers.js";

const root = fileURLToPath(new URL("..", import.meta.url));
const STATUS = "Visualize-level binding of IGL/1 layout bytes to `igs-igdm/1` scenes; not IGL/1 §6.2 binding; DRAFT until `igs-igdm/1` freezes (design 40, OD-16 (b), OD-17)";
const verdict = async (p: Promise<unknown>): Promise<string> => { try { await p; return "ok"; } catch (e) { return verdictOf(e, api); } };

describe("public surface (design 40 section 5.2)", () => {
  it("exports exactly the eight documented runtime names", () => {
    expect(Object.keys(api).sort()).toEqual([
      "HashUnavailableError", "IgsError", "LayoutError", "bindEnrichedLayout", "computeEnrichedFixedLayout", "computeEnrichedForceLayout",
      "computeEnrichedLayout", "verifyEnrichedReproducible",
    ]);
  });
  it("re-exports layout-core's error classes, which are scene-core's and igdm-core's (one IgsError class across the linked packages)", () => {
    expect(api.LayoutError).toBe(core.LayoutError);
    expect(api.IgsError).toBe(core.IgsError);
    expect(api.HashUnavailableError).toBe(core.HashUnavailableError);
    expect(api.IgsError).toBe(scene.IgsError);
    expect(api.IgsError).toBe(igdm.IgsError);
  });
  it("each function's .length equals its layout-core counterpart's (no hash parameter anywhere)", () => {
    expect(api.bindEnrichedLayout.length).toBe(2);
    expect(api.computeEnrichedLayout.length).toBe(3);
    expect(api.computeEnrichedForceLayout.length).toBe(3);
    expect(api.computeEnrichedFixedLayout.length).toBe(2);
    expect(api.verifyEnrichedReproducible.length).toBe(3);
    expect([core.bindLayout.length, core.computeLayout.length, core.computeForceLayout.length, core.computeFixedLayout.length, core.verifyReproducible.length]).toEqual([2, 3, 3, 2, 3]);
  });
  it("every async export rejects a non-Uint8Array and a SharedArrayBuffer view in each byte argument with TypeError", async () => {
    const shared = new Uint8Array(new SharedArrayBuffer(4));
    for (const bad of ["x", [1, 2], new Uint16Array(2), shared] as unknown as Uint8Array[]) {
      const calls = [
        () => api.bindEnrichedLayout(bad, EF01()), () => api.bindEnrichedLayout(E1(), bad),
        () => api.computeEnrichedLayout(bad, F01_POLICY as never), () => api.computeEnrichedForceLayout(bad, CORE_CFG),
        () => api.computeEnrichedFixedLayout(bad, X01_POSITIONS()),
        () => api.verifyEnrichedReproducible(bad, EF01()), () => api.verifyEnrichedReproducible(E1(), bad),
      ];
      for (const f of calls) await expect(f()).rejects.toBeInstanceOf(TypeError);
    }
  });
  it("README.md opens with the status line of section 5.1, and the same sentence heads bindEnrichedLayout's JSDoc", () => {
    const readme = readFileSync(join(root, "README.md"), "utf8");
    expect(readme.split("\n")[0]).toBe(STATUS);
    const src = readFileSync(join(root, "src/enriched.ts"), "utf8");
    const at = src.indexOf("export async function bindEnrichedLayout(");
    expect(at).toBeGreaterThan(0);
    const jsdoc = src.slice(src.lastIndexOf("/**", at), at);
    expect(jsdoc.split("\n")[0]).toBe("/**");
    expect(jsdoc.split("\n")[1]!.replace(/^\s*\* /, "")).toBe(STATUS);
  });
});

describe("snapshot table (design 40 section 5.8): caller data mutated right after the call never changes the result", () => {
  it("scene and layout bytes", async () => {
    const want = await api.computeEnrichedForceLayout(E1(), CORE_CFG);
    const s = E1(), l = EF01();
    const pending = [api.computeEnrichedForceLayout(s, CORE_CFG), api.bindEnrichedLayout(s, l), api.verifyEnrichedReproducible(s, l), api.computeEnrichedLayout(s, F01_POLICY as never)];
    s.fill(0); l.fill(0);
    const [force, bound, repro, generic] = await Promise.all(pending) as [core.LayoutResult, api.BoundEnrichedLayout, string, core.LayoutResult];
    expect(same(force.layoutBytes, want.layoutBytes)).toBe(true);
    expect(bound.sceneSha256).toBe(E1_SHA);
    expect(repro).toBe("reproduced");
    expect(same(generic.layoutBytes, want.layoutBytes)).toBe(true);
    const fs = E1(); const pf = api.computeEnrichedFixedLayout(fs, X01_POSITIONS()); fs.fill(0);
    await expect(pf).resolves.toBeDefined();
  });
  it("config, policy and options.budget", async () => {
    const want = await api.computeEnrichedForceLayout(E1(), CORE_CFG);
    const cfg = { ...CORE_CFG }, budget = { maxNodes: 1 };
    const p = api.computeEnrichedForceLayout(E1(), cfg, { budget });
    cfg.seed = 7; budget.maxNodes = 1000;
    expect(await verdict(p)).toBe("RESOURCE_LIMIT/NODE_LIMIT");
    const cfg2 = { ...CORE_CFG }, budget2 = { maxNodes: 1000 };
    const p2 = api.computeEnrichedForceLayout(E1(), cfg2, { budget: budget2 });
    cfg2.seed = 7; budget2.maxNodes = 1;
    expect(same((await p2).layoutBytes, want.layoutBytes)).toBe(true);
    const policy = { family: "FORCE", algorithm: "igl-force/1", config: { ...CORE_CFG } };
    const p3 = api.computeEnrichedLayout(E1(), policy as never);
    policy.config.seed = 7; policy.family = "FIXED";
    expect(same((await p3).layoutBytes, want.layoutBytes)).toBe(true);
    const rb = { maxWork: 1 }; const p4 = api.verifyEnrichedReproducible(E1(), EF01(), { budget: rb }); rb.maxWork = 1e9;
    expect(await verdict(p4)).toBe("RESOURCE_LIMIT/WORK_LIMIT");
  });
  it("options.budget of every function that takes options: mutating it, or replacing it, after the call changes nothing (audit F-02)", async () => {
    const want = await api.computeEnrichedForceLayout(E1(), CORE_CFG);
    type Call = (o: core.ForceOptions) => Promise<unknown>;
    const calls: [string, Call, (r: unknown) => boolean][] = [
      ["computeEnrichedLayout", (o) => api.computeEnrichedLayout(E1(), F01_POLICY as never, o), (r) => same((r as core.LayoutResult).layoutBytes, want.layoutBytes)],
      ["computeEnrichedForceLayout", (o) => api.computeEnrichedForceLayout(E1(), CORE_CFG, o), (r) => same((r as core.LayoutResult).layoutBytes, want.layoutBytes)],
      ["verifyEnrichedReproducible", (o) => api.verifyEnrichedReproducible(E1(), EF01(), o), (r) => r === "reproduced"],
    ];
    for (const [name, call, ok] of calls) {
      // tight budget, loosened after the call: still refused
      const b1 = { maxNodes: 1 } as Record<string, number>, o1 = { budget: b1 } as core.ForceOptions;
      const p1 = call(o1); b1["maxNodes"] = 1000; b1["maxWork"] = 1e9;
      expect(await verdict(p1), `${name} loosened`).toBe("RESOURCE_LIMIT/NODE_LIMIT");
      const o2 = { budget: { maxWork: 1 } } as core.ForceOptions;
      const p2 = call(o2); o2.budget = undefined;
      expect(await verdict(p2), `${name} replaced by undefined`).toBe("RESOURCE_LIMIT/WORK_LIMIT");
      // loose budget, tightened after the call: still accepted, same result
      const b3 = { maxNodes: 1000 } as Record<string, number>, o3 = { budget: b3 } as core.ForceOptions;
      const p3 = call(o3); b3["maxNodes"] = 1; b3["maxWork"] = 1;
      expect(ok(await p3), `${name} tightened`).toBe(true);
      const o4 = {} as core.ForceOptions;
      const p4 = call(o4); o4.budget = { maxNodes: 1 };
      expect(ok(await p4), `${name} budget added`).toBe(true);
    }
  });
  it("positions (mutant K11: positions read after the first await)", async () => {
    const want = await api.computeEnrichedFixedLayout(E1(), X01_POSITIONS());
    const positions = X01_POSITIONS();
    const p = api.computeEnrichedFixedLayout(E1(), positions);
    positions[0].x = 12345; positions[0].ref.id = "s:zed"; positions.pop();
    expect(same((await p).layoutBytes, want.layoutBytes)).toBe(true);
  });
  it("a read-once getter on positions[i].x and on config.seed is read exactly once", async () => {
    let xReads = 0, seedReads = 0;
    const positions = X01_POSITIONS();
    const x0 = positions[0].x;
    Object.defineProperty(positions[0], "x", { enumerable: true, get: () => { xReads++; return xReads === 1 ? x0 : 99999; } });
    const want = await api.computeEnrichedFixedLayout(E1(), X01_POSITIONS());
    expect(same((await api.computeEnrichedFixedLayout(E1(), positions)).layoutBytes, want.layoutBytes)).toBe(true);
    expect(xReads).toBe(1);
    const cfg = { ...CORE_CFG } as Record<string, number>;
    Object.defineProperty(cfg, "seed", { enumerable: true, get: () => { seedReads++; return seedReads === 1 ? 42 : -1; } });
    const wantF = await api.computeEnrichedForceLayout(E1(), CORE_CFG);
    expect(same((await api.computeEnrichedForceLayout(E1(), cfg as never)).layoutBytes, wantF.layoutBytes)).toBe(true);
    expect(seedReads).toBe(1);
  });
});

describe("errors and binding (design 40 sections 5.4, 5.5, 5.8)", () => {
  it("an IgsError from verifyEnrichedScene is instanceof the exported IgsError", async () => {
    const z01 = read(join(CORPUS, "scenes/Z01.scene.json"));
    for (const p of [api.bindEnrichedLayout(z01, EF01()), api.computeEnrichedForceLayout(z01, CORE_CFG), api.computeEnrichedFixedLayout(z01, X01_POSITIONS())]) {
      const e = await p.then(() => undefined, (x: unknown) => x);
      expect(e).toBeInstanceOf(api.IgsError);
      expect((e as scene.IgsError).code).toBe("INVALID_SCENE");
    }
  });
  it("binds to the enriched hash and returns the verified enriched scene, whose layout_intent is carried (criterion 6), never used", async () => {
    const b = await api.bindEnrichedLayout(E1(), EF01());
    expect(b.sceneSha256).toBe(E1_SHA);
    expect(b.layout.scene_sha256).toBe(E1_SHA);
    expect(b.layoutSha256).toBe(sha(EF01()));
    expect(igdm.layoutIntentOf(b.scene as igdm.EnrichedScene)).toEqual({ direction: "LR", family: "layered", nodes: [{ anchor: true, ref: { id: "s:ann", type: "person" } }] });
    const c = await api.bindEnrichedLayout(O1(), F01());
    expect(c.sceneSha256).toBe(O1_SHA);
    expect(Object.hasOwn(c.scene, "extensions")).toBe(false);
  });
});

describe("rebind without finalize (design 40 section 4.2)", () => {
  it("equals, byte for byte, the projection-bound bytes with only the hash replaced (FORCE on E1, FIXED on S12x)", async () => {
    const projE1 = (await igdm.verifyEnrichedScene(E1())).coreSceneBytes;
    expect(same(projE1, O1())).toBe(true);
    const r = await core.computeForceLayout(projE1, CORE_CFG);
    const out = await rebind(r, E1_SHA);
    expect(text(out.layoutBytes)).toBe(text(r.layoutBytes).replace(O1_SHA, E1_SHA));
    expect(same(out.layoutBytes, EF01())).toBe(true);
    expect(out.layoutSha256).toBe(sha(EF01()));
    expect(out.sceneSha256).toBe(E1_SHA);
    expect(out.layout.scene_sha256).toBe(E1_SHA);

    const v = await igdm.verifyEnrichedScene(S12X());
    const rf = await core.computeFixedLayout(v.coreSceneBytes, EX05_POSITIONS());
    const outF = await rebind(rf, v.sceneSha256);
    expect(same(outF.layoutBytes, read(join(CORPUS, "layouts/EX05.layout.json")))).toBe(true);
    expect(text(outF.layoutBytes)).toBe(text(rf.layoutBytes).replace(rf.sceneSha256, v.sceneSha256));
  });
  it("refuses (internal error) a result whose bytes do not end with its own scene hash, and a malformed hash", async () => {
    const r = await core.computeForceLayout(O1(), CORE_CFG);
    await expect(rebind({ ...r, sceneSha256: E1_SHA }, E1_SHA)).rejects.toThrow(/internal/);
    await expect(rebind(r, "XYZ")).rejects.toThrow(/internal/);
  });
  it("computeLayout gives equal bytes whether the policy and budget were pre-validated or not", async () => {
    const a = await core.computeLayout(O1(), F01_POLICY as never);
    const b = await core.computeLayout(O1(), validatePolicy(F01_POLICY), { budget: { maxNodes: 2000, maxWork: 100_000_000 } });
    expect(same(a.layoutBytes, b.layoutBytes)).toBe(true);
    const c = await core.computeFixedLayout(O1(), X01_POSITIONS());
    const d = await core.computeFixedLayout(O1(), JSON.parse(JSON.stringify(X01_POSITIONS())));
    expect(same(c.layoutBytes, d.layoutBytes)).toBe(true);
  });
  it("an enriched FORCE result is EF01 and binds; the same layout bytes with an x- key bind but are not a strict producer output", async () => {
    const r = await api.computeEnrichedForceLayout(E1(), CORE_CFG);
    expect(same(r.layoutBytes, EF01())).toBe(true);
    const withX = enc(text(EF01()).replace(/\}$/, ',"x-note":"exchanged"}'));
    expect(same(withX, read(join(CORPUS, "layouts/EB10.layout.json")))).toBe(true);
    await expect(api.bindEnrichedLayout(E1(), withX)).resolves.toBeDefined();
    expect(await verdict(api.verifyEnrichedReproducible(E1(), withX))).toBe("INVALID_LAYOUT/NOT_REPRODUCED");
  });
});
