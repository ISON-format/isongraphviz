# AMBIGUITIES - fixtures/oracles-lod-igdm (design 44 rev 4)

Every place where the oracle author found design 44 rev 4 (with the rest of the read list of 44 section 16.1) unclear,
incomplete, or in conflict with the read-only base it may import, with the reading used and its effect on bytes.
**None of them changes a printed value**: the four worked examples of 44 section 16.7, every cell of the cross-check table
of 16.8 (159 row ids) and the 33 authored-input sizes and hashes under it are reproduced exactly (216 values,
`tools/printed.py`). Where a reading below picks a byte-relevant value, it is the one that reproduces those numbers.

## C-01 `group` of LS30 and LE15 (44 section 16.4)

The ids say LS and LE, but 16.4 lists both in the **LH** family ("12 (LH family, LS30 and LE15 included)").
**Reading:** `group` is the family of 16.4, so LS30 and LE15 have `group` `LH`, and the per-family counts are those of the
16.4 count line (LS 29, LE 14, LH 12). **Effect:** cell values only; a runner that pins per-`(group, op, outcome)` counts
counts LS30 as `(LH, initial, ok)` and LE15 as `(LH, view, ok)`.

## C-02 lodlib's scene verifier and enriched or `x-`-carrying scenes (44 sections 5, 14 C-3, 16.5; 39 section 6.11 step 1)

`lodlib.py`'s `verify_scene` is "a verifier sufficient for this corpus" (its docstring) for `oracles-lod`. Three of its
choices conflict with what step 4 needs: (1) it checks reserved names before `extensions`, so the enriched scene `W` is
`IGS:INVALID_SCENE/RESERVED_FIELD` there, while 44 C-3 (rows LX01-LX04) and 39 section 6.11 step 1 (A-06: the `extensions`
decision comes first) say the root refuses it with `UNSUPPORTED_EXTENSION`; (2) its node, edge and ref objects admit no
`x-` key, so the projection of `R5` (which keeps `x-n` on a node and `x-e` on an edge, IGS/1 section 3) is
`INVALID_SCENE/SCHEMA` there; (3) it has no `UNEXPECTED_ORDINAL` check. **Reading:** this author wrote `verify_core`
(IGS/1 section 5.8, from the frozen text) and injects it in place of lodlib's `verify_scene` for the root functions as well
as for the projection inside `verifyEnrichedScene`; lodlib's own passes are untouched. **Effect:** LX01-LX04, LX06
(`UNSUPPORTED_EXTENSION`), every row that reads `R5`; the LC restatements (core scenes through the counterparts,
including `M21-noncanonical`, `NON_CANONICAL` either way) reproduce the `oracles-lod` rows exactly, so nothing of the
base moved.

## C-03 lodlib's layout verifier and `igl-force/1` layouts

`lodlib.py`'s `verify_layout` accepts only `igl-fixed/1`; the reused layouts `LR1`-`LR5`, `EF01`, `EF04` are `igl-force/1`
artifacts (`LAYOUT:INVALID_LAYOUT/SCHEMA` there). **Reading:** this author's `verify_layout` (IGL/1 section 6.1) admits both
families; for `igl-force/1` it checks the policy shape (the five integer `config` keys) and does not re-run FORCE
(binding needs no reproduction, IGL/1 section 6.3). **Effect:** none on bytes; positions are copied from the layout.

## C-04 `checkViewConservation` is not in lodlib (44 section 16.5)

16.5 lists `checkViewConservation` among what lodlib provides; lodlib has only the internal count check
`check_conservation(view, n, m)` that `deriveView` runs, not the exported function with its scene binding.
**Reading:** written from 29 sections 7.4 and 11: view shape check, budget, `verifyScene` (or `verifyEnrichedScene`),
`NODE_LIMIT`, `EDGE_LIMIT`, `STATE_MISMATCH/SCENE`, `WORK_LIMIT` (`6n + 8m + 8V + (n + 2m)*ceil(Lkey/64) +
ceil(Hids'/64) + G'`), then C-nodes, C-edges, C-elided as bounds, C-ids recomputed, C-scene; every failure
`INTERNAL/CONSERVATION`. **Effect:** rows LM03 (`{"ok":true}`), LM04 (`STATE_MISMATCH/SCENE`), LX04.

## C-05 `level` tokens with an integral value but a non-integer spelling (44 sections 12, 16.2)

16.2 says the level is judged by its JSON token, and names `-0` and `1.5` as invalid; 44 section 12's rule is stated on the
JavaScript number (`NaN`, not a safe integer, negative, `-0`, above 1024). A token such as `1.0` or `1e0` is the integer 1
in JavaScript. **Reading:** a token is valid iff it is not negative (no leading `-`, so `-0` is refused), its decimal value
is integral, and the value is in 0 ... 1024; `"1"` (a string) is refused. **Effect:** none; no row carries `1.0`.

