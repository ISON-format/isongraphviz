// Test helpers for OD-8 step 3 (design 43): fixture access for fixtures/oracles-svg-igdm, enriched model cache, and INDEPENDENT reference
// re-derivations (number text, xs, dl, screen centres, the convex hull by gift wrapping) used by the checks of T-04, T-10, T-16 and SR01.
// Nothing here is imported by src/; nothing here imports src/ except where a test passes the implementation in.
import { readFileSync } from "node:fs";
import { join, normalize } from "node:path";
import { buildAccessibleModel, buildRenderModel, initialState, type RenderModel, type SemanticState } from "isongraph-visualize-renderer-core";
import { buildEnrichedRenderModel, initialEnrichedState, type EnrichedRenderModel } from "isongraph-visualize-renderer-core/enriched";
import { REPO_DIR } from "./helpers.js";

export const IGDM_DIR = join(REPO_DIR, "fixtures", "oracles-svg-igdm");
export const igdmBytes = (rel: string): Uint8Array => new Uint8Array(readFileSync(join(IGDM_DIR, normalize(rel))));
export const igdmText = (rel: string): string => readFileSync(join(IGDM_DIR, normalize(rel)), "utf8");
export const igdmJson = (rel: string): unknown => JSON.parse(igdmText(rel));
export const SIZE = { width: 900, height: 600 };

const enrichedCache = new Map<string, Promise<EnrichedRenderModel>>();
const coreCache = new Map<string, Promise<RenderModel>>();
/** buildEnrichedRenderModel of two files given relative to fixtures/oracles-svg-igdm; cached per process. */
export function enriched(scene: string, layout: string): Promise<EnrichedRenderModel> {
  const k = scene + "\u0000" + layout;
  let m = enrichedCache.get(k);
  if (!m) { m = buildEnrichedRenderModel(igdmBytes(scene), igdmBytes(layout)); enrichedCache.set(k, m); }
  return m;
}
/** buildRenderModel of two files given relative to fixtures/oracles-svg-igdm; cached per process. */
export function core(scene: string, layout: string): Promise<RenderModel> {
  const k = scene + "\u0000" + layout;
  let m = coreCache.get(k);
  if (!m) { m = buildRenderModel(igdmBytes(scene), igdmBytes(layout)); coreCache.set(k, m); }
  return m;
}

export const E1 = { scene: "../oracles-igl-igdm/scenes/E1.scene.json", layout: "../oracles-igl-igdm/layouts/EF01.layout.json" } as const;
export const R1 = { scene: "../oracles-igr-igdm/scenes/R1.scene.json", layout: "../oracles-igr-igdm/layouts/LR1.layout.json" } as const;
export const R2 = { scene: "../oracles-igr-igdm/scenes/R2.scene.json", layout: "../oracles-igr-igdm/layouts/LR2.layout.json" } as const;
export const R3 = { scene: "../oracles-igr-igdm/scenes/R3.scene.json", layout: "../oracles-igr-igdm/layouts/LR3.layout.json" } as const;
export const H1 = { scene: "scenes/H1.scene.json", layout: "layouts/LH1.layout.json" } as const;
export const A1 = { scene: "scenes/A1.scene.json", layout: "layouts/LA1.layout.json" } as const;
export const B1 = { scene: "scenes/B1.scene.json", layout: "layouts/LB1.layout.json" } as const;
export const O1 = { scene: "../oracles/o1-basic.scene.json", layout: "../oracles-igl/layouts/F01.layout.json" } as const;

// ---- the corpus table --------------------------------------------------------------------------------------------------------
export interface IgdmRow { id: string; group: string; tier: string; scene: string; layout: string; input: string; expected: string; error: string; note: string }
export const igdmRows = (): IgdmRow[] => igdmText("EXPECT.tsv").split("\n").slice(1).filter((l) => l !== "").map((l) => {
  const c = l.split("\t");
  return { id: c[0] ?? "", group: c[1] ?? "", tier: c[2] ?? "", scene: c[3] ?? "", layout: c[4] ?? "", input: c[5] ?? "", expected: c[6] ?? "", error: c[7] ?? "", note: c[8] ?? "" };
});
export const DOC_GROUPS = ["SE", "SC", "SP", "SS", "SH", "SL", "SO"];
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type DocInput = { build?: "core" | "enriched"; expect_fidelity?: { labels: string; edge_labels: boolean; label_units: number }; options?: Record<string, any>; size: { width: number; height: number }; state: string };

