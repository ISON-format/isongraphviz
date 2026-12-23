// src/write.ts - renderSvg, renderSvgDetailed, writeSvg (design sections 2, 5, 6, 7, 8, 14.2). Streams the document line by line.
// With the option `igdm` and the model of an EnrichedRenderModel of an igs-igdm/1 scene (hintsOf, src/enrich.ts) the same writer emits the
// derivation igr-svg-igdm/1 (design 43 section 5: the changes E1-E9 to the igr-svg/1 document); for every other input it is igr-svg/1, unchanged.
import {
  IgrError, effectiveVisibility, graphSummary, isRenderModel, lookupElement, placeLabels, serializeState, statusText, summaryText,
} from "isongraph-visualize-renderer-core";
import type { ModelEdge, ModelNode, RenderModel, SemanticState } from "isongraph-visualize-renderer-core";
import { BADGE_DX, BADGE_DY, ELABEL_DY, LABEL_DY, NODE_R, RING_FOC, RING_HINT, RING_SEL, SVG_FORMAT, SVG_IGDM_FORMAT, THEME_IGDM_LINES, THEME_LINES, XML_DECLARATION } from "./constants.js";
import { hintView, hintsOf, type HintView } from "./enrich.js";
import { degenerate, distance, isDegenerate, parallel, selfLoop, straight, type EdgeGeom, type Pt } from "./geometry.js";
import { hullPaths } from "./hull.js";
import { elementDomId, utf8Decode, utf8Length } from "./ids.js";
import { fmt, screenMicro } from "./num.js";
import { resolveOptions, type SvgOptions } from "./options.js";
import { ATTR, TEXT, dl, flatLabel, xs } from "./text.js";

export interface SvgFidelity { labels: "full" | "elided" | "none"; edge_labels: boolean }
export interface SvgRenderResult { svg: string; fidelity: SvgFidelity; label_units: number; bytes: number }

const E6 = 1_000_000n;
const CATS = ["igr-k0", "igr-k1", "igr-k2", "igr-k3", "igr-k4", "igr-k5", "igr-k6", "igr-k7"] as const;

/**
 * The label pass of 7.5 (b)-(d): which `<text>` elements exist, the unit total and the fidelity. Also used by `probe()` (12.3) without the byte limit.
 * With a hint view (design 43 section 7.4) the sources are the display labels where present, and each node's badge is walked right after its
 * label, in document order: monotone across kinds, counted in the units, never truncated (`nodeBadge` holds the drawn badge texts).
 */
export interface LabelPlan { nodeText: (string | undefined)[]; edgeText: (string | undefined)[]; nodeBadge: (string | undefined)[]; fidelity: SvgFidelity; units: number }

export function planLabels(model: RenderModel, nodeVisible: readonly boolean[], edgeVisible: readonly boolean[], labels: boolean, edgeLabels: boolean, maxUnits: number, hv?: HintView): LabelPlan {
  const nodeText: (string | undefined)[] = new Array<string | undefined>(model.nodes.length).fill(undefined);
  const edgeText: (string | undefined)[] = new Array<string | undefined>(model.edges.length).fill(undefined);
  const nodeBadge: (string | undefined)[] = new Array<string | undefined>(model.nodes.length).fill(undefined);
  if (!labels) return { nodeText, edgeText, nodeBadge, fidelity: { labels: "none", edge_labels: false }, units: 0 };
  let units = 0, elided = false, stopped = false;
  const consider = (label: string): string | undefined => {
    const text = dl(label);
    if (text === "") return undefined; // an empty drawn label is neither counted nor does it stop the walk
    if (stopped || units + text.length > maxUnits) { stopped = true; elided = true; return undefined; }
    units += text.length;
    if (text !== flatLabel(label)) elided = true;
    return text;
  };
  // a badge (design 43 section 7.2): xs only, never truncated or trimmed; it takes part in the same monotone walk
  const considerBadge = (badge: string): string | undefined => {
    const b = xs(badge);
    if (b === "") return undefined;
    if (stopped || units + b.length > maxUnits) { elided = true; stopped = true; return undefined; }
    units += b.length;
    return b;
  };
  if (hv === undefined) for (const n of model.nodes) { if (nodeVisible[n.index]) nodeText[n.index] = consider(n.label); }
  else for (const n of model.nodes) {
    if (!nodeVisible[n.index]) continue;
    nodeText[n.index] = consider(hv.nodeLabel[n.index] ?? n.label);
    const badge = hv.nodeBadge[n.index];
    if (badge !== undefined) nodeBadge[n.index] = considerBadge(badge);
  }
  if (edgeLabels) for (const e of model.edges) if (edgeVisible[e.index]) edgeText[e.index] = consider(hv?.edgeLabel[e.index] ?? e.label);
  return { nodeText, edgeText, nodeBadge, fidelity: { labels: elided ? "elided" : "full", edge_labels: edgeLabels }, units };
}

