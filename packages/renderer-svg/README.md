# renderer-svg (IGR-SVG/1)

`isongraph-visualize-renderer-svg` is the SVG renderer of ISONGraph Visualize milestone V5. It turns an IGR/1 `RenderModel` and a `SemanticState` (both from `renderer-core`) into **one SVG document**, deterministically, byte for byte, without a DOM, and it carries every element's typed address in the document so that a click resolves, through the element's own id, to the address that the source resolves. Specification: `docs/isongraph-visualize-blueprint/30-SVG-RENDERER-DESIGN.md` (rev 5); ambiguity log and findings: `docs/isongraph-visualize-blueprint/reviews/30-implementation-notes.md`.

Status: **implemented, not frozen.** The independent oracle corpus `fixtures/oracles-svg/` is a DRAFT (its digest is recorded in the design for reference and pinned nowhere). Step 3 of the IGDM adoption (design `43-SVG-IGDM-DESIGN.md` rev 2, owner decisions OD-31..OD-41) adds an opt-in derivation for enriched models, `igr-svg-igdm/1`, with its own DRAFT corpus `fixtures/oracles-svg-igdm/` (88 rows); see "Enriched documents" below. The package depends on `renderer-core` only (`scene-core` and `layout-core` are dev dependencies of the tests and the demo) and changes none of the frozen contracts (IGS/1, IGL/1 rev 1, IGR/1 rev 5, V3, V8).

## What is here

Core entry `.` (DOM-free; no `node:*`, no DOM lib):

- `renderSvg(model, state, options?)`, `renderSvgDetailed` (document, `fidelity`, `label_units`, `bytes`), `writeSvg(model, state, options, sink)` (streaming: one LF-terminated line per `sink` call; the line that would exceed `maxSvgBytes` is never delivered).
- Label positions (LP/1, design 30 rev 5 section 7.5 (e), design 37 rev 3): a `<text>` sits at its default position (24 px below a node centre, 4 px above an edge anchor) plus the whole-pixel offset that `placeLabels` of `isongraph-visualize-renderer-core` chooses, called once per document with the visible nodes as obstacles and the drawn labels (node labels, then edge labels); a label that collides with nothing keeps its default position. Ruling R-H: the DRAFT oracle `fixtures/oracles-svg` was regenerated for it.
- `elementDomId(prefix, address)`, `decodeElementId(prefix, id)` (reversible, injective, strict, bounded), `pickElement(model, state, prefix, { targetId?, point? })` (target id first, nodes win over an edge target, `hitTest` as the fallback).
- `readSvg(svg, limits?)` (strict reader of the `igr-svg/1` grammar with the consistency rules W1-W10), `svgWitness(svg)`.
- `svgManifest(host, options?)`, `createSvgRenderer(options?)` (composes `createEnrichedHeadlessRenderer` of `renderer-core/headless-enriched`; adds `svg()`, the SVG `fidelity` of `probe()` and the manifest), `createSvgSubject(options?)` (conformance subject with a witness).
- `SVG_IGDM_FORMAT` (`"igr-svg-igdm/1"`), the option `igdm` and `readSvgIgdm(svg, limits?)` (strict reader of enriched documents, W1-W17): see "Enriched documents".

Subpath `./dom`: `createDomSvgRenderer(options?)`, the thin browser adapter (mount, `pointerdown` mapping through `pickElement`, live status line). It renders with the same resolved options as `svg()` (the dom defaults: 8 MiB document, 262,144 label units). If a commit fails after the core state advanced (an over-limit or ill-formed document) the call still succeeds, the error goes to `env.onError`, the old document stays mounted and the next dispatch catches up; a failed `loadScene` commit rejects but leaves model and state consistent. It claims no conformance level.

The `./dom` entry also exports `setVerificationLabel(renderer, model, label)` (enriched documents only, see below).

`createDomSvgRenderer` also takes three additive adapter-only options (CCR-V11-6 of design 32, for hosts that bring their own input layer): `pointer: "builtin" | "none"` (default `"builtin"`; `"none"` registers no pointer listener and sets no cursor), `liveRegion: "builtin" | "none"` (default `"builtin"`; `"none"` creates and writes no status `div`) and `focusRestore: "by-id" | "none"` (default `"by-id"`; `"none"` neither remembers the focused id nor calls `focus()` after a commit). The wrapper reads, validates (a bad value is `INVALID_INPUT/INVALID_VALUE`) and strips them; the shared composer and `createSvgRenderer` still reject them as unknown keys (`INVALID_INPUT/SCHEMA`). The type is `DomSvgRendererOptions`.

