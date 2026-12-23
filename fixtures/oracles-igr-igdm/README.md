# oracles-igr-igdm: oracle corpus for `igr-model/2` (enriched scenes in renderer-core)

Status: **DRAFT** (design 41 rev 4, OD-30 (a): a new directory, not appended to `fixtures/oracles-igr`; design 40 OD-17: DRAFT until `igs-igdm/1` freezes, no freeze or conformance claim for enriched scenes; rows are retired only by an appended `RETIRED.tsv`, never edited; ids are never reused). It is the corpus of step 2 of the OD-8 adoption tranche: `buildEnrichedRenderModel`, `enrichedModelBytes`, `initialEnrichedState` and the accessibility position (OD-29 (a)) of `isongraph-visualize-renderer-core/enriched` and `./enrichment`. Its runner is `packages/renderer-core/test/oracles-igr-igdm.test.ts` (design 41 section 8.7). Pinned specification revisions: design 41 rev 4, design 27 rev 5, design 39 rev 7, design 40 rev 3, IGS/1 and IGL/1 (frozen).

## What it pins

70 rows in `EXPECT.tsv` (columns `id group op scene layout input expected core error note`; tab-separated; `-` = empty):

| Group | Rows | Content |
|---|---|---|
| GE | GE01-GE20 | op `build`: `enrichedModelBytes` (`models/GEnn.model.json`) and `modelBytes(em.model)` (`models/GEnn.core.json`) of 13 reused enriched scenes of `oracles-igl-igdm` and the six authored scenes `R1`-`R6` |
| GC | GC01-GC08 | core scenes through the enriched builder (defaults, no `extensions`, `groups: []`; `core` = `oracles-igr` M01, M02, M03, M05), frozen error cases, and `buildRenderModel` (op `core-build`) refusing enriched scenes |
| GB | GB01-GB13 | binding and scene verification verdicts (`SCENE_MISMATCH`, `INCOMPLETE_LAYOUT`, the `Z` scenes, a fractional coordinate) |
| GO | GO01-GO08 | order of checks (limits, bytes, scene, layout, binding, counts, labels) |
| GL | GL01-GL12 | limits, including the widened label budget (node and group `display_label`, `badge`, node and edge `a11y_text`, edge `display_label`; role tokens not counted) |
| GI | GI01-GI07 | `initialEnrichedState` (`states/GInn.state.json`; GI07 = `oracles-igr` S01) |
| GA | GA01-GA02 | accessibility unchanged (`igr-a11y/1` on `em.model`; `a11y/GAnn.a11y.json` = `{accessible, announcements: [], summary}`) |

Row counts per `(group, op, outcome)`: GE build ok 20; GC build ok 4, build error 2, core-build error 2; GB build error 13; GO build error 8; GL build ok 5, build error 7; GI initial ok 6, initial error 1; GA a11y ok 2.

Error notation (27 section 13.3a, A-29): `IGS:CODE/REASON` (`IgsError`), `LAYOUT:CODE/REASON` (`LayoutError`), `CODE/REASON` (`IgrError`), `CODE/` when there is no reason. A row claims bytes, or error class, code and reason; never `path` or `detail`. `input` is compact JSON with sorted keys (`{"limits":{...}}`, `{"size":{"height":H,"width":W}}`). Paths are relative to this directory.

Other files: `scenes/R1`-`R6` (`.scene.json` IGS-CJ/1 bytes, no trailing newline; `.scene.sha256` = 64 hex + LF) and `layouts/LR1`-`LR6` (each the named frozen `oracles-igl` layout with only `scene_sha256` replaced, IGL-CJ/1; `.layout.sha256`); `MUTANTS.tsv` (`mutant rule killers`, 48 mutants: N01-N46 of design 41 section 9 and N47-N48 of design 43, killers comma-separated: row ids and T-ids T-01..T-15 of design 41 section 7 and T-16 of design 43 step 3a); `AMBIGUITIES.md` (readings and findings A-01..A-10); `SHA256SUMS` (every file except `tools/` and itself).

Data digest (A-01: SHA-256 of the `SHA256SUMS` lines of every generated file except `README.md`, i.e. of `EXPECT.tsv`, `MUTANTS.tsv`, `scenes/`, `layouts/`, `models/`, `states/`, `a11y/`; 77 files): `71f0cd01a4240d4c3a9b0e8a7ebcadeba89c3c33da3c719d02ebcc34af20c245`. The digest of `SHA256SUMS` itself cannot be printed in a file that `SHA256SUMS` lists; it is recorded with the corpus outside it and pinned at freeze (design 41 section 8.7).

## Regenerate

From this directory, CPython 3.12, standard library only, no network, no package code:

```text
python tools/make_corpus.py          # reproduces design 41 section 10 first, then writes every generated file and README.md
python tools/make_sums.py            # rewrites SHA256SUMS
python tools/make_sums.py --check    # or: sha256sum -c SHA256SUMS
python tools/mutants_check.py        # optional: every listed row killer of MUTANTS.tsv changes its row under the mutant
```

