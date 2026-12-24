// Step 2 behaviour (design 41 section 7: T-04, T-05, T-08, T-09, T-10, T-11, T-13, T-14, T-15). Each top-level describe title begins with its
// T-id (section 9.1: the mutation harness attributes a failing test to its listed killer by that prefix).
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import * as esbuild from "esbuild";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import { verifyEnrichedScene } from "isongraph-visualize-igdm-core/scene";
import { buildEnrichedRenderModel, enrichedModelBytes, enrichmentOf, initialEnrichedState, isEnrichedRenderModel } from "../src/enriched.js";
import type { EnrichedRenderModel } from "../src/enrichment.js";
import { buildAccessibleModel } from "../src/a11y.js";
import { hitTest } from "../src/hit.js";
import { buildRenderModel, isRenderModel, modelBytes, modelSceneBytes } from "../src/model.js";
import { reduce } from "../src/reduce.js";
import { effectiveVisibility, initialState, parseState, serializeState, traversalOrder } from "../src/state.js";
import { layoutToScreen } from "../src/viewport.js";
import { dec, igl } from "./helpers.js";
import { deepFrozen, E1, inlinePair, O1, ownKeysDeep, R, sceneObject, settle, SIZE } from "./enrichedHelpers.js";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const ROLES = ["neutral", "active", "inactive", "selected", "warning", "negative", "positive", "info", "emphasis-high", "emphasis-low"];
const build = (p: { scene: Uint8Array; layout: Uint8Array }, options?: unknown): Promise<EnrichedRenderModel> => buildEnrichedRenderModel(p.scene, p.layout, options as never);
const same = (a: Uint8Array, b: Uint8Array): boolean => Buffer.from(a).equals(Buffer.from(b));
const n0 = { node: { id: "i:1", type: "p" } };

describe("T-04 inputs of buildEnrichedRenderModel (each case also through buildRenderModel: Law 2)", () => {
  const both = async (f: (b: typeof buildRenderModel) => Promise<unknown>): Promise<[string, string]> =>
    [await settle(() => f(buildEnrichedRenderModel as never)), await settle(() => f(buildRenderModel))];
  it("a non-Uint8Array or a SharedArrayBuffer view, for either argument, is a TypeError", async () => {
    const { scene, layout } = O1();
    const shared = (b: Uint8Array): Uint8Array => { const u = new Uint8Array(new SharedArrayBuffer(b.length)); u.set(b); return u; };
    for (const [s, l] of [["x", layout], [scene, [1, 2]], [shared(scene), layout], [scene, shared(layout)], [scene.buffer, layout]] as [unknown, unknown][]) {
      expect(await both((b) => b(s as Uint8Array, l as Uint8Array))).toEqual(["other:TypeError", "other:TypeError"]);
    }
  });
  it("options null, 1 and { limits: [] } are INVALID_INPUT/SCHEMA, as buildRenderModel answers", async () => {
    const { scene, layout } = O1();
    for (const o of [null, 1, { limits: [] }]) expect(await both((b) => b(scene, layout, o as never)), JSON.stringify(o)).toEqual(["INVALID_INPUT/SCHEMA", "INVALID_INPUT/SCHEMA"]);
  });
  it("a throwing options.limits getter is INVALID_INPUT/UNREADABLE", async () => {
    const { scene, layout } = O1();
    const o = { get limits(): never { throw new Error("no"); } };
    expect(await both((b) => b(scene, layout, o))).toEqual(["INVALID_INPUT/UNREADABLE", "INVALID_INPUT/UNREADABLE"]);
  });
  it("mutating the caller's bytes or options.limits after the call changes nothing (snapshots and the options read precede the first await)", async () => {
    for (const b of [buildEnrichedRenderModel as unknown as typeof buildRenderModel, buildRenderModel]) {
      const { scene, layout } = O1();
      const expected = modelBytes(await buildRenderModel(O1().scene, O1().layout));
      const limits = { maxNodes: 100, maxSceneBytes: 100_000 };
      const p = b(scene, layout, { limits });
      scene.fill(0); layout.fill(0); limits.maxNodes = 0; limits.maxSceneBytes = 0;
      const m = await p;
      const core = "model" in m ? (m as unknown as EnrichedRenderModel).model : m;
      expect(same(modelBytes(core), expected)).toBe(true);
      expect(same(modelSceneBytes(core), O1().scene), "modelSceneBytes is the snapshot, not the caller's array (audit F-02)").toBe(true);
    }
  });
  it("a read-once getter on options.limits and on one limit is read exactly once", async () => {
    for (const b of [buildEnrichedRenderModel as unknown as typeof buildRenderModel, buildRenderModel]) {
      const { scene, layout } = O1();
      let outer = 0, inner = 0;
      const limits = { get maxNodes(): number { inner++; return 100; } };
      await b(scene, layout, { get limits() { outer++; return limits; } });
      expect([outer, inner]).toEqual([1, 1]);
    }
  });
  it("initialEnrichedState reads a read-once getter on size.width once", async () => {
    const em = await build(E1());
    let reads = 0;
    initialEnrichedState(em, { get width() { reads++; return 900; }, height: 600 });
    expect(reads).toBe(1);
  });
});

