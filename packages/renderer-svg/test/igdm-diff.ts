// The bodies of the runtime differential rows SD01-SD03 of fixtures/oracles-svg-igdm (design 43 section 17.5): random igs-igdm/1 scenes built from
// the kit-style generator of test/gen.ts plus random hints, groups and intent scripts. test/oracles-svg-igdm.test.ts runs a few seeds; the slow
// suite runs more. Scenes are written with IGS-CJ/1 (canonicalBytes); the FIXED layout is computed for the core projection and rehashed
// (only scene_sha256 replaced), the recipe of design 43 section 17.3.
import { expect } from "vitest";
import { initialState, type Intent, type RenderModel } from "isongraph-visualize-renderer-core";
import { buildEnrichedRenderModel, type EnrichedRenderModel } from "isongraph-visualize-renderer-core/enriched";
import { canonicalBytes, compareNodeRef, compareUtf8, nodeRefFromWire, sha256Hex } from "isongraph-visualize-scene-core/primitives";
import { computeFixedLayout } from "isongraph-visualize-layout-core";
import { createSvgRenderer, readSvgIgdm, renderSvg, renderSvgDetailed } from "../src/index.js";
import { hostileString, lcg, randomModel, type Rng } from "./gen.js";
import { centre, dlRef, fmtRef, hullsRef, strip, withoutLabels, xsRef } from "./igdm-helpers.js";

const ROLES = ["neutral", "active", "inactive", "selected", "warning", "negative", "positive", "info", "emphasis-high", "emphasis-low", "x-vip", "x-a-1"];
const EMPHS = ["none", "low", "medium", "high"];
const VIS = ["visible", "visible", "visible", "collapsed", "hidden"];
type Wire = { id: string; type: string };
const R0 = [{ igdm_payload_sha256: "0".repeat(64), kind: "IGDC/1", payload_sha256: "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855" }];
/** Badges within design 39's domain: 1-16 scalars, none in Cc. */
function badgeOf(rng: Rng, hostile: boolean): string {
  if (!hostile) return String(rng.int(1000));
  let out = "", n = 0;
  const want = 1 + rng.int(16);
  while (n < want) {
    const s = hostileString(rng, 3).replace(/[\u0000-\u001f\u007f-\u009f]/g, "");
    for (const ch of s) { if (n >= want) break; out += ch; n++; }
    if (s === "" && rng.int(2) === 0) { out += "+"; n++; }
  }
  return out;
}
const nonEmpty = (s: string): string => (s === "" ? "x" : s);

