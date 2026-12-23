# fixtures/oracles-lod-igdm - DRAFT conformance corpus of `lod-core/enriched` (IGLOD/1 over `igs-igdm/1`)

**Status: DRAFT** (design 44 rev 4 section 16, owner decision OD-51 (a)), until `igs-igdm/1` freezes (design 40 OD-17).
No conformance claim covers it; its `SHA256SUMS` digest is pinned nowhere until freeze. It is the independent oracle of
OD-8 step 4: `lod-core` adopting enriched scenes through the subpath `isongraph-visualize-lod-core/enriched` (owner
decisions OD-42..OD-55, all ruled 2026-12-23; OD-43 (e), OD-48 (b), OD-52 (a), OD-54 (a1), OD-55 (b)).
`fixtures/oracles-lod` and every other corpus are read-only inputs and are not touched.

Rows: LW 4, LE 14, LG 23, LS 29, LF 19, LR 6, LM 7, LB 4, LX 6, LC 8, LO 17, LH 12, LA 7, LL 8 = **164** (44 section 16.4); 114 positive, 50 negative. Files besides `EXPECT.tsv`, `MUTANTS.tsv`, `AMBIGUITIES.md`, this file and
`SHA256SUMS`: `calls/` 204, `expected/` 210, `generated/` 1, `layouts/` 46, `scenes/` 46, `states/` 42. Mutants: L01-L53 (44 section 17.1).

## Independence

Written by a separate Python oracle author (house rule R-G as amended by OD-52 (a)), CPython 3.12 standard library only,
run with `-I -B`. Read list, exactly 44 section 16.1: design 44 rev 4; design 29 rev 4 with Appendix A of 44 (the rev 5
text); design 39 section 6; `docs/specs/IGS-1.md`, `docs/specs/IGL-1.md`; as inputs, read only, `fixtures/oracles/`,
`fixtures/oracles-lod/` and the `scenes/` and `layouts/` directories of `fixtures/oracles-igr-igdm/` and
`fixtures/oracles-igl-igdm/` (never their expected files). Nothing under `packages/` was read, no TypeScript or `dist`
code was run, no review file was read, and the design's scratch prototype was not seen.

Under **OD-52 (a)** (the owner accepted this deviation from R-G) `fixtures/oracles-lod/tools/lodlib.py` is imported
read-only, with bytecode writing disabled, for the unchanged IGLOD/1 base: canonical writers, state verification,
aggregate ids, the passes of `deriveView`, `suggestGroups`, the builders, `projectToView`, `resolveFromView`,
`resolveAggregateEdge` and the work formula `W`. The four counterparts are those lodlib functions run with this author's
verifiers injected in place of lodlib's (`tools/lodigdm.py`, `injected`), exactly the "one parameter" of 44 section 5,
so no IGLOD/1 pass is copied. **Every step-4 addition is this author's own code, written from the text of 44** (and of 39
section 6 for the enriched scene): `verifyEnrichedScene` with its step-4 projection, an IGS/1 core verifier that decides
`extensions` first and admits `x-` keys (AMBIGUITIES C-02), an IGL/1 verifier that also admits the reused `igl-force/1`
layouts (C-03), the enriched binding, leaf sets with the normative walk, eligibility, declared collapse, the declared
catalog and its check order, the catalog object, `initialEnrichedLODState`, the level filter with its token rule,
`deriveDeclaredHidden`, `aggregateGlyphs` (H-2), `W_igdm`, `checkViewConservation` (C-04) and every error order of 44
section 12.

**Pending (44 section 16.1, last sentence):** a third party (not this author) must run `verifyEnrichedScene` over every
file of `scenes/` and `bindEnrichedLayout` over every authored scene-layout pair (`scenes/<n>.scene.json` with
`layouts/L<n>.layout.json`) and over the generated LL pairs, before the corpus is used. This author's verifiers accept all
of them (a generator self-check).

## What was reproduced first (44 section 16.7)

Before any row was generated, every worked example was reproduced from the rules and compared: WE-1 (scene `W`, 2,458
bytes, `e5b5d64f...31e6`; its projection is the 29 section 14 scene byte for byte; `LW` 550 bytes, `fba0b433...4907`),
WE-2 (the catalog LW01, 743 bytes, `700839d9...371e`, both aggregate ids, `W_igdm` = 168), WE-3 (state `SW`, 518 bytes,
`c5e8eacd...bfeb`; `W_igdm` of the candidates = 144; `W` = 4,152; view LW03, 1,403 bytes, `d1433fe0...1902`; the
projection's view `59041201...d152` and the map `M` of S-1 giving LW03 exactly; `SWa` 384 bytes `5058139e...cc3c`; view
LE01 1,878 bytes `e866f050...6574`), WE-4 (the level filter at 1, 266 bytes, `8b6bb5af...a7fa`, and at 0, 273 bytes,
`8317bf92...e5c9`) and the R4 description (leaf sets, equal `a`/`a.b` aggregate `igagg1:1ed8037e...`, seeded `B`, `Z9`).
Nothing differed. `tools/printed.py` repeats the comparison mechanically against the text of 44: the four fenced blocks
of 16.7 and the C16 core scene of 16.3 byte for byte, the inline numbers of 16.7, every cell of the 16.8 cross-check
table and the authored-input sizes and hashes under it. **All 216 printed values agree; none was copied into a file.**

