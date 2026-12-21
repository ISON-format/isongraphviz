# IGL/1 layouts bound to `igs-igdm/1` scenes: oracle corpus (`layout-igdm`)

Status: **DRAFT** (124 rows). Built on the DRAFT extension `igs-igdm/1` (design `39-V1B-IGS-IGDM-DESIGN.md` rev 7) under OD-17: no conformance claim is made from this corpus, and it does not freeze before `igs-igdm/1` and `fixtures/oracles-igdm` freeze. It is the qualification corpus for step 1 of the OD-8 adoption tranche (design `40-OD8-ADOPTION-DESIGN.md` rev 3, sections 5-8): the five enriched functions of `packages/layout-igdm` and the unchanged `layout-core` functions on enriched scenes. Under OD-16 (b) the binding it tests is a Visualize-level binding of IGL/1 layout bytes to `igs-igdm/1` scenes, not IGL/1 section 6.2 binding.

Pins: design 40 rev 3; design 39 rev 7; frozen inputs `fixtures/oracles` (FROZEN) and `fixtures/oracles-igl` (FROZEN 2026-11-16, `SHA256SUMS` digest `dd99281ee8bf1d501e0cb44f353c787b0feb14b200505519bbdb41612160a01c`), both read-only and never copied or changed; `igs-igdm/1` at the state that design 40 cites (`fixtures/oracles-igdm` digest `e55a27d15cdfcd82b27931b8fed544b8f008e5d8ca0dd19d6192fea3bf5eb1e2`, not read by the oracle author). If `igs-igdm/1` changes scene bytes before it freezes, new rows are appended and superseded ids are listed in an appended `RETIRED.tsv`; no row is edited.

## What it is

`EXPECT.tsv` has the columns `id group op scene layout input expected error note` (tab-separated, header first, `-` = empty). Paths are relative to this directory. `op`: `force` `layout` `fixed` `bind` `repro` (the `layout-igdm` functions `computeEnrichedForceLayout`, `computeEnrichedLayout`, `computeEnrichedFixedLayout`, `bindEnrichedLayout`, `verifyEnrichedReproducible`) and `core-force` `core-layout` `core-fixed` `core-bind` `core-repro` (the unchanged `layout-core` functions). `input` is compact JSON with sorted keys. `expected` is a layout path, `bound`, `reproduced` or `not-recomputable`; `error` is `CODE/REASON` for a `LayoutError`, `IGS:CODE/REASON` for an `IgsError`. Claimed per row: the result bytes, or the error's class, code and reason (not `path` or `detail`).

| Group | Rows | Content |
|---|---|---|
| `EF` force | EF01-EF13 | FORCE layouts of enriched scenes: EF01-EF12 are frozen F layouts with only `scene_sha256` replaced by the enriched hash; EF13 is `S12x` (a V1b pipeline scene) computed with Core Python |
| `EL` generic | EL01-EL03 | `computeEnrichedLayout`: FORCE policy (bytes = EF01); FIXED policy refused; budget checked before the FIXED refusal |
| `EX` fixed | EX01-EX06 | FIXED layouts from the frozen X positions and from `positions/EX05.positions.json`, bound to the enriched hash |
| `EB` bind | EB01-EB12 | binding to the enriched hash; projection-bound and enriched-bound layouts crossed; hint-only differences; missing, unknown and wrong-type nodes; an `x-` key binds |
| `ES` scene | ES01-ES22 | enriched scene verification faults (`Z01`-`Z12` through `bind`), Core preflight refusals and budget limits on enriched scenes (through `force`) |
| `EO` order | EO01-EO10 | error order: config, budget and positions before the scene; scene before the layout and before the preflight; budget before key length and before binding |
| `ER` reproducible | ER01-ER05 | `verifyEnrichedReproducible` |
| `EC` containment | EC01-EC53 | EC01-EC46: every frozen `oracles-igl` row that takes a scene (F, X, S, B) through the enriched counterpart, by path, with no new expected file (frozen row id in `note`); EC47-EC51: `layout-core` still rejects an enriched scene; EC52/EC53: the R-01 boundary on a core scene through both packages |