`python tools/make_corpus.py --out DIR` writes the same files into `DIR` (inputs are still read relative to this directory); two runs give byte-identical output. The generator stops without writing anything if any printed value of design 41 section 10, any cross-check value of sections 8.3 and 10.4, any error verdict stated in section 8.5, or any cross-check with `igr.py` differs.

## Provenance of each file family

- **`scenes/R1`-`R6`, `layouts/LR1`-`LR6`:** written by `tools/make_corpus.py` from design 41 section 8.3 (record R0 of design 40 section 6.3) over the frozen bases (`../oracles/` O1, O4; `../oracles-igl/scenes/` `mixed20`, `parity5`; layouts F01-F04), with this author's IGS-CJ/1 / IGL-CJ/1 writer (`tools/igr2.py`). Asserted: each is canonical and passes the reference's lite `verifyEnrichedScene`; each `LRn` equals its frozen source with only the 64 hex replaced; each projection equals its base scene (for `R1` and `R5` plus their node/edge `x-` keys, A-02); sizes and hashes equal the section 8.3 cross-check values; `R1` equals the bytes printed in section 10.2.
- **`models/*.model.json`:** `tools/igr2.py`, design 41 sections 3.3 and 3.5.
- **`models/*.core.json`:** `tools/igr2.py` `derive_core`, this author's own code from 27 section 2.2 and Appendix A.1. **Cross-checked, not produced, by `fixtures/oracles-igr/tools/igr.py`:** for every accepted row the core bytes with the two hashes replaced equal `igr.py`'s `model_bytes(build_model(projection, l'))` (the strip law, design 41 section 6.2), and for GC01-GC04 `igr.py` reproduces the referenced `oracles-igr` M files. The nine strip pins of section 8.5 (GE01 M01, GE02 M02, GE04 M06, GE05 M03, GE06 M04, GE07 M05, GE08 M08, GE09 M09, GE12 M07) compare these independently derived bytes with the `oracles-igr` model files byte for byte: all equal.
- **`states/*.state.json`:** `tools/igr2.py` from design 41 section 3.4 with 27 sections 4.2 and 6. **Cross-checked** by `igr.py` (`initial_state`, `fit_vp`, `mk_state`, `serialize_state` on `igr.py`'s model of the projection rebound to the enriched hashes) for every `initial` and `a11y` row. GI07 points at `../oracles-igr/states/S01.state.json`, which the reference reproduces.
- **`a11y/*.a11y.json`:** `tools/igr2.py` from 27 section 10 (`igr-a11y/1`); **cross-checked** by `igr.py` (`build_accessible`, `graph_summary`).
- **`EXPECT.tsv` error cells:** derived by `tools/igr2.py` (lite verifiers, design 41 section 5.3 order; A-10) and compared with the verdicts stated in section 8.5 before writing: all equal.
- **`MUTANTS.tsv`:** design 41 section 9, with the killers of N33 reduced to GI02 (A-03); `tools/mutants_check.py` applies each mutant expressible in the reference (all but N19, N25, N36, N37, N44-N48, whose killers are inline tests) and confirms that every listed row killer kills (N27 as the inverted condition, A-07). N47 and N48 were appended later, append-only, from design 43 rev 2 (OD-33 (a), step 3a: `createEnrichedHeadlessRenderer` of `renderer-core/headless-enriched`, sections 3.4, 18.1 and 19 item 1), killed by renderer-core's step-3a inline test T-16; no other row and no expected file changed.
- **`AMBIGUITIES.md`, `tools/README.in`:** written by hand; `README.md` is `tools/README.in` with the data digest filled in by `tools/make_corpus.py`.

## Independence

Written by a separate oracle author (house rule R-G) who read only design 41 rev 4, design 27 rev 5 (sections 2.2, 3, 4, 6, 10, 13.3a, Appendix A), design 39 rev 7 section 6, design 40 rev 3 sections 6.3-6.5 and 8, `docs/specs/IGS-1.md` and `IGL-1.md`, and, as inputs only, `fixtures/oracles/`, `fixtures/oracles-igl/`, `fixtures/oracles-igl-igdm/scenes/` and `layouts/`, and `fixtures/oracles-igr/` (`models/`, `states/` as comparison targets; `tools/igr.py` as an independent IGR/1 reference). Nothing under `packages/`, no review, no ledger, no other design was read; no TypeScript was read or run; every expected byte and verdict was produced before any implementation of step 2 exists. A third party runs `verifyEnrichedScene` and `verifyLayout` over the authored scenes and layouts before the corpus is used (design 41 section 8.1).

## What the corpus does not establish

Anything about the inline tests T-01..T-16 (surface, dependency and bundle boundaries, brand, `enrichmentOf`, read-once inputs, scale, the default seeding of `headless-enriched`); behaviour of renderers or other consumers on `em.model` (steps 3-8); `igr-a11y/2`; the correctness of the TypeScript `verifyEnrichedScene` beyond the verdicts of the rows (the Python verifiers here are lite, A-10).