/** The model, its EnrichedRenderModel (when built enriched) and the state of a document row. */
export async function rowInputs(row: IgdmRow): Promise<{ input: DocInput; model: RenderModel; em?: EnrichedRenderModel; state: SemanticState }> {
  const input = JSON.parse(row.input) as DocInput;
  let model: RenderModel, em: EnrichedRenderModel | undefined;
  if (input.build === "core") model = await core(row.scene, row.layout);
  else { em = await enriched(row.scene, row.layout); model = em.model; }
  let state: SemanticState;
  if (input.state === "initial") state = initialState(model, input.size);
  else if (input.state === "initial-enriched") state = initialEnrichedState(em!, input.size);
  else state = igdmJson(input.state) as SemanticState;
  return { input, model, em, state };
}
/** Enriched document rows (expected file is igr-svg-igdm/1) without an error. */
export const isEnrichedDoc = (svg: string): boolean => svg.includes(' data-igr-svg="igr-svg-igdm/1" ');

// ---- independent reference derivations --------------------------------------------------------------------------------------
export function fmtRef(v: bigint): string {
  const n = 2n * v + 1000n, d = 2000n;
  let m = n / d; if (n % d !== 0n && n < 0n) m -= 1n;
  if (m === 0n) return "0";
  const a = m < 0n ? -m : m, r = a % 1000n;
  const t = (a / 1000n).toString() + (r === 0n ? "" : "." + r.toString().padStart(3, "0").replace(/0+$/, ""));
  return m < 0n ? "-" + t : t;
}
export function xsRef(s: string): string {
  let o = "";
  for (const ch of s) { const c = ch.codePointAt(0)!; o += c === 9 || c === 10 || c === 13 || (c >= 0x20 && c <= 0xd7ff) || (c >= 0xe000 && c <= 0xfffd) || c >= 0x10000 ? (c >= 0xd800 && c <= 0xdfff ? "\ufffd" : ch) : "\ufffd"; }
  return o;
}
export const flatRef = (s: string): string => xsRef(s.replace(/[\t\n\r]/g, " "));
export function dlRef(s: string): string {
  const t = flatRef(s);
  if (t.length <= 24) return t;
  let out = "";
  for (const ch of t) { if (out.length + ch.length > 23) break; out += ch; }
  return out + "…";
}
export function centre(state: SemanticState, x: number, y: number): { X: bigint; Y: bigint } {
  const v = state.viewport;
  return { X: (BigInt(x) - BigInt(v.center_x)) * BigInt(v.zoom) + BigInt(v.width) * 500000n, Y: (BigInt(y) - BigInt(v.center_y)) * BigInt(v.zoom) + BigInt(v.height) * 500000n };
}
/** The convex hull by gift wrapping (Jarvis march), exact, collinear points dropped, counterclockwise in (X, Y) from the smallest point. */
export function hullRef(input: { X: bigint; Y: bigint }[]): { X: bigint; Y: bigint }[] {
  const pts: { X: bigint; Y: bigint }[] = [];
  for (const p of input) if (!pts.some((q) => q.X === p.X && q.Y === p.Y)) pts.push(p);
  if (pts.length <= 1) return pts;
  const cross = (o: { X: bigint; Y: bigint }, a: { X: bigint; Y: bigint }, b: { X: bigint; Y: bigint }): bigint => (a.X - o.X) * (b.Y - o.Y) - (a.Y - o.Y) * (b.X - o.X);
  const d2 = (a: { X: bigint; Y: bigint }, b: { X: bigint; Y: bigint }): bigint => (a.X - b.X) * (a.X - b.X) + (a.Y - b.Y) * (a.Y - b.Y);
  let start = pts[0]!;
  for (const p of pts) if (p.X < start.X || (p.X === start.X && p.Y < start.Y)) start = p;
  const out: { X: bigint; Y: bigint }[] = [];
  let cur = start;
  for (let guard = 0; guard <= pts.length; guard++) {
    out.push(cur);
    let cand = pts[0] === cur ? pts[1]! : pts[0]!;
    for (const r of pts) {
      if (r === cur) continue;
      const c = cross(cur, cand, r);
      if (c < 0n || (c === 0n && d2(cur, r) > d2(cur, cand))) cand = r; // r is clockwise of cand (or farther on the same ray): wrap tighter
    }
    cur = cand;
    if (cur === start) break;
  }
  return out;
}
/** The hull path text of section 6.3 step 4 for a point list (reference). */
export function hullPathRef(points: { X: bigint; Y: bigint }[]): string | undefined {
  const h = hullRef(points);
  if (h.length === 0) return undefined;
  const p = (q: { X: bigint; Y: bigint }): string => `${fmtRef(q.X)} ${fmtRef(q.Y)}`;
  if (h.length === 1) return `M ${p(h[0]!)} L ${p(h[0]!)}`;
  if (h.length === 2) return `M ${p(h[0]!)} L ${p(h[1]!)}`;
  return `M ${p(h[0]!)}` + h.slice(1).map((q) => ` L ${p(q)}`).join("") + " z";
}
/** The reference hull paths of an enriched model under a state (section 6.3: hull intent, own visibility not hidden, descendants, effectively visible). */
export function hullsRef(em: EnrichedRenderModel, state: SemanticState): string[] {
  const m = em.model;
  const hidden = new Set(state.hidden.nodes.map((n) => JSON.stringify(n)));
  const out: string[] = [];
  em.groups.forEach((g, k) => {
    if (g.intent !== "hull" || g.visibility === "hidden") return;
    const set = new Set<number>(), seen = new Set<number>([k]);
    let frontier = [k];
    for (let depth = 0; depth <= 64 && frontier.length > 0; depth++) {
      const next: number[] = [];
      for (const q of frontier) {
        for (const x of em.groups[q]!.members) set.add(x);
        em.groups.forEach((c, ci) => { if (c.parent === q && !seen.has(ci)) { seen.add(ci); next.push(ci); } });
      }
      frontier = next;
    }
    const pts = [...set].filter((i) => !hidden.has(JSON.stringify(m.nodes[i]!.ref))).map((i) => centre(state, m.nodes[i]!.x, m.nodes[i]!.y));
    const d = hullPathRef(pts);
    if (d !== undefined) out.push(d);
  });
  return out;
}

