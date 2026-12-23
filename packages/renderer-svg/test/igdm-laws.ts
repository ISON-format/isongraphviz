// The checks of design 43 section 16 T-04 (projection and strip law, with erratum E-1) and T-16 (accessibility unchanged) on one enriched document
// row of fixtures/oracles-svg-igdm, shared by the inline tests (test/igdm.test.ts) and the corpus runner (test/oracles-svg-igdm.test.ts).
import { expect } from "vitest";
import { createSvgRenderer, pickElement, readSvg, readSvgIgdm, renderSvg, renderSvgDetailed } from "../src/index.js";
import { SIZE, a11yTexts, accessibleNames, rowInputs, strip, withoutLabels, type IgdmRow } from "./igdm-helpers.js";

const env = (size = SIZE) => ({ host: "headless", size, reducedMotion: false });
/** T-04 (a)-(c) on one enriched document row (shared with the corpus runner). */
export async function projectionLaw(row: IgdmRow): Promise<void> {
  const { input, model, em, state } = await rowInputs(row);
  const opts = { ...(input.options ?? {}) } as Record<string, unknown>;
  const enrichedDoc = renderSvgDetailed(model, state, opts as never);
  delete opts["igdm"];
  const plain = renderSvgDetailed(model, state, opts as never);
  // (a) igdm absent: igr-svg/1, accepted by readSvg
  expect(plain.svg).not.toContain("igr-svg-igdm/1");
  expect(() => readSvg(plain.svg)).not.toThrow();
  // (b) the strip law, label lines removed from both documents (erratum E-1: only where neither document elides)
  if (enrichedDoc.fidelity.labels !== "elided" && plain.fidelity.labels !== "elided") {
    expect(withoutLabels(strip(enrichedDoc.svg))).toEqual(withoutLabels(plain.svg.split("\n")));
    // second clause (audit F-09): with nothing elided the budget covers both documents, so every element WITHOUT a display_label draws the same text
    const a = readSvgIgdm(enrichedDoc.svg), b = readSvg(plain.svg);
    a.nodes.forEach((n, i) => { const k = model.nodes.findIndex((x) => JSON.stringify(x.ref) === JSON.stringify(n.address)); if (em!.nodeHints[k]!.display_label === undefined) expect(n.label, `node ${i} label text`).toBe(b.nodes[i]!.label); });
    a.edges.forEach((e, j) => { const k = model.edges.findIndex((x) => JSON.stringify(x.ref) === JSON.stringify(e.address)); if (em!.edgeHints[k]!.display_label === undefined) expect(e.label, `edge ${j} label text`).toBe(b.edges[j]!.label); });
  }
  // (c) RT-A and RT-B on the enriched document
  const ro = readSvgIgdm(enrichedDoc.svg);
  const r = createSvgRenderer(); // probe().drawn does not depend on the svg options (and a renderer refuses a label budget of 0, SL06)
  await r.initialize(env(input.size));
  await r.loadScene(model, state);
  const drawn = r.probe().drawn;
  expect(ro.nodes.map((n) => n.address)).toEqual(drawn.nodes);
  expect(ro.edges.map((e) => e.address)).toEqual(drawn.edges);
  for (const n of ro.nodes) expect(pickElement(model, state, ro.idPrefix, { targetId: n.id })).toEqual({ node: n.address });
  for (const e of ro.edges) expect(pickElement(model, state, ro.idPrefix, { targetId: e.id })).toEqual({ edge: e.address });
  await r.dispose();
}
/** T-16 on one enriched document row (shared with the corpus runner). */
export async function accessibilityUnchanged(row: IgdmRow): Promise<void> {
  const { input, model, state } = await rowInputs(row);
  const opts = { ...(input.options ?? {}) } as Record<string, unknown>;
  const doc = renderSvg(model, state, opts as never);
  delete opts["igdm"];
  const plain = renderSvg(model, state, opts as never);
  expect(a11yTexts(doc)).toEqual(a11yTexts(plain));
  const ro = readSvgIgdm(doc);
  expect([...ro.nodes.map((n) => n.name), ...ro.edges.map((e) => e.name)]).toEqual(accessibleNames(model, state));
}

