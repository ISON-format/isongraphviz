// packages/igdm-core/src/scene/types.ts — the igs-igdm/1 extension's schema (design 39 section 6). It changes no V1a field.
import type { Scene, SceneEdge, SceneNode, WireNodeRef } from "isongraph-visualize-scene-core";

export const EXTENSION = "igs-igdm/1";

/** Present keys only; absent means "no intent" (OD-10 A). */
export interface NodeInteraction { selectable?: boolean; focusable?: boolean; expandable?: boolean; drilldown?: boolean }
export interface EdgeInteraction { selectable?: boolean; focusable?: boolean }

export interface EnrichedSceneNode extends SceneNode {
  display_label?: string; role?: string; ring?: string; a11y_role?: string; emphasis?: string; badge?: string;
  visibility?: string; lod_min?: number; interaction?: NodeInteraction; a11y_text?: string;
}
export interface EnrichedSceneEdge extends SceneEdge {
  display_label?: string; role?: string; emphasis?: string; visibility?: string; lod_min?: number; interaction?: EdgeInteraction; a11y_text?: string;
}
export interface SceneGroup {
  id: string; intent: "hull" | "hierarchy" | "collapse" | "aggregate"; members: WireNodeRef[];
  parent?: string; display_label?: string; role?: string; collapsed?: boolean; visibility?: string; lod_min?: number; a11y_text?: string;
}
export interface LayoutNodeIntent { ref: WireNodeRef; rank?: string; anchor?: boolean }
export interface LayoutIntent { family?: string; direction?: string; stability?: string; nodes?: LayoutNodeIntent[] }
/** Closed, no x- keys (section 6.6). `payload_sha256` is the SHA-256 of the exact hint-document bytes. */
export interface EnrichmentRecord { kind: "IGDC/1"; payload_sha256: string; igdm_payload_sha256: string }

export interface EnrichedScene extends Omit<Scene, "nodes" | "edges"> {
  nodes: EnrichedSceneNode[];
  edges: EnrichedSceneEdge[];
  extensions: ["igs-igdm/1"];
  enrichments: [EnrichmentRecord];
  groups?: SceneGroup[];
  layout_intent?: LayoutIntent;
}

/** The ten reserved per-object names of IGS/1 section 3.4 and the three reserved top-level containers. */
export const RESERVED_ITEM = ["display_label", "role", "emphasis", "badge", "ring", "visibility", "lod_min", "interaction", "a11y_text", "a11y_role"] as const;
export const RESERVED_TOP = ["groups", "enrichments", "layout_intent"] as const;