const BRAND2 = Symbol.for("isongraph.igr.model/2");
const ABSENT = Symbol("absent");
/** A /2-branded look-alike of a genuine em with the given keys replaced (ABSENT deletes one); frozen unless `frozen` is false. */
function copyOf(em: EnrichedRenderModel, over: Record<string, unknown> = {}, frozen = true): object {
  const o: Record<PropertyKey, unknown> = { igr_model: em.igr_model, model: em.model, nodeHints: em.nodeHints, edgeHints: em.edgeHints, groups: em.groups };
  if (em.extensions !== undefined) o["extensions"] = em.extensions;
  for (const [k, v] of Object.entries(over)) { if (v === ABSENT) delete o[k]; else o[k] = v; }
  Object.defineProperty(o, BRAND2, { value: true });
  return frozen ? Object.freeze(o) : o;
}

describe("T-05 brand", () => {
  it("isEnrichedRenderModel: true for em; false for a structured clone, a spread copy, em.model and null; isRenderModel(em) false, isRenderModel(em.model) true", async () => {
    const em = await build(R(1));
    expect(isEnrichedRenderModel(em)).toBe(true);
    for (const v of [structuredClone(em), { ...em }, em.model, null, undefined, 5, "igr-model/2"]) expect(isEnrichedRenderModel(v)).toBe(false);
    expect(isRenderModel(em)).toBe(false);
    expect(isRenderModel(em.model)).toBe(true);
    expect(em.igr_model).toBe("igr-model/2");
    expect(em.model.igr_model).toBe("igr-model/1");
  });
  it("root functions given em instead of em.model throw INVALID_INPUT/NOT_A_RENDER_MODEL", async () => {
    const em = await build(R(1));
    const s = initialState(em.model, SIZE);
    for (const f of [() => modelBytes(em as never), () => initialState(em as never, SIZE), () => reduce(em as never, s, { type: "clear-selection" }), () => buildAccessibleModel(em as never, s), () => modelSceneBytes(em as never)]) {
      expect(await settle(f)).toBe("INVALID_INPUT/NOT_A_RENDER_MODEL");
    }
    expect(await settle(() => enrichedModelBytes(em.model as never))).toBe("INVALID_INPUT/NOT_A_RENDER_MODEL");
    expect(await settle(() => initialEnrichedState(em.model as never, SIZE))).toBe("INVALID_INPUT/NOT_A_RENDER_MODEL");
  });
  it("em is deep-frozen; the brand is an own non-enumerable property", async () => {
    const em = await build(R(4));
    expect(deepFrozen(em)).toBe(true);
    const d = Object.getOwnPropertyDescriptor(em, Symbol.for("isongraph.igr.model/2"))!;
    expect([d.value, d.enumerable]).toEqual([true, false]);
    expect(Object.getOwnPropertyDescriptor(em, Symbol.for("isongraph.igr.model/1"))).toBeUndefined();
  });
  it("every clause of isEnrichedRenderModel (5.1) is needed: a faithful branded copy passes, each one-clause violation fails, and the guarded functions refuse it (audit F-01)", async () => {
    const em = await build(R(1));
    const faithful = copyOf(em);
    expect(isEnrichedRenderModel(faithful)).toBe(true);
    expect(same(enrichedModelBytes(faithful as EnrichedRenderModel), enrichedModelBytes(em))).toBe(true);
    const f = Object.freeze;
    const cases: [string, object][] = [
      ["nodeHints one shorter", copyOf(em, { nodeHints: f(em.nodeHints.slice(0, -1)) })],
      ["edgeHints one longer", copyOf(em, { edgeHints: f([...em.edgeHints, em.edgeHints[0]]) })],
      ["the object not frozen", copyOf(em, {}, false)],
      ["nodeHints not frozen", copyOf(em, { nodeHints: em.nodeHints.slice() })],
      ["edgeHints not frozen", copyOf(em, { edgeHints: em.edgeHints.slice() })],
      ["groups not frozen", copyOf(em, { groups: em.groups.slice() })],
      ["groups not an array", copyOf(em, { groups: f({}) })],
      ["extensions [\"x\"]", copyOf(em, { extensions: f(["x"]) })],
      ["extensions not frozen", copyOf(em, { extensions: ["igs-igdm/1"] })],
      ["extensions of length 2", copyOf(em, { extensions: f(["igs-igdm/1", "igs-igdm/1"]) })],
      ["extensions undefined but own", copyOf(em, { extensions: undefined })],
      ["model a structured clone", copyOf(em, { model: structuredClone(em.model) })],
      ["model is em", copyOf(em, { model: em })],
      ["model absent", copyOf(em, { model: ABSENT })],
      ["igr_model igr-model/1", copyOf(em, { igr_model: "igr-model/1" })],
    ];
    for (const [name, x] of cases) {
      expect(isEnrichedRenderModel(x), name).toBe(false);
      expect(await settle(() => enrichedModelBytes(x as EnrichedRenderModel)), name).toBe("INVALID_INPUT/NOT_A_RENDER_MODEL");
      expect(await settle(() => initialEnrichedState(x as EnrichedRenderModel, SIZE)), name).toBe("INVALID_INPUT/NOT_A_RENDER_MODEL");
    }
  });
  it("enrichedModelBytes: no hint record and no extra top-level key can replace an igr-model/1 key (3.5); an extra key is written only where no key of 3.5 is (audit F-03)", async () => {
    const em = await build(R(1));
    const f = Object.freeze;
    const forged = copyOf(em, {
      nodeHints: f(em.nodeHints.map((h) => f({ ...h, label: "EVIL", category: "c", degree: 99, x: 1, y: 2, ref: f({ id: "i:9", type: "p" }) }))),
      edgeHints: f(em.edgeHints.map((h) => f({ ...h, label: "E", src: 7, tgt: 7, ref: f({ ord: "9", rel: "Q", src: f({ id: "i:9", type: "p" }), tgt: f({ id: "i:9", type: "p" }) }) }))),
      scene_sha256: "0".repeat(64), layout_sha256: "1".repeat(64), artifact_sha256: "2".repeat(64), nodes: "replaced", edges: "replaced",
      categories: f(["z"]), directed: true, scale: 1, bounds: f({ min_x: 0, min_y: 0, max_x: 0, max_y: 0 }), foo: "bar",
    }) as EnrichedRenderModel;
    expect(isEnrichedRenderModel(forged)).toBe(true);
    const got = JSON.parse(dec(enrichedModelBytes(forged))) as Record<string, any>;
    const core = JSON.parse(dec(modelBytes(em.model))) as Record<string, any>;
    for (const k of Object.keys(core).filter((x) => x !== "igr_model" && x !== "nodes" && x !== "edges")) expect(got[k], k).toEqual(core[k]);
    core.nodes.forEach((n: Record<string, unknown>, i: number) => { for (const k of Object.keys(n)) expect(got.nodes[i][k], `node ${i} ${k}`).toEqual(n[k]); });
    core.edges.forEach((e: Record<string, unknown>, j: number) => { for (const k of Object.keys(e)) expect(got.edges[j][k], `edge ${j} ${k}`).toEqual(e[k]); });
    expect(got.igr_model).toBe("igr-model/2");
    expect(got.foo).toBe("bar"); // a non-colliding extra key is written (what makes a carried field visible in the bytes)
  });
  it("modelSceneBytes(em.model) is the input (enriched) scene, not coreSceneBytes, and a fresh copy per call", async () => {
    const p = R(1);
    const em = await build(p);
    const a = modelSceneBytes(em.model);
    expect(same(a, p.scene)).toBe(true);
    expect(same(a, (await verifyEnrichedScene(p.scene)).coreSceneBytes)).toBe(false);
    a.fill(0);
    const b = modelSceneBytes(em.model);
    expect(b).not.toBe(a);
    expect(same(b, p.scene)).toBe(true);
  });
});

