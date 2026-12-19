// packages/igdm-core — igs-igdm/1: optional consumption of Ext IGDC/1 hint documents (and IGAR/1 admission receipts) into the IGS/1 scene,
// Route B (design 39). scene-core is a dependency and does not change.
export { DEFAULT_IGDM_LIMITS, HOST_DEFAULT_IGDM_LIMITS, type IgdmLimits } from "./limits.js";
export { IgdmError, type IgdmErrorCode, type IgdmStep } from "./errors.js";
export type { IsonCell } from "./ison/document.js";
export { readHintSet, type HintSet } from "./igdc/hints.js";
export { compareTypedEdge, compareTypedNode, parseId, tagId } from "./igdc/address.js";
export { checkSubject, inspectReceipt, Receipt } from "./igar/receipt.js";
export { buildReceiptPins, DeliveryPins, qualifyPolicy, TrustPolicy, type TrustPolicyInit } from "./igar/trust.js";
export { authorizeHints, TrustedAdmission } from "./igar/authorize.js";
export {
  createIgdmConsumer, EnrichmentReceipt, verificationLabel,
  type Admission, type IgdmAdmissionData, type IgdmConsumer, type IgdmConsumption, type IgdmHostConfig, type IgdmInput, type Presentation,
} from "./consumer.js";
export { groupsOf, layoutIntentOf, verifyEnrichedScene } from "./scene/verify.js";
export type {
  EdgeInteraction, EnrichedScene, EnrichedSceneEdge, EnrichedSceneNode, EnrichmentRecord, LayoutIntent, LayoutNodeIntent, NodeInteraction, SceneGroup,
} from "./scene/types.js";
// re-exported so callers can tell an S0 rethrow and an environment failure from an igdm-core error without importing scene-core
export { HashUnavailableError, IgsError } from "isongraph-visualize-scene-core";
export type { EdgeAddress, NodeId, NodeRef, SceneCompilation, WireNodeRef } from "isongraph-visualize-scene-core";
