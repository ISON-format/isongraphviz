// Differential containment test (design 40 section 4.2, Law 3): every hostile policy, config, budget and positions case of section 4.2 runs on the
// frozen O1 scene through layout-core's function and through layout-igdm's counterpart; the outcomes must agree in error class, code and reason,
// or be the same caller-thrown error object, or be equal result bytes. The cases are listed here, not imported from layout-core's tests.
// Audit 40 F-01/F-04: bindLayout and verifyReproducible are re-composed in layout-igdm (not copied), so they are compared here too, on frozen
// core scenes with frozen, tampered and hostile layouts and hostile options.
import * as core from "isongraph-visualize-layout-core";
import { describe, expect, it } from "vitest";
import * as api from "../src/index.js";
import { join } from "node:path";
import { CORE_CFG, CORPUS, F01 as F01_LAYOUT, F01_POLICY, O1, ORACLES_IGL, X01_POSITIONS, enc, read, sha, text } from "./helpers.js";

type Outcome = { kind: "bytes"; sha: string } | { kind: "value"; value: string } | { kind: "bound"; json: string }
  | { kind: "error"; cls: string; code?: string; reason?: string } | { kind: "thrown"; value: unknown };
const SENTINEL = Symbol("caller error");

async function outcome(f: () => Promise<unknown>): Promise<Outcome> {
  try {
    const r = await f();
    if (typeof r === "string") return { kind: "value", value: r };
    const o = r as Record<string, unknown>;
    if (o["layoutBytes"] instanceof Uint8Array) return { kind: "bytes", sha: sha(o["layoutBytes"]) };
    return { kind: "bound", json: JSON.stringify({ scene: o["scene"], sceneSha256: o["sceneSha256"], layout: o["layout"], layoutSha256: o["layoutSha256"] }) };
  } catch (e) {
    if (e instanceof core.LayoutError) return { kind: "error", cls: "LayoutError", code: e.code, reason: e.reason };
    if (e instanceof core.IgsError) return { kind: "error", cls: "IgsError", code: e.code, reason: e.reason };
    if (e instanceof TypeError) return { kind: "error", cls: "TypeError" };
    return { kind: "thrown", value: e };
  }
}

interface Case { name: string; make: () => unknown[]; reads?: () => number }
const BOGUS_ERR = { [SENTINEL]: true };
const thrower = <T extends object>(o: T, key: string, err: unknown = BOGUS_ERR): T => Object.defineProperty(o, key, { enumerable: true, get: () => { throw err; } });
const revoked = (): object => { const r = Proxy.revocable({}, {}); r.revoke(); return r.proxy; };

// config cases (computeForceLayout vs computeEnrichedForceLayout)
const configCases: Case[] = [];
for (const key of ["width", "height", "margin", "iterations", "seed"] as const) {
  for (const [label, value] of [["NaN", NaN], ["Infinity", Infinity], ["-1", -1], ["1.5", 1.5], ['"1"', "1"], ["null", null], ["undefined", undefined], ["true", true]] as const) {
    configCases.push({ name: `config.${key} = ${label}`, make: () => [{ ...CORE_CFG, [key]: value }] });
  }
}
configCases.push(
  { name: "margin with width = 2 x margin", make: () => [{ ...CORE_CFG, width: 120, margin: 60 }] },
  { name: "margin with height < 2 x margin", make: () => [{ ...CORE_CFG, height: 100, margin: 60 }] },
  { name: "seed 2^32", make: () => [{ ...CORE_CFG, seed: 2 ** 32 }] },
  { name: "seed 2^32 - 1 (valid)", make: () => [{ ...CORE_CFG, seed: 2 ** 32 - 1 }] },
  { name: "Core's defaults (valid)", make: () => [{ ...CORE_CFG }] },
  { name: "config not an object", make: () => [null] },
  { name: "config an array", make: () => [[]] },
  { name: "config with an extra key", make: () => [{ ...CORE_CFG, extra: 1 }] },
  { name: "config with a missing key", make: () => [{ width: 900, height: 600, margin: 60, iterations: 170 }] },
  { name: "config with an x- key", make: () => [{ ...CORE_CFG, "x-a": 1 }] },
  { name: "config width {toJSON, valueOf} -> 900", make: () => [{ ...CORE_CFG, width: { toJSON: () => 900, valueOf: () => 900 } }] },
  { name: "config throwing getter on seed", make: () => [thrower({ ...CORE_CFG }, "seed")] },
  { name: "config a revoked Proxy", make: () => [revoked()] },
);

