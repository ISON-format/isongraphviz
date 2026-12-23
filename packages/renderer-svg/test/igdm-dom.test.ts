// OD-8 step 3 (design 43 rev 2): the DOM adapter's part, on the minimal fake DOM (test/fake-dom.ts): T-12 (mounting, the provenance element,
// setVerificationLabel and its per-load binding, hull presses), T-06 (OD-24: no verification status in any byte) and the adapter half of T-09.
import { describe, expect, it } from "vitest";
import { createDomSvgRenderer, setVerificationLabel } from "../src/dom/index.js";
import { createSvgRenderer, readSvgIgdm, svgManifest } from "../src/index.js";
import type { RenderModel, SemanticState } from "isongraph-visualize-renderer-core";
import { initialEnrichedState } from "isongraph-visualize-renderer-core/enriched";
import { FakeDoc, type FakeNode, env } from "./fake-dom.js";
import { errOf, o1 } from "./helpers.js";
import { E1, R1, SIZE, enriched, igdmRows, rowInputs } from "./igdm-helpers.js";

async function mount(opts: unknown, model?: RenderModel, initial?: SemanticState) {
  const doc = new FakeDoc();
  const host = doc.createElement("div");
  doc.body.appendChild(host);
  const r = createDomSvgRenderer(opts as never);
  await r.initialize(env(host));
  if (model) await r.loadScene(model, initial);
  return { r, host, doc };
}
const prov = (host: FakeNode): FakeNode | undefined => host.children.find((c) => c.tag === "p");
const label = (host: FakeNode): string | undefined => prov(host)?.textContent;
const IGDM = { svg: { igdm: true } };

