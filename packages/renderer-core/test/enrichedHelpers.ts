// Shared inputs of the step-2 tests (design 41 section 7): the DRAFT corpus fixtures/oracles-igr-igdm/ (read only) and enriched pairs built inline.
import { join } from "node:path";
import { canonicalBytes, compareNodeRef, nodeRefFromWire } from "isongraph-visualize-scene-core/primitives";
import { computeEnrichedFixedLayout } from "isongraph-visualize-layout-igdm";
import { IgrError } from "../src/errors.js";
import { dec, FIXTURES, read } from "./helpers.js";

export const CORPUS = join(FIXTURES, "oracles-igr-igdm/");
/** A corpus file by its EXPECT.tsv path (relative to the corpus directory). */
export const cread = (rel: string): Uint8Array => read(join(CORPUS, rel));
export const R = (n: number): { scene: Uint8Array; layout: Uint8Array } => ({ scene: cread(`scenes/R${n}.scene.json`), layout: cread(`layouts/LR${n}.layout.json`) });
export const E1 = (): { scene: Uint8Array; layout: Uint8Array } => ({ scene: cread("../oracles-igl-igdm/scenes/E1.scene.json"), layout: cread("../oracles-igl-igdm/layouts/EF01.layout.json") });
export const O1 = (): { scene: Uint8Array; layout: Uint8Array } => ({ scene: cread("../oracles/o1-basic.scene.json"), layout: cread("../oracles-igl/layouts/F01.layout.json") });
export const SIZE = { width: 900, height: 600 };

/** Error class, code and reason of a thrown value (never path or detail), in the corpus notation; "ok" when nothing is thrown. */
export function outcomeOf(e: unknown): string {
  if (e instanceof IgrError) return `${e.code}/${e.reason ?? ""}`;
  const x = e as { name?: string; code?: string; reason?: string };
  if (x && (x.name === "IgsError" || x.name === "LayoutError")) return `${x.name === "IgsError" ? "IGS" : "LAYOUT"}:${x.code}/${x.reason ?? ""}`;
  return `other:${x?.name ?? String(e)}`;
}
export async function settle(f: () => Promise<unknown> | unknown): Promise<string> {
  try { await f(); } catch (e) { return outcomeOf(e); }
  return "ok";
}

/** The parsed scene object of a corpus scene, for building variants inline. */
export const sceneObject = (bytes: Uint8Array): Record<string, unknown> => JSON.parse(dec(bytes)) as Record<string, unknown>;

/**
 * An enriched (or core) pair built inline: the scene object is written with the shared canonical writer (IGS-CJ/1; nodes sorted by ref), and the
 * layout is a FIXED layout bound to the exact scene bytes through layout-igdm (node k at (10 k, 0) unless given).
 */
export async function inlinePair(scene: Record<string, unknown>, positions?: [number, number][]): Promise<{ scene: Uint8Array; layout: Uint8Array }> {
  const nodes = [...(scene["nodes"] as { ref: { id: string; type: string } }[])].sort((a, b) => compareNodeRef(nodeRefFromWire(a.ref), nodeRefFromWire(b.ref)));
  const bytes = canonicalBytes({ ...scene, nodes } as never);
  const lay = await computeEnrichedFixedLayout(bytes, nodes.map((n, k) => ({ ref: { id: n.ref.id, type: n.ref.type }, x: positions?.[k]?.[0] ?? 10 * k, y: positions?.[k]?.[1] ?? 0 })));
  return { scene: bytes, layout: lay.layoutBytes };
}

/** Every own key (string and symbol) of every object reachable from `v` through data properties (getters are not invoked). */
export function ownKeysDeep(v: unknown, out: PropertyKey[] = [], seen = new Set<object>()): PropertyKey[] {
  if (typeof v !== "object" || v === null || seen.has(v)) return out;
  seen.add(v);
  for (const k of Reflect.ownKeys(v)) {
    out.push(k);
    const d = Object.getOwnPropertyDescriptor(v, k)!;
    if (!d.get) ownKeysDeep(d.value, out, seen);
  }
  return out;
}

/** True when `v` and every object reachable from it through data properties is frozen. */
export function deepFrozen(v: unknown, seen = new Set<object>()): boolean {
  if (typeof v !== "object" || v === null || seen.has(v)) return true;
  seen.add(v);
  if (!ArrayBuffer.isView(v) && !Object.isFrozen(v)) return false;
  for (const k of Reflect.ownKeys(v)) { const d = Object.getOwnPropertyDescriptor(v, k)!; if (!d.get && !deepFrozen(d.value, seen)) return false; }
  return true;
}