describe("T-08 x- table (39 section 6.10)", () => {
  it("R2: every ROLE token kept in node role, ring, a11y_role and edge role; x- role -> neutral, x- ring / a11y_role -> no key; group roles", async () => {
    const em = await build(R(2));
    expect(em.nodeHints).toHaveLength(20);
    em.nodeHints.forEach((h, k) => {
      if (k < 10) expect([h.role, h.ring, h.a11y_role], `node ${k}`).toEqual([ROLES[k], ROLES[(k + 1) % 10], ROLES[(k + 2) % 10]]);
      else {
        expect(h.role, `node ${k}`).toBe("neutral");
        expect(Object.hasOwn(h, "ring") || Object.hasOwn(h, "a11y_role"), `node ${k}`).toBe(false);
      }
    });
    em.edgeHints.forEach((h, j) => expect(h.role, `edge ${j}`).toBe(j < 20 ? ROLES[j % 10] : "neutral"));
    expect(em.groups.map((g) => [g.id, g.role])).toEqual([["gx", "neutral"], ["gy", "info"]]);
  });
  it("R1: x- ring and a11y_role omitted, x- edge and group roles neutral", async () => {
    const em = await build(R(1));
    expect(Object.hasOwn(em.nodeHints[0]!, "ring") || Object.hasOwn(em.nodeHints[0]!, "a11y_role")).toBe(false);
    expect([em.nodeHints[1]!.ring, em.nodeHints[1]!.a11y_role, em.nodeHints[1]!.role]).toEqual(["info", "info", "warning"]);
    expect(em.edgeHints[1]!.role).toBe("neutral");
    expect(em.groups.map((g) => g.role)).toEqual(["positive", "neutral"]);
  });
  it("an x- key inside interaction, a group, a member ref, a node, an edge or layout_intent never appears in em or its bytes", async () => {
    const r5 = sceneObject(R(5).scene) as { groups: { members: Record<string, unknown>[] }[] };
    r5.groups[0]!.members[0]!["x-m"] = "member"; // a member ref may carry an x- key (39 section 6.4)
    for (const p of [R(5), await inlinePair(r5 as never)]) {
      const em = await build(p);
      const keys = ownKeysDeep(em).filter((k): k is string => typeof k === "string");
      expect(keys.filter((k) => k.startsWith("x-"))).toEqual([]);
      const text = dec(enrichedModelBytes(em));
      expect(text).not.toMatch(/"x-/);
      expect(text).not.toContain("layout_intent");
      expect(Object.keys(em).sort()).toEqual(["edgeHints", "extensions", "groups", "igr_model", "model", "nodeHints"]);
    }
  });
});

describe("T-09 OD-24: no verification status anywhere", () => {
  const BANNED = ["verified", "unverified", "admission", "presented_as", "receipt", "evidence"];
  it("no own key of em, a hint record or a group, and no byte of enrichedModelBytes, names a verification status", async () => {
    for (const p of [E1(), R(1), R(3), R(4)]) {
      const em = await build(p);
      for (const k of ownKeysDeep(em)) expect(BANNED.includes(typeof k === "symbol" ? (k.description ?? "") : String(k)), String(k)).toBe(false);
      const text = dec(enrichedModelBytes(em));
      for (const w of BANNED) expect(text.includes(w), w).toBe(false);
    }
  });
  it("an extra options key (verificationLabel) is ignored exactly as buildRenderModel ignores it", async () => {
    const plain = enrichedModelBytes(await build(R(1), { limits: {} }));
    const labelled = enrichedModelBytes(await build(R(1), { limits: {}, verificationLabel: "verified" }));
    expect(same(plain, labelled)).toBe(true);
  });
});

describe("T-10 ROLE identity (the copied ROLE list equals igdm-core's)", () => {
  const rolesLiteral = (file: string): string[] => {
    const sf = ts.createSourceFile(file, readFileSync(file, "utf8"), ts.ScriptTarget.ES2022, true, ts.ScriptKind.TS);
    for (const s of sf.statements) {
      if (!ts.isVariableStatement(s)) continue;
      for (const d of s.declarationList.declarations) {
        if (d.name.getText(sf) !== "ROLES" || !d.initializer) continue;
        let init: ts.Expression = d.initializer;
        while (ts.isAsExpression(init) || ts.isParenthesizedExpression(init)) init = init.expression;
        if (!ts.isArrayLiteralExpression(init)) throw new Error(`${file}: ROLES is not an array literal`);
        return init.elements.map((e) => { if (!ts.isStringLiteral(e)) throw new Error(`${file}: a ROLES element is not a string literal`); return e.text; });
      }
    }
    throw new Error(`${file}: no top-level ROLES`);
  };
  it("src/enriched.ts ROLES equals ../igdm-core/src/vocabulary.ts ROLES element for element", () => {
    const ours = rolesLiteral(join(ROOT, "src/enriched.ts"));
    const theirs = rolesLiteral(join(ROOT, "../igdm-core/src/vocabulary.ts"));
    expect(theirs).toEqual(ROLES);
    expect(ours).toEqual(theirs);
  });
});

describe("T-11 Law 10: limits never change an output", () => {
  it("two different accepting limits give identical bytes", async () => {
    for (const p of [E1(), R(3)]) {
      const a = await build(p, { limits: {} });
      const b = await build(p, { limits: { maxNodes: 5, maxEdges: 4, maxTotalLabelUnits: 200, maxSceneBytes: 4000, maxLayoutBytes: 2000, maxStateBytes: 1, maxIntentTargets: 0 } });
      expect(same(enrichedModelBytes(a), enrichedModelBytes(b))).toBe(true);
      expect(same(modelBytes(a.model), modelBytes(b.model))).toBe(true);
    }
  });
});

describe("T-13 initialEnrichedState (design 41 section 3.4)", () => {
  const sb = (em: EnrichedRenderModel, s: Parameters<typeof serializeState>[1]): string => dec(serializeState(em.model, s));
  it("equals initialState when nothing is declared hidden", async () => {
    for (const p of [E1(), O1(), R(2), R(4)]) {
      const em = await build(p);
      const s = initialEnrichedState(em, SIZE);
      expect(s).toEqual(initialState(em.model, SIZE));
      expect(sb(em, s)).toBe(sb(em, initialState(em.model, SIZE)));
    }
  });
  it("the result passes parseState(em.model, serializeState(em.model, result))", async () => {
    for (const p of [R(1), R(3), R(6), E1()]) {
      const em = await build(p);
      const s = initialEnrichedState(em, SIZE);
      expect(parseState(em.model, serializeState(em.model, s))).toEqual(s);
    }
  });
  it("every node hidden: the viewport is initialState's", async () => {
    const em = await build(R(6));
    const s = initialEnrichedState(em, SIZE);
    expect(s.viewport).toEqual(initialState(em.model, SIZE).viewport);
    expect(s.hidden.nodes).toHaveLength(2);
    expect(s.hidden.edges).toHaveLength(1);
  });
  it("an edge with its own visibility hidden is listed even when an endpoint is hidden; an edge hidden only by the cascade is not; collapsed is not applied; a hidden group's members are seeded (design 45)", async () => {
    const r3 = initialEnrichedState(await build(R(3)), SIZE);
    expect(r3.hidden.nodes).toEqual([{ id: "s:alice", type: "person" }, { id: "s:p1", type: "project" }]); // s:p1: the only member of the hidden hull h
    expect(r3.hidden.edges.map((e) => e.rel)).toEqual(["WORKS_AT"]); // from the hidden s:alice; the KNOWS edge from s:alice (cascade only) is not listed
    const r1 = initialEnrichedState(await build(R(1)), SIZE);
    expect(r1.hidden.nodes).toEqual([{ id: "i:1", type: "p" }]);
    expect(r1.hidden.edges).toEqual([{ ord: "0", rel: "R", src: { id: "i:2", type: "p" }, tgt: { id: "i:2", type: "p" } }]);
    expect(r1.viewport).toEqual({ center_x: 593147, center_y: 187923, width: 900, height: 600, zoom: 1000 });
  });
  it("errors: NOT_A_RENDER_MODEL first, then the size checks of initialState", async () => {
    const em = await build(R(1));
    expect(await settle(() => initialEnrichedState({} as never, { width: 0, height: 0 }))).toBe("INVALID_INPUT/NOT_A_RENDER_MODEL");
    expect(await settle(() => initialEnrichedState(em, { width: 0, height: 600 }))).toBe("INVALID_INPUT/OUT_OF_RANGE");
    expect(await settle(() => initialEnrichedState(em, null as never))).toBe("INVALID_INPUT/SCHEMA");
    expect(await settle(() => initialEnrichedState(em, { width: 1.5, height: 600 }))).toBe("INVALID_INPUT/INVALID_VALUE");
  });
});

describe("T-14 existing functions ignore every hint on em.model (section 1.1, made visible)", () => {
  it("R1 + LR1 with initialState (not the enriched one): IGR/1 results on the projection with the enriched hashes", async () => {
    const p = R(1);
    const em = await build(p);
    const m = em.model;
    const s = initialState(m, SIZE);
    expect(effectiveVisibility(m, s)).toEqual({ nodes: [true, true], edges: [true, true] });
    expect(traversalOrder(m, s)).toContainEqual(n0);
    const at = layoutToScreen(s.viewport, { x: m.nodes[0]!.x, y: m.nodes[0]!.y });
    expect(hitTest(m, s, at)).toEqual(n0);
    const a = buildAccessibleModel(m, s);
    expect(a.items.find((i) => "node" in i.address && i.address.node.id === "i:2")!.name).toBe("p 2");
    expect(a.items.some((i) => "node" in i.address && i.address.node.id === "i:1")).toBe(true);
    const r = reduce(m, s, { type: "select", mode: "replace", targets: [n0] });
    expect(r.state.selection.nodes).toEqual([n0.node]); // declared interaction.selectable false is not enforced (Q16, step 8)
    expect(same(modelSceneBytes(m), p.scene)).toBe(true);
    expect(m.sceneSha256).toBe("a034908a2a0bcc72e3f2d04d24dbafe00f397a0111e495173154ef36cdc8017e");
  });
});

describe("T-15 enrichmentOf", () => {
  const KEY = Symbol.for("isongraph.igr.model.enrichment/2");
  /** A frozen object that passes isRenderModel (brand, shape, scene-bytes accessor) and carries the given enrichment accessor. */
  const lookAlike = (getter: (() => unknown) | PropertyDescriptor): object => {
    const o: Record<PropertyKey, unknown> = { igr_model: "igr-model/1", artifactSha256: "a".repeat(64), sceneSha256: "b".repeat(64), layoutSha256: "c".repeat(64),
      directed: true, scale: 1000, nodes: Object.freeze([]), edges: Object.freeze([]), categories: Object.freeze([]) };
    Object.defineProperty(o, Symbol.for("isongraph.igr.model/1"), { value: true });
    Object.defineProperty(o, Symbol.for("isongraph.igr.model.sceneBytes/1"), { get: () => new Uint8Array(0) });
    Object.defineProperty(o, KEY, typeof getter === "function" ? { get: getter } : getter);
    return Object.freeze(o);
  };
  it("enrichmentOf(em.model) === em; undefined for buildRenderModel's model, a clone, em, null, 5", async () => {
    const em = await build(E1());
    expect(enrichmentOf(em.model)).toBe(em);
    const v = await verifyEnrichedScene(E1().scene);
    const core = await buildRenderModel(v.coreSceneBytes, igl("layouts/F01.layout.json"));
    for (const x of [core, structuredClone(em.model), em, null, 5, undefined, "x"]) expect(enrichmentOf(x)).toBeUndefined();
    expect(Object.getOwnPropertyDescriptor(core, KEY)).toBeUndefined();
  });
  it("undefined for a plain object whose enrichment getter returns a non-EnrichedRenderModel or another em", async () => {
    const em = await build(E1()), other = await build(R(1));
    for (const r of [{}, other, em.model]) expect(enrichmentOf(Object.defineProperty({}, KEY, { get: () => r }))).toBeUndefined();
    expect(enrichmentOf(lookAlike(() => other))).toBeUndefined(); // branded look-alike, but other.model is not it
    expect(enrichmentOf(other.model)).toBe(other);
  });
  it("a branded look-alike whose enrichment getter throws: undefined, nothing thrown", () => {
    const o = lookAlike(() => { throw new Error("hostile getter"); });
    expect(isRenderModel(o)).toBe(true);
    expect(() => enrichmentOf(o)).not.toThrow();
    expect(enrichmentOf(o)).toBeUndefined();
  });
  /** A frozen /2-branded result whose `model` is read through `model`. */
  const resultFor = (model: PropertyDescriptor): object => {
    const r: Record<PropertyKey, unknown> = { igr_model: "igr-model/2", nodeHints: Object.freeze([]), edgeHints: Object.freeze([]), groups: Object.freeze([]) };
    Object.defineProperty(r, "model", { ...model, enumerable: true });
    Object.defineProperty(r, BRAND2, { value: true });
    return Object.freeze(r);
  };
  it("the enrichment getter is called exactly once per enrichmentOf call (audit F-01)", () => {
    let calls = 0;
    let la: object | undefined;
    let res: object | undefined;
    la = lookAlike(() => { calls++; return res; });
    res = resultFor({ value: la });
    expect(enrichmentOf(la)).toBe(res);
    expect(calls).toBe(1);
    expect(enrichmentOf(la)).toBe(res);
    expect(calls).toBe(2);
  });
  it("a data property (not an accessor) under the enrichment key gives undefined (audit F-01)", () => {
    let la: object | undefined;
    const res = resultFor({ get: () => la });
    la = lookAlike({ value: res });
    expect(isRenderModel(la)).toBe(true);
    expect(enrichmentOf(la)).toBeUndefined();
  });
  it("never throws: a result whose model getter throws on a second read gives undefined (audit F-04)", () => {
    let la: object | undefined;
    let reads = 0;
    const res = resultFor({ get: () => { reads++; if (reads > 1) throw new Error("second read"); return la; } });
    la = lookAlike(() => res);
    expect(() => enrichmentOf(la)).not.toThrow();
    reads = 0;
    expect(enrichmentOf(la)).toBeUndefined();
  });
  it("an unbranded object whose enrichment getter counts its calls: undefined, getter called 0 times", () => {
    let calls = 0;
    const o = Object.defineProperty({}, KEY, { get: () => { calls++; return undefined; } });
    expect(enrichmentOf(o)).toBeUndefined();
    expect(calls).toBe(0);
  });
  it("em.model looks exactly like a buildRenderModel model: Object.keys, modelBytes, isRenderModel; the accessor is non-enumerable", async () => {
    const em = await build(E1());
    const core = await buildRenderModel(O1().scene, O1().layout);
    expect(Object.keys(em.model)).toEqual(Object.keys(core));
    expect(isRenderModel(em.model)).toBe(true);
    const d = Object.getOwnPropertyDescriptor(em.model, KEY)!;
    expect([typeof d.get, d.enumerable]).toEqual(["function", false]);
    expect(JSON.stringify(em.model)).not.toContain("igr-model/2");
    const gc = await build(O1());
    expect(same(modelBytes(gc.model), modelBytes(core))).toBe(true);
  });
  it("a second bundled copy of ./enrichment finds it (cross-copy, 27 section 2.1)", async () => {
    const dir = mkdtempSync(join(tmpdir(), "rc-enrichment-copy-"));
    try {
      const r = await esbuild.build({ entryPoints: [join(ROOT, "src/enrichment.ts")], absWorkingDir: ROOT, bundle: true, format: "esm", platform: "node", write: false, logLevel: "silent" });
      const file = join(dir, "enrichment-copy.mjs");
      writeFileSync(file, r.outputFiles[0]!.contents);
      const copy = (await import(pathToFileURL(file).href)) as typeof import("../src/enrichment.js");
      expect(copy.enrichmentOf).not.toBe(enrichmentOf);
      const em = await build(R(1));
      expect(copy.enrichmentOf(em.model)).toBe(em);
      expect(copy.isEnrichedRenderModel(em)).toBe(true);
      expect(dec(copy.enrichedModelBytes(em))).toBe(dec(enrichedModelBytes(em)));
      expect(copy.enrichmentOf((await buildRenderModel(O1().scene, O1().layout)))).toBeUndefined();
    } finally { rmSync(dir, { recursive: true, force: true }); }
  }, 60_000);
});