describe("T-12 DOM adapter: provenance element, setVerificationLabel per load, hull presses (sections 12, 13)", () => {
  it("an enriched document mounts under igdm; the provenance <p> follows the SVG and precedes the status div, unverified by default", async () => {
    const em = await enriched(E1.scene, E1.layout);
    const { host } = await mount(IGDM, em.model);
    expect(host.children.map((c) => c.tag)).toEqual(["svg", "p", "div"]);
    const p = prov(host)!;
    expect(p.getAttribute("class")).toBe("igr-provenance");
    expect(p.getAttribute("data-igr-verification")).toBe("unverified");
    expect(p.textContent).toBe("Presentation hints: unverified");
    const svg = host.children[0]!;
    expect(svg.getAttribute("data-igr-svg")).toBe("igr-svg-igdm/1");
    expect(svg.all().some((n) => n.attrs.has("data-igr-verification") || (n.getAttribute("class") ?? "").includes("igr-provenance"))).toBe(false);
    const hulls = svg.all().filter((n) => n.getAttribute("class") === "igr-hulls");
    expect(hulls).toHaveLength(1);
    expect(hulls[0]!.getAttribute("aria-hidden")).toBe("true");
  });
  it("without the status div the element is the last child; it is never inside the SVG", async () => {
    const em = await enriched(E1.scene, E1.layout);
    const { host } = await mount({ ...IGDM, liveRegion: "none" }, em.model);
    expect(host.children.map((c) => c.tag)).toEqual(["svg", "p"]);
  });
  it("setVerificationLabel validation: a non-adapter is SCHEMA, a non-model NOT_A_RENDER_MODEL, any other label INVALID_VALUE", async () => {
    const em = await enriched(E1.scene, E1.layout);
    const { r } = await mount(IGDM, em.model);
    for (const x of [createSvgRenderer(), {}, null, undefined, { ...r }]) expect(errOf(() => setVerificationLabel(x as never, em.model, "verified")), String(x)).toBe("INVALID_INPUT/SCHEMA");
    for (const m of [{ ...em.model }, null, em, "x"]) expect(errOf(() => setVerificationLabel(r, m as never, "verified"))).toBe("INVALID_INPUT/NOT_A_RENDER_MODEL");
    for (const l of ["VERIFIED", "", "yes", undefined, true]) expect(errOf(() => setVerificationLabel(r, em.model, l as never)), String(l)).toBe("INVALID_INPUT/INVALID_VALUE");
    expect(errOf(() => setVerificationLabel({} as never, {} as never, "x" as never))).toBe("INVALID_INPUT/SCHEMA"); // first failure wins
    expect(errOf(() => setVerificationLabel(r, {} as never, "x" as never))).toBe("INVALID_INPUT/NOT_A_RENDER_MODEL"); // the model before the label (audit F-06)
  });
  it("the binding is per load: verified for A; loadScene(B) and a reload of A reset it; a binding for B while A is mounted shows unverified", async () => {
    const a = (await enriched(E1.scene, E1.layout)).model, b = (await enriched(R1.scene, R1.layout)).model;
    const { r, host } = await mount(IGDM, a);
    setVerificationLabel(r, a, "verified");
    expect(label(host)).toBe("Presentation hints: verified");
    expect(prov(host)!.getAttribute("data-igr-verification")).toBe("verified");
    r.dispatch({ type: "select", mode: "replace", targets: [{ node: a.nodes[0]!.ref }] });
    expect(label(host)).toBe("Presentation hints: verified"); // kept through a commit
    await r.loadScene(b);
    expect(label(host)).toBe("Presentation hints: unverified");
    await r.loadScene(a);
    expect(label(host)).toBe("Presentation hints: unverified");
    setVerificationLabel(r, a, "verified");
    expect(label(host)).toBe("Presentation hints: verified");
    setVerificationLabel(r, a, "unverified");
    expect(label(host)).toBe("Presentation hints: unverified");
    setVerificationLabel(r, b, "verified");
    expect(label(host)).toBe("Presentation hints: unverified");
    expect(prov(host)!.getAttribute("data-igr-verification")).toBe("unverified");
  });
  it("the binding is cleared at the loadScene call, before the load runs", async () => {
    const a = (await enriched(E1.scene, E1.layout)).model;
    const { r, host } = await mount(IGDM, a);
    const p = r.loadScene(a);
    setVerificationLabel(r, a, "verified"); // after the call: binds the reload
    await p;
    expect(label(host)).toBe("Presentation hints: verified");
    const p2 = r.loadScene(a);
    await p2;
    expect(label(host)).toBe("Presentation hints: unverified");
  });
  it("the element is refreshed at the loadScene call (audit F-06): unverified before the load settles, and after a load that rejects", async () => {
    const a = (await enriched(E1.scene, E1.layout)).model;
    const { r, host } = await mount(IGDM, a);
    setVerificationLabel(r, a, "verified");
    const p = r.loadScene(a);
    expect(label(host)).toBe("Presentation hints: unverified");
    await p;
    setVerificationLabel(r, a, "verified");
    expect(label(host)).toBe("Presentation hints: verified");
    await expect(r.loadScene({} as never)).rejects.toThrow();
    expect(label(host)).toBe("Presentation hints: unverified");
  });
  it("no element for a core model, or with igdm off; it disappears when a core model replaces an enriched one", async () => {
    const { model } = await o1();
    const em = await enriched(E1.scene, E1.layout);
    expect(prov((await mount(IGDM, model)).host)).toBeUndefined();
    expect(prov((await mount({}, em.model)).host)).toBeUndefined();
    expect(prov((await mount({ svg: { igdm: false } }, em.model)).host)).toBeUndefined();
    const { r, host } = await mount(IGDM, em.model);
    expect(prov(host)).toBeDefined();
    await r.loadScene(model);
    expect(prov(host)).toBeUndefined();
    expect(host.children.map((c) => c.tag)).toEqual(["svg", "div"]);
  });
  it("dispose removes the element and drops the binding; a disposed adapter ignores setVerificationLabel", async () => {
    const em = await enriched(E1.scene, E1.layout);
    const { r, host } = await mount(IGDM, em.model);
    setVerificationLabel(r, em.model, "verified");
    await r.dispose();
    expect(prov(host)).toBeUndefined();
    expect(() => setVerificationLabel(r, em.model, "verified")).not.toThrow();
    expect(prov(host)).toBeUndefined();
  });
  it("a press on a hull falls through to hitTest: on a node centre it selects the node, elsewhere it clears", async () => {
    const em = await enriched(E1.scene, E1.layout);
    const { r, host } = await mount(IGDM, em.model);
    const hull = host.children[0]!.all().find((n) => n.getAttribute("class") === "igr-hull")!;
    expect(hull).toBeDefined();
    host.fire("pointerdown", { target: hull, clientX: 32.072, clientY: 193.6, isPrimary: true, button: 0 });
    expect(r.getState().selection.nodes).toEqual([em.model.nodes[0]!.ref]);
    const hull2 = host.children[0]!.all().find((n) => n.getAttribute("class") === "igr-hull")!;
    host.fire("pointerdown", { target: hull2, clientX: 450, clientY: 20, isPrimary: true, button: 0 });
    expect(r.getState().selection.nodes).toEqual([]);
  });
  it("T-09 (adapter half): the DOM adapter seeds initialEnrichedState for an enriched model, whatever igdm", async () => {
    const em = await enriched(R1.scene, R1.layout);
    for (const o of [{}, IGDM]) {
      const { r } = await mount(o, em.model);
      expect(r.getState()).toEqual(initialEnrichedState(em, SIZE));
      await r.dispose();
    }
  });
});

describe("T-06 OD-24: the verification label never reaches a document, manifest, probe or readout", () => {
  for (const row of igdmRows().filter((x) => x.group === "SE")) {
    it(row.id, async () => {
      const { input, model, state } = await rowInputs(row);
      const docs: string[] = [];
      for (const bind of [undefined, "verified", "unverified"] as const) {
        const { r, host } = await mount({ svg: input.options }, model, state);
        if (bind) setVerificationLabel(r, model, bind);
        const svg = r.svg();
        docs.push(svg);
        expect(svg).not.toContain("verif");
        expect(host.children[0]!.all().some((n) => [...n.attrs.keys()].some((k) => k.includes("verif")))).toBe(false);
        expect(JSON.stringify(r.probe())).not.toContain("verif");
        expect(JSON.stringify(r.manifest)).not.toContain("verif");
        expect(JSON.stringify(readSvgIgdm(svg))).not.toContain("verif");
        await r.dispose();
      }
      expect(docs[1]).toBe(docs[0]);
      expect(docs[2]).toBe(docs[0]);
      expect(JSON.stringify(svgManifest("dom", { svg: { igdm: true } }))).not.toContain("verif");
    });
  }
});