// policy and budget cases (computeLayout vs computeEnrichedLayout)
const F01 = (): Record<string, unknown> => ({ family: "FORCE", algorithm: "igl-force/1", config: { ...CORE_CFG } });
const policyCases: Case[] = [
  { name: "policy null", make: () => [null] },
  { name: "policy an array", make: () => [[]] },
  { name: "policy a string", make: () => ["FORCE"] },
  { name: "policy.config an array", make: () => [{ ...F01(), config: [] }] },
  { name: "missing algorithm", make: () => { const p = F01(); delete p["algorithm"]; return [p]; } },
  { name: "missing config", make: () => { const p = F01(); delete p["config"]; return [p]; } },
  { name: "missing family", make: () => { const p = F01(); delete p["family"]; return [p]; } },
  { name: "extra top-level key", make: () => [{ ...F01(), extra: 1 }] },
  { name: "x- key in policy", make: () => [{ ...F01(), "x-a": 1 }] },
  { name: "x- key in config", make: () => [{ ...F01(), config: { ...CORE_CFG, "x-a": 1 } }] },
  ...["HIERARCHICAL", "RADIAL", "COMPOUND", "STABLE"].map((f) => ({ name: `family ${f}`, make: () => [{ ...F01(), family: f }] })),
  { name: 'family "force" (wrong case)', make: () => [{ ...F01(), family: "force" }] },
  { name: "family FORCE with igl-fixed/1", make: () => [{ ...F01(), algorithm: "igl-fixed/1" }] },
  { name: "algorithm igl-force/2", make: () => [{ ...F01(), algorithm: "igl-force/2" }] },
  { name: "algorithm not a string", make: () => [{ ...F01(), algorithm: 7 }] },
  { name: "FIXED policy with a config key", make: () => [{ family: "FIXED", algorithm: "igl-fixed/1", config: { width: 1 } }] },
  { name: "FIXED policy (INPUT_REQUIRED)", make: () => [{ family: "FIXED", algorithm: "igl-fixed/1", config: {} }] },
  { name: "FIXED policy with budget maxNodes 0 (budget before INPUT_REQUIRED)", make: () => [{ family: "FIXED", algorithm: "igl-fixed/1", config: {} }, { budget: { maxNodes: 0 } }] },
  // two-fault policies: they distinguish a check-order drift (mutant K23)
  { name: "two faults: {family: HIERARCHICAL} alone -> MISSING_KEY", make: () => [{ family: "HIERARCHICAL" }] },
  { name: "two faults: F01 without family and config -> MISSING_KEY", make: () => [{ algorithm: "igl-force/1" }] },
  { name: "two faults: F01 + unknown key + family BOGUS -> UNKNOWN_KEY", make: () => [{ ...F01(), extra: 1, family: "BOGUS" }] },
  { name: "two faults: F01 with algorithm 7 and family BOGUS -> UNKNOWN_FAMILY", make: () => [{ ...F01(), algorithm: 7, family: "BOGUS" }] },
  // hostile objects
  { name: "throwing getter on family", make: () => [thrower(F01(), "family")] },
  { name: "throwing getter on config.seed", make: () => [{ ...F01(), config: thrower({ ...CORE_CFG }, "seed") }] },
  { name: "revoked Proxy as policy", make: () => [revoked()] },
  { name: "revoked Proxy as config", make: () => [{ ...F01(), config: revoked() }] },
  { name: "config.width {toJSON, valueOf} -> 900", make: () => [{ ...F01(), config: { ...CORE_CFG, width: { toJSON: () => 900, valueOf: () => 900 } } }] },
  { name: "a class instance as policy (passes)", make: () => [Object.assign(new (class P {})(), F01())] },
  { name: "F01's FORCE policy (valid)", make: () => [F01()] },
];
const budgetCases: Case[] = [
  { name: "options null", make: () => [F01(), null] },
  { name: "options {} (defaults)", make: () => [F01(), {}] },
  { name: "budget null", make: () => [F01(), { budget: null }] },
  { name: "budget 1", make: () => [F01(), { budget: 1 }] },
  { name: 'budget "x"', make: () => [F01(), { budget: "x" }] },
  { name: "budget with an unknown key", make: () => [F01(), { budget: { maxEdges: 1 } }] },
  ...["maxNodes", "maxWork"].flatMap((k) => ([["0", 0], ["-1", -1], ["1.5", 1.5], ["2^53", 2 ** 53], ['"1"', "1"]] as const).map(([l, v]) => ({ name: `budget.${k} = ${l}`, make: () => [F01(), { budget: { [k]: v } }] }))),
  { name: "budget maxNodes 1 (NODE_LIMIT)", make: () => [F01(), { budget: { maxNodes: 1 } }] },
  { name: "budget maxWork 1 (WORK_LIMIT)", make: () => [F01(), { budget: { maxWork: 1 } }] },
  { name: "throwing getter on budget.maxNodes (the caller's own error)", make: () => [F01(), { budget: thrower({}, "maxNodes") }] },
  { name: "throwing getter on options.budget (the caller's own error)", make: () => [F01(), thrower({}, "budget")] },
];

