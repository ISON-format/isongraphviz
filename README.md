# ISONGraph Visualize

[![test](https://github.com/ISON-format/isongraphviz/actions/workflows/test.yml/badge.svg?branch=main)](https://github.com/ISON-format/isongraphviz/actions/workflows/test.yml)

A reusable, domain-neutral graph visualization pipeline, built in verifiable stages:

```
source (ISON text) -> IGS/1 scene -> IGL/1 layout -> render model -> SVG | display list -> Canvas | WebGL -> interaction, accessibility, export
      scene-core        scene-core     layout-core     renderer-core   renderer-svg   display-list,         interaction-core, a11y-companion,
                                       (stable-layout-core, lod-core)                 renderer-canvas,      export-core
                                                                                      renderer-webgl
```

Optional IGDM data (roles, emphasis, badges, groups, declared visibility, level-of-detail and accessibility hints, layout intent) enters as a separately qualified extension, `igs-igdm/1`: `igdm-core` verifies enriched scenes, `layout-igdm` binds layouts to them, `renderer-core` carries the hints in the `igr-model/2` render model, `renderer-svg` draws them when asked (`svg: { igdm: true }`, DRAFT), and `lod-core` turns IGDM groups, declared collapse, `lod_min` levels and hidden groups into level-of-detail data (`isongraph-visualize-lod-core/enriched`, DRAFT). A scene without IGDM data is byte-identical whether or not the extension is used.

Every stage is deterministic and byte-exact: the same input always gives the same bytes and the same SHA-256, a layout is bound to the scene it was computed for by a hash derived from verified scene bytes, and every element keeps a typed address back to its place in the source, so a click, a keyboard move or a screen-reader announcement can be mapped to the source text it came from. There is no second ISON parser: sources are read with the published [`ison-ts`](https://www.npmjs.com/package/ison-ts) and [`ison-graph-ts`](https://www.npmjs.com/package/ison-graph-ts) packages.

**Status in one paragraph.** The scene (IGS/1) and layout (IGL/1) contracts are frozen, published in [`docs/specs`](docs/specs) and checked against independent oracle corpora. Everything above them (level of detail, stable layout, the three renderers, interaction, accessibility, export, and the optional IGDM extension) is implemented and tested but its contracts are **DRAFT**: the specifications for those packages are not in this repository, each package's README describes what it does, and the expected bytes of their oracle corpora may still change. Nothing is published to npm.

## What is here

All packages are private, version `0.0.0`, and depend on each other by path (`file:../...`); use them from a checkout. Test counts are the fast suite / the slow suite, as of the last full run.

| Path | What it is | Status | Tests |
|---|---|---|---|
| `packages/scene-core` | IGS/1 scene compiler: `compileScene`, `verifyScene`, address resolution in the source and in the scene | done, frozen contract | 279 |
| `packages/layout-core` | IGL/1 layout contract: `computeForceLayout`, `computeFixedLayout`, `computeLayout`, `verifyLayout`, `bindLayout`, `verifyReproducible` | done, frozen contract | 282 |
| `packages/stable-layout-core` | IGLS/1 stable and incremental layout | implemented, DRAFT | 203 |
| `packages/lod-core` | IGLOD/1 generic semantic level of detail (collapse, aggregate, label policy); a `./enriched` subpath for `igs-igdm/1` scenes: group catalog, declared initial collapse, `lod_min` level filter, declared-hidden groups and aggregate glyph rule | implemented, DRAFT | 301 |
| `packages/igdm-core` | `igs-igdm/1` optional IGDM extension: `verifyEnrichedScene`, groups and layout intent; a table-free `./scene` subpath | implemented, DRAFT | 125 |
| `packages/layout-igdm` | binds IGL/1 layouts to `igs-igdm/1` scenes (`bindEnrichedLayout`); no `layout-core` change | implemented, DRAFT | 54 |
| `packages/renderer-core` | IGR/1 renderer contract, render model, conformance kit, `placeLabels` (LP/1 deterministic label placement), the `igr-model/2` enriched render model (`./enriched`, `./enrichment`), and `./headless-enriched`, a headless renderer that starts enriched models with their declared-hidden elements hidden | implemented, DRAFT | 631 / 157 |
| `packages/renderer-svg` | IGR-SVG/1 SVG renderer (and a DOM adapter); opt-in `igr-svg-igdm/1` documents that draw IGDM hints (roles, emphasis, rings, badges, display labels, group hulls) for enriched models | implemented, DRAFT | 714 / 262 |
| `packages/display-list` | IGR-DL/1 display list, pick buffer, Canvas replay stream, cross-renderer readouts | implemented, DRAFT | 462 / 40 |
| `packages/renderer-canvas` | IGR-CV/1 Canvas 2D renderer | implemented, DRAFT | 251 / 226 |
| `packages/renderer-webgl` | IGR-GL/1 WebGL2 renderer | implemented, DRAFT | 414 / 327 |
| `packages/cross-check` | XR-1 three-way check that SVG, Canvas and WebGL agree (tests and scripts only) | implemented, DRAFT | 159 / 60 |
| `packages/interaction-core` | IGR-IA/1 input layer: gestures, key bindings, keyboard graph navigation, lasso | implemented, DRAFT | 495 / 211 |
| `packages/a11y-companion` | accessible companion (tree, live text, DOM plan), accessibility gate | implemented, DRAFT | 276 / 211 |
| `packages/export-core` | export bundles with an integrity manifest, PNG binding chunk, headless rendering, and the interactive playground demo | implemented, DRAFT | 402 / 1 |
| `packages/bench` | performance evidence harness and [reference results](packages/bench/RESULTS.md); evidence only, not a pass/fail suite | evidence | 86 |
| `docs/specs` | the public editions of the frozen specifications: [IGS/1 (scene)](docs/specs/IGS-1.md) and [IGL/1 (layout)](docs/specs/IGL-1.md) | frozen | |
| `docs/conformance` | [how to verify the corpora and an independent implementation](docs/conformance/README.md) | | |
| `fixtures/oracles`, `fixtures/oracles-igl` | frozen IGS/1 (32 files) and IGL/1 (92 rows) conformance corpora, expected bytes generated by independent Python code; checksums in each `SHA256SUMS` | frozen | |
| `fixtures/oracles-*` (stable, lod, igr, svg, dl, gl, ia, lp, igdm, igl-igdm, igr-igdm, svg-igdm, lod-igdm) | independent oracle corpora for the DRAFT contracts above (tens to hundreds of rows each; `oracles-lp` pins label placement; the five `igdm` corpora pin the optional extension) | DRAFT | |
| `tools/ci` | `run-all.sh`, the script CI uses to run every package in dependency order | | |
| `vscode-isongraphviz` | an earlier VS Code prototype that renders `.ison` graphs | prototype, separate from the packages above | |

The oracle corpora of the renderer packages are DRAFT in a specific sense: the expected bytes of the SVG, display-list and WebGL corpora were regenerated once, with the owner's explicit authorisation, when label placement (LP/1) became the default; a proof script in each corpus shows that only label coordinates changed. Frozen corpora are never regenerated.

## What it can do

Meaning, geometry and view are separate artifacts, each changed in one place: the scene holds what the data says, the layout holds where things are, and a separate view state holds selection, focus, hidden elements and the viewport. A renderer never changes the scene or the layout, so editing means a new scene, moving a node means a new layout, and clicking, hiding or zooming means a new view state.

| Area | Available now | Not yet |
|---|---|---|
| **View** | SVG, Canvas 2D and WebGL2 renderers, checked to agree on everything except pixels; deterministic FORCE and FIXED layouts; stable incremental layout that keeps nodes in place; semantic level of detail (collapse, aggregate); deterministic label placement; in the SVG renderer only, opt-in and DRAFT: IGDM roles, emphasis, rings, badges, display labels and group hulls, with declared-hidden elements starting hidden | IGDM hints in Canvas and WebGL, and IGDM level of detail; more layout families (hierarchical, orthogonal, radial, tree); edge routing |
| **Interact** | select, focus, keyboard graph navigation, hide and show, pan, zoom, fit, pinch, wheel, lasso; exact hit testing with the same verdict in every renderer; view state that can be saved, hashed and replayed byte for byte | |
| **Drag** | in the playground demo: drag or keyboard-nudge a node, which builds a new FIXED layout beside the original, then reset | node drag as a specified, oracle-tested gesture |
| **Accessible** | accessible names, descriptions, summary, status and announcements in the contract; an accessible companion tree and an accessibility gate | accessible names from IGDM `a11y_text` and `display_label` (the SVG renderer draws `display_label` but names the element by its core label, a WCAG 2.5.3 gap, and its roles, rings and badges are visual only); testing with real assistive technology |
| **Export** | export bundles with an integrity manifest, PNG with a binding chunk, headless rendering in Node | |
| **Edit** | change the ISON source and recompile; stable layout keeps the mental map | live graph changes without a rebuild (waits on delta formats that are not yet frozen upstream) |
| **Play** | `motion.animated` capability flag | timelines, animated transitions and replay (after live graph changes) |

### Strengths

* **Reproducible to the byte:** the same source gives the same scene hash, layout hash, render model and export on every machine, which suits docs-as-code, CI snapshot tests and reports that must be signed off.
* **Verified, bound inputs:** scenes and layouts are checked and bound by hash; malformed or hostile input is refused with a structured error, never half-drawn.
* **Source round trip:** every element keeps a typed address back to its ISON record, so a click or an announcement can be traced to the source text.
* **Renderers that provably agree:** a conformance kit and a three-way check hold SVG, Canvas and WebGL to the same answer, so switching renderer for scale changes nothing a user is told.
* **Accessibility in the contract,** not added afterwards.
* **Headless and deterministic interaction:** servers, tests and automated agents can drive a graph in Node and reach exactly the state a user would.
* **Evidence:** independent oracle corpora for every contract and mutation testing in CI.

### Where it fits best

Graphs generated by tools or language models from ISON, where bad input must be refused and every element traced to its source; documentation and CI pipelines that need deterministic, interactive and accessible output; audit, lineage and dependency views where the picture must be exactly what the data said; products that must meet accessibility requirements; and hosts that need one semantics across browser, Node and editor integrations.

It is not aimed at very large graphs (see the scale limits below), free-form diagram editing, or graph analytics; there is no query or analytics layer.

## Try it

Requires Node 22 or newer. The packages link each other by path, so install and build them in dependency order; `tools/ci/run-all.sh` does that for all of them (it is what CI runs):

```bash
tools/ci/run-all.sh install build     # npm ci --ignore-scripts, then npm run build, in dependency order
tools/ci/run-all.sh test              # the fast suites of every package
```

Or one package at a time, scene-core first because layout-core depends on it:

```bash
cd packages/scene-core  && npm ci && npm run build && npm test
cd ../layout-core       && npm ci && npm run build && npm test
```

### Render a graph to SVG

After the build, from the repository root:

```bash
node packages/renderer-svg/demo/render-ison.mjs packages/export-core/demo/playground-sample.ison --out graph.svg --layout force
```

This reads the ISON file, compiles the scene, lays it out and writes the SVG; it prints the SHA-256 of the artifact, the scene and the layout. The same input gives the same bytes every time. Labels are placed by LP/1 so that they do not overlap each other or the node discs.

### Interactive playground

`packages/export-core/demo/playground.html` is an interactive viewer (hover and focus highlight, dragging nodes, search and filter, pan, zoom and a minimap) on a Canvas renderer with the accessible companion, or on the SVG renderer. It is demo code, not part of any contract. Build it and serve the folder from `localhost` (hashing needs a secure context):

```bash
cd packages/export-core && npm run build && npm run demo:build
python -m http.server 8080 -d demo     # then open http://localhost:8080/playground.html
```

Each renderer package has its own demo page and `README.md`; `npm run demo:check` and `npm run smoke:browser` in those packages check them (the browser smoke needs `./node_modules/.bin/playwright-core install chromium` once).

### Scene and layout from code

From `packages/layout-core` (after the build), compile a graph, lay it out, and verify the result:

```js
import { compileScene } from "isongraph-visualize-scene-core";
import { computeForceLayout, bindLayout } from "./dist/index.js";

const source = new TextEncoder().encode(
  "nodes.person\nid name\nalice Alice\nbob Bob\n\nedges.KNOWS\nsource target\n:person:alice :person:bob\n");

const scene = await compileScene(source, "ison-v1");            // IGS/1 scene bytes + SHA-256
const out = await computeForceLayout(scene.sceneBytes,           // IGL/1 layout bytes + SHA-256
  { width: 900, height: 600, margin: 60, iterations: 170, seed: 42 });
await bindLayout(scene.sceneBytes, out.layoutBytes);             // throws unless the layout belongs to this scene
console.log(out.layout.nodes);                                   // x and y are integer thousandths of a layout unit
```

`computeForceLayout` reuses the force layout of `ison-graph-ts` 1.4.1 (pinned by version, lockfile integrity and a digest of every file it ships). `computeFixedLayout` records positions you supply. `verifyLayout` checks an artifact standalone; `verifyReproducible` recomputes a FORCE layout and compares the bytes.

## Known limitations (read before using FORCE on real workloads)

* **FORCE layout is synchronous and its running time is not bounded.** Core's layout cannot be cancelled once started, so run it off your interaction thread. A work budget refuses oversized requests before Core is called (default: 2,000 nodes and 100,000,000 estimated work units, adjustable through `options.budget`), but the budget limits estimated *work*, not *seconds*, and it does not model identifier cost. Node or relation identifiers longer than 1,024 UTF-16 code units are refused for FORCE (`RESOURCE_LIMIT / CORE_KEY_LENGTH`); identifiers up to that length that share a long prefix and differ only at the end can still make a budget-sized workload take tens of seconds (the longest observed was 26.5 seconds, varying by about 2x between sessions on one machine, with no claim that this is a maximum). Do not promise predictable latency for arbitrary or untrusted graphs. Ordinary short identifiers at the budget limit ran in roughly 0.5 to 5 seconds on the test machine.
* Scenes whose identifiers Core cannot represent (for example ids containing whitespace, `:` or `|`, an integer id and a digit-string id that Core would treat as the same node, or more than 50,000 physical edges in one relation, an undirected edge counting twice) are refused for FORCE with `UNSUPPORTED_SCENE`. `computeFixedLayout` is not affected by these limits.
* Verified on Windows 11 x64 with V8 (Node 22.23.5 and 24.18.0) and Chromium 159, and in CI on Ubuntu 24.04 (Node 22 and 24, one Chromium, software-rendered WebGL). macOS, other engines and other browsers have not been tested, and there is no assistive-technology testing.
* Scale: FORCE layout is limited to 2,000 nodes by default. [`packages/bench/RESULTS.md`](packages/bench/RESULTS.md) records one noisy run on one machine (graphs from 100 to 100,000 nodes): the default limits refuse the 100,000-node workloads at the render-model step, and scene compilation refuses more than about 125,000 edges in one relation. It is evidence, not a qualification.
* Label placement (LP/1) separates labels from each other and from node discs, but it does not keep labels off edge lines, can place a label partly outside the viewport near its edge, uses a width model of 9 px per UTF-16 unit rather than real glyph widths, and in very dense layouts (hundreds of labels) it cannot avoid every overlap.
* The renderer, interaction, accessibility and export contracts are DRAFT and may still change; the playground is a demo.
* The browser build needs a secure context (`crypto.subtle`); in an insecure context the functions reject with `HashUnavailableError`.
* Render-model limits default to 20,000 nodes and 40,000 edges (adjustable; they are safety caps, not measured capacity).
* Not available yet: live graph changes, timelines and transitions; node dragging outside the playground demo; layout families beyond FORCE, FIXED and stable; edge routing (edges are straight lines); drawing of IGDM hints outside the SVG renderer (in SVG it is opt-in and DRAFT, with the accessibility gaps above); hiding the members of a hidden IGDM group by default (today a host must apply `lod-core`'s `deriveDeclaredHidden` list; the default render state is planned to do it next); in-canvas editing (edits go through the source); theming as a contract; graph analytics.
* Packaging: nothing is published, all packages are private `0.0.0` linked by path, and there are no framework wrappers (React, Vue and so on). Input must be ISON; other graph formats need converting first.

## Roadmap

1. Finish adopting the optional IGDM extension, one package at a time: layout binding, the render model, the SVG renderer and level of detail are done (DRAFT); next the render model's default state (so that hidden IGDM groups also hide their members when drawn), then stable layout, Canvas, WebGL, interaction, accessibility, export and benchmarks.
2. Then work through the limitations above, starting with those that depend on nothing upstream (for example node dragging as a specified gesture, more layout families).
3. Then add features that build on the strengths: provenance-first exploration, verifiable shared views, and tooling for generated graphs.

Live graph changes and timelines depend on upstream delta formats and start when those are frozen.

## Continuous integration

`.github/workflows/test.yml` runs on every push to `main`, on pull requests and on demand, on `ubuntu-24.04`. It installs each package from its lockfile (`npm ci --ignore-scripts`, in dependency order) through `tools/ci/run-all.sh`, which you can also run locally.

| Job | What it runs |
|---|---|
| `suites` (Node 22 and Node 24) | build, typecheck, fast suites, slow suites, smoke and the bench smoke, for every package |
| `browser` | Chromium (the version pinned by `playwright-core`): demo build, demo checks, browser smokes |
| `mutants` (not on pull requests; two parallel shards: `renderer-core`, and every other package) | every mutation matrix; a matrix passes only if its survivors are the documented equivalent mutants. Locally, `ONLY_PACKAGES` or `EXCEPT_PACKAGES` restricts `run-all.sh` to some packages |

Last full run: all five jobs passed on commit `e3d21e0` (2026-12-23), about 38 minutes end to end (the Node 22 test job is now the longest, 38 minutes against its 60-minute limit); the two mutation shards took 26 minutes (`renderer-core`) and 21 minutes (the other packages), against 54 minutes for the single job before the split. CodeQL runs separately.

What CI does not show: the browser job is one Chromium on software rendering, it checks that drawings are not blank and does not compare pixels, and there is no assistive-technology testing. The design documents of the DRAFT contracts are not part of a clone, so a few tests that compare against bytes printed there check the pinned hash and length instead.

## Specifications and conformance

The contracts are written to be implemented independently:

* [`docs/specs/IGS-1.md`](docs/specs/IGS-1.md): the scene schema, typed addresses, canonical serialization (IGS-CJ/1), hashing, scene verification, source identity, extensions and structured errors.
* [`docs/specs/IGL-1.md`](docs/specs/IGL-1.md): layout identity, the FORCE and FIXED policies, coordinate quantization, canonical serialization (IGL-CJ/1), scene binding, reproducibility, resource controls and structured errors.
* [`docs/conformance/README.md`](docs/conformance/README.md): the frozen oracle corpora (`fixtures/oracles`, `fixtures/oracles-igl`), how each was produced, and how to check them.

The DRAFT corpora (`fixtures/oracles-svg`, `-dl`, `-gl`, `-ia`, `-igr`, `-lod`, `-stable`, `-lp`, `-igdm`, `-igl-igdm`, `-igr-igdm`, `-svg-igdm`, `-lod-igdm`) each have a `README.md` with an independence statement and a list of ambiguities found, and a `SHA256SUMS`; they are not yet covered by `docs/conformance`.

The source code cites these documents by section number.

## License

[MIT](LICENSE). Copyright (c) 2025-2026 Mahesh Vaikri. Third-party and vendored material keeps its own notices: `vscode-isongraphviz/LICENSE` (the VS Code prototype) and `packages/scene-core/test/fixtures/ext/v0.4.1/LICENSE` and `PROVENANCE.md` (a vendored copy of published test vectors from ISONGraph-Ext). Runtime dependencies (`ison-ts`, `ison-graph-ts`) are MIT licensed and are installed from npm, not copied into this repository.
