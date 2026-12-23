// Design 44 (OD-8 step 4): the root behaviour that the ./enriched subpath must not change. T-12 pins today's work values of the three design 29
// section 14 examples (written before the section 5 refactor and green by construction).
import { describe, expect, it } from "vitest";
import { deriveViewDetailed } from "../src/derive.js";
import { bytes, example, stateA, stateB, stateC } from "./helpers.js";

describe("T-12 root behaviour unchanged by the refactor (design 44 section 5)", () => {
  it("deriveViewDetailed: W and the instrumented ticks of the three section 14 examples equal the values measured before the refactor", async () => {
    const e = await example();
    const want: Array<[() => Record<string, unknown>, bigint, number, Record<string, number>]> = [
      [stateA, 3127n, 442, { stateBytes: 18, nodes: 21, edges: 44, members: 12, pins: 0, aggSort: 0, itemSort: 0, relSort: 3, keys: 69, idHash: 3, stateHash: 7, viewHash: 30, serialize: 235, rules: 0 }],
      [stateB, 3492n, 407, { stateBytes: 27, nodes: 21, edges: 23, members: 40, pins: 0, aggSort: 0, itemSort: 2, relSort: 3, keys: 74, idHash: 7, stateHash: 9, viewHash: 23, serialize: 178, rules: 0 }],
      [stateC, 3507n, 452, { stateBytes: 30, nodes: 21, edges: 32, members: 40, pins: 1, aggSort: 0, itemSort: 18, relSort: 3, keys: 74, idHash: 7, stateHash: 10, viewHash: 25, serialize: 191, rules: 0 }],
    ];
    for (const [mk, W, total, ticks] of want) {
      const d = await deriveViewDetailed(e.sceneBytes, e.layoutBytes, bytes(mk()));
      expect(d.W).toBe(W);
      expect(d.ticks).toEqual(ticks);
      expect(Object.values(d.ticks).reduce((a, b) => a + b, 0)).toBe(total);
    }
  });
});