// positions cases (computeFixedLayout vs computeEnrichedFixedLayout)
const P = () => X01_POSITIONS() as Record<string, unknown>[];
const positionCases: Case[] = [
  { name: "positions not an array", make: () => [{}] },
  { name: "positions null", make: () => [null] },
  { name: "a non-object element", make: () => [[1]] },
  { name: "a null element", make: () => [[null, ...P()]] },
  { name: "ref not an object", make: () => { const p = P(); p[0]!["ref"] = "i:1"; return [p]; } },
  { name: "id not a string", make: () => { const p = P(); (p[0]!["ref"] as Record<string, unknown>)["id"] = 1; return [p]; } },
  { name: "type not a string", make: () => { const p = P(); (p[1]!["ref"] as Record<string, unknown>)["type"] = null; return [p]; } },
  { name: "x a string", make: () => { const p = P(); p[0]!["x"] = "1"; return [p]; } },
  { name: "y a string", make: () => { const p = P(); p[1]!["y"] = "1"; return [p]; } },
  { name: "x NaN (quantization)", make: () => { const p = P(); p[0]!["x"] = NaN; return [p]; } },
  { name: "throwing getter on positions[0].x (the caller's own error)", make: () => { const p = P(); thrower(p[0]!, "x"); return [p]; } },
  { name: "an invalid ref address", make: () => { const p = P(); (p[0]!["ref"] as Record<string, unknown>)["id"] = "q:1"; return [p]; } },
  { name: "a repeated ref", make: () => { const p = P(); return [[...p, p[0]]]; } },
  { name: "a missing node", make: () => [P().slice(1)] },
  { name: "an unknown node", make: () => { const p = P(); return [[...p, { ref: { id: "s:zed", type: "person" }, x: 0, y: 0 }]]; } },
  { name: "X01 positions (valid)", make: () => [P()] },
];

