# oracles-igr-igdm: ambiguities and findings (oracle author)

Design 41 rev 4 (DRAFT, owner rulings of 2026-12-21) is the specification. Each entry states the question, the reading taken, and why. Entries marked **finding** are places where a value or claim printed in the design does not follow from its own rules; the corpus keeps the rule-derived value. No expected byte, row id or error verdict of design 41 section 8.5 or section 10 was found wrong: every printed block reproduced byte for byte and every cross-check value of sections 8.3 and 10.4 matched.

## A-01 The README cannot carry the digest of `SHA256SUMS`

`SHA256SUMS` lists every file except `tools/` and itself, so it lists `README.md`; a README that printed the digest of `SHA256SUMS` would change that digest. **Reading:** the README prints a *data digest*: the SHA-256 of the `SHA256SUMS`-format lines (`<sha256> *<path>\n`, paths in UTF-8 byte order) over every file `tools/make_corpus.py` writes except `README.md` (that is, `EXPECT.tsv`, `MUTANTS.tsv`, `scenes/`, `layouts/`, `models/`, `states/`, `a11y/`). The digest of `SHA256SUMS` itself is reported to the coordinator with the corpus and recorded outside it (as for the other DRAFT corpora, it is pinned only at freeze).

## A-02 Finding: the step-4 projections of `R1` and `R5` are not their base scenes byte for byte

Design 41 section 8.6 step 2 asks the oracle to assert that "each scene's 39 section 6.11 step-4 projection equals its base scene byte for byte". Step 4 deletes `extensions`, `enrichments`, `groups`, `layout_intent` and the **ten reserved node/edge keys** only. Node and edge `x-` keys are not reserved names (IGS/1 section 3: preserved and hashed), so they survive the projection: `R1`'s node `i:2` keeps `"x-note":"ignored"` (section 10.2 prints it), and `R5`'s node `i:1` keeps `"x-n":"v"` and its edge `"x-e":[1,2]`. Hence projection(`R1`) is O4 plus one key and projection(`R5`) is O1 plus two keys; the other four (`R2`, `R3`, `R4`, `R6`) equal their bases exactly. **Reading:** the generator asserts, for `R1` and `R5`, that the projection equals the base scene plus exactly those authored node/edge `x-` keys (and differs from the base). Nothing else changes: `LR1` and `LR5` bind to `R1`/`R5` (not to a projection), the strip law of section 6.2 is computed from `coreSceneBytes`, and no strip pin of section 8.5 involves `R1` or `R5`. Under the strip law, the `core` of GE14 and GE18 still equals `buildRenderModel` of the projection (checked: `x-` keys are not carried, 27 section 2.2, M28). Suggested fix for design 41: "equals its base scene byte for byte, except that node and edge `x-` keys (`R1`, `R5`) remain".

## A-03 Finding: GI03 cannot kill N33

Section 9 lists N33 ("`initialEnrichedState` fits over all nodes") as killed by GI02 and GI03. In `R3` the only declared-hidden node is `s:alice` at (293328, 60000), which lies inside the bounding box of the four visible nodes (x 60000-840000; y 60000 is also `s:acme`'s). The fit over all nodes and the fit over the visible nodes are therefore identical (zoom 1071, centre (450000, 300000); section 10.4 itself prints this state with "zoom 1071, centre (450000, 300000)", which is `initialState`'s). Confirmed by `tools/mutants_check.py`: under N33 every byte of GI03 is unchanged. With the strict-killer rule of section 9.1 step 5 the mutation run would report N33 as `killer-mismatch`. **Reading:** `MUTANTS.tsv` lists N33 with the killer **GI02** only (which kills it: 1994 instead of 1000). If a second killer is wanted, a new row (new id, appended) over a scene whose hidden node lies on the bounding box would do it.

## A-04 Finding (minor): the purpose text of `R4` claims "a parent after its child"

Section 8.3 says `R4` pins "parent indexes (a parent after its child: `"a.b"` → index 2 ...)". In UTF-8 `id` order the groups are `B` (0), `Z9` (1), `a` (2), `a.b` (3), `a.b.c` (4), `z` (5); every parent (`B` 0, `a` 2, `a.b` 3) precedes its child. The case "parent after its child" *is* pinned, by GE14 (`R1`: `inner` index 0 has parent `outer` index 1). No byte changes; only the purpose text of `R4` is inaccurate.

## A-05 Order of `UNSUPPORTED_EXTENSION` in the core verifier (GC07, GC08)

GC07 and GC08 run `buildRenderModel` on enriched scenes, which carry both a non-empty `extensions` and reserved names. IGS/1 section 5.8 lists `RESERVED_FIELD` under the schema step and `UNSUPPORTED_EXTENSION` only in its expectations table, without an order between them. **Reading:** the extension decision precedes the schema walk (as 39 section 6.11 step 1 does for the enriched verifier), giving `IGS:UNSUPPORTED_EXTENSION/`, which is the verdict design 41 section 8.5 states, design 40's EC47-EC51 pin for the layout functions, and design 41 Appendix B measured on the current dist.

