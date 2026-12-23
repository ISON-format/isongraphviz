// src/hull.ts - the hull rule of design 43 section 6.3 (OD-34 (a)): renderer-local, decorative, not normative across renderers. Exact integer
// geometry on bigint screen micro-pixels (Andrew's monotone chain); the walk over groups is cycle-safe and bounded (65 levels including the hull)
// with generation-stamped marks, and reads forged data defensively (section 7.6): a value of the wrong type or range is skipped. Loops only.
import { fmt } from "./num.js";
import type { Pt } from "./geometry.js";

/** At most this many levels BELOW the hull group are walked (65 levels including it: 39 section 6.11 step 5, GROUP_DEPTH 64). */
const MAX_DESCENT = 64;

const cross = (o: Pt, a: Pt, b: Pt): bigint => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
const byXY = (a: Pt, b: Pt): number => (a.x < b.x ? -1 : a.x > b.x ? 1 : a.y < b.y ? -1 : a.y > b.y ? 1 : 0);
const pt = (p: Pt): string => `${fmt(p.x)} ${fmt(p.y)}`;

/** Steps 2-4 of 6.3 for a point set: undefined for none, else the path data (one point twice, two points, or a closed polygon). */
export function hullPathOf(points: readonly Pt[]): string | undefined {
  const s: Pt[] = [];
  for (const p of points) s.push(p);
  s.sort(byXY);
  const u: Pt[] = [];
  for (const p of s) if (u.length === 0 || byXY(u[u.length - 1]!, p) !== 0) u.push(p); // duplicates removed (no output depends on it)
  if (u.length === 0) return undefined;
  if (u.length === 1) return `M ${pt(u[0]!)} L ${pt(u[0]!)}`;
  const lower: Pt[] = [], upper: Pt[] = [];
  for (const p of u) {
    while (lower.length >= 2 && cross(lower[lower.length - 2]!, lower[lower.length - 1]!, p) <= 0n) lower.pop();
    lower.push(p);
  }
  for (let i = u.length - 1; i >= 0; i--) {
    const p = u[i]!;
    while (upper.length >= 2 && cross(upper[upper.length - 2]!, upper[upper.length - 1]!, p) <= 0n) upper.pop();
    upper.push(p);
  }
  const H: Pt[] = [];
  for (let i = 0; i < lower.length - 1; i++) H.push(lower[i]!);
  for (let i = 0; i < upper.length - 1; i++) H.push(upper[i]!);
  if (H.length === 2) return `M ${pt(H[0]!)} L ${pt(H[1]!)}`;
  let d = `M ${pt(H[0]!)}`;
  for (let i = 1; i < H.length; i++) d += ` L ${pt(H[i]!)}`;
  return d + " z";
}

const isIndex = (v: unknown, n: number): v is number => typeof v === "number" && Number.isInteger(v) && v >= 0 && v < n;
const rec = (v: unknown): Record<string, unknown> | undefined => (typeof v === "object" && v !== null ? (v as Record<string, unknown>) : undefined);

/**
 * The hull paths of a document in group order (6.3): for each group with intent "hull" whose own visibility is not "hidden", the screen centres
 * of the effectively visible nodes among its members and the members of its descendants (any intent, any visibility). `pos[i]` is the screen
 * centre of node i, undefined when it is not effectively visible. A group without a drawable point writes no path.
 */
export function hullPaths(groups: readonly unknown[], nodeCount: number, pos: readonly (Pt | undefined)[]): string[] {
  const G = groups.length;
  const out: string[] = [];
  // child lists in group order, from every group whose parent is an index of another group
  const firstChild = new Int32Array(G).fill(-1), lastChild = new Int32Array(G).fill(-1), nextSibling = new Int32Array(G).fill(-1);
  for (let k = 0; k < G; k++) {
    const p = rec(groups[k])?.["parent"];
    if (!isIndex(p, G) || p === k) continue;
    if (firstChild[p] === -1) firstChild[p] = k; else nextSibling[lastChild[p]!] = k;
    lastChild[p] = k;
  }
  const nodeMark = new Int32Array(nodeCount), groupMark = new Int32Array(G);
  const stackG: number[] = [], stackD: number[] = [];
  let gen = 0;
  for (let k = 0; k < G; k++) {
    const g = rec(groups[k]);
    if (g === undefined || g["intent"] !== "hull" || g["visibility"] === "hidden") continue;
    gen++;
    const members: number[] = [];
    groupMark[k] = gen;
    stackG.push(k); stackD.push(0);
    while (stackG.length > 0) {
      const q = stackG.pop()!, depth = stackD.pop()!;
      const ms = rec(groups[q])?.["members"];
      if (Array.isArray(ms)) for (const m of ms) if (isIndex(m, nodeCount) && nodeMark[m] !== gen) { nodeMark[m] = gen; members.push(m); }
      if (depth >= MAX_DESCENT) continue;
      for (let c = firstChild[q]!; c !== -1; c = nextSibling[c]!) if (groupMark[c] !== gen) { groupMark[c] = gen; stackG.push(c); stackD.push(depth + 1); }
    }
    members.sort((a, b) => a - b);
    const points: Pt[] = [];
    for (const m of members) { const p = pos[m]; if (p !== undefined) points.push(p); }
    const d = hullPathOf(points);
    if (d !== undefined) out.push(d);
  }
  return out;
}
