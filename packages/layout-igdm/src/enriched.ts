// packages/layout-igdm/src/enriched.ts — the five enriched layout functions of design 40 section 5 (step 1 of the OD-8 adoption tranche).
// Each is its layout-core counterpart with exactly one change: where the counterpart runs scene-core's verifyScene(sceneBytes), this runs
// igdm-core's verifyEnrichedScene(sceneBytes) (section 5.3). layout-core is frozen and not edited (OD-19 C''): production goes through its public
// computeLayout / computeFixedLayout on the verified projection (coreSceneBytes), and an enriched result is rebound to the enriched scene hash by
// replacing the trailing hash and re-verifying with the public verifyLayout (section 4.2). layout_intent, groups and hints are carried, never
// read (section 5.7, OD-22). No new error code or reason (section 5.1).
import { verifyEnrichedScene } from "isongraph-visualize-igdm-core/scene";
import type { EnrichedScene } from "isongraph-visualize-igdm-core/scene";
import { computeFixedLayout, computeLayout, LayoutError, verifyLayout } from "isongraph-visualize-layout-core";
import type { FixedPosition, ForceConfig, ForceOptions, Layout, LayoutResult, Policy } from "isongraph-visualize-layout-core";
import type { Scene } from "isongraph-visualize-scene-core";
import { nodeKey, nodeRefFromWire, snapshotBytes } from "isongraph-visualize-scene-core/primitives";
import { resolveBudget, snapshotPositions, validatePolicy } from "./copied-from-layout-core.js";

/** A layout bound to a verified scene. `scene` is the object verifyEnrichedScene returns; for an enriched scene it carries `layout_intent`. */
export interface BoundEnrichedLayout { scene: Scene | EnrichedScene; sceneSha256: string; layout: Layout; layoutSha256: string }

type Verified = Awaited<ReturnType<typeof verifyEnrichedScene>>;

/** Only an igs-igdm/1 scene can pass verification with an own `extensions` property (section 5.3). */
const isEnriched = (v: Verified): boolean => Object.hasOwn(v.scene, "extensions");
const budgetOf = (o: ForceOptions | undefined) => resolveBudget(o === undefined || o === null ? undefined : o.budget);
const HEX64 = /^[0-9a-f]{64}$/;
const ASCII = (s: string): number[] => Array.from(s, (c) => c.charCodeAt(0));

/**
 * Rebinds a projection-bound producer result `r` to the scene hash `h` without re-serializing (design 40 section 4.2): `scene_sha256` sorts last
 * among IGL/1's top-level keys and IGL/1 producers emit no `x-` key, so the bytes end with `"scene_sha256":"<r.sceneSha256>"}`; those 64 hex
 * characters are replaced by `h` and the new bytes are verified with the public verifyLayout. A failed tail assertion is an internal error.
 */
export async function rebind(r: LayoutResult, h: string): Promise<LayoutResult> {
  if (!HEX64.test(h) || !HEX64.test(r.sceneSha256)) throw new Error("layout-igdm internal error: rebind needs two 64-hex scene hashes");
  const tail = ASCII(`"scene_sha256":"${r.sceneSha256}"}`);
  const bytes = r.layoutBytes;
  const start = bytes.length - tail.length;
  if (start < 0 || tail.some((b, i) => bytes[start + i] !== b)) throw new Error("layout-igdm internal error: the layout bytes do not end with their scene hash");
  const out = new Uint8Array(bytes);
  out.set(ASCII(h), bytes.length - 2 - 64);
  const { layout, layoutSha256 } = await verifyLayout(out);
  return { layout, layoutBytes: out, layoutSha256, sceneSha256: h };
}

const bound = (v: Verified, r: LayoutResult): Promise<LayoutResult> | LayoutResult => (isEnriched(v) ? rebind(r, v.sceneSha256) : r);

/** layout-core's bind.ts steps after the scene, on an already verified scene: verifyLayout, SCENE_MISMATCH, MISSING_NODE, UNKNOWN_NODE. */
async function bindVerified(v: Verified, l: Uint8Array): Promise<BoundEnrichedLayout> {
  const { layout, layoutSha256 } = await verifyLayout(l);
  if (layout.scene_sha256 !== v.sceneSha256) throw new LayoutError("SCENE_MISMATCH");
  const sceneKeys = new Map(v.scene.nodes.map((n) => [nodeKey(nodeRefFromWire(n.ref)), n] as const));
  const layoutKeys = new Set(layout.nodes.map((n) => nodeKey(nodeRefFromWire(n.ref))));
  for (const [k, n] of sceneKeys) if (!layoutKeys.has(k)) throw new LayoutError("INCOMPLETE_LAYOUT", "MISSING_NODE", undefined, `${n.ref.type} ${n.ref.id}`);
  for (const k of layoutKeys) if (!sceneKeys.has(k)) throw new LayoutError("INCOMPLETE_LAYOUT", "UNKNOWN_NODE", undefined, k);
  return { scene: v.scene, sceneSha256: v.sceneSha256, layout, layoutSha256 };
}