## A-06 The `core` cell of positive GL rows

Section 8.5 names only the `expected` file of GL01, GL03, GL05, GL10, GL12. Section 8.2 says a `build` row's `core` is `modelBytes(em.model)`, and section 8.7 checks the core file of every positive `build` row. **Reading:** these rows reference the `core` file of the GE row they repeat (`models/GE07.core.json`, `GE17`, `GE09`, `GE16`, `GE15`); limits never change an output (27 Law 10). `initial` and `a11y` rows have `core` = `-`.

## A-07 N27 is one id for two transforms

N27 reads "`extensions` always omitted, or always present", killed by GE01 and GC01. The literal "always omitted" transform is not killed by GC01 (a core scene has no `extensions`), and "always present" is not killed by GE01 (it has them), so under the strict-killer rule neither literal variant is killed by both listed killers. **Reading:** the single transform that the two killers do kill together is the inverted condition (`extensions` written iff the scene does *not* declare it); `tools/mutants_check.py` models N27 that way and both GE01 and GC01 kill it. The renderer-core harness should use that transform, or split N27 into two ids with one killer each.

## A-08 `MUTANTS.tsv` format

Columns `mutant rule killers` (header first, tab-separated). `rule` paraphrases the "Concrete code change" of section 9 in plain ASCII; `killers` is a comma-separated list without spaces of row ids and T-ids, in the order of section 9 (except A-03). The T-ids T-01..T-15 are those of design 41 section 7.

## A-09 Default `RenderLimits` values

27 section 15 (the default limits) is outside the oracle's read list. Every row either sets the limit it tests or stays far below any plausible default (largest scene `E8`, 21,559 bytes; largest label sum `E8`, 6,148 units). **Reading:** the reference uses the seven key names of design 41 section 3.7 / 27 section 13.3a and the default values of the independent IGR/1 reference (`fixtures/oracles-igr/tools/igr.py`); no expected byte or verdict depends on them.

## A-10 The scene and layout verifiers of the reference are "lite"

The verdicts of GB, GC05-GC08 and GO rows were derived by a Python implementation of design 41 section 5.3 (order), 39 section 6.11 (enriched scene verification, steps 1, 1a, 2, 3, 4, 5), IGS/1 section 5.8 and IGL/1 section 6 (layout verification and binding), written for the faults these rows carry; each derived verdict equals the one section 8.5 states. Their order *within* the schema step (39 section 6.11 step 2, A-15 of design 39) is not specified, and each row carries one fault, so no verdict depends on it. As section 8.1 requires, a third party runs the real `verifyEnrichedScene` and `verifyLayout` over `scenes/R1`-`R6` and `layouts/LR1`-`LR6` before the corpus is used.

# Design 45 append (renderer-core step 4b; oracle author of the append)

Design 45 rev 4 (DRAFT, owner rulings of 2026-12-24: OD-56 (a2), OD-57..OD-61 (a)) is the specification of this append, with design 44 section 8.3 for the rule. Every worked example of design 45 section 10 (WE-1 GI08, WE-2 GI15, WE-3 GI16, WE-4 GI09) reproduced byte for byte; every cross-check value of sections 9.3 and 10 (`R7`, `LR7`, `R8`, `LR8`; GI10-GI14 with their node lists and GI14's viewport; GA03; the retired GI03's 473 bytes `ef18206d...`) matched in size and full SHA-256; the `R8x` refusal (`GROUP_DEPTH`) and the seven LH cross-checks agreed. No printed value of design 45 was found wrong. The entries below are the readings this append took; none changes an expected byte or verdict that design 45 prints.

## A-11 Text of `RETIRED.tsv` and `ERRATA.tsv`

Design 45 section 9.2 prints the `RETIRED.tsv` reason in a code span; section 9.5 prints the `ERRATA.tsv` rows as a Markdown table, whose cells carry Markdown backticks. `fixtures/oracles-igl-igdm/ERRATA.tsv` is outside this author's read list; its columns are taken from section 9.5 (`id file subject correction reason`). **Reading:** the `RETIRED.tsv` reason is copied verbatim; the `ERRATA.tsv` cells are copied verbatim without the Markdown backticks (the section signs of ER-02 and ER-06 are kept, UTF-8). The `correction` cells are exactly `killers: remove GI03`, `killers: add GI08` and `retired`, the forms the harness parses. No verdict changes.

## A-12 Finding: the lite verifier refused a legal 65-group chain

