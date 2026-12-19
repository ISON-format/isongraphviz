// Regression tests for the independent implementation audit (docs/isongraph-visualize-blueprint/reviews/39-implementation-audit.md), F-01 to F-06.
// Each was written failing first, then the fix made it pass.
import { compileScene, IgsError, verifyScene } from "isongraph-visualize-scene-core";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import ts from "typescript";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";
import {
  authorizeHints, createIgdmConsumer, DeliveryPins, EnrichmentReceipt, IgdmError, inspectReceipt, readHintSet, TrustPolicy, verificationLabel, verifyEnrichedScene,
} from "../src/index.js";
import { loads } from "../src/ison/parse.js";
import type { Cell } from "../src/ison/document.js";
import { dumpsCanonical } from "../src/ison/write.js";

const PKG = fileURLToPath(new URL("..", import.meta.url));
const V = fileURLToPath(new URL("./fixtures/ext/86c463f/vectors/", import.meta.url));
const f = (p: string): Uint8Array => new Uint8Array(readFileSync(join(V, p)));
const enc = (s: string): Uint8Array => new TextEncoder().encode(s);
const verdict = (fn: () => unknown): string => {
  try { fn(); return "ok"; } catch (e) {
    if (e instanceof IgdmError) return `${e.code} ${e.step} ${e.field ?? ""}`.trim();
    if (e instanceof IgsError) return `${e.code} ${e.reason ?? ""}`.trim();
    return `${(e as Error).name}: ${(e as Error).message}`;
  }
};
const averdict = async (fn: () => Promise<unknown>): Promise<string> => {
  try { await fn(); return "ok"; } catch (e) {
    if (e instanceof IgdmError) return `${e.code} ${e.step}`;
    if (e instanceof IgsError) return `${e.code} ${e.reason ?? ""}`.trim();
    return `${(e as Error).name}: ${(e as Error).message.slice(0, 80)}`;
  }
};
const PROTO_NAMES = Object.getOwnPropertyNames(Object.prototype);
/** Scenes made by consume itself (S01's and S15's inputs), so these tests do not read the corpus's expected files. */
let base = "", v1a = "", s15 = "";
beforeAll(async () => {
  const consumer = createIgdmConsumer({ pins: DeliveryPins.of(), policy: new TrustPolicy({ verifiers: [], coreCommits: [], profiles: [] }), presentation: "allow-unverified" });
  const a = await consumer.consume(f("igdc1/targets/a4f312b4a1433485.ison"), "ison-v1", { hints: f("igdc1/hints/ok--accessibility-fields.igdc.ison") });
  const b = await consumer.consume(f("igdc1/targets/2b0bd5b0e74e8e92.ison"), "ison-v1", { hints: f("igdc1/hints/ok--node-hints-full-row.igdc.ison") });
  if (a.status !== "enriched" || b.status !== "enriched") throw new Error("fixture scenes");
  base = new TextDecoder().decode(a.sceneBytes);
  v1a = new TextDecoder().decode(a.core.sceneBytes);
  s15 = new TextDecoder().decode(b.sceneBytes);
});

