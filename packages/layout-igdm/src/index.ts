// packages/layout-igdm — Visualize-level binding of IGL/1 layout bytes to igs-igdm/1 scenes; not IGL/1 section 6.2 binding; DRAFT until
// igs-igdm/1 freezes (design 40, OD-16 (b), OD-17). Step 1 of the OD-8 adoption tranche: additive, opt-in entry points (OD-18); layout-core,
// the frozen IGL/1 reference package, is not edited (OD-19 C'').
export { bindEnrichedLayout, computeEnrichedFixedLayout, computeEnrichedForceLayout, computeEnrichedLayout, verifyEnrichedReproducible } from "./enriched.js";
export type { BoundEnrichedLayout } from "./enriched.js";
export { HashUnavailableError, IgsError, LayoutError } from "isongraph-visualize-layout-core";