// ---- line-level helpers for T-04 and T-16 ---------------------------------------------------------------------------------------
export const IGDM_THEME_PREFIXES = [".igr-hull{", ".igr-ring-hint{", ".igr-role-", ".igr-emph-", ".igr-badge{"];
/** The strip map S of design 43 section 16 T-04 (b), applied to an enriched document. */
export function strip(svg: string): string[] {
  const out: string[] = [];
  let inHulls = false;
  for (const line of svg.split("\n")) {
    if (inHulls) { if (line === "</g>") inHulls = false; continue; }
    if (line === '<g class="igr-hulls" aria-hidden="true">') { inHulls = true; continue; }
    if (IGDM_THEME_PREFIXES.some((p) => line.startsWith(p))) continue;
    if (line.startsWith('<circle class="igr-ring-hint ') || line.startsWith('<text class="igr-badge" ')) continue;
    out.push(line.replace(' data-igr-svg="igr-svg-igdm/1" ', ' data-igr-svg="igr-svg/1" ').replace(/ igr-(role|emph)-[a-z-]+(?=[ "])/g, ""));
  }
  return out;
}
export const withoutLabels = (lines: string[]): string[] => lines.filter((l) => !l.startsWith('<text class="igr-label" ') && !l.startsWith('<text class="igr-elabel" '));
/** The accessible texts of a document: every aria-label, element title and desc, root title and desc, in document order. */
export function a11yTexts(svg: string): string[] {
  const out: string[] = [];
  for (const line of svg.split("\n")) {
    const a = / aria-label="([^"]*)"/.exec(line);
    if (a) out.push("aria:" + a[1]);
    if (line.startsWith("<title") || line.startsWith("<desc")) out.push(line);
  }
  return out;
}
/** The accessible names (after xs), nodes first then edges, as the document lists them. */
export function accessibleNames(model: RenderModel, state: SemanticState): string[] {
  const items = buildAccessibleModel(model, state).items;
  return [...items.filter((i) => "node" in i.address), ...items.filter((i) => "edge" in i.address)].map((i) => xsRef(i.name));
}