describe("F-01: no stack overflow on deep exchanged scenes; V1a's TOO_DEEP where V1a defines it", () => {
  const arrays = (d: number): string => "[".repeat(d) + "]".repeat(d);
  const objects = (d: number): string => '{"x-a":'.repeat(d) + "1" + "}".repeat(d);
  // an x- key on a V1a object: `graph` (in key order, after "profile", and out of key order), the first node, the first edge
  const variants = (deep: string): [string, string][] => [
    ["graph", base.replace('"profile":"simple"}', `"profile":"simple","x-d":${deep}}`)],
    ["graph, not in key order", base.replace('"graph":{', `"graph":{"x-d":${deep},`)],
    ["nodes[0]", base.replace(/("nodes":\[\{[^]*?"ref":\{[^}]*\})/, `$1,"x-d":${deep}`)],
    ["edges[0]", base.replace(/("edges":\[\{"label":"[^"]*")/, `$1,"x-d":${deep}`)],
  ];
  it.each([["arrays 5,000 deep", arrays(5000)], ["objects 5,000 deep", objects(5000)], ["arrays 100,000 deep", arrays(100000)]])("%s: an IgsError, never a RangeError", async (_, deep) => {
    for (const [where, text] of variants(deep)) {
      expect(text, where).not.toBe(base);
      const got = await averdict(() => verifyEnrichedScene(enc(text)));
      expect(got, where).toMatch(/^INVALID_SCENE /);
    }
  });
  it("in key order, the answer is V1a's TOO_DEEP (as scene-core's verifyScene gives for the same key in a V1a scene)", async () => {
    expect(await averdict(() => verifyScene(enc(v1a.replace('"profile":"simple"}', `"profile":"simple","x-d":${arrays(5000)}}`))))).toBe("INVALID_SCENE TOO_DEEP");
    for (const [where, text] of variants(arrays(5000)).filter(([w]) => !w.includes("not in key order"))) {
      expect(await averdict(() => verifyEnrichedScene(enc(text))), where).toBe("INVALID_SCENE TOO_DEEP");
    }
  });
  it("x- nesting 64 deep is valid and 65 is TOO_DEEP, exactly as V1a", async () => {
    const at = (d: number): string => base.replace('"profile":"simple"}', `"profile":"simple","x-d":${arrays(d)}}`);
    const v1aAt = (d: number): string => v1a.replace('"profile":"simple"}', `"profile":"simple","x-d":${arrays(d)}}`);
    expect(await averdict(() => verifyScene(enc(v1aAt(64))))).toBe("ok");
    expect(await averdict(() => verifyScene(enc(v1aAt(65))))).toBe("INVALID_SCENE TOO_DEEP");
    expect(await averdict(() => verifyEnrichedScene(enc(at(64))))).toBe("ok");
    expect(await averdict(() => verifyEnrichedScene(enc(at(65))))).toBe("INVALID_SCENE TOO_DEEP");
  });
  it("a deep non-x value in a V1a field or an unknown key gives V1a's own reason, not a crash", async () => {
    const label = base.replace('"label":"1"', `"label":${arrays(5000)}`);
    expect(label).not.toBe(base);
    expect(await averdict(() => verifyEnrichedScene(enc(label)))).toBe("INVALID_SCENE SCHEMA");
    const unknown = base.replace(/("category":"[^"]*")/, `$1,"categoryz":${arrays(5000)}`);   // in key order: the only fault is the unknown key
    expect(await averdict(() => verifyEnrichedScene(enc(unknown)))).toBe("INVALID_SCENE UNKNOWN_FIELD");
  });
});

describe("F-01 / design rev 5 section 6.11 step 1a: every x- value, depth-first, before steps 2 and 3", () => {
  const arrays = (d: number): string => "[".repeat(d) + "]".repeat(d);
  /** Re-serialized with sorted keys, so the only faults are the ones each case inserts. */
  const canon = (mut: (s: any) => void, sort = true): Uint8Array => { const c = JSON.parse(s15); mut(c); return enc(sort ? JSON.stringify(sortKeys(c)) : JSON.stringify(c)); };
  const deep = (d: number): unknown => JSON.parse(arrays(d));
  const places: [string, (s: any, v: unknown) => void][] = [
    ["interaction", (sc, v) => { sc.nodes[0].interaction["x-d"] = v; }],
    ["a SceneGroup", (sc, v) => { sc.groups[0]["x-d"] = v; }],
    ["a member ref", (sc, v) => { sc.groups[0].members[0]["x-d"] = v; }],
    ["layout_intent", (sc, v) => { sc.layout_intent["x-d"] = v; }],
    ["a layout_intent.nodes entry", (sc, v) => { sc.layout_intent.nodes[0]["x-d"] = v; }],
    ["a layout entry's ref", (sc, v) => { sc.layout_intent.nodes[0].ref["x-d"] = v; }],
    ["graph", (sc, v) => { sc.graph["x-d"] = v; }],
  ];
  it.each(places)("in %s: 64 nested containers are valid, 65 are TOO_DEEP", async (_, put) => {
    expect(await averdict(() => verifyEnrichedScene(canon((sc) => put(sc, deep(64)))))).toBe("ok");
    expect(await averdict(() => verifyEnrichedScene(canon((sc) => put(sc, deep(65)))))).toBe("INVALID_SCENE TOO_DEEP");
  });
  it("V1a's value domain inside a group: null INVALID_VALUE, -1 and 1.5 INVALID_NUMBER", async () => {
    for (const [v, want] of [[null, "INVALID_VALUE"], [-1, "INVALID_NUMBER"], [1.5, "INVALID_NUMBER"]] as const) {
      expect(await averdict(() => verifyEnrichedScene(canon((sc) => { sc.groups[0]["x-d"] = [v]; })))).toBe(`INVALID_SCENE ${want}`);
    }
  });
  it("step 1a precedes step 2 and step 3: deep x- plus an unknown node field, plus unsorted members -> TOO_DEEP", async () => {
    expect(await averdict(() => verifyEnrichedScene(canon((sc) => { sc.nodes[0]["x-d"] = deep(65); sc.nodes[0]["zz"] = 1; })))).toBe("INVALID_SCENE TOO_DEEP");
    expect(await averdict(() => verifyEnrichedScene(canon((sc) => { sc.groups[1]["x-d"] = deep(65); sc.groups[1].members.reverse(); }, false)))).toBe("INVALID_SCENE TOO_DEEP");
  });
  it("EnrichmentRecord is not walked by step 1a: a deep x- key there is INVALID_ENRICHMENT", async () => {
    const text = new TextDecoder().decode(canon(() => undefined)).replace('"enrichments":[{', `"enrichments":[{"x-d":${arrays(5000)},`);
    expect(text).toContain('"x-d":[[[');
    expect(await averdict(() => verifyEnrichedScene(enc(text)))).toBe("INVALID_SCENE INVALID_ENRICHMENT");
  });
  it("document order: the first x- fault in source order wins", async () => {
    const c = JSON.parse(s15);
    c.nodes[0]["x-a"] = [null];                                        // INVALID_VALUE in "nodes"
    c.groups[0]["x-a"] = deep(65);                                     // TOO_DEEP in "groups", which comes first in the (sorted) document
    expect(await averdict(() => verifyEnrichedScene(enc(JSON.stringify(sortKeys(c)))))).toBe("INVALID_SCENE TOO_DEEP");
  });
});

/** A canonical document built from a vector by replacing one field line, re-emitted by the port's own writer only where stated. */
const withFieldLine = (text: string, block: string, line: string, rows?: string[]): string => {
  const lines = text.split("\n");
  const i = lines.indexOf(block);
  lines[i + 1] = line;
  if (rows) lines.splice(i + 2, rows.length, ...rows);
  return lines.join("\n");
};

describe("F-02: repeated column declarations are written with the first declaration's type (ison-py 1.2.0), so they fail C0/R0", () => {
  const hints = readFileSync(join(V, "igdc1", "hints", "ok--node-hints-full-row.igdc.ison"), "utf8");
  const members = ["cluster i:1 i:1 order", "region i:1 i:1 order", "region s:s1 s:s1 order"];
  it.each([
    ["group_id node_id node_id:int node_type", "MALFORMED_CONSUMPTION C0 canonical_form"],
    ["group_id node_id:int node_id node_type", "MALFORMED_CONSUMPTION C0 canonical_form"],
    ["group_id node_id:int node_id:str node_type", "MALFORMED_CONSUMPTION C0 canonical_form"],
    ["group_id node_id node_id:computed node_type", "MALFORMED_CONSUMPTION C0 canonical_form"],
    ["group_id node_id:int node_id:int node_type", "MALFORMED_CONSUMPTION C1 table.members.node_id"],
    ["group_id node_id node_id node_type", "MALFORMED_CONSUMPTION C1 table.members.node_id"],
  ])("hint document, table.members field line %s -> %s", (line, want) => {
    expect(verdict(() => readHintSet(enc(withFieldLine(hints, "table.members", line, members))))).toBe(want);
  });
  const receipt = readFileSync(join(V, "igar1", "receipts", "ok--verified-admitted.igar.ison"), "utf8");
  it.each([["reason reason:int", "MALFORMED_RECEIPT R0 canonical_form"], ["reason:int reason", "MALFORMED_RECEIPT R0 canonical_form"], ["reason reason", "MALFORMED_RECEIPT R1 table.reasons.reason"]])(
    "receipt, table.reasons field line %s -> %s", (line, want) => {
      expect(verdict(() => inspectReceipt(enc(withFieldLine(receipt, "table.reasons", line))))).toBe(want);
    });
  it("the writer: names sorted, each occurrence with the type of the first declaration of that name", () => {
    expect(dumpsCanonical(loads("t.a\nb a:int a\n1 2 3"))).toBe("t.a\na:int a:int b\n3 3 1");
    expect(dumpsCanonical(loads("t.a\na a:x b\n1 2 3"))).toBe("t.a\na a b\n2 2 3");
  });
});

describe("F-03: no vocabulary is looked up through the prototype chain", () => {
  const receipt = readFileSync(join(V, "igar1", "receipts", "ok--verified-admitted.igar.ison"), "utf8");
  const setCell = (text: string, block: string, col: string, word: string): string => {
    const d = loads(text);
    const b = d.blocks.find((x) => `${x.kind}.${x.name}` === block)!;
    b.rows[0]!.set(col, { t: "str", v: word } as Cell);
    return dumpsCanonical(d);
  };
  const cases: [string, string, string][] = [
    ["meta.admission", "code", "MALFORMED_RECEIPT R1 meta.admission.code"], ["meta.admission", "step", "MALFORMED_RECEIPT R1 meta.admission"],
    ["meta.admission", "receipt_posture", "MALFORMED_RECEIPT R1 meta.admission"], ["meta.failure", "check", "MALFORMED_RECEIPT R1 meta.failure.check"],
    ["meta.verifier", "semantic_verification", "MALFORMED_RECEIPT R1 meta.verifier"], ["meta.verifier", "object_resolution", "MALFORMED_RECEIPT R1 meta.verifier"],
    ["meta.result", "verification", "MALFORMED_RECEIPT R1 meta.result.verification"], ["meta.result", "admission", "MALFORMED_RECEIPT R1 meta.result.admission"],
  ];
  it.each(cases)("receipt %s.%s holding any Object.prototype name -> %s", (block, col, want) => {
    for (const w of [...PROTO_NAMES, "zzz"]) expect(verdict(() => inspectReceipt(enc(setCell(receipt, block, col, w)))), w).toBe(want);
  });
  const hintDoc = (layout: Record<string, string>, node: Record<string, string>, group?: Record<string, string>): string => {
    const d = loads(readFileSync(join(V, "igdc1", "hints", "ok--empty-datamatics.igdc.ison"), "utf8"));
    const blk = (n: string) => d.blocks.find((x) => `${x.kind}.${x.name}` === n)!;
    for (const [k, v] of Object.entries(layout)) blk("meta.layout").rows[0]!.set(k, { t: "str", v });
    const nodes = blk("table.nodes");
    const row = new Map(nodes.fields.map((c) => [c, { t: "null" } as Cell]));
    row.set("node_type", { t: "str", v: "t" }); row.set("node_id", { t: "str", v: "i:1" });
    for (const [k, v] of Object.entries(node)) row.set(k, { t: "str", v });
    nodes.rows.push(row);
    if (group) {
      const g = blk("table.groups");
      const grow = new Map(g.fields.map((c) => [c, { t: "null" } as Cell]));
      grow.set("group_id", { t: "str", v: "g" });
      for (const [k, v] of Object.entries(group)) grow.set(k, { t: "str", v });
      g.rows.push(grow);
    }
    return dumpsCanonical(d);
  };
  it("every IGDC vocabulary column refuses every Object.prototype name at C1", () => {
    const cols = ["role", "ring", "a11y_role", "shape_role", "emphasis", "visibility", "temporal_state"];
    for (const w of PROTO_NAMES) {
      for (const c of cols) expect(verdict(() => readHintSet(enc(hintDoc({}, { [c]: w })))), `${c}=${w}`).toBe(`MALFORMED_CONSUMPTION C1 table.nodes.t:i:1.${c}`);
      for (const c of ["family", "direction", "stability"]) {
        expect(verdict(() => readHintSet(enc(hintDoc(c === "direction" ? { family: "grid", [c]: w } : { [c]: w }, {})))), `${c}=${w}`).toBe(`MALFORMED_CONSUMPTION C1 meta.layout.${c}`);
      }
      expect(verdict(() => readHintSet(enc(hintDoc({}, {}, { intent: w })))), `intent=${w}`).toBe("MALFORMED_CONSUMPTION C1 table.groups.g.intent");
    }
  });
  it("every igs-igdm/1 vocabulary refuses every Object.prototype name in an exchanged scene", async () => {
    const scene = JSON.parse(s15);
    const put = (mut: (s: any) => void): Uint8Array => { const c = structuredClone(scene); mut(c); return enc(JSON.stringify(sortKeys(c))); };
    for (const w of PROTO_NAMES) {
      for (const k of ["role", "emphasis", "visibility", "ring", "a11y_role"]) {
        expect(await averdict(() => verifyEnrichedScene(put((s) => { s.nodes[0][k] = w; }))), `${k}=${w}`).toBe("INVALID_SCENE INVALID_HINT_VALUE");
      }
      expect(await averdict(() => verifyEnrichedScene(put((s) => { s.groups[0].intent = w; }))), `intent=${w}`).toBe("INVALID_SCENE INVALID_HINT_VALUE");
      for (const k of ["family", "stability", "direction"]) {
        expect(await averdict(() => verifyEnrichedScene(put((s) => { s.layout_intent[k] = w; }))), `${k}=${w}`).toBe("INVALID_SCENE INVALID_HINT_VALUE");
      }
    }
  });
});
function sortKeys(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(sortKeys);
  if (v !== null && typeof v === "object") return Object.fromEntries(Object.keys(v).sort().map((k) => [k, sortKeys((v as Record<string, unknown>)[k])]));
  return v;
}

describe("F-04: the scene build is linear in groups x memberships", () => {
  it("16,000 groups of one member each consume in well under the seconds the quadratic build took (28 s)", async () => {
    const src = enc("nodes.n\nid\n1");
    const art = createHash("sha256").update(src).digest("hex");
    const d = loads(readFileSync(join(V, "igdc1", "hints", "ok--empty-datamatics.igdc.ison"), "utf8"));
    const blk = (n: string) => d.blocks.find((x) => `${x.kind}.${x.name}` === n)!;
    blk("meta.igdc").rows[0]!.set("target_artifact_sha256", { t: "str", v: art });
    blk("meta.igdc").rows[0]!.set("target_directed", { t: "str", v: "true" });
    const g = blk("table.groups"), m = blk("table.members");
    for (let i = 0; i < 16000; i++) {
      const gid = `g${String(i).padStart(8, "0")}`;
      const row = new Map(g.fields.map((c) => [c, { t: "null" } as Cell]));
      row.set("group_id", { t: "str", v: gid }); row.set("intent", { t: "str", v: "hull" });
      g.rows.push(row);
      m.rows.push(new Map([["group_id", { t: "str", v: gid } as Cell], ["node_id", { t: "str", v: "i:1" } as Cell], ["node_type", { t: "str", v: "n" } as Cell]]));
    }
    const hints = enc(dumpsCanonical(d));
    const consumer = createIgdmConsumer({ pins: DeliveryPins.of(), policy: new TrustPolicy({ verifiers: [], coreCommits: [], profiles: [] }), presentation: "allow-unverified" });
    const t0 = performance.now();
    const c = await consumer.consume(src, "ison-v1", { hints });
    const ms = performance.now() - t0;
    expect(c.status).toBe("enriched");
    expect(ms).toBeLessThan(6000);
  }, 60_000);
});

describe("F-05: the label and the trust checks read module-private state, not redefinable prototype members", () => {
  const target = f("igdc1/targets/2b0bd5b0e74e8e92.ison"), hints = f("igdc1/hints/ok--node-hints-full-row.igdc.ison");
  const admission = { receipt: f("igar1/receipts/ok--with-igdc.igar.ison"), binding: f("igar1/inputs/ok--with-igdc.igx.ison"), payload: f("igar1/inputs/ok--with-igdc.igdm.ison") };
  const policy = TrustPolicy.fromIson(f("igar1/policies/accept.policy.ison"));
  const tryRedefine = (proto: object, name: string, get: () => unknown): void => {
    const before = Object.getOwnPropertyDescriptor(proto, name);
    try { Object.defineProperty(proto, name, { get, configurable: true }); } catch { return; }      // a frozen prototype refuses: fine
    throw Object.assign(new Error(`${name} was redefinable`), { restore: () => Object.defineProperty(proto, name, before!) });
  };
  it("prototypes and classes are frozen; verificationLabel of an unauthorized receipt stays unverified", async () => {
    const c = await createIgdmConsumer({ pins: DeliveryPins.of(), policy, presentation: "allow-unverified" }).consume(target, "ison-v1", { hints, admission });
    if (c.status !== "enriched") throw new Error(c.status);
    for (const [proto, name] of [[EnrichmentReceipt.prototype, "admission"], [EnrichmentReceipt.prototype, "presented_as"], [DeliveryPins.prototype, "has"], [TrustPolicy.prototype, "acceptsVerifier"]] as const) {
      try { tryRedefine(proto, name, () => () => true); }
      catch (e) { (e as { restore?: () => void }).restore?.(); throw e; }
    }
    expect(Object.isFrozen(EnrichmentReceipt)).toBe(true);
    expect(verificationLabel(c.receipt)).toBe("unverified");
  });
  it("a subclass or prototype-made object is never accepted as pins or policy", async () => {
    expect(() => Object.create(DeliveryPins.prototype)).not.toThrow();
    const fake = Object.create(DeliveryPins.prototype);
    const e = await authorizeHints(admission.receipt, { ...admission, pins: fake, target, igdc: hints, policy }).catch((x: unknown) => x);
    expect(e).toBeInstanceOf(TypeError);
  });
});

describe("F-06: host configuration and policy pairs are read once and the validated copy is what is used", () => {
  it("a presentation getter that changes after validation cannot switch the consumer to allow-unverified", async () => {
    let reads = 0;
    const config = { pins: DeliveryPins.of(), policy: new TrustPolicy({ verifiers: [], coreCommits: [], profiles: [] }), get presentation() { reads++; return reads === 1 ? "authorized-only" : "allow-unverified"; } };
    const consumer = createIgdmConsumer(config as never);
    const c = await consumer.consume(f("igdc1/targets/2b0bd5b0e74e8e92.ison"), "ison-v1", { hints: f("igdc1/hints/ok--node-hints-full-row.igdc.ison") });
    expect(c.status === "refused" && c.error.code).toBe("HINTS_NOT_AUTHORIZED");
    expect(reads).toBe(1);
  });
  it("a policy pair is read once per cell", () => {
    let reads = 0;
    const pair: string[] = [];
    Object.defineProperty(pair, 0, { get() { reads++; return "isongraph-ext"; }, enumerable: true });
    Object.defineProperty(pair, 1, { get() { reads++; return "vectors"; }, enumerable: true });
    pair.length = 2;
    new TrustPolicy({ verifiers: [pair as unknown as [string, string]], coreCommits: [], profiles: [] });
    expect(reads).toBe(2);
  });
});

describe("F-10: DeliveryPins and Receipt are minted only by their factories", () => {
  it("new DeliveryPins(...) is refused at run time", () => {
    expect(() => new (DeliveryPins as unknown as new (x: unknown) => unknown)(["a".repeat(64)])).toThrow(TypeError);
  });
});

describe("F-03 / F-11: source guards (TypeScript AST of src/)", () => {
  const SRC = fileURLToPath(new URL("../src/", import.meta.url));
  const files = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(join(d, e.name)) : e.name.endsWith(".ts") ? [join(d, e.name)] : []));
  const visit = (f: string, fn: (n: ts.Node, sf: ts.SourceFile) => void): void => {
    const sf = ts.createSourceFile(f, readFileSync(f, "utf8"), ts.ScriptTarget.ES2022, true);
    const walk = (n: ts.Node): void => { fn(n, sf); ts.forEachChild(n, walk); };
    walk(sf);
  };
  const where = (n: ts.Node, sf: ts.SourceFile): string => `${sf.fileName}:${sf.getLineAndCharacterOfPosition(n.getStart()).line + 1}`;
  it("src never uses the `in` operator or for-in (both reach Object.prototype)", () => {
    const hits: string[] = [];
    for (const f of files(SRC)) visit(f, (n, sf) => {
      if ((ts.isBinaryExpression(n) && n.operatorToken.kind === ts.SyntaxKind.InKeyword) || ts.isForInStatement(n)) hits.push(where(n, sf));
    });
    expect(hits).toEqual([]);
  });
  it("src names no Node-only global (Buffer, process, require, __dirname, __filename, global, setImmediate)", () => {
    const NODE = new Set(["Buffer", "process", "require", "__dirname", "__filename", "global", "setImmediate", "module"]);
    const hits: string[] = [];
    for (const f of files(SRC)) visit(f, (n, sf) => {
      if (ts.isIdentifier(n) && NODE.has(n.text) && !(ts.isPropertyAccessExpression(n.parent) && n.parent.name === n) && !ts.isPropertyAssignment(n.parent)) hits.push(`${where(n, sf)} ${n.text}`);
    });
    expect(hits).toEqual([]);
  });
  it("src type-checks with lib ES2022 + DOM and without @types/node (tsconfig.browser.json)", () => {
    const r = spawnSync(process.execPath, [join(PKG, "node_modules", "typescript", "bin", "tsc"), "-p", join(PKG, "tsconfig.browser.json")], { encoding: "utf8" });
    expect(`${r.stdout}${r.stderr}`).toBe("");
    expect(r.status).toBe(0);
  }, 120_000);
});

void compileScene;
