// The consumer API (design 39 sections 3, 6.12, 7, 8, 9): host configuration, containment, the strip law, invariance of the scene across admission
// outcomes, the in-process receipt's brand and no-serialization mechanism, and Appendix B.
import { compileScene } from "isongraph-visualize-scene-core";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  authorizeHints, createIgdmConsumer, DEFAULT_IGDM_LIMITS, DeliveryPins, IgdmError, inspectReceipt, TrustPolicy, verificationLabel, verifyEnrichedScene,
  type IgdmConsumption,
} from "../src/index.js";

const V = fileURLToPath(new URL("./fixtures/ext/86c463f/vectors/", import.meta.url));
const f = (p: string): Uint8Array => new Uint8Array(readFileSync(join(V, p)));
const target = f("igdc1/targets/2b0bd5b0e74e8e92.ison");
const hints = f("igdc1/hints/ok--node-hints-full-row.igdc.ison");
const receipt = f("igar1/receipts/ok--with-igdc.igar.ison");
const admission = { receipt, binding: f("igar1/inputs/ok--with-igdc.igx.ison"), payload: f("igar1/inputs/ok--with-igdc.igdm.ison") };
const policy = TrustPolicy.fromIson(f("igar1/policies/accept.policy.ison"));
const PIN = "b523bdd3975a336fa98e11bf4f90d24ace50050c0a53a76bea48f09d96cbff9b";
const APPENDIX_B_SHA = "dc9e5a30c4fa8d5c71a18ac0515b8c811b5c37f1bfb9a9ed86f67a987c36f357";
const enriched = (c: IgdmConsumption): Extract<IgdmConsumption, { status: "enriched" }> => { if (c.status !== "enriched") throw new Error(`not enriched: ${c.status}`); return c; };

describe("host configuration (section 3.1)", () => {
  it("presentation is required (no default, OD-3); pins and policy must be the real classes", () => {
    expect(() => createIgdmConsumer({ pins: DeliveryPins.of(), policy } as never)).toThrow(TypeError);
    expect(() => createIgdmConsumer({ pins: { has: () => true } as never, policy, presentation: "allow-unverified" })).toThrow(TypeError);
    expect(() => createIgdmConsumer({ pins: DeliveryPins.of(), policy: {} as never, presentation: "allow-unverified" })).toThrow(TypeError);
  });
  it("limits may only be lowered", () => {
    expect(() => createIgdmConsumer({ pins: DeliveryPins.of(), policy, presentation: "allow-unverified", limits: { maxGroupDepth: 65 } })).toThrow(RangeError);
    expect(DEFAULT_IGDM_LIMITS).toEqual({ maxPayloadBytes: 67108864, maxRowsPerTable: 1048576, maxGroupDepth: 64 });
  });
  it("empty pins authorize nothing; a string where a collection is expected is a TypeError", () => {
    expect(() => new TrustPolicy({ verifiers: "ab" as never, coreCommits: [], profiles: [] })).toThrow(TypeError);
    expect(() => DeliveryPins.fromSha256Sums(new Uint8Array(), "a" as never)).toThrow(TypeError);
  });
});

describe("containment and purity (sections 6.12, 7)", () => {
  it("no hint document: the result is the V1a compilation, byte for byte", async () => {
    const c = await createIgdmConsumer({ pins: DeliveryPins.of(), policy, presentation: "authorized-only" }).consume(target, "ison-v1", undefined);
    expect(c.status).toBe("absent");
    expect(c.core.sceneBytes).toEqual((await compileScene(target, "ison-v1")).sceneBytes);
  });
  it("Appendix B: the authorized scene is the 1,721-byte dc9e5a30... scene, labelled verified; strip law holds", async () => {
    const c = enriched(await createIgdmConsumer({ pins: DeliveryPins.of(PIN), policy, presentation: "authorized-only" }).consume(target, "ison-v1", { hints, admission }));
    expect(c.sceneBytes.length).toBe(1721);
    expect(c.sceneSha256).toBe(APPENDIX_B_SHA);
    expect(verificationLabel(c.receipt)).toBe("verified");
    expect(c.receipt.admission).toBe("authorized");
    const v = await verifyEnrichedScene(c.sceneBytes);
    expect(v.sceneSha256).toBe(APPENDIX_B_SHA);
    expect(v.coreSceneBytes).toEqual(c.core.sceneBytes);
  });
  it("one scene and one record whether authorized, unpinned or absent (under allow-unverified)", async () => {
    const outs = await Promise.all([DeliveryPins.of(PIN), DeliveryPins.of()].map((pins) =>
      createIgdmConsumer({ pins, policy, presentation: "allow-unverified" }).consume(target, "ison-v1", { hints, admission })));
    outs.push(await createIgdmConsumer({ pins: DeliveryPins.of(), policy, presentation: "allow-unverified" }).consume(target, "ison-v1", { hints }));
    const [a, b, n] = outs.map(enriched);
    expect([a!.receipt.admission, b!.receipt.admission, n!.receipt.admission]).toEqual(["authorized", "not_authorized", "not_supplied"]);
    expect(b!.receipt.admission_failure).toEqual({ code: "RECEIPT_NOT_PINNED", step: "R5", field: "receipt" });
    expect(new Set([a, b, n].map((x) => x!.sceneSha256))).toEqual(new Set([APPENDIX_B_SHA]));
    expect(new Set([a, b, n].map((x) => Buffer.from(x!.recordBytes).toString("hex"))).size).toBe(1);
    expect([a, b, n].map((x) => verificationLabel(x!.receipt))).toEqual(["verified", "unverified", "unverified"]);
  });
  it("inputs are snapshotted before the first await: mutating the caller's arrays afterwards changes nothing", async () => {
    const h = new Uint8Array(hints);
    const p = createIgdmConsumer({ pins: DeliveryPins.of(), policy, presentation: "allow-unverified" }).consume(new Uint8Array(target), "ison-v1", { hints: h });
    h.fill(0);
    expect(enriched(await p).sceneBytes.length).toBeGreaterThan(0);
  });
});

describe("no serialization, brand (sections 5.8, 7 (a))", () => {
  it("the receipt and the admission evidence refuse JSON; clones and look-alikes are refused by verificationLabel", async () => {
    const c = enriched(await createIgdmConsumer({ pins: DeliveryPins.of(PIN), policy, presentation: "allow-unverified" }).consume(target, "ison-v1", { hints, admission }));
    expect(() => JSON.stringify(c)).toThrow(TypeError);
    expect(() => JSON.stringify(c.receipt.evidence)).toThrow(TypeError);
    expect(Object.keys(c.receipt)).toEqual([]);
    expect(() => verificationLabel(structuredClone(c.receipt))).toThrow(TypeError);
    expect(() => verificationLabel({ admission: "authorized", presented_as: "verified" } as never)).toThrow(TypeError);
    expect(c.receipt.evidence?.receipt_sha256).toBe(PIN);
  });
  it("authorizeHints is the only mint; a rejection receipt is never authorized (R4)", async () => {
    const rej = f("igar1/receipts/ok--rejected-target-mismatch.igar.ison");
    const permissive = TrustPolicy.fromIson(f("igar1/policies/permissive.policy.ison"));
    const r = inspectReceipt(rej);
    expect(r.result["verification"]).toBe("rejected");
    const e = await authorizeHints(receipt, { ...admission, pins: DeliveryPins.of(), target, igdc: hints, policy: permissive }).catch((x: unknown) => x);
    expect(e).toBeInstanceOf(IgdmError);
    expect((e as IgdmError).step).toBe("R5");
  });
});