## C-06 The view of `conserve` and `core-*` mapping rows (44 sections 16.2, 16.4)

16.2 defines `edge` args (`src`, `tgt`) and says the view is derived from the row's cells, but LM04 ("§14 core scene +
LW03's view"), LX03 and LX04 (root functions on `W`, which the root cannot derive a view of) need a view that the row's
cells cannot derive. **Reading:** as 29 section 15.1 allows, `args.view` carries a literal View (LW03's, IGL-CJ/1 signed)
for LM04, LX03, LX04; every other `edge`/`conserve` row derives its view from its scene, layout and state with
`deriveEnrichedView`. **Effect:** call files of LM04, LX03, LX04.

## C-07 Call files: when they exist, and `api` (44 section 16.2)

16.2 does not say whether a row without arguments gets a call file, nor what `api` holds. **Reading:** as `oracles-lod`
does, a row without arguments and without a budget has no call file (`input` `-`); `api` is the function name the op
stands for (`deriveEnrichedView`, `enrichedGroupCatalog`, `initialEnrichedLODState`, `deriveLevelFilter`, ...). The LC
rows reuse `oracles-lod` call files (`api` `suggestGroups`, `resolveAggregateEdge`), so a runner must dispatch on the
`op` column, not on `api`. **Effect:** `input` cells only.

## C-08 Sidecar names and call-file sidecars (44 section 16.2)

16.2 says "each with `<file>.sha256`". **Reading:** the house spelling of the sibling corpora, `<name>.<kind>.sha256`
beside `<name>.<kind>.json` (`scenes/W.scene.sha256`), 64 lowercase hex and one LF; call files also get one ("stored with
their `.sha256` like any other file"). **Effect:** file names only.

## C-09 The level of LA05-LA07 (44 section 16.4)

LA05-LA07 state no level. **Reading:** LA05 uses 1024 (as LA03, LA04 for the same kind of question), LA06 and LA07 use 0
(as LA01 for `W`). **Effect:** none on bytes: `DUH` has no `lod_min`, and `SWt`'s aggregate maps to no IGDM group, so G2
does not read the filter.

## C-10 Rows whose result is "= another row" (LO07, LO14, LO16, LB02)

**Reading:** each has its own expected file under its own id, byte-equal to LW03, LW01, LW02, LW02 (`tools/printed.py`
checks the equality). **Effect:** four files.

## C-11 Inputs the rows leave open

* LR05 (`X02` suggest) and LX02 (root suggest on `W`): no rule is named; `[{"min_leaves":2,"rule":"pendant-fold/1"}]`
  is used (the verdict comes from the scene).
* LX03 selects the same bundle as LM01 (`i:1` to `outer`).
* LO02 ("`view` `X02` + `SW`") and LO01: the layout is `../oracles-lod/layouts/X02.layout.json`; LO01's state `{}` is
  `states/Sempty.state.json` (the two bytes `{}`, with its sidecar).
* LS15 uses `../oracles-lod/layouts/w.layout.json` (the section 14 layout, bound to the projection).
* The LB rows have scene `-` (state-only builders; `oracles-lod`: "the scene column is optional").
**Effect:** cells only; each verdict is the one 44 states.

## C-12 `MAX_STATE_BYTES` inside lodlib's `replace_groups` (44 section 7.2)

lodlib's builders re-verify through `verify_state`, which (as 29 section 3 stage 1 says of the standalone verifier) refuses
a state over `MAX_STATE_BYTES` with `STATE_BYTES`; 44 section 7.2 says `replaceGroups` never checks bytes and puts the size
check last. **Reading:** the size limit of `verify_state` is lifted for that one internal call and the check of 44 7.2 is
made last, on the serialized length. **Effect:** none on verdicts (LL05 is `STATE_BYTES` either way); LL06 (exactly
33,554,432 bytes) is accepted by `verify_state` with its limit in force.

## C-13 "`args` judged by `emptyState`'s rules" (44 section 12)

29 gives `emptyState` no error list of its own. **Reading:** the candidate state `{collapsed: [], label_policy,
layout_sha256: 64 x "0", lod, pinned: [], scene_sha256: 64 x "0", zoom_milli[, edge_policy]}` built from `args`' own
properties, numbers still as JSON tokens, goes through lodlib's state schema check (token rules, `MISSING_FIELD`,
`UNKNOWN_FIELD`) and then `THRESHOLD_ORDER`; other `args` keys are ignored. **Effect:** LS16, LO08
(`THRESHOLD_ORDER`); LS25 (`args: null` is `INVALID_LOD/SCHEMA` before this step).

## C-14 The ROLE vocabulary and the order inside step 2 of `verifyEnrichedScene` (39 sections 6.2, 6.11)

`role`, `ring`, `a11y_role` take "ROLE ∪ X"; ROLE is defined outside 39 section 6 (outside the read list), and the order of
checks inside step 2 is unspecified (39 A-15); the reason for a missing required group key is not stated. **Reading:** any
non-empty string is accepted in those three fields; inside step 2 the enrichment record is checked first, then the top
level, nodes, edges, groups, `layout_intent`; a missing `id`, `intent` or `members` is `SCHEMA`. **Effect:** none: the only
enriched-verifier error rows are `X02` (no `enrichments`: `INVALID_ENRICHMENT`, LG15, LS18, LF17, LR05, LX05, LH06) and the
delegated `M21-noncanonical` (`NON_CANONICAL`, LG20); the authored scenes still need the third-party run of 16.1.

## C-15 The V1a compilation and `computeEnrichedFixedLayout` (44 section 16.3)

The V1a compiler and `computeEnrichedFixedLayout` are outside the read list. **Reading:** the compiled scene of
`nodes.t` / `id` / one id per line is built from IGS/1 rules (string ids `s:<text>`, `label` the text, `category` `t`, no
edges, directed, simple, `artifact_sha256` = SHA-256 of the source text with every line LF-terminated);
`computeEnrichedFixedLayout` is the `igl-fixed/1` artifact with each position times 1000 (IGL/1 section 4 quantization of an
integer) bound to the enriched scene's hash. **Confirmed** by the printed values: the C16 source (79 bytes, `6366ae98...28a8`)
and core scene (1,312 bytes, `b9ff6c70...18c5`) byte for byte, the C16/C17 layouts, and every LL scene and layout size and
hash of 16.8.

## C-16 LL05/LL06 id length (44 section 16.3)

"`n` + 6 digits of `i` + `x` up to length 44" does not say whether `s:` counts. **Reading:** 44 characters of id text,
without the `s:` tag (the wire id has 46). **Confirmed** by the printed sizes (21,233,682 and 21,233,679 bytes; the LL06
state exactly 33,554,432).

## C-17 `cnt(g)` in `W_igdm` (44 section 11)

`cnt(g) = |D(g)| + Σ cnt(c)` over "c child of g" does not restrict the children's intent. **Reading:** every child,
`hull` included. **Confirmed** by WE-2 (168) and WE-3 (144); LO13-LO16 pin both boundaries.

## C-18 Wire edge addresses and refs with `x-` keys

The level filter's `edges`, the view's `edges[].ref` and every node ref this corpus writes are the wire forms
(`{ord, rel, src: {id, type}, tgt: {id, type}}`, `{id, type}`): an `x-` key inside a scene ref, which IGS/1 section 3 would
allow, is not copied. **Effect:** none; no scene of the corpus has an `x-` key inside a ref (XK's `x-k` is on a group
member ref, which only names its node, 39 section 6.11 step 5).

## C-19 S-1 rows (44 sections 14, 16.5)

44 measured S-1 on "14 rows" plus LE15. **Reading:** S-1 is asserted on every positive `view` row of an enriched scene that
meets its conditions, which here is 16 rows: LW03, LE01-LE12, LE14, LE15 and LO07 (LO07 is LW03 under a budget). **Effect:**
none on bytes.

## C-20 `GENERATED.tsv` roles and recipes (44 section 16.2)

16.2 fixes the columns `id role recipe bytes sha256` but no role names or recipe syntax. **Reading:** roles `scene`,
`layout`, `expected`; the recipe grammar is in `README.md` ("Generated rows"); the generated paths are in `EXPECT.tsv`
(`generated/<id>.<role-or-kind>.json`). The LL call files (budget only) are small and stored. **Effect:** that file only.

## C-21 `aggregateGlyphs` inputs of a `glyphs` row

16.2 says the op runs on "the row's view, catalog, `deriveDeclaredHidden` and `deriveLevelFilter(level)`". **Reading:** all
three are computed from the row's scene with the default budget; the view is `deriveEnrichedView` of the row's scene,
layout and state. **Effect:** none beyond the LA rows' meaning.

## C-22 What the mutant self-check can and cannot say (44 section 17)

`tools/mutants_check.py` emulates each L-mutant by a switch of this oracle and re-evaluates the killers that are rows here:
52 of 53 are killed by every corpus killer. L32's killers are inline tests (T-01, T-03) and L02's second killer is
`oracles-lod:X02`; neither is checkable here. **Effect:** none on bytes; the switches are off in every normal run.