## Enriched documents (`igr-svg-igdm/1`, DRAFT, no conformance claim)

`SvgOptions.igdm` (default `false`) asks for the presentation hints of an enriched render model: when it is `true` and the model is the `model` of an `EnrichedRenderModel` built by `buildEnrichedRenderModel` from an `igs-igdm/1` scene (the writer finds it with `enrichmentOf` of the light subpath `renderer-core/enrichment`), `renderSvg`, `renderSvgDetailed`, `writeSvg` and the renderer's `svg()` write `igr-svg-igdm/1`: the `igr-svg/1` document with role and emphasis classes on nodes and edges (each non-neutral role has a width or dash pattern besides its colour), a hint ring, a badge text, the `display_label` as the drawn label, 15 more theme lines, and a decorative, `aria-hidden` hull layer (the convex hull of the visible members of each `hull` group and its descendants, exact integer geometry). Badges are counted in the drawn-label budget but are not placed by LP/1 and are not obstacles, so another label may overlap a badge. For every other model, and whenever `igdm` is absent or `false`, the output is `igr-svg/1` byte for byte; the default manifests are unchanged, and only a renderer created with `svg: { igdm: true }` declares the `x-igdm.badge`, `x-igdm.hull`, `x-igdm.label`, `x-igdm.ring` and `x-igdm.role` capabilities. `readSvg` rejects enriched documents and `readSvgIgdm` rejects `igr-svg/1` documents.

