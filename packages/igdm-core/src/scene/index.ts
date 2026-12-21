// packages/igdm-core/src/scene/index.ts — the `./scene` subpath (design 40, OD-20): what a scene consumer needs, without the CPython Unicode
// tables, the ISON reader, IGDC or IGAR. The same objects as the package root's (one module instance); the root still exports all of them.
export { groupsOf, layoutIntentOf, verifyEnrichedScene } from "./verify.js";
export type {
  EdgeInteraction, EnrichedScene, EnrichedSceneEdge, EnrichedSceneNode, EnrichmentRecord, LayoutIntent, LayoutNodeIntent, NodeInteraction, SceneGroup,
} from "./types.js";
// verifyEnrichedScene throws scene-core's IgsError (every verdict) and HashUnavailableError (no Web Crypto), as from the root
export { HashUnavailableError, IgsError } from "isongraph-visualize-scene-core";
