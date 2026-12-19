# `igs-igdm/1` oracle corpus (V1b, Route B)

Status: **DRAFT** (not frozen, not audited). Written by an independent oracle author from `docs/isongraph-visualize-blueprint/39-V1B-IGS-IGDM-DESIGN.md` (DRAFT rev 2, OD-1 to OD-14 approved as recommended) and the frozen texts it cites, in Python, with no sight of any V1b TypeScript (none exists). Findings against the design are in [`AMBIGUITIES.md`](AMBIGUITIES.md); two of them (A-01, A-02) are errors in the text.

## Appendix B, reproduced first

Before anything else the worked example was rebuilt from the text alone: target `2b0bd5b0…` (V1a scene `091f6fd6a476902211f8e832892667de3e30b4e4eb3d5811161287305e221f66`) with `ok--node-hints-full-row` gives a **1,721-byte** scene with `scene_sha256` **`dc9e5a30c4fa8d5c71a18ac0515b8c811b5c37f1bfb9a9ed86f67a987c36f357`**, byte for byte the appendix (now `expected/A01.scene.json`, also S15, A02-A13, A20), and the record's `not_carried` list of the appendix. The record (`expected/A01.record.json`) is identical under every admission outcome (A01-A13, A20).

## Layout

| Path | What |
|---|---|
| `EXPECT.tsv` | one row per vector: `id group op call status code step reason field field_claimed expected source note` (`-` = none; cells escaped by `tools/runner.py` `tsv()`: `\\`, `\uXXXX` for controls, C1, U+2028/9) |
| `calls/<id>.json` | the call: `op` and its arguments; every path is relative to this directory |
| `expected/<id>.*` | expected bytes: `scene.json`, `record.json` (`igs-igdm-record/1`), `receipt.json` (in-process receipt facts, A-11), `core.json` (`coreSceneBytes` or the V1a scene), `model.json` (group M), `value.json` (address API) |
| `inputs/` | authored inputs: `s/` hint documents written with ison-py's canonical writer (each passes Ext C0-C3 unless the row tests C0-C3), `h/` hazard documents, receipts, policy and pin files, `v/` exchanged scenes, `a/` pin file and look-alike objects |
| `ext/86c463f/` | vendored Ext vectors (design 11.1; PROVENANCE.md, VENDOR.sha256, LICENSE; A-08) |
| `core/` | the frozen V1a compilation of every source used (`CORE.tsv`, `scenes/`), produced by running the built `packages/scene-core` dist (`tools/v1a.mjs`) |
| `MUTANTS.tsv` | each mutant, the design rule it breaks, how many rows kill it, and the first killers |
| `reports/` | `H-DISAGREE.tsv` (model versus reference on H/M rows: empty), `mutants.log` |
| `tools/` | the generator and checks (below) |

`status` values: `ok`/`reject` (reader, address, policy and verify calls), `enriched`/`refused`/`absent` (consume), `throws` (S0 `IgsError` rethrown, with step `S0`; or `TypeError` for API rows). Claimed per row: `status code step reason` and every `expected` file; `field` only where `field_claimed = yes` (A-03). `source`: `model` (this author's Python from the design), `ext` (Ext's reference at the pin, OD-9), `ison-py` (group M), `frozen` (V1a frozen oracles and fixtures), `design` (the two rows the design pins against Ext, A-17).

## Row counts (853: 768 from 9a5a5bc, 68 appended after design rev 4, 17 after rev 5)