/** A random enriched scene and FIXED layout; `hostile` draws display labels and badges from the hostile pool of test/gen.ts. */
export async function randomEnriched(seed: number, hostile = false): Promise<EnrichedRenderModel> {
  const rng = lcg(seed ^ 0x1a2b3c4d);
  const types = ["t0", "t1", "t2"].slice(0, 1 + rng.int(3));
  const n = 1 + rng.int(14);
  const seen = new Set<string>();
  const nodes: Record<string, unknown>[] = [];
  for (let k = 0; k < n; k++) {
    const type = rng.pick(types), id = rng.int(2) === 0 ? `i:${rng.int(40)}` : `s:n${rng.int(40)}`;
    if (seen.has(type + "|" + id.slice(2))) continue;
    seen.add(type + "|" + id.slice(2));
    nodes.push({ category: type, label: id.slice(2), ref: { id, type } });
  }
  nodes.sort((a, b) => compareNodeRef(nodeRefFromWire(a["ref"] as Wire), nodeRefFromWire(b["ref"] as Wire)));
  const directed = rng.int(2) === 0;
  const keys = new Set<string>();
  const edges: Record<string, unknown>[] = [];
  for (let k = 0; k < 2 * nodes.length; k++) {
    let a = rng.int(nodes.length), b = rng.int(nodes.length);
    if (!directed && a > b) [a, b] = [b, a];
    const rel = `r${rng.int(2)}`, key = `${a}|${rel}|${b}`;
    if (keys.has(key)) continue;
    keys.add(key);
    edges.push({ label: rel, ref: { ord: "0", rel, src: { ...(nodes[a]!["ref"] as Wire) }, tgt: { ...(nodes[b]!["ref"] as Wire) } } });
  }
  edges.sort((x, y) => { const p = x["ref"] as { rel: string; src: Wire; tgt: Wire; ord: string }, q = y["ref"] as typeof p; return compareNodeRef(nodeRefFromWire(p.src), nodeRefFromWire(q.src)) || compareUtf8(p.rel, q.rel) || compareNodeRef(nodeRefFromWire(p.tgt), nodeRefFromWire(q.tgt)) || compareUtf8(p.ord, q.ord); });
  const coreScene = { address_scheme: "igs-addr/1", edges: edges.map((e) => ({ ...e })), graph: { directed, profile: "simple" }, igs: "IGS/1", nodes: nodes.map((x) => ({ ...x })), source: { artifact_sha256: "1".repeat(64), serialization_profile: "ison-v1" } };
  for (const x of nodes) {
    if (rng.int(2) === 0) x["role"] = rng.pick(ROLES);
    if (rng.int(2) === 0) x["emphasis"] = rng.pick(EMPHS);
    if (rng.int(2) === 0) x["ring"] = rng.pick(ROLES);
    if (rng.int(2) === 0) x["badge"] = badgeOf(rng, hostile);
    if (rng.int(2) === 0) x["display_label"] = hostile ? nonEmpty(hostileString(rng, 30)) : `D${rng.int(100)}`;
    if (rng.int(3) === 0) x["visibility"] = rng.pick(VIS);
  }
  for (const e of edges) {
    if (rng.int(2) === 0) e["role"] = rng.pick(ROLES);
    if (rng.int(2) === 0) e["emphasis"] = rng.pick(EMPHS);
    if (rng.int(2) === 0) e["display_label"] = hostile ? nonEmpty(hostileString(rng, 30)) : `e${rng.int(100)}`;
    if (rng.int(4) === 0) e["visibility"] = rng.pick(VIS);
  }
  // hull groups with members (any nesting among hulls), at most one single-member collapse group
  const groups: Record<string, unknown>[] = [];
  const ng = rng.int(5);
  for (let k = 0; k < ng; k++) {
    const members = nodes.map((x, i) => [x, i] as const).filter(() => rng.int(3) === 0).map(([x]) => ({ ...(x["ref"] as Wire) }));
    if (members.length === 0) members.push({ ...(nodes[rng.int(nodes.length)]!["ref"] as Wire) });
    members.sort((a, b) => compareNodeRef(nodeRefFromWire(a), nodeRefFromWire(b)));
    const g: Record<string, unknown> = { id: `g${String(k).padStart(2, "0")}`, intent: "hull", members };
    if (k > 0 && rng.int(2) === 0) g["parent"] = `g${String(rng.int(k)).padStart(2, "0")}`;
    if (rng.int(4) === 0) g["visibility"] = rng.pick(["collapsed", "hidden"]);
    groups.push(g);
  }
  if (rng.int(2) === 0) groups.push({ id: "z-collapse", intent: "collapse", members: [{ ...(nodes[0]!["ref"] as Wire) }] });
  const scene: Record<string, unknown> = { ...coreScene, edges, nodes, enrichments: R0, extensions: ["igs-igdm/1"] };
  if (groups.length > 0) scene["groups"] = groups;
  const sceneBytes = canonicalBytes(scene as never);
  const coreBytes = canonicalBytes(coreScene as never);
  const coords = (coreScene.nodes as { ref: Wire }[]).map((x) => ({ ref: x.ref, x: (rng.int(1_600_001) - 800_000) / 1000, y: (rng.int(1_200_001) - 600_000) / 1000 }));
  const lay = await computeFixedLayout(coreBytes, coords as never);
  const layoutText = new TextDecoder().decode(lay.layoutBytes).replace(await sha256Hex(coreBytes), await sha256Hex(sceneBytes));
  return buildEnrichedRenderModel(sceneBytes, new TextEncoder().encode(layoutText));
}

function randomIntent(m: RenderModel, rng: Rng): Intent {
  const el = () => (m.edges.length > 0 && rng.int(3) === 0 ? { edge: rng.pick(m.edges).ref } : { node: rng.pick(m.nodes).ref });
  switch (rng.int(7)) {
    case 0: return { type: "select", mode: rng.pick(["replace", "add", "toggle"] as const), targets: [el()] };
    case 1: return { type: "focus", target: el() };
    case 2: return { type: "set-hidden", targets: [el()], hidden: rng.int(3) !== 0 };
    case 3: return { type: "pan", dx: rng.int(200) - 100, dy: rng.int(200) - 100 };
    case 4: return { type: "zoom", factor_milli: 300 + rng.int(2000) };
    case 5: return { type: "fit" };
    default: return { type: "clear-selection" };
  }
}

