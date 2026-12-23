// The corpus runner of fixtures/oracles-svg-igdm (design 43 rev 2 section 17.9; the cell formats of its README and AMBIGUITIES A-01..A-12,
// accepted by erratum E-3). Every row is one test titled by its id (the strict mutation harness scripts/mutate-igdm.mjs reads the titles).
// SU09 (the IGR/1 kit run) is in the slow suite (test/slow/oracles-svg-igdm-heavy.test.ts); SD rows run a few seeds here, more there.
import { createHash } from "node:crypto";
import { readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { IgrError, effectiveVisibility, initialState, serializeState, type RenderModel } from "isongraph-visualize-renderer-core";
import { canonicalBytesSigned, type CJValue } from "isongraph-visualize-scene-core/primitives";
import * as impl from "../src/index.js";
import { accessibilityUnchanged, projectionLaw } from "./igdm-laws.js";
import { sd01, sd02, sd03 } from "./igdm-diff.js";
import {
  DOC_GROUPS, IGDM_DIR, centre, core, dlRef, enriched, fmtRef, hullsRef, igdmBytes, igdmJson, igdmRows, igdmText, isEnrichedDoc, rowInputs, xsRef, type IgdmRow,
} from "./igdm-helpers.js";

const rows = igdmRows();
const sha = (b: Uint8Array | string): string => createHash("sha256").update(b).digest("hex");
const code = (e: unknown): string => (e instanceof IgrError ? `${e.code}/${e.reason ?? ""}` : `other:${e instanceof Error ? e.message : String(e)}`);
const cj = (v: unknown): Uint8Array => canonicalBytesSigned(v as CJValue);
const dec = (b: Uint8Array): string => new TextDecoder().decode(b);
const FAMILIES: Record<string, number> = { SE: 18, SC: 10, SP: 4, SS: 8, SH: 3, SL: 10, SO: 10, SU: 9, SR: 13, SD: 3 };
const TIERS: Record<string, string[]> = { SE: ["both"], SC: ["both", "core"], SP: ["both"], SS: ["both"], SH: ["both"], SL: ["core", "both"], SO: ["core"], SU: ["subject"], SR: ["core"], SD: ["subject"] };
const PREFIXES = ["scenes/", "layouts/", "states/", "svg/", "json/", "bad/", "../oracles/", "../oracles-igl/", "../oracles-igl-igdm/scenes/", "../oracles-igl-igdm/layouts/", "../oracles-igr-igdm/scenes/", "../oracles-igr-igdm/layouts/", "../oracles-igr-igdm/states/", "../oracles-svg/svg/", "../oracles-svg/states/", "../oracles-svg/json/"];
/** The SU step keys of the corpus README ("SU scripts", A-02), per op: any other key is a corpus problem (audit F-08). */
const OP_KEYS: Record<string, string[]> = {
  initialize: ["op", "size"], loadScene: ["op", "scene", "layout", "build", "initial"], svg: ["op", "expect_svg"], getState: ["op", "expect_state"],
  probe: ["op", "expect_fidelity"], export: ["op", "arg", "expect_media_type", "expect_bytes"], manifest: ["op", "expected"], "chk-cap": ["op", "expect"],
};
const OPS = Object.keys(OP_KEYS);
const SCRIPT_KEYS = ["subject_options", "steps", "also"];
const HEAVY = new Set(["SU09"]);

/** Every path a row names (cells and the path-valued members of its input), for the prefix check. */
function pathsOf(row: IgdmRow): string[] {
  const out = [row.scene, row.layout, row.expected].filter((p) => p !== "");
  const walk = (v: unknown, key = ""): void => {
    if (typeof v === "string") { if (["state", "svg", "expected", "scene", "layout", "expect_svg", "expect_state", "expect_bytes"].includes(key) && /\//.test(v)) out.push(v); return; }
    if (Array.isArray(v)) { for (const x of v) walk(x, key); return; }
    if (typeof v === "object" && v !== null) for (const [k, x] of Object.entries(v)) walk(x, k);
  };
  if (/^[{[]/.test(row.input)) walk(JSON.parse(row.input));
  return out;
}

describe("corpus integrity (section 17.9)", () => {
  it("SHA256SUMS verifies every file it lists, and every .sha256 file its file", () => {
    const bad: string[] = [];
    for (const line of igdmText("SHA256SUMS").split("\n").filter((l) => l !== "")) {
      const m = /^([0-9a-f]{64}) \*(.+)$/.exec(line);
      if (!m) { bad.push(`malformed: ${line}`); continue; }
      if (sha(igdmBytes(m[2]!)) !== m[1]) bad.push(m[2]!);
      if (m[2]!.endsWith(".sha256")) { const target = m[2]!.replace(/\.sha256$/, ".json"); if (igdmText(m[2]!) !== sha(igdmBytes(target)) + "\n") bad.push(`${m[2]} does not match ${target}`); }
    }
    expect(bad).toEqual([]);
    console.log(`[oracles-svg-igdm] SHA256SUMS digest ${sha(igdmBytes("SHA256SUMS"))} (DRAFT corpus, not pinned)`);
  });
  it("88 rows; per family SE 18, SC 10, SP 4, SS 8, SH 3, SL 10, SO 10, SU 9, SR 13, SD 3; known tiers; ids unique", () => {
    expect(rows).toHaveLength(88);
    const by: Record<string, number> = {};
    for (const r of rows) by[r.group] = (by[r.group] ?? 0) + 1;
    expect(by).toEqual(FAMILIES);
    expect(new Set(rows.map((r) => r.id)).size).toBe(88);
    for (const r of rows) { expect(r.id.slice(0, 2), r.id).toBe(r.group); expect(TIERS[r.group], `${r.id} tier ${r.tier}`).toContain(r.tier); }
  });
  it("SHA256SUMS lists every corpus file outside tools/ and nothing else (audit F-08)", () => {
    const walk = (d: string): string[] => readdirSync(join(IGDM_DIR, d)).flatMap((f) => { const rel = d === "" ? f : `${d}/${f}`; return statSync(join(IGDM_DIR, rel)).isDirectory() ? walk(rel) : [rel]; });
    const files = walk("").filter((f) => !f.startsWith("tools/") && f !== "SHA256SUMS").sort();
    const listed = igdmText("SHA256SUMS").split("\n").filter((l) => l !== "").map((l) => l.slice(66)).sort();
    expect(listed).toEqual(files);
  });
  it("every path starts with an allowed prefix; every SU op, step key and value is known", () => {
    for (const r of rows) for (const p of pathsOf(r)) expect(PREFIXES.some((x) => p.startsWith(x)), `${r.id}: ${p}`).toBe(true);
    for (const r of rows.filter((x) => x.group === "SU" && x.id !== "SU01" && x.id !== "SU09")) {
      const inp = JSON.parse(r.input) as Record<string, unknown> & { steps: Record<string, unknown>[]; also?: (Record<string, unknown> & { steps: Record<string, unknown>[] })[] };
      for (const sc of [inp, ...(inp.also ?? [])]) for (const k of Object.keys(sc)) expect(SCRIPT_KEYS, `${r.id}: script key ${k}`).toContain(k);
      for (const s of [...inp.steps, ...(inp.also ?? []).flatMap((a) => a.steps)]) checkStep(s, r.id);
    }
  });
});

/** An SU step: a known op, only that op's keys, and the closed values of `initial` and `build` (audit F-08). */
function checkStep(s: Record<string, unknown>, where: string): void {
  const op = String(s["op"]);
  expect(OPS, `${where}: op ${op}`).toContain(op);
  for (const k of Object.keys(s)) expect(OP_KEYS[op], `${where}: ${op} key ${k}`).toContain(k);
  if ("initial" in s) expect(s["initial"], `${where}: initial`).toBe("initial");
  if ("build" in s) expect(s["build"], `${where}: build`).toBe("core");
}

// ---- document rows -------------------------------------------------------------------------------------------------------------------
async function docRow(row: IgdmRow): Promise<void> {
  const { input, model, state } = await rowInputs(row);
  const options = input.options;
  if (row.error) {
    let got = "none";
    try { impl.renderSvg(model, state, options as never); } catch (e) { got = code(e); }
    expect(got, "renderSvg error").toBe(row.error);
    return;
  }
  const want = igdmText(row.expected);
  const r = impl.renderSvgDetailed(model, state, options as never);
  expect(r.svg, "renderSvgDetailed").toBe(want);
  expect(impl.renderSvg(model, state, options as never), "renderSvg").toBe(want);
  const ef = input.expect_fidelity;
  if (ef) expect({ labels: r.fidelity.labels, edge_labels: r.fidelity.edge_labels, label_units: r.label_units }, "fidelity").toEqual(ef);
  expect(r.bytes).toBe(new TextEncoder().encode(want).length);
  const lines: string[] = [];
  const w = impl.writeSvg(model, state, options as never, (l) => { lines.push(l); });
  expect(lines.join(""), "writeSvg").toBe(want);
  expect(w.bytes).toBe(r.bytes);
  expect(lines.every((l) => l.endsWith("\n") && l.indexOf("\n") === l.length - 1)).toBe(true);
  if (row.tier === "both") {
    const rr = impl.createSvgRenderer(options === undefined ? undefined : { svg: options as never });
    await rr.initialize({ host: "headless", size: input.size, reducedMotion: false });
    await rr.loadScene(model, state);
    expect(rr.svg(), "subject svg()").toBe(want);
    if (ef) { const f = rr.probe().fidelity; expect({ labels: f.labels, edge_labels: f.edge_labels }, "probe().fidelity").toEqual({ labels: ef.labels, edge_labels: ef.edge_labels }); }
    await rr.dispose();
  }
  if (isEnrichedDoc(want)) { await projectionLaw(row); if (row.group === "SE" || row.group === "SS") await accessibilityUnchanged(row); }
}

// ---- SU rows (README "SU scripts", A-02) -----------------------------------------------------------------------------------------------
interface Step { op: string; size?: { width: number; height: number }; scene?: string; layout?: string; build?: string; initial?: string; expect_svg?: string; expect_state?: string; expect_fidelity?: unknown; arg?: string; expect_media_type?: string; expect_bytes?: string; expected?: string; expect?: string }
interface Script { subject_options?: unknown; steps: Step[]; also?: Script[] }

async function script(s: Script): Promise<void> {
  const r = impl.createSvgRenderer(s.subject_options as never);
  let size = { width: 900, height: 600 };
  let model: RenderModel | undefined;
  for (const [i, st] of s.steps.entries()) {
    const where = `step ${i + 1} (${st.op})`;
    checkStep(st as unknown as Record<string, unknown>, where);
    switch (st.op) {
      case "initialize": size = st.size!; await r.initialize({ host: "headless", size, reducedMotion: false }); break;
      case "loadScene": {
        model = st.build === "core" ? await core(st.scene!, st.layout!) : (await enriched(st.scene!, st.layout!)).model;
        await r.loadScene(model, st.initial === "initial" ? initialState(model, size) : undefined);
        break;
      }
      case "svg": expect(r.svg(), where).toBe(igdmText(st.expect_svg!)); break;
      case "getState": expect(dec(serializeState(model!, r.getState())), where).toBe(igdmText(st.expect_state!)); break;
      case "probe": expect(r.probe().fidelity, where).toEqual(st.expect_fidelity); break;
      case "export": {
        const ex = await r.export(st.arg as never);
        expect(ex.media_type, where).toBe(st.expect_media_type);
        expect(sha(ex.bytes), where).toBe(sha(igdmBytes(st.expect_bytes!)));
        break;
      }
      case "manifest": expect(dec(cj(r.manifest)), where).toBe(igdmText(st.expected!)); break;
      case "chk-cap": expect(dec(cj(r.manifest)) === dec(cj(impl.svgManifest("headless", s.subject_options as never))) ? "pass" : "fail", where).toBe(st.expect); break;
      default: throw new Error(`unknown op ${st.op}`);
    }
  }
  await r.dispose();
}
async function suRow(row: IgdmRow): Promise<void> {
  const input = JSON.parse(row.input) as Record<string, unknown>;
  if (input["call"] === "svgManifest") {
    for (const c of [input, ...((input["also"] as Record<string, unknown>[]) ?? [])]) expect(dec(cj(impl.svgManifest(c["host"] as never, c["options"] as never))), String(c["host"])).toBe(igdmText(c["expected"] as string));
    return;
  }
  const s = input as unknown as Script;
  await script(s);
  for (const a of s.also ?? []) await script(a);
}

// ---- SR rows -----------------------------------------------------------------------------------------------------------------------------
/** agrees_with_model of SR01 (A-07): the readout against the row's model, hints and state, derived independently of the writer. */
async function agrees(ro: ReturnType<typeof impl.readSvgIgdm>, row: IgdmRow): Promise<boolean> {
  const { model, em, state } = await rowInputs(row);
  if (!em) return false;
  const vis = effectiveVisibility(model, state);
  const visN = model.nodes.filter((n) => vis.nodes[n.index]), visE = model.edges.filter((e) => vis.edges[e.index]);
  if (ro.nodes.length !== visN.length || ro.edges.length !== visE.length || ro.directed !== model.directed) return false;
  const selN = new Set(state.selection.nodes.map((n) => JSON.stringify(n))), selE = new Set(state.selection.edges.map((e) => JSON.stringify(e)));
  const foc = state.focus ? JSON.stringify("node" in state.focus ? state.focus.node : state.focus.edge) : undefined;
  const tok = (v: string, none: string): string | undefined => (v === none ? undefined : v);
  for (let i = 0; i < visN.length; i++) {
    const n = visN[i]!, r = ro.nodes[i]!, h = em.nodeHints[n.index]!, c = centre(state, n.x, n.y), ci = model.categories.indexOf(n.category);
    if (JSON.stringify(r.address) !== JSON.stringify(n.ref) || r.name !== xsRef(`${n.category} ${n.label}`) || r.selected !== selN.has(JSON.stringify(n.ref)) || r.focused !== (foc === JSON.stringify(n.ref))) return false;
    if (r.cx !== fmtRef(c.X) || r.cy !== fmtRef(c.Y) || r.category_class !== (ci < 8 ? `igr-k${ci}` : "igr-kx")) return false;
    if (r.role !== tok(h.role, "neutral") || r.emphasis !== tok(h.emphasis, "none") || r.ring !== h.ring) return false;
    if (r.label !== undefined && r.label !== dlRef(h.display_label ?? n.label)) return false;
    if (r.badge !== undefined && (h.badge === undefined || r.badge !== xsRef(h.badge) || r.badge_x !== fmtRef(c.X + 18_000_000n) || r.badge_y !== fmtRef(c.Y - 18_000_000n))) return false;
    if (h.badge === undefined && r.badge !== undefined) return false;
  }
  for (let j = 0; j < visE.length; j++) {
    const e = visE[j]!, r = ro.edges[j]!, h = em.edgeHints[e.index]!;
    if (JSON.stringify(r.address) !== JSON.stringify(e.ref) || r.name !== xsRef(e.label) || r.selected !== selE.has(JSON.stringify(e.ref)) || r.focused !== (foc === JSON.stringify(e.ref)) || r.marker !== model.directed) return false;
    if (r.description !== xsRef(`${model.nodes[e.src]!.label} ${e.ref.rel} ${model.nodes[e.tgt]!.label}`)) return false;
    if (r.role !== tok(h.role, "neutral") || r.emphasis !== tok(h.emphasis, "none")) return false;
    if (r.label !== undefined && r.label !== dlRef(h.display_label ?? e.label)) return false;
  }
  return JSON.stringify(ro.hulls.map((x) => x.d)) === JSON.stringify(hullsRef(em, state));
}
async function srRow(row: IgdmRow): Promise<void> {
  const input = JSON.parse(row.input) as { reader: "readSvg" | "readSvgIgdm"; svg?: string; documents?: string[] };
  if (row.id === "SR01") {
    const want = igdmJson(row.expected) as { row: string; nodes: number; edges: number; hulls: number; agrees_with_model: boolean; readout_sha256: string }[];
    expect(want.map((w) => w.row)).toEqual(input.documents);
    for (const w of want) {
      const r = rows.find((x) => x.id === w.row)!;
      const ro = impl.readSvgIgdm(igdmText(r.expected));
      expect({ nodes: ro.nodes.length, edges: ro.edges.length, hulls: ro.hulls.length }, w.row).toEqual({ nodes: w.nodes, edges: w.edges, hulls: w.hulls });
      expect(await agrees(ro, r), `${w.row} agrees_with_model`).toBe(w.agrees_with_model);
      expect(sha(cj(JSON.parse(JSON.stringify(ro)))), `${w.row} readout projection digest`).toBe(w.readout_sha256);
    }
    return;
  }
  let got = "none";
  try { impl[input.reader](igdmText(input.svg!)); } catch (e) { got = code(e); }
  expect(got, `${input.reader}(${input.svg})`).toBe(row.error);
}

// ---- dispatch ------------------------------------------------------------------------------------------------------------------------------
export async function runIgdmRow(row: IgdmRow): Promise<void> {
  if (DOC_GROUPS.includes(row.group)) return docRow(row);
  if (row.group === "SU") return suRow(row);
  if (row.group === "SR") return srRow(row);
  if (row.group === "SD") { const f = { SD01: sd01, SD02: sd02, SD03: sd03 }[row.id as "SD01"]!; for (const s of [1, 2, 3]) await f(s); return; }
  throw new Error(`unknown group ${row.group}`);
}

for (const t of ["core", "both", "subject"]) {
  describe(`oracles-svg-igdm rows, tier ${t}`, () => {
    for (const row of rows.filter((r) => r.tier === t && !HEAVY.has(r.id))) it(`${row.id}${row.error ? ` -> ${row.error}` : ""}`, async () => { await runIgdmRow(row); });
  });
}