Other files: `scenes/` (authored scenes, IGS-CJ/1 bytes, each with `.scene.sha256`), `positions/` (authored FIXED inputs in the format of `oracles-igl/fixed/`), `layouts/` (expected and authored layouts, each with `.layout.sha256`), `MUTANTS.tsv` (K01-K23, design 40 section 7), `AMBIGUITIES.md` (every reading the design text left open, and what was chosen), `SHA256SUMS` (every file except `tools/` and itself). `README.md` and `AMBIGUITIES.md` are hand-written; every other file outside `tools/` is written by `tools/make_corpus.py` and `tools/make_sums.py`.

## Generation rules

1. **Python only** (CPython 3.12 stdlib): an IGS-CJ/1 and IGL-CJ/1 writer (keys in UTF-16 order), NodeRef/2 order, the IGL/1 section 4 quantizer, the 39 section 6.11 step-4 projection, and `hashlib`. **No TypeScript produced any expected byte**, and no implementation was run by the oracle author.
2. EF01-EF12: the frozen F layout is parsed, `scene_sha256` set to SHA-256 of the enriched scene file, and written with this corpus's own writer; the generator asserts equality with the frozen bytes after replacing the 64 hex characters of the old hash, and that each enriched scene's projection equals the frozen scene byte for byte (the strip law). No Core run.
3. EF13 only: Core Python `ison_graph.viz.compute_layout` 1.4.1, imported read-only from the sibling `isongraph` checkout, with the UTF-16 transcoding shim of `fixtures/oracles-igl/README.md` generation rules 1-2; then the same hash rule. The projection-bound twin is computed too and the strip law asserted.
4. EX rows: IGL/1 section 4 quantization in Python, the corpus's writer, the enriched hash; EX01-EX04 and EX06 are also asserted equal to the frozen X layouts with the hash replaced.
5. Error rows are derived from design 40 sections 5-6 and the cited sections of IGS/1, IGL/1 and design 39, before any implementation runs.
6. The byte blocks printed in design 40 section 8 are checked on every run: `E1` (1,050 bytes, `f1e7b67c...305c`), `EF01` (398 bytes, `6491f600...83cf`) and `EX05` (474 bytes, `e121783a...fd71`) are built independently and compared; `S12x` (1,360 bytes, `0ebc7a89...38a6`) is copied from the design text, as section 6.1 directs, and its hash and projection (943 bytes, `a782186f...5c81`) checked. EF13 equals design 40 section 8.2's TypeScript cross-check values (546 bytes, `cf67a920...ab44`; projection-bound `8472c2ba...2d9e`).
7. Re-running the tools reproduces every generated file byte for byte. A TypeScript/Python mismatch is a finding to explain: **an expected file is never regenerated to make an implementation pass.** Later additions get new ids; existing rows and files never change.
8. Before the corpus is used, a third party (not the oracle author) runs `verifyEnrichedScene` over every authored scene and `verifyLayout` over every authored layout (design 40 section 6.1, the process of design 27 section 13.4).

## Regenerate

From the repository root:

```text
ISON_GRAPH_PY_SRC=<isongraph>/ison-graph/src python fixtures/oracles-igl-igdm/tools/make_corpus.py
python fixtures/oracles-igl-igdm/tools/make_sums.py
(cd fixtures/oracles-igl-igdm && sha256sum -c SHA256SUMS)
```

`ISON_GRAPH_PY_SRC` names the `src` directory of Core Python 1.4.1 (needed for EF13 only); the generator stops with an error if it is unset. Both tools accept `--out DIR` to write into another directory (frozen inputs are still read from `fixtures/`).

## What the checks establish (and do not)

Established by the generator: every derived layout equals its frozen counterpart with only the 64-hex scene hash replaced; every positive authored scene is canonical under the author's reading of design 39 sections 6.1-6.9 and projects to the frozen scene it was built from; the four printed byte blocks are reproduced. Not established here: that `verifyEnrichedScene` accepts the positive scenes and gives the stated verdicts for `Z01`-`Z13` (pending the third-party run of rule 8; the `Z` verdicts follow design 40 section 6.4 and design 39 section 6.11); anything about `igs-igdm/1` after it changes.

## Errata

`ERRATA.tsv` (columns `id file subject correction reason`) lists corrections to files of this corpus. Corrected files are not edited (the corpus is append-only); a reader applies each erratum on top of the file it names. ER-01: `MUTANTS.tsv` lists EB03 as a killer of K01, which it cannot be; the killers of K01 are EB01 and EB02.
