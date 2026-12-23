# AMBIGUITIES - fixtures/oracles-svg-igdm (design 43 rev 2)

Every place where the oracle author found design 43 rev 2 unclear, incomplete or self-contradictory while
writing this corpus from the read list of 43 section 17.1, with the reading used and its effect on bytes.
None of them changes a worked example of 43 section 17.7 or a cross-check value of 43 section 17.8: all
four worked examples, the nine authored files of 17.3 and all 46 rows of 17.8 are reproduced exactly.

## A-01 `group` column of `EXPECT.tsv` (43 section 17.2)

The header names a `group` column but 43 does not define its value. The rule of 30 section 15.3 ("`group` =
leading letter") would give `S` for every row. **Reading:** `group` is the two-letter family of 43
section 17.5 (`SE`, `SC`, `SP`, `SS`, `SH`, `SL`, `SO`, `SU`, `SR`, `SD`), the unit the runner pins counts by
(43 section 17.9). **Effect:** cell values only; no expected byte.

## A-02 The script language of the `SU` rows (43 sections 17.2, 17.5)

Tier `subject` rows use "the U-language scripts of 30 section 15.3, with the extra ops of 17.5 SU"; 30
section 15.3 takes the schema of 27 section 13.3a, which is outside the read list of 43 section 17.1 (27 only
sections 2.2, 2.3, 3, 4, 6, 10). **Reading:** the oracle author defines a small inline script format
(README.md, "SU scripts"): `subject_options`, `steps` with the ops `initialize`, `loadScene`, `svg`,
`getState`, `probe`, `export`, `manifest`, `chk-cap`; a second case under `also`; `call: svgManifest` for
SU01; `kit` for SU09. CHK-CAP (SU02) is modelled as byte equality of the two IGR-CJ/1 manifests, because the
kit's `manifestKey` is also outside the read list. **Effect:** `input` cells of SU rows only; every file
an SU row names (`svg/SE02.svg`, `svg/SU04.svg`, `svg/SP03.svg`, `json/SU01.*.manifest.json`, states) is
fixed by the rules, not by the script format.

## A-03 `input` of `SR` and `SD` rows; tier of `SD` (43 sections 17.2, 17.5)

17.2 defines `input` for SE, SC, SP, SS, SH, SL, SO only, and 17.5 gives no tier for SD. **Reading:** SR
rows carry `{"reader": "readSvg" | "readSvgIgdm", "svg": <path>}` or, for SR01,
`{"reader": "readSvgIgdm", "documents": [row ids]}`; SD rows have tier `subject` (as 30's D rows) and empty
cells. **Effect:** cells only.

## A-04 Rows whose expected document is another row's file (43 section 17.5 SL01, SL07)

SL01 says "(= SE18's file)". **Reading:** its `expected` cell is `svg/SE18.svg` and there is no
`svg/SL01.svg`, exactly as SP04 and SO05 name `svg/SP01.svg` and SO09 names `svg/SE01.svg`. SL07 has no such
words (WE-4's "the same bytes as 0" is a statement), so it has its own `svg/SL07.svg`; the generator asserts
that its bytes equal `svg/SL06.svg`. **Effect:** the file set (one file fewer than one per row).

## A-05 T-04 (b), second clause, is false for SL02 (43 section 16 T-04)

"When `maxDrawnLabelUnits` is at least the enriched document's `label_units`, the label lines of elements
without `display_label` have equal text." SL02 (budget 11) has `label_units` 7, but its `KNOWS` label is
omitted in the enriched document (the badges `77` and `9` use the budget: 1 + 2 + 3 + 1 = 7, then `KNOWS`
would make 12) while the igdm-absent document draws it (1 + 3 + 5 = 9 <= 11). `KNOWS` has no
`display_label`, so the clause as written fails on a row the design says T-04 runs on. **Reading:** the
clause holds when neither document omits a would-be text; the generator's self-check applies it only then
(and it then holds on every row). **Effect:** no corpus byte; the implementer's inline T-04 needs the narrower
condition (for the coordinator).

## A-06 `expect_fidelity` outside SE and SL (43 sections 17.5, 17.8)

17.5 requires `expect_fidelity` on every SE row and gives it for SL; for SC, SP, SS, SH and the SO document
rows it says nothing, although 17.8 lists their fidelity. **Reading:** every non-error document row carries
the fidelity the rules give (`labels`, `edge_labels`, `label_units`). For tier `both` rows the runner then also
compares the subject's `probe().fidelity` (`labels`, `edge_labels`), which the generator's renderer simulation
confirms for every such row. **Effect:** `input` cells only.

## A-07 The readout projection of SR01 (43 section 17.5 SR01, 30 section 15.3 T14)

"Projection author-defined as 30's T14": the T14 projection is documented in `fixtures/oracles-svg/README.md`,
which is not on the read list. **Reading:** the projection is `readout_projection` of the imported
`fixtures/oracles-svg/tools/svg.py` (OD-41 (a)) extended by the hint fields of 43 section 14 (`role`,
`emphasis`, `ring`, `badge`, `badge_x`, `badge_y` per node when present; `role`, `emphasis` per edge) and
`hulls: [{d}]`; it is hashed as IGR-CJ/1 (README.md gives the exact shape). `agrees_with_model` compares
addresses and order, names (after `xs`), selection, focus, category class, `cx`, `cy`, marker, every hint
token, badge text, drawn label text and every hull `d` with what the rules give for the row's model and state.
**Effect:** `json/SR01.readouts.json` (its `readout_sha256` values depend on this projection).

## A-08 Sources and placement of the single-fault files SR04-SR13 (43 section 17.5)

"Single-fault files derived from SE01, SE02 or SE17": which document each comes from is not assigned, and
SR13 does not say where "after the node group" is. **Reading:** SR06 and SR07 need SE02 (the only one of the
three with a role, an emphasis and a hint ring on one node); all others come from SE01; SR13 puts the hull
layer between the node group's `</g>` and `<g class="igr-edges">`. Single-fault discipline of 30 section 5.6:
the generator asserts that the reference reader rejects each file and accepts it with only the named rule
disabled (rule names in the `note` column: `hull-grammar`, `W13-role`, `W13-order`, `W14-centre`,
`W15-order`, `W16`, `W12-curve`, `W11-aria`, `W11-one`, `W11-place`). **Effect:** the bytes of `bad/`.

## A-09 What W14 and W15 do not check (43 section 14)

W14 fixes `r="22"` and the shape's centre; W15 fixes the position in the node and `text-anchor="start"`.
Neither says the badge's `x`, `y` must be the node centre plus (18, -18) px. **Reading:** the reference
reader does not check the badge position (the readout carries `badge_x`, `badge_y` as printed); a badge
whose text is not a valid TEXT is rejected. **Effect:** none in this corpus (every generated badge is at
the offset).

## A-10 `MUTANTS.tsv` format (43 section 17.2 "as the other corpora")

The other corpora's `MUTANTS.tsv` files are not on the read list. **Reading:** header `mutant rule killers`,
one row per J-id, `rule` = the "Change" cell of 43 section 18.1 verbatim (Markdown backticks kept),
`killers` = the "Killed by" cell with commas and no spaces (`SC01,SC02,T-03`; cross-corpus killers as
`oracles-svg:U06`, 43 section 18.2). **Effect:** `MUTANTS.tsv` bytes.

## A-11 Python models of mutants whose transform is not fully specified (43 section 18.1)

For the oracle's own mutant-killer check (`tools/mutants_check.py`) some changes needed a concrete reading:
J25 "badges placed by LP/1 as labels" = each badge a node-kind label of its own length, default position
(X + 18, Y - 18) px, right after its node's label, drawn at the placed offset; J26 "badges given to LP/1 as
node obstacles" = a node box (26 px square) centred on the badge anchor; J34 "LP/1 `units` from the core
label" = the UTF-16 length of `dl(label)`; J58 also removes `igdm` inside `svgManifest` (whether the free
function goes through `resolveRendererOptions` is not stated; the listed killers SU02, SU03, SE01 die under
either reading); J17 = role and ring read from the raw scene JSON. Every modelled mutant is killed by every
listed corpus killer; J54, J55, J61, J62 have only inline killers and are not modelled. **Effect:** none on
corpus bytes.

## A-12 Group depth convention (43 section 6.3)

"Descending at most 64 levels below `g` (so at most 65 levels including `g`, which is the most a verified
scene has: 39 section 6.11 step 5, `GROUP_DEPTH` 64)" refers to 39 section 5.7's depth convention, which is
outside the read list (39 only section 6). **Reading:** the reference walk takes members of groups at depth 0
(the hull) to 64 below it. **Effect:** none here (the deepest corpus nesting is one level, `g3c` under `g3`);
T-10's 64/65-level cases are inline tests.
