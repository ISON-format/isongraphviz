// Design 44 (OD-8 step 4) section 14: T-05 is the differential containment law C-1 over every fixtures/oracles-lod row whose function reads a
// scene (inputs only; no expected file is claimed); T-10 is C-3 (every root function refuses an enriched scene).
import { existsSync, readFileSync as readFile } from "node:fs";
import { join as joinPath } from "node:path";
import { canonicalBytesSigned, type CJValue } from "isongraph-visualize-scene-core/primitives";
import * as lod from "../src/index.js";
import * as enr from "../src/enriched.js";
import { AUTHORED, FIX, readC, sceneOf, layoutOf } from "./igdm-helpers.js";
import { describe, expect, it } from "vitest";

const LOD = joinPath(FIX, "oracles-lod");
type Outcome = { ok: string } | { err: string };
const outcome = async (f: () => Promise<unknown>): Promise<Outcome> => {
  try {
    const v = await f();
    return { ok: v instanceof Uint8Array ? Buffer.from(v).toString("hex") : v === undefined ? "void" : Buffer.from(canonicalBytesSigned(v as CJValue)).toString("hex") };
  } catch (e) {
    const x = e as { name?: string; code?: string; reason?: string };
    const cls = e instanceof lod.LODError ? "LODError" : e instanceof lod.IgsError ? "IgsError" : e instanceof lod.LayoutError ? "LayoutError" : `other:${x.name}`;
    return { err: `${cls}:${x.code}/${x.reason ?? ""}` };
  }
};

describe("T-05 differential containment C-1 over fixtures/oracles-lod (inputs only)", () => {
  it("every scene-reading row: the counterpart equals the root function, except X02; the 15 rows with unstored generated inputs are skipped", async () => {
    const lines = readFile(joinPath(LOD, "EXPECT.tsv"), "utf8").split(/\r?\n/).filter((l) => l !== "");
    const head = lines.shift()!.split("\t");
    const cnt = { deriveView: 0, suggestGroups: 0, resolveAggregateEdge: 0, checkViewConservation: 0, skipped: 0, x02: 0 };
    const rd = (p: string | undefined): Uint8Array | undefined => (p === undefined || p === "-" || p === "" ? undefined : new Uint8Array(readFile(joinPath(LOD, p))));
    for (const l of lines) {
      const r = Object.fromEntries(head.map((h, i) => [h, l.split("\t")[i]])) as Record<string, string>;
      const missing = ["scene", "layout", "state", "input"].some((k) => r[k] !== undefined && r[k] !== "-" && r[k] !== "" && !existsSync(joinPath(LOD, r[k]!)));
      const callPath = r["input"] !== undefined && r["input"] !== "-" && r["input"] !== "" && existsSync(joinPath(LOD, r["input"])) ? r["input"] : undefined;
      const c = callPath === undefined ? undefined : JSON.parse(Buffer.from(rd(callPath)!).toString("utf8"));
      const api: string = c?.api ?? (r["scene"] !== "-" && r["layout"] !== "-" && r["state"] !== "-" ? "deriveView" : "other");
      if (!["deriveView", "suggestGroups", "resolveAggregateEdge"].includes(api)) continue;
      if (missing) { cnt.skipped++; continue; }
      const scene = rd(r["scene"])!, layout = rd(r["layout"]), state = rd(r["state"]);
      const options = c?.options;
      if (api === "deriveView") {
        const a = await outcome(async () => (await lod.deriveView(scene, layout!, state!, options)).viewBytes);
        const b = await outcome(async () => (await enr.deriveEnrichedView(scene, layout!, state!, options)).viewBytes);
        if (r["id"] === "X02") {
          cnt.x02++;
          expect(a).toEqual({ err: "IgsError:UNSUPPORTED_EXTENSION/" });
          expect(b).toEqual({ err: "IgsError:INVALID_SCENE/INVALID_ENRICHMENT" });
          continue;
        }
        expect(b, r["id"]).toEqual(a);
        cnt.deriveView++;
      } else if (api === "suggestGroups") {
        expect(await outcome(() => enr.suggestEnrichedGroups(scene, c.args.rules, options)), r["id"]).toEqual(await outcome(() => lod.suggestGroups(scene, c.args.rules, options)));
        cnt.suggestGroups++;
      } else {
        const view = c.args.view !== undefined ? c.args.view : (await lod.deriveView(scene, layout!, state!)).view;
        const edge = view.aggregate_edges?.find?.((x: { src: unknown; tgt: unknown }) => JSON.stringify(x.src) === JSON.stringify(c.args.src) && JSON.stringify(x.tgt) === JSON.stringify(c.args.tgt)) ?? { src: c.args.src, tgt: c.args.tgt };
        expect(await outcome(() => enr.resolveEnrichedAggregateEdge(scene, view, edge, options)), r["id"]).toEqual(await outcome(() => lod.resolveAggregateEdge(scene, view, edge, options)));
        cnt.resolveAggregateEdge++;
        expect(await outcome(() => enr.checkEnrichedViewConservation(scene, view, options)), `${r["id"]} conserve`).toEqual(await outcome(() => lod.checkViewConservation(scene, view, options)));
        cnt.checkViewConservation++;
      }
    }
    expect(cnt).toEqual({ deriveView: 120, suggestGroups: 44, resolveAggregateEdge: 11, checkViewConservation: 11, skipped: 15, x02: 1 });
  }, 120_000);
});

describe("T-10 the root refuses enriched scenes (C-3)", () => {
  it("deriveView, suggestGroups, resolveAggregateEdge and checkViewConservation answer IgsError UNSUPPORTED_EXTENSION for every authored scene", async () => {
    const view = JSON.parse(Buffer.from(readC("expected/LW03.view.json")).toString("utf8"));
    const edge = view.aggregate_edges[0];
    const st = readC("states/SW.state.json");
    for (const name of AUTHORED) {
      const s = sceneOf(name), l = layoutOf(name);
      for (const [fn, f] of [
        ["deriveView", () => lod.deriveView(s, l, st)], ["suggestGroups", () => lod.suggestGroups(s, [{ rule: "pendant-fold/1", min_leaves: 2 }])],
        ["resolveAggregateEdge", () => lod.resolveAggregateEdge(s, view, edge)], ["checkViewConservation", () => lod.checkViewConservation(s, view)],
      ] as const) expect(await outcome(f as () => Promise<unknown>), `${name} ${fn}`).toEqual({ err: "IgsError:UNSUPPORTED_EXTENSION/" });
    }
  });
});