## Files, formats, ops (44 section 16.2)

* `EXPECT.tsv`: columns `id group op scene layout state input expected error note`, tab-separated, `-` for an empty cell,
  header first, rows in the order of 44 section 16.4. `group` is the family of 16.4 (LS30 and LE15 are in the LH family,
  C-01). Exactly one of `expected` and `error` is set. `error` is `CODE/REASON` (`LODError`), `IGS:CODE/REASON`,
  `LAYOUT:CODE/REASON`; claimed are bytes, or class, code and reason, never `path` or `detail`.
* Paths start only with `scenes/`, `layouts/`, `states/`, `calls/`, `expected/`, `generated/`, `../oracles/`,
  `../oracles-lod/`, `../oracles-igr-igdm/`, `../oracles-igl-igdm/`.
* `scenes/<n>.scene.json` (IGS-CJ/1), `layouts/L<n>.layout.json` (IGL-CJ/1; the layout of scene `<n>`),
  `states/<n>.state.json` (IGS-CJ/1; `Sempty` is the two bytes `{}` of LO01), each with a `.sha256` sidecar
  (`<name>.<kind>.sha256`: 64 lowercase hex and one LF; C-08).
* `calls/<id>.call.json`: `{"api": ..., "args": {...}, "options": {"budget": {...}}}`, canonical IGL-CJ/1, except the
  `level` and `initial` call files, which are raw JSON text (so `-0`, `1.5`, `"1"` and `args: null` are expressible);
  every call file has a sidecar. **A runner judges `level` by its JSON token** (16.2): `-0` and `1.5` are not valid levels.
  A row without arguments and without a budget has no call file (`input` `-`). A runner dispatches on `op`; `api` names the
  function for readers (LC07 and LC08 reuse `oracles-lod` call files whose `api` is the root function's name; C-07).
* `expected/<id>.<kind>.json` with sidecars: `view` (`serializeView`, IGL-CJ/1), `state` (`serializeLODState`; also the
  kind of `ops` rows, a state or `{"removed","state"}` after `expandGroup`), `catalog` (for `catalog` and `suggest`),
  `level`, `hidden`, `glyphs` (canonical sorted-key bytes of the returned object), `edges` `{"edges":[...]}`, `refs`
  `{"refs":[...]}`, `conserve` `{"ok":true}`. Rows LO07, LO14, LO16 and LB02 have their own expected files, byte-equal to
  LW03, LW01, LW02 and LW02 (C-10). The LC rows name `oracles-lod` expected files or errors by path; no file is added.
* `op` (44 section 16.2): `view` `deriveEnrichedView`; `hidden` `deriveDeclaredHidden`; `glyphs` `aggregateGlyphs` on the
  view derived from the row's scene, layout and state, `enrichedGroupCatalog`, `deriveDeclaredHidden` and
  `deriveLevelFilter(level)` of the row's scene, with `args` `{"base": {"nodes": [...]}, "level": n}`; `suggest`
  `suggestEnrichedGroups` (`args.rules`); `edge` `resolveEnrichedAggregateEdge` (`args.src`, `args.tgt` select the bundle of
  the view derived by `deriveEnrichedView` from the row's cells, or of the literal `args.view`); `conserve`
  `checkEnrichedViewConservation` (the derived view, or the literal `args.view`; C-06); `catalog`
  `enrichedGroupCatalog`; `initial` `initialEnrichedLODState` (`args` as written, possibly `null`); `level`
  `deriveLevelFilter` (`args.level`, any JSON value); `ops` the root builders on the row's state (the `oracles-lod` ops
  format); `project`, `resolve` the root `projectToView`, `resolveFromView` on the view derived by `deriveEnrichedView`;
  `core-view`, `core-suggest`, `core-edge`, `core-conserve` the root functions (LX03 and LX04 carry the literal view of
  LW03 in `args.view`, because the root cannot derive a view of `W`). `options.budget`, when present, is passed to the
  function the op names.
* `MUTANTS.tsv`: `mutant rule killers`, L01-L53 in id order, transcribed from 44 section 17.1 (`rule` = file and change;
  killers comma-separated; `T-01`, `T-03` are inline tests, `oracles-lod:X02` is a row of the existing runner).

## Authored inputs (44 section 16.3)

Scenes `W`, `NS`, `OV`, `OVh`, `DU`, `VC`, `AG`, `HU`, `XK`, `HX`, `AGH`, `CH`, `CV`, `HCH`, `HHX`, `HHA`, `HG`, `HGO`,
`DUH`, `TC` are the 29 section 14 scene (`../oracles-lod/scenes/w.scene.json`) plus `extensions: ["igs-igdm/1"]`, the record
R0 and the hints of 16.3; their layouts are the section 14 layout rebound to the enriched hash. `UD` is
`../oracles-lod/scenes/e17.scene.json` plus R0 and two collapse groups, its layout `e17.layout.json` rebound. `C16` and
`C17` are the V1a compilation of the ISON source `nodes.t`, `id`, `n00` ... `nk` (C-15) plus the nested hierarchy chain,
with `computeEnrichedFixedLayout` layouts (node `s:ni` at `(10*i, 0)` layout units, IGL/1 integers `(10000*i, 0)`, bound
to the enriched hash). States (derived by this oracle): `SW`, `SWa`, `SWpin`, `SWcap`, `SR1`-`SR5`, `SE4`, `SC16`, `SXK`,
`SUD`, `SHG`, `SVC`, `SDUH`, `SWt`, `STCcap`, `SWproj`, `SE1`, as 16.3 defines them; label policy
`{full_degree 5, full_zoom_milli 2000, short_degree 3, short_zoom_milli 1000}`, `zoom_milli` 500 everywhere.

## Generated rows (LL01-LL08; 44 sections 16.3, 16.6)

Their inputs and positive results are not stored. `generated/GENERATED.tsv` has columns `id role recipe bytes sha256`,
one line per generated scene, layout and positive result (`role` `scene`, `layout`, `expected`); `EXPECT.tsv` names them
`generated/<id>.scene.json`, `generated/<id>.layout.json`, `generated/<id>.<kind>.json`. The call files (budget
`{maxNodes: 100000}`) are stored. Recipe grammar: `V1a(nodes.t; id; IDS)` is the canonical IGS/1 scene that the V1a
compiler makes of the ISON source `nodes.t` LF `id` LF followed by one id per line, each LF-terminated (string ids
`s:<id>`, `label` = id text, `category` = `t`, no edges, `graph` directed and simple, `source.artifact_sha256` = SHA-256 of
that source text); `a..b` lists ids in increasing order with the padding shown; `+ R0` adds `extensions:
["igs-igdm/1"]` and the record R0 of 16.3; `+ groups ...` adds the groups as written (ids as shown, members as listed,
`collapsed: true` only where stated, `parent` as stated), canonicalized by 39 section 6.9. A layout recipe is
`computeEnrichedFixedLayout` with node `i` (scene order) at `(i, 0)` layout units: an `igl-fixed/1` artifact with
`x` = 1000*i, `y` = 0, `scale` 1000, `scene_sha256` = SHA-256 of the generated scene. A runner rebuilds each input from its
recipe and asserts the recorded size and SHA-256 before running the row. `python -I -B tools/make_corpus.py` rebuilds them
in memory on every run (LL02's catalog is 4,380,169 bytes, LL04's 15,000,874, LL06's state exactly 33,554,432).

## Self-checks (44 section 16.5), all passing

* **S-1** on every positive `view` row of enriched scenes except LE13 (16 rows: LW03, LE01-LE12, LE14, LE15, LO07): the map
  `M` of 44 section 14 (hashes replaced, aggregate ids recomputed over the enriched hash, aggregates and children re-sorted,
  undirected bundles re-oriented, bundles re-sorted) applied to `deriveView` of the projection gives the enriched view byte
  for byte. **S-2** on LE13: `M` of the projection's view differs from the enriched view.
* **S-3** on every LG and LS row: each eligible entry's `agg` equals the aggregate id of its members; every positive
  `initial` result's `collapsed` equals the sorted, deduplicated members of the `seeded` entries, and `verifyLODState`
  accepts it.
* **T-09** on every scene of the corpus that verifies as enriched: `filter(l+1)` is a subset of `filter(l)`, `filter(1024)`
  is empty, and an object is listed iff its own `lod_min` exceeds the level; leaf sets and `deriveDeclaredHidden` against a
  naive recursive closure.
* **LC**: every restated `oracles-lod` row (W01, W02, W03, E07, M15, M21a, T01, R01) gives that row's expected bytes or
  error through the counterpart, and its cells are that row's cells.
* Every authored scene verifies as enriched and binds with its layout.
* `tools/mutants_check.py`: each L-mutant is emulated by a switch of this oracle and every killer that is a row of this
  corpus is re-evaluated: 52 of 53 are killed by every corpus killer; L32 (killers T-01, T-03) and L02's second killer
  (`oracles-lod:X02`) are not checkable here. This says the killer rows separate each rule from its mutation in this
  oracle; the TypeScript harness of 44 section 17.2 is the real test.

## Regenerate and check

```text
python -I -B tools/make_corpus.py                 # about 3-4 minutes; rewrites every file except tools/ (LL inputs rebuilt in memory)
python -I -B tools/make_corpus.py --out DIR       # the same into DIR; the result is byte-identical to this directory
python -I -B tools/printed.py                     # compares with the values design 44 prints (16.7, 16.8)
python -I -B tools/mutants_check.py               # about 2 minutes
sha256sum -c SHA256SUMS
```

`SHA256SUMS` lists every file except `tools/` and itself (`<sha256> *<path>`, paths in UTF-8 byte order). Every file is
LF-only. Readings where the design is open or where this author's base differs from lodlib's are in `AMBIGUITIES.md`.
