// packages/lod-core — the subpath `isongraph-visualize-lod-core/enriched` (design 44, OD-8 step 4; OD-42 (a)): IGLOD/1 over `igs-igdm/1` scenes.
// DRAFT until igs-igdm/1 freezes (design 40 OD-17); no conformance claim. Additive and opt-in: the root entry point is not changed, and every
// root function still refuses an enriched scene with UNSUPPORTED_EXTENSION. The four counterparts are the root functions with the scene verifier
// or binder injected (section 5: no copied code); the adapter is src/igdm.ts. Error classes are the root's (import them from the root).
import { bindEnrichedLayout } from "isongraph-visualize-layout-igdm";
import { verifyEnrichedScene } from "isongraph-visualize-igdm-core/scene";
import { deriveWith } from "./derive.js";
import type { LodBudget } from "./limits.js";
import { checkViewConservationWith, resolveAggregateEdgeWith } from "./mapping.js";
import { suggestWith } from "./rules.js";
import type { AggregateEdge, GroupCatalog, RuleSpec, View, ViewResult, WireEdgeAddress } from "./types.js";

type Opt = { budget?: Partial<LodBudget> };

/** deriveView with bindEnrichedLayout in place of bindLayout: same budget, limits, work formula, order and output (`IGLOD-VIEW/1`). */
export async function deriveEnrichedView(sceneBytes: Uint8Array, layoutBytes: Uint8Array, stateBytes: Uint8Array, options?: Opt): Promise<ViewResult> {
  return (await deriveWith(bindEnrichedLayout, sceneBytes, layoutBytes, stateBytes, options)).result;
}

/** suggestGroups with verifyEnrichedScene in place of verifyScene; `igdm/` rule ids stay UNSUPPORTED_RULE (section 9.4). */
export async function suggestEnrichedGroups(sceneBytes: Uint8Array, rules: readonly RuleSpec[], options?: Opt): Promise<GroupCatalog> {
  return (await suggestWith(verifyEnrichedScene, sceneBytes, rules, options)).catalog;
}

/** resolveAggregateEdge with verifyEnrichedScene in place of verifyScene. */
export async function resolveEnrichedAggregateEdge(sceneBytes: Uint8Array, view: View, edge: AggregateEdge, options?: Opt): Promise<WireEdgeAddress[]> {
  return resolveAggregateEdgeWith(verifyEnrichedScene, sceneBytes, view, edge, options);
}

/** checkViewConservation with verifyEnrichedScene in place of verifyScene. */
export async function checkEnrichedViewConservation(sceneBytes: Uint8Array, view: View, options?: Opt): Promise<void> {
  return checkViewConservationWith(verifyEnrichedScene, sceneBytes, view, options);
}

export { aggregateGlyphs, deriveDeclaredHidden, deriveLevelFilter, enrichedGroupCatalog, initialEnrichedLODState } from "./igdm.js";
export type { AggregateGlyphs, DeclaredHidden, EnrichedCatalogEntry, EnrichedGroupCatalog, LevelFilter } from "./igdm.js";