/**
 * Visualize-level binding of IGL/1 layout bytes to `igs-igdm/1` scenes; not IGL/1 §6.2 binding; DRAFT until `igs-igdm/1` freezes (design 40, OD-16 (b), OD-17)
 *
 * layout-core's bindLayout with verifyEnrichedScene in place of verifyScene: the layout must carry the SHA-256 of the exact (enriched) scene bytes,
 * never the projection's (section 5.4), and cover exactly the scene's nodes. Errors, first failure wins: TypeError (either snapshot),
 * verifyEnrichedScene's IgsError, verifyLayout (IGL/1 section 6.1 order), SCENE_MISMATCH, MISSING_NODE, UNKNOWN_NODE.
 */
export async function bindEnrichedLayout(sceneBytes: Uint8Array, layoutBytes: Uint8Array): Promise<BoundEnrichedLayout> {
  const s = snapshotBytes(sceneBytes); // both snapshots are the first statements, synchronous
  const l = snapshotBytes(layoutBytes);
  const v = await verifyEnrichedScene(s); // IgsError propagates unchanged
  return bindVerified(v, l);
}

/** layout-core's computeLayout with verifyEnrichedScene: policy, then budget, then the FIXED refusal (INPUT_REQUIRED), then the scene. */
export async function computeEnrichedLayout(sceneBytes: Uint8Array, policy: Policy, options?: ForceOptions): Promise<LayoutResult> {
  const input = snapshotBytes(sceneBytes);
  const p = validatePolicy(policy);
  const budget = budgetOf(options);
  if (p.family === "FIXED") throw new LayoutError("INVALID_POLICY", "INPUT_REQUIRED", "policy.family", "FIXED needs explicit positions: use computeEnrichedFixedLayout");
  const v = await verifyEnrichedScene(input);
  return bound(v, await computeLayout(v.coreSceneBytes, p, { budget }));
}

/** layout-core's computeForceLayout with verifyEnrichedScene: config (policy steps 8-10), then budget, then the scene, then FORCE production. */
export async function computeEnrichedForceLayout(sceneBytes: Uint8Array, config: ForceConfig, options?: ForceOptions): Promise<LayoutResult> {
  const input = snapshotBytes(sceneBytes); // synchronous, before the first await
  const p = validatePolicy({ family: "FORCE", algorithm: "igl-force/1", config });
  const budget = budgetOf(options);
  const v = await verifyEnrichedScene(input);
  return bound(v, await computeLayout(v.coreSceneBytes, p, { budget }));
}

/** layout-core's computeFixedLayout with verifyEnrichedScene: the positions are snapshotted before the scene is verified. */
export async function computeEnrichedFixedLayout(sceneBytes: Uint8Array, positions: readonly FixedPosition[]): Promise<LayoutResult> {
  const input = snapshotBytes(sceneBytes); // synchronous, before the first await
  const owned = snapshotPositions(positions);
  const v = await verifyEnrichedScene(input);
  return bound(v, await computeFixedLayout(v.coreSceneBytes, owned));
}

/**
 * layout-core's verifyReproducible with verifyEnrichedScene: budget, then binding (bindEnrichedLayout's order); a non-FORCE layout is
 * "not-recomputable"; otherwise it recomputes with the artifact's own policy as computeEnrichedForceLayout does after its scene step and
 * compares the bytes (INVALID_LAYOUT/NOT_REPRODUCED).
 */
export async function verifyEnrichedReproducible(sceneBytes: Uint8Array, layoutBytes: Uint8Array, options?: ForceOptions): Promise<"reproduced" | "not-recomputable"> {
  const s = snapshotBytes(sceneBytes);
  const l = snapshotBytes(layoutBytes);
  const budget = budgetOf(options);
  const v = await verifyEnrichedScene(s);
  const b = await bindVerified(v, l);
  if (b.layout.policy.family !== "FORCE") return "not-recomputable";
  const again = await bound(v, await computeLayout(v.coreSceneBytes, validatePolicy(b.layout.policy), { budget }));
  if (again.layoutBytes.length !== l.length || again.layoutBytes.some((x, i) => x !== l[i])) throw new LayoutError("INVALID_LAYOUT", "NOT_REPRODUCED");
  return "reproduced";
}
