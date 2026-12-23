# fixtures/oracles-svg-igdm - DRAFT conformance corpus of `igr-svg-igdm/1`

**Status: DRAFT** (design 43 rev 2 section 17, owner decision OD-38 (a)), until `igs-igdm/1` freezes (design
40 OD-17). No conformance claim covers it; its `SHA256SUMS` digest is pinned nowhere until freeze. It is the
independent oracle of OD-8 step 3: `renderer-svg` drawing the enriched render model `igr-model/2` (design 41
rev 4 + errata E-1..E-5) as the document grammar `igr-svg-igdm/1` (owner decisions OD-31..OD-41, approved
2026-12-22, all as recommended). `fixtures/oracles-svg` is not touched.

Rows: SE 18, SC 10, SP 4, SS 8, SH 3, SL 10, SO 10, SU 9, SR 13, SD 3 = **88** (43 section 17.5). Files besides `EXPECT.tsv`, `MUTANTS.tsv`, `AMBIGUITIES.md`, this file and
`SHA256SUMS`: `bad/` 10, `json/` 3, `layouts/` 12, `scenes/` 6, `states/` 13, `svg/` 45. Mutants: J01-J62 (43 section 18.1).

## Independence

Written by a separate Python oracle author (house rule R-G), CPython 3.12 standard library only, run with
`-I -B` (no bytecode is written anywhere). Read list, exactly 43 section 17.1: design 43 rev 2; 30 rev 5;
27 rev 6 sections 2.2, 2.3, 3, 4, 6, 10; 41 rev 4 section 3 and the errata; 39 rev 7 section 6; 37 rev 3;
`docs/specs/IGS-1.md`, `docs/specs/IGL-1.md`; as inputs, read only, the frozen and DRAFT corpora named in
17.1 (8). Under **OD-41 (a)** three reference tools are imported read-only with bytecode writing disabled:
`fixtures/oracles-svg/tools/svg.py` (the `igr-svg/1` base primitives: number text, escaping, ids, edge
geometry, accessible text, state validation, the `igr-svg/1` reader and manifest), `fixtures/oracles-lp/tools/lp.py`
(LP/1, loaded by `svg.py`) and `fixtures/oracles-igr-igdm/tools/igr2.py` (the `igr-model/2` derivation and
`initialEnrichedState`). **Every addition of 43 sections 5-7, 11 and 14 is this author's own code, written
from the text of 43 and copied from none of those tools**: the selector, the option `igdm` and its validation
order, the 15 theme lines, the class tokens, the hint ring, the badge, the display texts, the budget walk with
badges, the LP/1 input, the cycle-safe hull walk and the exact monotone chain, the document writer, the strict
reader `readSvgIgdm` (W11-W17 checked directly, W1-W10 by the `igr-svg/1` reader on the strip-mapped text),
the manifest additions and a renderer simulation with the OD-33 (a) default state. Nothing under `packages/`
was read, no TypeScript or `dist` code was run, no review file was read, and the evidence notes of 43 Appendix B were not used as an oracle.
The two derivations of the core model (svg.py's and igr2.py's) are asserted equal on every input.

**Pending (43 section 17.1, last sentence):** a third party (not this author) must run
`verifyEnrichedScene` (through `buildEnrichedRenderModel`) and `verifyLayout` over every file of `scenes/`
and `layouts/`, and `parseState` over every file of `states/`, before the corpus is used. The Python reference
verifiers (`igr2.py`, `svg.py`) accept all of them.

## What was reproduced first (43 section 17.6 step 1)