const limitError = (): IgrError => new IgrError("RESOURCE_LIMIT", "BYTES_LIMIT", "svg", "the document would exceed maxSvgBytes");

/** The streaming writer (14.2). Every `sink` call delivers one physical line including its LF; the line that would exceed `maxSvgBytes` is not delivered. */
export function writeSvg(model: RenderModel, state: SemanticState, options: SvgOptions | undefined, sink: (line: string) => void): Omit<SvgRenderResult, "svg"> {
  if (typeof sink !== "function") throw new IgrError("INVALID_INPUT", "SCHEMA", "sink", "function expected");
  if (!isRenderModel(model)) throw new IgrError("INVALID_INPUT", "NOT_A_RENDER_MODEL");
  const o = resolveOptions(options);
  const snapText = utf8Decode(serializeState(model, state)); // validates (INVALID_STATE passes through) and snapshots in one step
  const s = JSON.parse(snapText!) as SemanticState;
  const vp = s.viewport;
  const vis = effectiveVisibility(model, s);
  const em = hintsOf(model, o.igdm); // after option and state validation: no error order changes (design 43 section 3.1); one call per document
  const hv = em === undefined ? undefined : hintView(em, model);

  // ---- index structures (O(N + E)) ------------------------------------------------------------------------------------
  const selNode = new Set<number>(), selEdge = new Set<number>();
  for (const r of s.selection.nodes) selNode.add((lookupElement(model, r) as ModelNode).index);
  for (const r of s.selection.edges) selEdge.add((lookupElement(model, r) as ModelEdge).index);
  let focusNode = -1, focusEdge = -1;
  if (s.focus !== undefined) {
    if ("node" in s.focus) focusNode = (lookupElement(model, s.focus.node) as ModelNode).index;
    else focusEdge = (lookupElement(model, s.focus.edge) as ModelEdge).index;
  }
  const catIndex = new Map<string, number>();
  model.categories.forEach((c, i) => catIndex.set(c, i));
  const pos: (Pt | undefined)[] = new Array<Pt | undefined>(model.nodes.length).fill(undefined);
  for (const n of model.nodes) if (vis.nodes[n.index]) { const m = screenMicro(vp, n.x, n.y); pos[n.index] = { x: m.x, y: m.y }; }

  // tab stop (8.3): the focused element, else the first visible node, else the first visible edge
  let tabNode = -1, tabEdge = -1;
  if (focusNode >= 0) tabNode = focusNode;
  else if (focusEdge >= 0) tabEdge = focusEdge;
  else {
    for (const n of model.nodes) if (vis.nodes[n.index]) { tabNode = n.index; break; }
    if (tabNode < 0) for (const e of model.edges) if (vis.edges[e.index]) { tabEdge = e.index; break; }
  }

  // edge classes (6.2): loop ranks per node, degenerate edges, groups of parallel edges with ranks in scene order
  const KIND_LOOP = 1, KIND_DEGENERATE = 2, KIND_STRAIGHT = 3, KIND_PARALLEL = 4;
  const kind = new Uint8Array(model.edges.length);
  const rank = new Int32Array(model.edges.length);
  const groupSize = new Int32Array(model.edges.length);
  const loopCount = new Int32Array(model.nodes.length);
  const groups = new Map<string, number[]>();
  for (const e of model.edges) {
    if (!vis.edges[e.index]) continue;
    if (e.src === e.tgt) { kind[e.index] = KIND_LOOP; rank[e.index] = loopCount[e.src]!++; continue; }
    const A = pos[e.src]!, B = pos[e.tgt]!;
    if (isDegenerate(distance(A, B))) { kind[e.index] = KIND_DEGENERATE; continue; }
    const key = e.src < e.tgt ? `${e.src}:${e.tgt}` : `${e.tgt}:${e.src}`;
    const g = groups.get(key);
    if (g) g.push(e.index); else groups.set(key, [e.index]);
    kind[e.index] = KIND_STRAIGHT;
  }
  for (const list of groups.values()) {
    if (list.length < 2) continue;
    list.forEach((j, p) => { kind[j] = KIND_PARALLEL; rank[j] = p; groupSize[j] = list.length; });
  }

  // the geometry of every visible edge, once (6): the paths feed the emission, the label anchors feed the placement
  const geom: (EdgeGeom | undefined)[] = new Array<EdgeGeom | undefined>(model.edges.length).fill(undefined);
  for (const e of model.edges) {
    if (!vis.edges[e.index]) continue;
    const A = pos[e.src]!, B = pos[e.tgt]!;
    const k = kind[e.index]!;
    geom[e.index] = k === KIND_LOOP ? selfLoop(A.x, A.y, rank[e.index]!)
      : k === KIND_DEGENERATE ? degenerate(A, B)
      : k === KIND_STRAIGHT ? straight(A, B)
      : parallel(A, B, pos[Math.min(e.src, e.tgt)]!, pos[Math.max(e.src, e.tgt)]!, rank[e.index]!, groupSize[e.index]!);
  }

  const plan = planLabels(model, vis.nodes, vis.edges, o.labels, o.edgeLabels, o.maxDrawnLabelUnits, hv);

  // label placement LP/1 (7.5 (e), design 37 rev 3): ONE call per document. Obstacles: every visible node in model order. Labels: the drawn node labels in model
  // node order, then the drawn edge labels in model edge order, with `units` = the UTF-16 length of the drawn text and the default position (LABEL_DY, ELABEL_DY).
  const obstacles: { cx: bigint; cy: bigint }[] = [];
  for (const n of model.nodes) if (vis.nodes[n.index]) obstacles.push({ cx: pos[n.index]!.x, cy: pos[n.index]!.y });
  const drawn: { kind: "node" | "edge"; units: number; x: bigint; y: bigint }[] = [];
  const nodeSlot = new Int32Array(model.nodes.length).fill(-1), edgeSlot = new Int32Array(model.edges.length).fill(-1);
  for (const n of model.nodes) {
    const text = plan.nodeText[n.index];
    if (text === undefined) continue;
    nodeSlot[n.index] = drawn.length;
    drawn.push({ kind: "node", units: text.length, x: pos[n.index]!.x, y: pos[n.index]!.y + BigInt(LABEL_DY) * E6 });
  }
  for (const e of model.edges) {
    const text = plan.edgeText[e.index];
    if (text === undefined) continue;
    edgeSlot[e.index] = drawn.length;
    drawn.push({ kind: "edge", units: text.length, x: geom[e.index]!.ax, y: geom[e.index]!.ay - BigInt(ELABEL_DY) * E6 });
  }
  const placed = drawn.length > 0 ? placeLabels({ nodes: obstacles, labels: drawn }) : [];
  const labelX = (slot: number): string => fmt(drawn[slot]!.x + BigInt(placed[slot]!.dx) * E6);
  const labelY = (slot: number): string => fmt(drawn[slot]!.y + BigInt(placed[slot]!.dy) * E6);

  // ---- emission --------------------------------------------------------------------------------------------------------
  let total = 0;
  const emit = (line: string): void => {
    const len = utf8Length(line) + 1;
    if (total + len > o.maxSvgBytes) throw limitError();
    total += len;
    sink(line + "\n");
  };

  const P = o.idPrefix;
  if (o.xmlDeclaration) emit(XML_DECLARATION);
  emit(`<svg xmlns="http://www.w3.org/2000/svg" class="igr-svg" width="${vp.width}" height="${vp.height}" viewBox="0 0 ${vp.width} ${vp.height}" role="graphics-document" aria-roledescription="graph" aria-labelledby="${P}-title" aria-describedby="${P}-desc" data-igr-svg="${hv ? SVG_IGDM_FORMAT : SVG_FORMAT}" data-igr-artifact="${model.artifactSha256}" data-igr-scene="${model.sceneSha256}" data-igr-layout="${model.layoutSha256}">`);
  emit(`<title id="${P}-title">${TEXT(summaryText(graphSummary(model)))}</title>`);
  emit(`<desc id="${P}-desc">${TEXT(statusText(model, s))}</desc>`);
  if (o.style) {
    emit("<style>");
    for (const line of THEME_LINES) emit(line);
    if (hv) for (const line of THEME_IGDM_LINES) emit(line);
    emit("</style>");
  }
  if (model.directed) emit(`<defs><marker id="${P}-arrow" viewBox="0 0 10 10" refX="10" refY="5" markerWidth="10" markerHeight="10" markerUnits="userSpaceOnUse" orient="auto"><path class="igr-arrow" d="M 0 0 L 10 5 L 0 10 z"/></marker></defs>`);

  // design 43 (E3): the decorative hull layer, always present in an enriched document, possibly empty; no id, no text
  const emitHulls = (h: HintView): void => {
    emit('<g class="igr-hulls" aria-hidden="true">');
    for (const d of hullPaths(h.groups, model.nodes.length, pos)) emit(`<path class="igr-hull" d="${d}"/>`);
    emit("</g>");
  };
  const roleTok = (r: string | undefined): string => (r === undefined ? "" : ` igr-role-${r}`);
  const emphTok = (e: string | undefined): string => (e === undefined ? "" : ` igr-emph-${e}`);

  const emitNodes = (): void => {
    emit('<g class="igr-nodes">');
    for (const n of model.nodes) {
      if (!vis.nodes[n.index]) continue;
      const c = catIndex.get(n.category)!;
      const sel = selNode.has(n.index), foc = focusNode === n.index;
      const X = fmt(pos[n.index]!.x), Y = fmt(pos[n.index]!.y);
      const name = `${n.category} ${n.label}`;
      emit(`<g id="${elementDomId(P, { node: n.ref })}" class="igr-node ${c < 8 ? CATS[c]! : "igr-kx"}${hv ? roleTok(hv.nodeRole[n.index]) + emphTok(hv.nodeEmph[n.index]) : ""}${sel ? " igr-selected" : ""}${foc ? " igr-focused" : ""}" role="graphics-symbol" aria-roledescription="node" aria-label="${ATTR(name)}" tabindex="${tabNode === n.index ? "0" : "-1"}">`);
      emit(`<title>${TEXT(name)}</title>`);
      const ring = hv?.nodeRing[n.index];
      if (ring !== undefined) emit(`<circle class="igr-ring-hint igr-ringrole-${ring}" cx="${X}" cy="${Y}" r="${RING_HINT}"/>`);
      if (sel) emit(`<circle class="igr-ring-sel" cx="${X}" cy="${Y}" r="${RING_SEL}"/>`);
      if (foc) emit(`<circle class="igr-ring-foc" cx="${X}" cy="${Y}" r="${RING_FOC}"/>`);
      emit(`<circle class="igr-shape" cx="${X}" cy="${Y}" r="${NODE_R}"/>`);
      const text = plan.nodeText[n.index];
      if (text !== undefined) emit(`<text class="igr-label" x="${labelX(nodeSlot[n.index]!)}" y="${labelY(nodeSlot[n.index]!)}" text-anchor="middle">${TEXT(text)}</text>`);
      const badge = plan.nodeBadge[n.index];
      if (badge !== undefined) emit(`<text class="igr-badge" x="${fmt(pos[n.index]!.x + BigInt(BADGE_DX) * E6)}" y="${fmt(pos[n.index]!.y + BigInt(BADGE_DY) * E6)}" text-anchor="start">${TEXT(badge)}</text>`);
      emit("</g>");
    }
    emit("</g>");
  };


  const emitEdges = (): void => {
    emit('<g class="igr-edges">');
    for (const e of model.edges) {
      if (!vis.edges[e.index]) continue;
      const sel = selEdge.has(e.index), foc = focusEdge === e.index;
      const g = geom[e.index]!;
      emit(`<g id="${elementDomId(P, { edge: e.ref })}" class="igr-edge${hv ? roleTok(hv.edgeRole[e.index]) + emphTok(hv.edgeEmph[e.index]) : ""}${sel ? " igr-selected" : ""}${foc ? " igr-focused" : ""}" role="graphics-symbol" aria-roledescription="edge" aria-label="${ATTR(e.label)}" tabindex="${tabEdge === e.index ? "0" : "-1"}">`);
      emit(`<title>${TEXT(e.label)}</title>`);
      emit(`<desc>${TEXT(`${model.nodes[e.src]!.label} ${e.ref.rel} ${model.nodes[e.tgt]!.label}`)}</desc>`);
      if (sel) emit(`<path class="igr-halo-sel" d="${g.d}"/>`);
      if (foc) emit(`<path class="igr-halo-foc" d="${g.d}"/>`);
      emit(`<path class="igr-line" d="${g.d}"${model.directed ? ` marker-end="url(#${P}-arrow)"` : ""}/>`);
      emit(`<path class="igr-pick" d="${g.d}"/>`);
      const text = plan.edgeText[e.index];
      if (text !== undefined) emit(`<text class="igr-elabel" x="${labelX(edgeSlot[e.index]!)}" y="${labelY(edgeSlot[e.index]!)}" text-anchor="middle">${TEXT(text)}</text>`);
      emit("</g>");
    }
    emit("</g>");
  };
  if (hv) emitHulls(hv);
  emitNodes();
  emitEdges();
  emit("</svg>");
  return { fidelity: plan.fidelity, label_units: plan.units, bytes: total };
}

/** The longest string the engine can hold (V8: 2^29 - 24 UTF-16 units); a document past it cannot be joined, so it is refused like any other over-limit document. */
export const MAX_JOIN_UNITS = 2 ** 29 - 24;

/** Collects the lines and joins them once (about twice the document in memory, 14.2); only IgrError escapes, even for a raised maxSvgBytes. */
export function collectSvg(model: RenderModel, state: SemanticState, options: SvgOptions | undefined, maxUnits: number = MAX_JOIN_UNITS): SvgRenderResult {
  const lines: string[] = [];
  let units = 0;
  const r = writeSvg(model, state, options, (line) => {
    units += line.length;
    if (units > maxUnits) throw limitError();
    lines.push(line);
  });
  let svg: string;
  try { svg = lines.join(""); } catch { throw limitError(); }
  return { svg, fidelity: r.fidelity, label_units: r.label_units, bytes: r.bytes };
}

/** The document and its fidelity. */
export function renderSvgDetailed(model: RenderModel, state: SemanticState, options?: SvgOptions): SvgRenderResult {
  return collectSvg(model, state, options);
}

export function renderSvg(model: RenderModel, state: SemanticState, options?: SvgOptions): string {
  return renderSvgDetailed(model, state, options).svg;
}