/** Checks of SD01 and SD02 on one committed document of a renderer with igdm. */
function checkDocument(em: EnrichedRenderModel, svg: string, drawn: { nodes: unknown[]; edges: unknown[] }, state: ReturnType<typeof initialState>): void {
  const m = em.model;
  const ro = readSvgIgdm(svg);
  expect(ro.nodes.map((n) => n.address)).toEqual(drawn.nodes);
  expect(ro.edges.map((e) => e.address)).toEqual(drawn.edges);
  const plain = renderSvgDetailed(m, state), rich = renderSvgDetailed(m, state, { igdm: true });
  expect(rich.svg).toBe(svg);
  if (plain.fidelity.labels !== "elided" && rich.fidelity.labels !== "elided") expect(withoutLabels(strip(svg))).toEqual(withoutLabels(plain.svg.split("\n")));
  // hulls: exactly the reference hulls; every hull point is the centre of an effectively visible node, never of a hidden one only
  expect(ro.hulls.map((h) => h.d)).toEqual(hullsRef(em, state));
  const visible = new Set(ro.nodes.map((n) => `${n.cx} ${n.cy}`));
  for (const h of ro.hulls) { const t = h.d.replace(/ z$/, "").split(" ").filter((x) => x !== "M" && x !== "L"); for (let i = 0; i < t.length; i += 2) expect(visible.has(`${t[i]} ${t[i + 1]}`), h.d).toBe(true); }
  // every <text> decodes to dl / xs of its source
  const byRef = new Map(m.nodes.map((n, i) => [JSON.stringify(n.ref), i]));
  for (const n of ro.nodes) {
    const i = byRef.get(JSON.stringify(n.address))!;
    const h = em.nodeHints[i]!;
    if (n.label !== undefined) expect(n.label).toBe(dlRef(h.display_label ?? m.nodes[i]!.label));
    if (n.badge !== undefined) expect(n.badge).toBe(xsRef(h.badge!));
    if (h.badge === undefined) expect(n.badge).toBeUndefined();
    const c = centre(state, m.nodes[i]!.x, m.nodes[i]!.y);
    if (n.badge !== undefined) { expect(n.badge_x).toBe(fmtRef(c.X + 18_000_000n)); expect(n.badge_y).toBe(fmtRef(c.Y - 18_000_000n)); }
    expect(n.role).toBe(h.role === "neutral" ? undefined : h.role);
    expect(n.emphasis).toBe(h.emphasis === "none" ? undefined : h.emphasis);
    expect(n.ring).toBe(h.ring);
  }
  const eByRef = new Map(m.edges.map((e, j) => [JSON.stringify(e.ref), j]));
  for (const e of ro.edges) {
    const j = eByRef.get(JSON.stringify(e.address))!;
    const h = em.edgeHints[j]!;
    if (e.label !== undefined) expect(e.label).toBe(dlRef(h.display_label ?? m.edges[j]!.label));
    expect(e.role).toBe(h.role === "neutral" ? undefined : h.role);
    expect(e.emphasis).toBe(h.emphasis === "none" ? undefined : h.emphasis);
  }
}

async function runScript(em: EnrichedRenderModel, seed: number, steps: number): Promise<void> {
  const rng = lcg(seed);
  const r = createSvgRenderer({ svg: { igdm: true } });
  await r.initialize({ host: "headless", size: { width: 640, height: 480 }, reducedMotion: false });
  await r.loadScene(em.model);
  for (let k = 0; k <= steps; k++) {
    if (k > 0) { try { r.dispatch(randomIntent(em.model, rng)); } catch { /* a refused intent (a hidden target) leaves the state as it was */ } }
    const st = r.getState();
    checkDocument(em, r.svg(), r.probe().drawn, st);
  }
  await r.dispose();
}

/** SD01: random enriched models and intent scripts. */
export async function sd01(seed: number, steps = 12): Promise<void> { await runScript(await randomEnriched(seed), seed, steps); }
/** SD02: hostile display_label and badge strings. */
export async function sd02(seed: number, steps = 4): Promise<void> { await runScript(await randomEnriched(seed, true), seed + 1, steps); }
/** SD03: random core models (plain and hostile) with igdm true equal igdm absent. */
export async function sd03(seed: number): Promise<void> {
  for (const hostile of [false, true]) {
    const m = await randomModel(seed, { hostile });
    const s = initialState(m, { width: 640, height: 480 });
    expect(renderSvg(m, s, { igdm: true })).toBe(renderSvg(m, s));
    expect(renderSvg(m, s, { igdm: true, labels: false, idPrefix: "q" })).toBe(renderSvg(m, s, { labels: false, idPrefix: "q" }));
  }
}