| Group | Rows | Content |
|---|---|---|
| M | 19 | typed-cell model of every `consume · ok` hint file (ison-py's parse; A-12) |
| H | 585 | reader parity, verdict from Ext's reader: 190 C0/C1/R0/R1 constructs in every block of the three schemas (+1 unexpected block), 80 quoted/bare spellings (quoting list, post-Unicode-15.0 digits, the U+001C-U+001F float() trap of A-01), 53 A.5/A.6 hazards, 38 number tokens (magnitude, `lod_min`, 4,300/4,301 digits, INT64 boundaries), 30 multi-fault order rows (5.5 per-block order, C1 field order, C2 interleave and twins, C3 order and cycle, R1 across the nine receipt blocks, R2, policy file order), 25 pin-file rows, 3 build-time pin rows (11.1, N-04), 22 identifier rows (Python `isspace` versus JavaScript `\s`), 21 tagged-id rows, 19 address-API rows (`parseId`/`tagId`, lone surrogates), 18 boolean-token rows, 10 row-order rows, 9 badge rows, 7 undirected-order traps; **appended (rev 4, implementation audit)**: H508-H519 repeated column declarations with different types (`a a:T`, `a:T a`, `a:T a:U` → C0/R0 `canonical_form`; control `a:T a:T` → C1/R1) in a hint document, a receipt and a policy file (W3 erratum, F-02), H520-H566 `Object.prototype` names (`constructor`, `toString`, `__proto__`, `hasOwnProperty`, `valueOf`) as values of `meta.admission.code`, every other receipt vocabulary column, both policy tokens and every vocabulary or token column of a hint document (F-03); all field-claimed, verdicts from Ext |
| S | 61 | 16 `consume · ok` scenes + records, 3 S0 rethrows, B0 (3), B1, B2 (2), B3 (9, order rows field-claimed), B4 (7), member order, first-failure pairs, the four rows of section 8's foreign-document table (+1), step H under both policies with and without admission data, budgets from host limits |
| A | 28 | authorization outcomes over Ext's `authorize` inputs under both policies (A01-A13 and A20 share one scene and one record), smuggled per-input pins, host pins from `igdm-receipts.sha256`, API rows (look-alike, clone, stringify), three `qualifyPolicy` rows |
| C | 68 | every V1a oracle (O1, O2, O4) and fixture (n01-n17, p01-p06) and every IGDC target through `consume(…, undefined)`; strip law over every enriched S/A scene (33 `verifyEnrichedScene` projections equal the V1a bytes) |
| V | 92 | `verifyEnrichedScene`: every 6.11 reason, delegation (`SCHEMA`, `[]`), `UNSUPPORTED_EXTENSION`, `RESERVED_FIELD`, `INVALID_ENRICHMENT`, `INVALID_HINT_VALUE`, `NON_CANONICAL` (each empty container, order, whitespace), depth 64/65, integrity reasons, projection failures; **appended**: V67-V75 an `x-` value of 64 (valid), 65 and 5,000 nested arrays on `graph`, on a node and on an edge of S15 (= Appendix B) → `INVALID_SCENE`/`TOO_DEEP` (F-01, A-27); **appended (rev 5, step 1a)**: V76-V85 64 (valid) and 65 (`TOO_DEEP`) nested arrays in an `x-` value inside `interaction`, a `SceneGroup`, a member ref, `layout_intent` and a `layout_intent.nodes` entry; V86-V88 `x-` values `null` (`INVALID_VALUE`), `-1`, `1.5` (`INVALID_NUMBER`) inside a group; V89 deep `x-` plus an unknown field in one node and V90 deep `x-` plus unsorted members (both `TOO_DEEP`: step 1a first); V91-V92 65 and 5,000 nested arrays in an `x-` key of `EnrichmentRecord` (`INVALID_ENRICHMENT`: step 1a skips it) |
| D | seeded | `tools/gen_d.py <seed> [n]`, not stored (below) |

## How it was produced

* `tools/igdmlib.py`: the model, written from sections 5 to 8: byte gate, parse (P1-P6, T1-T3), canonical writer (W1-W7, predicate F with tables generated from CPython 3.12 / Unicode 15.0.0), the IGDC/1 per-block shape loop and field rules, C2, C3, IGAR/1 R0-R5 and `authorizeHints`, policy files, pin files, B0-B4, the scene build (6), the record (7 b), the consumer (8) and `verifyEnrichedScene` with a minimal IGS/1 5.8 verifier for the projection. Standard library only. Mutants are switched on through `igdmlib.MUT`.
* `tools/runner.py`: evaluates a call file with the model (shared by the generator and the mutant check). `tools/make_oracles.py`: writes every input, call, expected file and `EXPECT.tsv`. `tools/extref.py`: Ext's reference at `86c463f` (the environment variable `EXT_SRC` must point at `<isongraph-ext clone at 86c463f>/isongraph-ext/src`; there is no default), used only for H and M (OD-9). `tools/vendor_ext.py`: the 11.1 copy. `tools/v1a.mjs`: the third-party V1a step (runs the built dist; no V1b logic). `tools/crosscheck_v1a.py`, `tools/selfcheck_ext.py`, `tools/gen_d.py`, `tools/mutants.py`, `tools/make_sums.py`: checks.
* Sources read: the design; `18-IGS1-DESIGN.md` is cited by the design and `docs/specs/IGS-1.md` was read; Ext at the pin: `26-IGDC1`, `25-IGAR1`, `19-IGDM1` (sections 1 and 3), `ERRATA.md`, `strict_ison.py` and the API surface of `igdc`/`igar` (to call them), the vectors and manifests; `fixtures/oracles` (EXPECT and checksums); `packages/scene-core/test/fixtures/ext/v0.4.1/PROVENANCE.md`; `fixtures/oracles-lod/README.md` and `tools/make_sums.py` for house conventions; `packages/scene-core/dist/*.d.ts` for the result shape only. Not read: any V1b review or probe folder, any TypeScript source, ison-py's source (its behaviour was calibrated by running it, A-19).

## Regenerate and check

```text
python tools/vendor_ext.py <isongraph-ext clone at 86c463f>          # ext/86c463f (only when re-vendoring)
node tools/v1a.mjs ../../packages/scene-core/dist/index.js compile    # core/ (frozen V1a; build scene-core first)
EXT_SRC=<clone>/isongraph-ext/src python tools/make_oracles.py        # inputs, calls, expected, EXPECT.tsv, reports/H-DISAGREE.tsv
python tools/mutants.py > reports/mutants.log                          # MUTANTS.tsv; fails if the unmutated model misses any row
python tools/make_sums.py                                              # SHA256SUMS
sha256sum -c SHA256SUMS
python tools/selfcheck_ext.py                                          # optional: 168 Ext rows, port = Ext = manifest
python tools/crosscheck_v1a.py ../../packages/scene-core/dist/index.js # optional: projections and delegated rows versus the dist
python tools/gen_d.py <seed> 3000                                      # optional: differential tier
```

Needs CPython 3.12 (unicodedata 15.0.0, asserted), ison-py 1.2.0 and, for `extref`, the Ext source at `86c463f`; Node 22+ for the two `.mjs`/dist steps. Set `PYTHONIOENCODING=utf-8` on Windows consoles.

## Self-check results (this run)

* The first 836 rows of `EXPECT.tsv` (768 of them from 9a5a5bc) and every file of 64a7158's corpus outside `tools/`, `README.md`, `AMBIGUITIES.md`, `EXPECT.tsv`, `MUTANTS.tsv`, `reports/` and `SHA256SUMS` are byte-identical after the append.
* Two full regenerations (`v1a.mjs compile`, `make_oracles`, `mutants`, `make_sums`) produce byte-identical trees; `sha256sum -c SHA256SUMS` passes.
* Unmutated model: 853 of 853 rows. Mutants: **54 of 54 killed** (the 45 of section 11.4, D01 and D02 for A-01 and A-02, and for the appended rows D03 W3 per-declaration type (9 rows), D04 vocabulary membership by JavaScript object lookup (45 rows), D05 no depth check on `x-` values (6 rows); for the rev 5 rows D06 step 1a skips the objects the projection removes, D07 step 1a after steps 2 and 3, D08 step 1a also inside `EnrichmentRecord`, D09 no domain check on `x-` values). M33 is killed only by a field-claimed row (A-03); M05 is killed by a CR inside a summary line, the one place re-emission alone would accept a CR.
* The model agrees with Ext on every H and M row (`reports/H-DISAGREE.tsv` empty) except the two rows the design pins (Ext crashes), and with Ext and the manifests on 168 vendored rows, fields included.
* `crosscheck_v1a.py`: 243 dist verdicts (V inputs, delegated rows, every projection, including the nine deep-`x-` projections) equal the model's.
* Group D: seeds 0 to 7, 3,000 cases each, **0 disagreements** after A-01 and A-02 were applied; before them, seeds 0 to 3 gave 13 disagreements, all explained by those two findings. Predicate F additionally agrees with CPython `float()` on 6,672,384 strings.

## Digests

Appendix B: hint document `fb24004bc685e8b43c785fd5538b3b06948b5877ea9f0c1e91c35690eb1d3371`, V1a scene `091f6fd6…1f66`, enriched scene `dc9e5a30…f357` (1,721 bytes). Ext pins: see `ext/86c463f/PROVENANCE.md`. The corpus digest is `sha256(SHA256SUMS)`; it is reported with the hand-off and pinned in `docs/conformance/README.md` at freeze (a file cannot contain its own digest).