`tools/printed.py` extracts the fenced blocks of 43 section 17.7 mechanically and compares them with the
generated files: WE-1 (`svg/SE01.svg`, 5,267 bytes) and WE-2 (`svg/SE02.svg`, 4,011 bytes) byte for byte,
WE-3 (the hull layer, lines 41-46 of the 104 lines of `svg/SH01.svg`, 8,135 bytes), WE-4 (the `B1` scene and
the `LB1f` layout), the printed sizes and SHA-256 of SE01, SE02, SH01 and SP01, and the nine byte counts and
hashes of 43 section 17.3: all equal. The generator also asserts the prose claims of WE-3 (SS04, SS05 hulls,
`WORKS_AT` at `y="82"`) and WE-4 (every budget, SL09's four positions, budget 10 = budget 11). The 46 rows of
the cross-check table of 43 section 17.8 (bytes, hash prefix and suffix, fidelity) all agree with the
generated values; they were compared, never copied.

## Regenerate and check

From the corpus directory:

    python -I -B tools/make_corpus.py --out DIR     # writes every file except tools/ into DIR
    python -I -B tools/make_corpus.py               # rewrites the corpus in place
    python -I -B tools/printed.py [DIR]             # worked examples of 43 17.7 and the 17.3 table
    python -I -B tools/mutants_check.py             # every modelled J mutant killed by its corpus killers
    sha256sum -c SHA256SUMS

Regeneration is deterministic (no clock, no randomness, no hash-map order). The generator exits non-zero
when any self-check fails: 43 section 17.6 step 8 (expat parses every document; every hull `d` matches W12;
T-04 (a) and (b) against the generator's own `igr-svg/1` output, with the reading of AMBIGUITIES A-05; the
`aria-label`s equal those of the igdm-absent document; no hull point is the centre of a hidden node) and 30
section 15.9 (node count, ids decode, `aria-label` equals `<title>`, numbers match `NUM`, one final LF, no
empty line). `tools/` holds `igdm_svg.py` (the reference), `make_corpus.py` (generator), `printed.py`,
`mutants_check.py` and the text sources `README.in`, `AMBIGUITIES.in`, `mutants.in`.

## Files and formats

- `EXPECT.tsv`: UTF-8, tab-separated, header `id group tier scene layout input expected error note`, one
  row per id, empty cell = empty string. `group` is the two-letter family (AMBIGUITIES A-01). `tier` is
  `core`, `both` or `subject` (43 section 17.2). `scene`, `layout` are relative paths (prefixes of 43
  section 17.2 only). `error` is `CODE/REASON`. `note` is informative.
- `input` of document rows (SE, SC, SP, SS, SH, SL, SO): compact JSON with sorted keys,
  `{"build"?: "core", "expect_fidelity"?: {"edge_labels", "label_units", "labels"}, "options"?: {...},
  "size": {"height", "width"}, "state": "initial" | "initial-enriched" | <path>}` (43 section 17.2; `build`
  absent = `"enriched"`). Every non-error document row carries `expect_fidelity` (A-06).
- `scenes/*.scene.json`, `layouts/*.layout.json`: the authored files of 43 section 17.3 (IGS-CJ/1, IGL-CJ/1,
  no trailing newline), each with a `.sha256` file (64 hex + LF). `LA1`, `LB1` are `F01` with only
  `scene_sha256` replaced.
- `states/<id>.state.json`: authored states, canonical IGR-CJ/1 bytes bound to the row's scene and layout
  (SS01-SS08; SH01-SH03, SL09, SL10 are the H-base viewport of 43 section 17.3, SH03 with centre
  (900000, 600000)).
- `svg/<id>.svg`: expected documents, exact bytes including the final LF. SL01, SP04, SO05, SO09 name another
  row's file (A-04); SC rows and SU08 name `../oracles-svg/svg/` files.
- `json/SU01.headless.manifest.json`, `json/SU01.dom.manifest.json`: `svgManifest(host, {"svg": {"igdm":
  true}})` with the default name, IGR-CJ/1 (no trailing newline).
- `json/SR01.readouts.json` (ordinary JSON: sorted keys, ASCII escapes, `indent=1`, one trailing LF): per
  enriched expected document of SE, SS, SH, SL, SO (one entry per row; SO05's document is `igr-svg/1`),
  `{row, nodes, edges, hulls, agrees_with_model, readout_sha256}`. `readout_sha256` is the SHA-256 of the
  IGR-CJ/1 bytes of the projection `{idPrefix, width, height, artifact_sha256, scene_sha256, layout_sha256,
  title, desc, styled, directed, nodes: [{address, id, category_class, selected, focused, tabindex, name,
  label?, cx, cy, role?, emphasis?, ring?, badge?, badge_x?, badge_y?}], edges: [{address, id, selected,
  focused, tabindex, name, description, d, marker, label?, label_x?, label_y?, role?, emphasis?}],
  hulls: [{d}]}` of the `readSvgIgdm` readout (text values decoded, numbers as printed; A-07).
- `bad/SR04.svg`-`bad/SR13.svg`: single-fault documents (A-08); each row's `note` names the source
  document and the one reader rule it breaks.
- SR inputs: `{"reader": "readSvg" | "readSvgIgdm", "svg": <path>}`; SR01
  `{"reader": "readSvgIgdm", "documents": [row ids]}` (A-03).
- SD rows: runtime differentials, tier `subject`, no files (A-03).
- `MUTANTS.tsv`: header `mutant rule killers`; killers comma-separated; cross-corpus killers
  `oracles-svg:U06` (A-10).
- `SHA256SUMS`: `<sha256> *<path>` for every file except `tools/` and itself, sorted by the UTF-8 bytes of the
  path.

### SU scripts (author-defined, A-02)

`input` = `{"subject_options": SvgRendererOptions, "steps": [...], "also"?: [case, ...]}`. A renderer is
created with `subject_options` (headless host); the steps run in order, each asynchronous call awaited:

- `{"op": "initialize", "size": {"height", "width"}}`
- `{"op": "loadScene", "scene": <path>, "layout": <path>, "build"?: "core", "initial"?: "initial"}`: the model
  is `buildEnrichedRenderModel` (or `buildRenderModel` for `"core"`) of the two files; without `initial` the
  renderer chooses its default state; `"initial"` passes `initialState(model, size)`;
- `{"op": "svg", "expect_svg": <path>}`: `svg()` equals the file;
- `{"op": "getState", "expect_state": <path>}`: `getState()` serialized (IGR-CJ/1) equals the file;
- `{"op": "probe", "expect_fidelity": {...}}`: `probe().fidelity` equals the object (30 section 12.3);
- `{"op": "export", "arg": "scene", "expect_media_type": ..., "expect_bytes": <path>}`;
- `{"op": "manifest", "expected": <path>}`: the renderer's `manifest` (IGR-CJ/1) equals the file;
- `{"op": "chk-cap", "expect": "pass"}`: the renderer's manifest equals `svgManifest("headless",
  subject_options)`.

SU01 is `{"call": "svgManifest", "host", "options", "expected", "also": [...]}`; SU09 is
`{"kit": "igr1-corpus", "subject_options", "expect_level": 2, "expect_verdict_not": "fail"}` (no file).

## Mutants

`MUTANTS.tsv` lists J01-J62 with the killers of 43 section 18.1. `tools/mutants_check.py` switches each
mutant the Python reference can express and checks that every listed killer row of this corpus (and
`oracles-svg:U06`) changes its outcome: all modelled mutants are killed by all their corpus killers. Inline
test killers (T-nn) and J54, J55, J61, J62 (inline killers only) are not modelled (A-11).