// bind and reproducibility cases on frozen core scenes (bindLayout vs bindEnrichedLayout, verifyReproducible vs verifyEnrichedReproducible)
const IGL = (rel: string) => (): Uint8Array => read(join(ORACLES_IGL, rel));
const edit = (from: string, to: string) => (): Uint8Array => { const t = text(F01_LAYOUT()); if (t.split(from).length !== 2) throw new Error(`pattern ${from}`); return enc(t.replace(from, to)); };
const MIXED20 = IGL("scenes/mixed20.scene.json"), F04 = IGL("layouts/F04.layout.json"), BIND_A = IGL("scenes/bind-a.scene.json");
type LayoutCase = [string, () => Uint8Array, () => Uint8Array];
const LAYOUTS: LayoutCase[] = [
  ["O1 + F01 (reproduced)", O1, F01_LAYOUT],
  ["O1 + F01 with i:1 x 173961 -> 173962 (NOT_REPRODUCED)", O1, edit('"x":173961,', '"x":173962,')],
  ["O1 + F01 with s:ann y changed", O1, edit('"y":187923}', '"y":187924}')],
  ["O1 + F01 with seed 43 in its policy", O1, edit('"seed":42', '"seed":43')],
  ["O1 + F01 with iterations 169", O1, edit('"iterations":170', '"iterations":169')],
  ["O1 + F01 with a top-level x- key", O1, () => enc(text(F01_LAYOUT()).replace(/\}$/, ',"x-note":"exchanged"}'))],
  ["O1 + F01 with a node x- key", O1, edit('"x":173961,"y":81203}', '"x":173961,"x-k":1,"y":81203}')],
  ["O1 + F01 non-canonical (a space)", O1, edit('"igl":"IGL/1"', '"igl": "IGL/1"')],
  ["O1 + F01 with a fractional coordinate", O1, edit('"x":173961,', '"x":173961.5,')],
  ["O1 + F01 without s:ann (MISSING_NODE)", O1, edit(',{"ref":{"id":"s:ann","type":"person"},"x":593147,"y":187923}', "")],
  ["O1 + F01 plus s:zed (UNKNOWN_NODE)", O1, edit('"y":187923}]', '"y":187923},{"ref":{"id":"s:zed","type":"person"},"x":0,"y":0}]')],
  ["O1 + F01 with s:ann typed persona (MISSING_NODE before UNKNOWN_NODE)", O1, edit('"id":"s:ann","type":"person"', '"id":"s:ann","type":"persona"')],
  ["O1 + X01 (FIXED: not-recomputable)", O1, IGL("layouts/X01.layout.json")],
  ["O1 + X04 (FIXED)", O1, IGL("layouts/X04.layout.json")],
  ["O1 + EF01 (bound to E1: SCENE_MISMATCH)", O1, () => read(join(CORPUS, "layouts/EF01.layout.json"))],
  ["O1 + F11 (another scene's layout)", O1, IGL("layouts/F11.layout.json")],
  ["O1 + V01 (invalid layout)", O1, IGL("verify/V01.layout.json")],
  ["O1 + empty layout bytes", O1, () => new Uint8Array()],
  ["mixed20 + F04 (reproduced)", MIXED20, F04],
  ["mixed20 + F05 (seed 7, reproduced)", MIXED20, IGL("layouts/F05.layout.json")],
  ["mixed20 + F04 with one coordinate changed", MIXED20, () => { const t = text(F04()); const m = /"x":(\d+),/.exec(t)!; return enc(t.replace(m[0], `"x":${Number(m[1]) + 1},`)); }],
  ["mixed20 + F10 (iterations 0)", MIXED20, IGL("layouts/F10.layout.json")],
  ["bind-a + F11 (reproduced)", BIND_A, IGL("layouts/F11.layout.json")],
  ...["B01", "B02", "B03", "B04", "B05"].map((b): LayoutCase => [`bind-a + ${b}`, BIND_A, IGL(`bind/${b}.layout.json`)]),
  ["B06 scene + B06", IGL("scenes/B06.scene.json"), IGL("bind/B06.layout.json")],
  ["B07 (non-canonical scene) + F11", IGL("scenes/B07.scene.json"), IGL("layouts/F11.layout.json")],
  ["S18 + X05 (5,000-character id, FIXED)", IGL("scenes/S18.scene.json"), IGL("layouts/X05.layout.json")],
];
const bindCases: Case[] = LAYOUTS.map(([name, s, l]) => ({ name, make: () => [s(), l()] }));
const REPRO_OPTIONS: [string, () => unknown][] = [
  ["no options", () => undefined],
  ["options null", () => null],
  ["options {}", () => ({})],
  ["budget undefined", () => ({ budget: undefined })],
  ["budget null", () => ({ budget: null })],
  ["budget 1", () => ({ budget: 1 })],
  ["budget []", () => ({ budget: [] })],
  ["budget with an unknown key", () => ({ budget: { maxEdges: 1 } })],
  ["budget maxWork 1 (WORK_LIMIT)", () => ({ budget: { maxWork: 1 } })],
  ["budget maxNodes 1 (NODE_LIMIT)", () => ({ budget: { maxNodes: 1 } })],
  ["budget maxNodes 0 (INVALID_BUDGET)", () => ({ budget: { maxNodes: 0 } })],
  ["budget maxWork 1.5", () => ({ budget: { maxWork: 1.5 } })],
  ["budget large enough", () => ({ budget: { maxNodes: 20, maxWork: 1e9 } })],
  ["a throwing getter on options.budget (the caller's own error)", () => thrower({}, "budget")],
  ["a throwing getter on budget.maxWork (the caller's own error)", () => ({ budget: thrower({}, "maxWork") })],
  ["a revoked Proxy as budget", () => ({ budget: revoked() })],
];
const WITH_OPTIONS = ["O1 + F01 (reproduced)", "O1 + F01 with i:1 x 173961 -> 173962 (NOT_REPRODUCED)", "O1 + X01 (FIXED: not-recomputable)", "O1 + EF01 (bound to E1: SCENE_MISMATCH)", "mixed20 + F04 (reproduced)"];
const reproCases: Case[] = [
  ...bindCases,
  ...LAYOUTS.filter(([n]) => WITH_OPTIONS.includes(n)).flatMap(([name, s, l]) => REPRO_OPTIONS.map(([on, o]): Case => ({ name: `${name}, ${on}`, make: () => [s(), l(), o()] }))),
];

