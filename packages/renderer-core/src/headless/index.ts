// src/headless/index.ts - createHeadlessRenderer: the DOM-free reference Renderer. It draws nothing, delegates every transition to
// `reduce` and `hitTest`, reports honestly, and is the passing subject of kit self-test K01 and the base of the mutants (design 13.5).
// Its body lives in the package-internal ./core.ts (design 43 section 3.4, OD-33 (a)); the default state of a load without `initial` is
// initialState. This entry reaches no enrichment code.
import { initialState } from "../state.js";
import type { Renderer } from "../types.js";
import { createHeadlessRendererWith, type HeadlessOptions } from "./core.js";

export type { HeadlessOptions } from "./core.js";

export function createHeadlessRenderer(options: HeadlessOptions = {}): Renderer {
  return createHeadlessRendererWith(options, initialState);
}