When `loadScene` is called without `initial`, every renderer of this package (with or without `igdm`) starts an enriched model from `initialEnrichedState`: elements the scene declares `visibility: "hidden"` start hidden, in the document, `probe()` and `hitTest` alike, until the user shows them. The pure `renderSvg` draws whatever state it is given. Level of detail (`lod_min`, `collapsed`, group visibility other than a hull's own `hidden`) is not applied here.

`setVerificationLabel(renderer, model, label)` of `./dom` binds the host's in-process verification label (`"verified"` or `"unverified"`) to one loaded model; every `loadScene` call clears it. While an enriched document is mounted under `igdm` the adapter shows `Presentation hints: verified` or `... unverified` in a `<p class="igr-provenance">` after the SVG, never inside it: no byte of any document, manifest, probe or readout carries a verification status.

Known gaps, until the accessibility step (`igr-a11y/2`): the accessible names stay `{category} {label}` from the core labels, so a drawn `display_label` is not part of the accessible name (WCAG 2.5.3, label in name); roles, emphasis, rings and badges are visual only and reach no assistive technology. The theme is PROVISIONAL and UNMEASURED (contrast and dark mode not checked). The format is DRAFT until `igs-igdm/1` freezes. No example or screenshot of enriched rendering is published before step 8 ships `igr-a11y/2`.

Everything geometric is integer (`bigint`) arithmetic; the numbers in the output are fixed-point text produced from integers. All constants are PROVISIONAL and UNMEASURED; changing one is `igr-svg/2`.

## Commands

Build order: `scene-core`, `layout-core` and `renderer-core` must have been built (their `dist/` is what `file:` links resolve to), then `npm install` and `npm run build` here.

- `npm test`: the FAST suite (about 2 s, 714 tests): Appendix A extraction, unit tests for every rule, the oracle corpus rows of every tier of `fixtures/oracles-svg` and `fixtures/oracles-svg-igdm`, the inline tests of design 43, surface and source audits, the adapter against a minimal fake DOM, the differential rows D01-D04 and SD01-SD03 with a few seeds.
- `npm run test:slow`: the SLOW suite (`test/slow`, one forked worker, 262 tests): the IGR/1 kit run over `fixtures/oracles-igr` with `createSvgSubject` (rows U10-U12, level 2, and SU09 with `igdm`), the 4 MB id of row T28, many more differential seeds, 20,000-node scale checks (T-15 also for an enriched model with every hint and one hull of every node, and a forged enriched model), and the K **mutation matrix** (about 2 minutes in all).
- `npm run mutants`: both mutation harnesses: the K matrix (`scripts/mutate.mjs`, `--only K01,K09`, `--jobs N`, `--timeout MS`; writes `.mutants/report.json`, git-ignored), then the strict J harness of `igr-svg-igdm/1` (`scripts/mutate-igdm.mjs`, `--jobs N`, `--work DIR`, `--keep`, mutant ids; about 5 minutes, 3 with `--jobs 2`), which works in a sandbox outside the repository and exits 0 only when each of J01-J62 is killed by every killer that `fixtures/oracles-svg-igdm/MUTANTS.tsv` lists.
- `npm run check`: typecheck (tests, core without DOM, adapter with DOM), `npm test`, `npm run test:slow`, `npm run build`, `npm run smoke`, `npm run demo:check`.
- `npm run smoke`: Node smoke (needs the build): renders O1/F01 and two more examples to `demo/out/*.svg` and compares them with the oracle bytes.
- `npm run smoke:browser`: Chromium smoke of the adapter through `playwright-core` (`./node_modules/.bin/playwright-core install chromium` once). One engine, one machine: a **smoke run, not browser qualification**.

On Windows always go through these scripts: `scripts/vitest.mjs` restores an upper-case drive letter (a shell that starts in `d:\...` makes plain `npx vitest` fail every file; see `packages/renderer-core/README.md`).

## Tests, oracle and mutation testing

- The oracle rows run through `test/oracle/runner.ts`, which is parameterized by the implementation under test, so the same row logic runs against `src/` (`test/oracle.test.ts`) and against scratch mutants. Tier `core` rows call the function; tier `both` rows also load the model into `createSvgRenderer` and compare `svg()`; tier `subject` rows run the lifecycle scripts. Expected bytes are never edited or regenerated to make code pass.
- `test/appendix-a.test.ts` extracts the Appendix A code blocks (A.1-A.4) and the quoted figures from the design file and compares them with the output; the design file is git-ignored and local, so that test is **skipped with a visible message when it is absent** (a fresh clone). `test/appendix-tracked.test.ts` never skips: it asserts the same Appendix A bytes and figures (A.1 to A.10: sizes, SHA-256 values, the three blocks, the degenerate edge, loop, parallel groups, extreme coordinates, option sizes, click chain and hit numbers) from the tracked oracle documents G01, Y03, Y07, N14, G02, G05, N11, O01-O06 and X01.
- `test/oracles-svg-igdm.test.ts` runs every row of `fixtures/oracles-svg-igdm/` (SU09, the IGR/1 kit run with `igdm`, and many more SD seeds are in the slow suite); `test/igdm*.test.ts` hold the inline tests T-01..T-16 of design 43 section 16 (T-15, scale, is in the slow suite).
- `scripts/mutants-igdm-table.mjs` lists J01-J62 as exact-text patches; `test/mutants-igdm-table.test.ts` checks that every patch applies to the current source and that every listed killer exists.
- `scripts/mutants-table.mjs` lists the 126 mutants (K01-K114 of design 15.6, K115-K126 for the LP/1 integration, design 30 rev 5) as exact-text patches applied to a **scratch copy** of `src/` (`.mutants/<id>/`); production code has no switchable variants. A mutant is KILLED when an oracle row fails, SURVIVED when none does, INCONCLUSIVE on a timeout (never counted as killed), and a patch that does not apply is a HARNESS-ERROR. `test/mutants-table.test.ts` checks that every patch still applies to the current source.

## Demo (non-normative)

- `node demo/render-ison.mjs <file.ison> [--out file.svg] [--size WxH] [--layout fixed|force] [--demo]`: source text -> scene (scene-core) -> layout (layout-core; `fixed` is a deterministic integer grid through the FIXED family, `force` the FORCE family with the corpus policy `igl:F01`) -> SVG, written to `demo/out/`. `--demo` also writes `demo/out/data.js` (source, scene and layout bytes, base64).
- `npm run demo:build` bundles the adapter into `demo/out/demo.js`; `demo/index.html` (serve the folder from `localhost`: hashing needs a secure context) shows click -> `ObjectRef` -> `resolveSelection` identity in the embedded source.

## Limits and what is NOT claimed

- Levels 0 and 1 of IGR/1 pass by delegation to the reference renderer and prove nothing about drawing; level 2 means the document the renderer produces, parsed by the strict reader, holds exactly the drawn elements and their names, for scenes without the scalars that XML cannot carry (D-XML, design 7.1). Every report is `claimable: false` until the kit is released.
- `unchecked` for enriched documents (design 43 section 10 (iii), OD-35): `WCAG 2.5.3 label-in-name for display_label (until igr-a11y/2)`; `role, ring, badge not exposed to assistive technology (until igr-a11y/2)`.
- Not claimed: browser rendering beyond the single smoke run, assistive-technology behaviour, cross-browser behaviour of `pointer-events: stroke`, performance (V12), colour contrast, keyboard graph navigation (V11), aggregates (V8, deferred).
- `hitTest` follows the straight chord (27 section 7.1) and cannot hit a self-loop or any parallel edge but the lowest-index one; the adapter avoids this through the target element's id (`pickElement`). Disclosed in design 9.4.
- `npm test` stays small by design: the 4 MB id, the kit runs and the mutation matrix are in the slow suite.
