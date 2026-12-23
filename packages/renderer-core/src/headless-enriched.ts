// src/headless-enriched.ts - createEnrichedHeadlessRenderer, subpath "isongraph-visualize-renderer-core/headless-enriched" (design 43 rev 2
// section 3.4, OD-33 (a); DRAFT, Visualize-level). It is createHeadlessRenderer (same manifest, default name, FIFO, phases, errors, methods)
// except at one point of loadScene: without `initial`, the new state is initialEnrichedState(em, size) when em = enrichmentOf(model) is
// defined, else initialState(model, size), with the same size chosen at the same time (when the queued load runs). For a model built by
// buildRenderModel enrichmentOf is undefined, and for a core scene through buildEnrichedRenderModel initialEnrichedState equals initialState,
// so it differs from createHeadlessRenderer only on the model of an enriched scene that declares a hidden element. Light: it reaches
// ./headless/core.ts and ./enrichment.ts, never ./enriched.ts, layout-igdm or igdm-core. Not a kit subject (27 section 13.5).
import { enrichmentOf, initialEnrichedState } from "./enrichment.js";
import { createHeadlessRendererWith, type HeadlessOptions } from "./headless/core.js";
import { initialState } from "./state.js";
import type { RenderModel, Renderer, SemanticState } from "./types.js";

/** The default state of a load without `initial`: the declared-hidden elements of an enriched model start hidden. */
function enrichedDefaultState(m: RenderModel, size: { width: number; height: number }): SemanticState {
  const em = enrichmentOf(m);
  return em !== undefined ? initialEnrichedState(em, size) : initialState(m, size);
}

export function createEnrichedHeadlessRenderer(options: HeadlessOptions = {}): Renderer {
  return createHeadlessRendererWith(options, enrichedDefaultState);
}