async function agree(c: Case, a: (...args: unknown[]) => Promise<unknown>, b: (...args: unknown[]) => Promise<unknown>): Promise<void> {
  const [argsA, argsB] = [c.make(), c.make()]; // built outside outcome(): a broken case fails the test instead of agreeing on a TypeError
  const [ca, cb] = [await outcome(() => a(...argsA)), await outcome(() => b(...argsB))];
  if (ca.kind === "thrown" || cb.kind === "thrown") {
    expect(ca.kind, c.name).toBe("thrown");
    expect(cb.kind, c.name).toBe("thrown");
    expect((ca as { value: unknown }).value, c.name).toBe((cb as { value: unknown }).value); // the same caller-thrown object
    return;
  }
  expect(cb, c.name).toEqual(ca);
}

describe("differential containment on the frozen O1 scene (design 40 section 4.2)", () => {
  it(`config cases (${configCases.length}): computeForceLayout and computeEnrichedForceLayout agree`, async () => {
    for (const c of configCases) await agree(c, (cfg, opt) => core.computeForceLayout(O1(), cfg as never, opt as never), (cfg, opt) => api.computeEnrichedForceLayout(O1(), cfg as never, opt as never));
  });
  it(`policy cases (${policyCases.length}): computeLayout and computeEnrichedLayout agree`, async () => {
    for (const c of policyCases) await agree(c, (p, opt) => core.computeLayout(O1(), p as never, opt as never), (p, opt) => api.computeEnrichedLayout(O1(), p as never, opt as never));
  });
  it(`budget cases (${budgetCases.length}): computeLayout and computeEnrichedLayout agree`, async () => {
    for (const c of budgetCases) await agree(c, (p, opt) => core.computeLayout(O1(), p as never, opt as never), (p, opt) => api.computeEnrichedLayout(O1(), p as never, opt as never));
  });
  it(`positions cases (${positionCases.length}): computeFixedLayout and computeEnrichedFixedLayout agree`, async () => {
    for (const c of positionCases) await agree(c, (p) => core.computeFixedLayout(O1(), p as never), (p) => api.computeEnrichedFixedLayout(O1(), p as never));
  });
  it(`bindLayout cases (${bindCases.length}): bindLayout and bindEnrichedLayout agree on frozen core scenes (audit F-01, F-04)`, async () => {
    for (const c of bindCases) await agree(c, (s, l) => core.bindLayout(s as never, l as never), (s, l) => api.bindEnrichedLayout(s as never, l as never));
  });
  it(`verifyReproducible cases (${reproCases.length}): verifyReproducible and verifyEnrichedReproducible agree on frozen core scenes (audit F-01, F-04)`, async () => {
    for (const c of reproCases) await agree(c, (s, l, o) => core.verifyReproducible(s as never, l as never, o as never), (s, l, o) => api.verifyEnrichedReproducible(s as never, l as never, o as never));
  });
  it("the bind and reproducibility cases are not vacuous: the verdicts audit F-01 names all occur", async () => {
    const seen = new Set<string>();
    for (const c of reproCases) {
      const [s, l, o] = c.make();
      for (const f of [() => core.bindLayout(s as never, l as never), () => core.verifyReproducible(s as never, l as never, o as never)]) {
        const x = await outcome(f);
        seen.add(x.kind === "error" ? `${x.code}/${x.reason ?? ""}` : x.kind === "value" ? x.value : x.kind);
      }
    }
    for (const v of ["reproduced", "not-recomputable", "bound", "thrown", "INVALID_LAYOUT/NOT_REPRODUCED", "SCENE_MISMATCH/", "INCOMPLETE_LAYOUT/MISSING_NODE",
      "INCOMPLETE_LAYOUT/UNKNOWN_NODE", "INVALID_COORDINATE/NOT_INTEGER", "INVALID_SCENE/NON_CANONICAL", "RESOURCE_LIMIT/WORK_LIMIT", "RESOURCE_LIMIT/NODE_LIMIT",
      "INVALID_POLICY/INVALID_BUDGET"]) expect(seen, v).toContain(v);
  });
  it("a read-once getter on config.seed is read once on both sides, with equal bytes", async () => {
    const counted = () => { let n = 0; const cfg = { ...CORE_CFG } as Record<string, unknown>; Object.defineProperty(cfg, "seed", { enumerable: true, get: () => { n++; return 42; } }); return { cfg, n: () => n }; };
    const a = counted(), b = counted();
    const ra = await core.computeForceLayout(O1(), a.cfg as never), rb = await api.computeEnrichedForceLayout(O1(), b.cfg as never);
    expect(sha(rb.layoutBytes)).toBe(sha(ra.layoutBytes));
    expect([a.n(), b.n()]).toEqual([1, 1]);
    const pa = counted(), pb = counted();
    await core.computeLayout(O1(), { ...F01_POLICY, config: pa.cfg } as never); await api.computeEnrichedLayout(O1(), { ...F01_POLICY, config: pb.cfg } as never);
    expect([pa.n(), pb.n()]).toEqual([1, 1]);
  });
  it("the case list is not vacuous: errors of several codes and reasons, valid results and caller-thrown errors all occur", async () => {
    const seen = new Set<string>();
    for (const c of [...policyCases, ...budgetCases]) { const o = await outcome(() => core.computeLayout(O1(), ...(c.make() as [never, never]))); seen.add(o.kind === "error" ? `${o.code}/${o.reason ?? ""}` : o.kind); }
    for (const r of ["INVALID_POLICY/SCHEMA", "INVALID_POLICY/UNKNOWN_KEY", "INVALID_POLICY/MISSING_KEY", "INVALID_LAYOUT/UNKNOWN_FAMILY", "UNSUPPORTED_FAMILY/",
      "INVALID_POLICY/INVALID_VALUE", "INVALID_POLICY/ALGORITHM_FAMILY_MISMATCH", "INVALID_POLICY/UNKNOWN_ALGORITHM", "INVALID_POLICY/UNREADABLE",
      "INVALID_POLICY/INPUT_REQUIRED", "INVALID_POLICY/INVALID_BUDGET", "RESOURCE_LIMIT/NODE_LIMIT", "RESOURCE_LIMIT/WORK_LIMIT", "bytes", "thrown"]) expect(seen, r).toContain(r);
  });
});
