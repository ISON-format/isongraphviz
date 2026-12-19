// OD-15 (B), design 39 rev 7 sections 3.1, 9, 12: Ext's limits (DEFAULT_IGDM_LIMITS, 64 MiB) are the ceiling and the default of the Ext-parity
// functions; createIgdmConsumer applies HOST_DEFAULT_IGDM_LIMITS (8 MiB) to every field the host omits.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  createIgdmConsumer, DEFAULT_IGDM_LIMITS, DeliveryPins, HOST_DEFAULT_IGDM_LIMITS, IgdmError, inspectReceipt, readHintSet, TrustPolicy,
  type IgdmLimits,
} from "../src/index.js";

const V = fileURLToPath(new URL("./fixtures/ext/86c463f/vectors/", import.meta.url));
const f = (p: string): Uint8Array => new Uint8Array(readFileSync(join(V, p)));
const target = f("igdc1/targets/2b0bd5b0e74e8e92.ison");
const MIB8 = 8 * 1024 * 1024;
/** Bytes that pass the byte budget and then fail C0 as not canonical (spaces only): "accepted at step H". */
const blank = (n: number): Uint8Array => new Uint8Array(n).fill(0x20);
const policy = new TrustPolicy({ verifiers: [], coreCommits: [], profiles: [] });
const consumeWith = async (limits: Partial<IgdmLimits> | undefined, hints: Uint8Array, presentation: "allow-unverified" | "authorized-only" = "allow-unverified", admission?: { receipt: Uint8Array; binding: Uint8Array; payload: Uint8Array }) => {
  const c = await createIgdmConsumer({ pins: DeliveryPins.of(), policy, presentation, ...(limits === undefined ? {} : { limits }) }).consume(target, "ison-v1", { hints, ...(admission ? { admission } : {}) });
  return c.status === "refused" ? `${c.error.code} ${c.error.step} ${c.error.field ?? ""}`.trim() : c.status;
};
const sync = (fn: () => unknown): string => { try { fn(); return "ok"; } catch (e) { return e instanceof IgdmError ? `${e.code} ${e.step} ${e.field ?? ""}`.trim() : String(e); } };

describe("OD-15 (B): the 8 MiB host default and the 64 MiB Ext ceiling", () => {
  it("exports both limit sets", () => {
    expect(HOST_DEFAULT_IGDM_LIMITS).toEqual({ maxPayloadBytes: 8388608, maxRowsPerTable: 1048576, maxGroupDepth: 64 });
    expect(DEFAULT_IGDM_LIMITS).toEqual({ maxPayloadBytes: 67108864, maxRowsPerTable: 1048576, maxGroupDepth: 64 });
    expect(Object.isFrozen(HOST_DEFAULT_IGDM_LIMITS)).toBe(true);
  });
  it("no host limits: 8 MiB + 1 byte is refused at step H; exactly 8 MiB passes step H", async () => {
    expect(await consumeWith(undefined, blank(MIB8 + 1))).toBe("DATAMATICS_LIMIT_EXCEEDED C0 max_payload_bytes");
    expect(await consumeWith(undefined, blank(MIB8))).toBe("MALFORMED_CONSUMPTION C0 canonical_form");
  }, 60_000);
  it("a partial host limits object keeps the 8 MiB default for the omitted field", async () => {
    expect(await consumeWith({ maxRowsPerTable: 1000 }, blank(MIB8 + 1))).toBe("DATAMATICS_LIMIT_EXCEEDED C0 max_payload_bytes");
    expect(await consumeWith({ maxGroupDepth: 3 }, blank(MIB8 + 1))).toBe("DATAMATICS_LIMIT_EXCEEDED C0 max_payload_bytes");
  }, 60_000);
  it("a host may raise maxPayloadBytes up to the ceiling, and lower it", async () => {
    expect(await consumeWith({ maxPayloadBytes: 67108864 }, blank(MIB8 + 1))).toBe("MALFORMED_CONSUMPTION C0 canonical_form");
    expect(await consumeWith({ maxPayloadBytes: 1000 }, blank(1001))).toBe("DATAMATICS_LIMIT_EXCEEDED C0 max_payload_bytes");
  }, 60_000);
  it("above the ceiling is a RangeError", () => {
    expect(() => createIgdmConsumer({ pins: DeliveryPins.of(), policy, presentation: "allow-unverified", limits: { maxPayloadBytes: 67108865 } })).toThrow(RangeError);
    expect(() => createIgdmConsumer({ pins: DeliveryPins.of(), policy, presentation: "allow-unverified", limits: { maxRowsPerTable: 1048577 } })).toThrow(RangeError);
  });
  it("the host default also bounds the receipt at step A (an 8 MiB + 1 byte receipt under authorized-only is RECEIPT_LIMIT_EXCEEDED R0)", async () => {
    const hints = f("igdc1/hints/ok--node-hints-full-row.igdc.ison");
    const admission = { receipt: blank(MIB8 + 1), binding: f("igar1/inputs/ok--with-igdc.igx.ison"), payload: f("igar1/inputs/ok--with-igdc.igdm.ison") };
    expect(await consumeWith(undefined, hints, "authorized-only", admission)).toBe("RECEIPT_LIMIT_EXCEEDED R0 max_payload_bytes");
    expect(await consumeWith({ maxPayloadBytes: 67108864 }, hints, "authorized-only", admission)).toBe("RECEIPT_NOT_PINNED R5 receipt");
  }, 60_000);
  it("the Ext-parity functions keep Ext's 64 MiB default", () => {
    expect(sync(() => readHintSet(blank(MIB8 + 1)))).toBe("MALFORMED_CONSUMPTION C0 canonical_form");
    expect(sync(() => inspectReceipt(blank(MIB8 + 1)))).toBe("MALFORMED_RECEIPT R0 canonical_form");
    expect(sync(() => TrustPolicy.fromIson(blank(MIB8 + 1)))).toBe("MALFORMED_POLICY R4 canonical_form");
    expect(sync(() => DeliveryPins.fromSha256Sums(blank(MIB8 + 1), []))).toBe("MALFORMED_PINS R5 sha256sums");
  }, 60_000);
});