`tools/igr2.py` counted a group without parent at depth 1 and refused depth > 64, so it refused a chain of 65 groups. Design 39 sections 5.7 and 6.11 (root at depth 0, refuse depth > 64: 65 groups pass, 66 fail) and design 45 sections 4.1 and 9.3 (`R8`, 65 groups, accepted by the real verifier; `R8x`, 66 groups, refused `INVALID_SCENE/GROUP_DEPTH`) say otherwise. **Reading:** the check is corrected to the design 39 convention (`depth > 65` in the reference's count from 1). Without it `R8`, hence GI16, could not be built. No earlier row changes: the longest `parent` chain in any scene of rows GE01-GA02 is 3 groups. The generator asserts that `R8` is accepted and `R8x` refused with `IGS:INVALID_SCENE/GROUP_DEPTH`. `R8x` has no row (design 45 section 9.3).

## A-13 Meaning of the existing seed switches in the new function

Design 45 section 9.7 step 3 asks the new function to honour N31-N34 "with the same meaning as in `initial_enriched_state`". The meaning is the same there and here except for N34, where the step-2 function's "hidden nodes" were only the own-hidden nodes. In the step-4b function that phrase could mean either the own-hidden nodes or the whole seeded node list. **Reading:**

- N31 lists no edge.
- N32 adds the own-`collapsed` nodes to the own-hidden nodes.
- N33 fits over all nodes.
- N34 adds every edge incident to an **own-hidden** node (the node filter's own term, as in the step-2 code). The other reading also adds the edges at group-hidden nodes. Under it, GI09, GI11, GI12, GI14 and GI16 change as well. Design 45 section 11.1 reports N34 as observed on GI02, GI08, GI10 and GI15 only, which is what this reading gives.
- N56 fits over the own-hidden nodes as declared (`visibility === "hidden"`, the transform of Appendix C).
- N58 adds the edges with a group-hidden endpoint.

With these readings, the rows each mutant changes in the reference equal the rows section 11.1 lists, as "Killed by" plus "Also observed", for N31-N34 and N49-N56, N58-N60. That holds on every row the design author emulated (GI02, GI04, GI08-GI16, GA03). The reference also changes two rows that the design author did not emulate: GI05 under N31-N34, N59 and N60, and GA01 under N31, N32, N59 and N60. N34's only listed killer is GI02, which has no hidden group, so neither reading changes a verdict.

## A-14 What `tools/mutants_check.py` checks after the append

Section 9.7 step 5 says that the script checks "exactly the modelled set N31-N34 and N49-N60 minus `NOT_MODELLED`" on the new function. **Reading:** the sentence fixes which `initialEnrichedState` mutants are checked and on which function. The model mutants (N01-N18, N20-N24, N26-N30, N35, N39-N43) are still checked as before, on the `build` and `a11y` rows that kill them. N38 is skipped because `ERRATA.tsv` retires it. N57, N61 and N62 join `NOT_MODELLED`. The killer lists are those of `MUTANTS.tsv` after `ERRATA.tsv`: N31 GI02, GI08; N32 GI02, GI08; N33 GI02, GI08; N34 GI02. The script also refuses an erratum that removes an unlisted killer or adds a listed one, and a listed killer that is a retired row. The `DESIGN_ONLY` claim of A-03 is dropped. A-03 is answered by ER-05: under N33, GI08's bytes change.

## A-15 Which rows the generator asserts equal under both seeds

Section 9.7 step 3 names GI01, GI02, GI04, GI05, GI07, GA01 and GA02 as rows for which both functions give the same bytes. **Reading:** the generator asserts that list, plus GI13: section 9.4 calls GI13 a control that "equals the step-2 seed", and section 10 says the same. For GI03 it asserts that the two seeds differ, that the step-4b seed of GI03's inputs equals GI08's file, and that GI08 has the same `op`, `scene`, `layout` and `input` cells (the `differs` check of RT-01). For every other new row it asserts that the two seeds differ. No verdict changes.

## A-16 The `igr.py` cross-check and the design 41 cross-check values

The existing cross-check rebuilds every `initial` and `a11y` state with `fixtures/oracles-igr/tools/igr.py` from the own-hidden nodes only. **Reading:** for every row except the retired GI03, the hidden node set also gets the nodes hidden by a group. These are derived a second way, over the scene's wire groups by `id` and `parent` id with an explicit ancestor list, not over `em.groups`. All 18 `initial` states and 3 `a11y` files agree. The design 41 section 10.4 value for GE16's 900x600 state (473 bytes `ef18206d...`) and the check "GI03 = GE16 state" are claims about the step-2 seed, so they keep `initial_enriched_state`, as section 9.7 step 3 says for the check. No verdict changes.

## A-17 `EXPECT.tsv` notes of the new rows; the LH cross-check

The `note` cells of GI08-GI16 and GA03 paraphrase the "Note (purpose)" column of section 9.4 in plain ASCII. GI15 and GI16 ("section 9.3 `R7`" / "`R8`") carry the purpose of section 9.3 instead, and the worked-example rows name their WE. After computing, and only as a cross-check (section 9.1), the group-hidden node lists and hidden-group lists of `../oracles-lod-igdm/expected/` LH01-LH05, LH09 and LH10 were compared with this reference's lists on the same scene and layout pairs (the table of design 45 section 8, T-18). LH05 uses `../oracles-lod/scenes/w`, which has no sidecar; it was checked against its `SHA256SUMS` line. All seven are equal; each file's digest equals its line in that corpus's `SHA256SUMS` and the sizes and prefixes printed in design 45 Appendix B; H-1 is idempotent on each, since every listed node is already in the step-4b seed. No difference, so nothing to record as a finding. No verdict changes.
