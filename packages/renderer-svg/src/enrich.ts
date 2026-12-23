// src/enrich.ts - the selector of design 43 section 3.1 and the defensive reading of the hint records (section 7.6). The ONLY file of renderer-svg
// that imports the light subpath "isongraph-visualize-renderer-core/enrichment" (never "./enriched", layout-igdm or igdm-core: OD-27 (i)(a)).
// Hints are read only from the EnrichedRenderModel that enrichmentOf returns (41 Law 5); scene bytes are never parsed. Every value is used only
// when it has the expected type and range; anything else is absent. Role, emphasis and ring tokens leave this file only through the closed
// tables of section 5.5 (constants.ts), never as free text.
import { enrichmentOf } from "isongraph-visualize-renderer-core/enrichment";
import type { EnrichedRenderModel } from "isongraph-visualize-renderer-core/enrichment";
import type { RenderModel } from "isongraph-visualize-renderer-core";
import { EMPH3, ROLE10, ROLE9 } from "./constants.js";

export type { EnrichedRenderModel };

/** The hints to draw: defined iff the option asks for them AND the model is the `model` of an EnrichedRenderModel of an igs-igdm/1 scene. */
export function hintsOf(model: RenderModel, igdm: boolean): EnrichedRenderModel | undefined {
  if (!igdm) return undefined;
  const em = enrichmentOf(model); // never throws; undefined for buildRenderModel's models, clones, look-alikes
  return em !== undefined && em.extensions !== undefined ? em : undefined;
}

/**
 * The hint values the writer and the label pass use, per node and per edge, read once and defensively (section 7.6). `role` and `emphasis` hold
 * a token of the closed tables (no token for neutral, none or any other value); `ring` a ROLE10 token or undefined; texts only when strings.
 */
export interface HintView {
  nodeLabel: (string | undefined)[]; nodeBadge: (string | undefined)[]; nodeRole: (string | undefined)[]; nodeEmph: (string | undefined)[]; nodeRing: (string | undefined)[];
  edgeLabel: (string | undefined)[]; edgeRole: (string | undefined)[]; edgeEmph: (string | undefined)[];
  /** em.groups as given (read by hull.ts with the same discipline). */
  groups: readonly unknown[];
}

const rec = (v: unknown): Record<string, unknown> | undefined => (typeof v === "object" && v !== null ? (v as Record<string, unknown>) : undefined);
const str = (v: unknown): string | undefined => (typeof v === "string" ? v : undefined);
const token = (v: unknown, table: readonly string[]): string | undefined => (typeof v === "string" && table.indexOf(v) >= 0 ? v : undefined);

export function hintView(em: EnrichedRenderModel, model: RenderModel): HintView {
  const N = model.nodes.length, E = model.edges.length;
  const v: HintView = { nodeLabel: [], nodeBadge: [], nodeRole: [], nodeEmph: [], nodeRing: [], edgeLabel: [], edgeRole: [], edgeEmph: [], groups: [] };
  for (let i = 0; i < N; i++) {
    const h = rec(em.nodeHints[i]);
    v.nodeLabel.push(str(h?.["display_label"]));
    v.nodeBadge.push(str(h?.["badge"]));
    v.nodeRole.push(token(h?.["role"], ROLE9));
    v.nodeEmph.push(token(h?.["emphasis"], EMPH3));
    v.nodeRing.push(token(h?.["ring"], ROLE10));
  }
  for (let j = 0; j < E; j++) {
    const h = rec(em.edgeHints[j]);
    v.edgeLabel.push(str(h?.["display_label"]));
    v.edgeRole.push(token(h?.["role"], ROLE9));
    v.edgeEmph.push(token(h?.["emphasis"], EMPH3));
  }
  v.groups = Array.isArray(em.groups) ? em.groups : [];
  return v;
}
