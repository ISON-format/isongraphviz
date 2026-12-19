# Findings and readings against `39-V1B-IGS-IGDM-DESIGN.md` rev 2

Every place where the design text was wrong, silent or open to two readings while this corpus was built. For each: what was chosen and why. A-01 and A-02 are errors in the text (the corpus follows CPython / ison-py, which the design itself names as the reference); the rest are readings.

## Errors in the text

**A-01 (section 5.3, predicate F; Appendix A.7).** The text says: "map every PYSPACE code point to a space and every DECIMAL code point to its ASCII digit". CPython 3.12's `float()` does **not** treat U+001C, U+001D, U+001E, U+001F as whitespace (for ASCII it uses its own ASCII `isspace`, which excludes them), although `str.isspace()` (PYSPACE) includes them. So `float("9\x1c")` fails and ison-py writes the string `9<U+001C>` **bare**; a port that follows the text quotes it, refuses that canonical hint document at C0, and accepts the quoted spelling that Ext refuses. Found by the group D differential (seeds 1 and 2), then confirmed exhaustively: with U+001C to U+001F excluded from the mapping, this author's predicate F agrees with CPython `float()` on 6,672,384 strings (every scalar `c` alone and in `9c`, `c9`, `1c5`, `cinf`, `-c1`); with the text's rule it does not. Appendix A.7's 1,280,490-string check did not cover this because its hazard alphabet has no U+001C to U+001F next to a digit. Rows H250 to H255 (and the other-spelling rows next to them); oracle mutant D01 ("the text as written") is killed by 6 rows. Fix: "map every PYSPACE code point **except U+001C to U+001F** to a space".

**A-02 (section 5.2, P4).** "The next non-blank, non-comment line, tokenized by T1 only." The line is chosen by its strip, but ison-py tokenizes the **unstripped** line: a trailing U+00A0 or U+001F, or a leading U+001C, stays part of a field name, so such a document passes C0 and fails C1 (columns differ), not C0. A port that strips first answers C0. Found by group D (seed 0); rows H432 to H435; oracle mutant D02 is killed by 3 rows. Fix: say "tokenizes the raw line by T1 (only space and tab separate; no strip)".

**A-03 (sections 5.9 and 11.4: `field` is "not claimed", yet M33 must be killed).** C3's group order (M33) only changes which group is reported (`field`); code and step are the same. The same holds for the per-block order rows of 5.5 that share a code, and for B3's semantic order ("within each table in semantic order" is visible only in `field`). With field unclaimed, no row can kill M33. Chosen: `EXPECT.tsv` has a `field_claimed` column; it is `yes` on the 39 rows whose purpose is an order (multi-fault rows, C3 order, B3 order, B4 later-membership) and `no` elsewhere. M33 is killed only by H462 (field-claimed). The design should state that field is claimed on those rows, or drop M33.

## Readings (the text is silent or loose)

**A-04 (section 8, B3 `field`: "the IGDC row path").** No format is given. Chosen: the key shapes Ext's IGDC implementation uses in C1/C2 fields (this author's port reproduces all of them on the 168 Ext rows it can run): node `table.nodes.<type>:<tagged id>`, edge `table.edges.<st>:<sid>/<rel>/<tt>:<tid>/<ord>`, member `table.members.<gid>/<type>:<tagged id>`. Note these differ from IGDM/1's printed edge key shape (`<st>:<sid>-<rel>-<tt>:<tid>#<ord>`, `19` section 3).

**A-05 (section 6.11 step 2, unknown key).** "Closed objects" names no reason for an unknown non-`x-` key. Chosen `INVALID_SCENE`/`UNKNOWN_FIELD`, the reason the frozen V1a `verifyScene` gives for its own closed objects (observed on V66's projection). Rows: V66.

**A-06 (section 6.11 step 1, delegation).** "`[]` → `NON_CANONICAL`": the frozen dist answers `NON_CANONICAL` even when reserved names are present (V03), i.e. before `RESERVED_FIELD`. Expected values of every delegated row are the dist's answers (`tools/crosscheck_v1a.py`, 191 verdicts, 0 mismatches).

**A-07 (sections 6.5, 6.11, `direction` without `family`).** C1 makes it impossible from a hint document, but an exchanged scene can carry it. Chosen `INVALID_HINT_VALUE` (6.5 "direction ... only with family"). Row V35.

**A-08 (section 11.1, vendoring).** The design names `packages/igdm-core/test/fixtures/ext/86c463f/`; the oracle author may write only under `fixtures/oracles-igdm/`, so the copy is `ext/86c463f/` here (PROVENANCE.md, VENDOR.sha256 with the `*` marker, LICENSE, the three Ext SHA256SUMS verified). The implementation copies it byte for byte. The design's file counts (142, 133, 2) exclude each set's own SHA256SUMS; the git trees hold 143, 134, 3 files (280 copied with LICENSE).

**A-09 (section 11.3 group V, "depth 64 passes, 65 fails").** Read with the 5.7 convention as group depth: a chain of 65 groups (depths 0 to 64) passes (V51), 66 fails `GROUP_DEPTH` (V52).

**A-10 (section 7, `not_carried`).** Spelled `nodes.<col>`/`edges.<col>` as in Appendix B (not `table.nodes.<col>`); only the eight columns of 6.8; a non-null `_x` sibling counts under its base column; omitted when empty (S03).

**A-11 (section 7 (a), in-process receipt).** It has no serialization, so the corpus states the expectation as `expected/<id>.receipt.json`: `admission`, `presented_as`, `label` (`verificationLabel`) and `admission_failure` `{code, step}`. The failure `field` is left out (not claimed); Appendix B's `field: "receipt"` for R5 is what the model produces.

**A-12 (sections 9 and 11.3 group M, model format).** `IsonCell` is serialized as canonical JSON: `{"t":"int","v":"<decimal>"}` (a JSON number cannot hold INT64), `{"t":"float","v":"<repr>","text":"<token>"}`, `{"t":"str"|"bool"|"null",...}`; rows in file order; ids stay tagged strings. The float token text equals `repr` because every M file passed C0.

**A-13 (section 8, S0 versus H and A0).** S0 is first in the table, so a V1a-rejected source with an oversize hint document is S0 (S58), also under `authorized-only` without admission data (S59).

**A-14 (sections 6.4 and 8 B4, ancestry).** "A node's hierarchy groups form a chain": ancestry is taken over `parent` links whatever the intent of intermediate groups; reachability counts any descendant with members (V63, S38, S39).

**A-15 (section 6.11 step 2, order inside the schema step).** Not given. Each V row carries exactly one fault.

**A-16 (sections 5.8 and 7, API mechanism rows M41 to M43).** `structuredClone`, `JSON.stringify` and `WeakSet` branding are JavaScript; the corpus expresses them as `op: "api"` call files (`label-lookalike`, `label-clone`, `stringify-consumption`, `stringify-admission`) with the contract outcome `TypeError`. The TypeScript runner executes the real operations; this author's Python model only mirrors the outcome.

**A-17 (section 5.6, `i:` ids above 4,300 digits).** Ext raises an uncaught `ValueError` both in `verify_hints` and in `parse_id` (recorded in the row notes); expected values are the design's `INVALID_ADDRESS` C2 (rows marked `source = design`: H345, H-ADDR11).

**A-18 (section 5.2, P5 summary search).** "A later one replaces it; a blank line ends the search": read as: after a `---` line the next non-blank, non-comment line is the summary; a later `---` replaces it; a blank line right after `---` ends the block with no summary. Agrees with Ext on every row.

**A-19 (section 5.3, W2 name rules).** `_validate_block_name` / `_validate_field_name` are named, not listed. Calibrated by running ison-py 1.2.0 (not reading it): block kind and name refuse empty, space, tab, LF; a field name additionally refuses a leading `#` and any `|`; `"` and `\` and every other character are allowed. All H rows agree.

**A-20 (section 5.2, T1 and P6 corners).** Not stated but reproduced: a quoted token ends at its closing quote and text right after it starts a new token (`"x"y` is two tokens); `::x` is a reference with an empty type, re-emitted `:x`; `:` alone is a string; `:x:` (empty id) is a writer error.

**A-21 (section 11.3 group C, accepted fixtures).** The frozen `fixtures/oracles/fixtures/EXPECT.tsv` gives only `accept`; the expected core bytes of p01 to p06 are those of the frozen V1a dist (`core/`).

**A-22 (IGS/1 section 8 reasons).** The frozen dist reports `MALFORMED_SOURCE` with reasons `INVALID_BLOCK_NAME` (ISONL target) and `PARSE_ERROR` (Ext's `other.target.ison`), which are not in IGS/1 section 8's reason list. S0 rethrows unchanged, so those are the expected values (S11, S59).

**A-23 (section 3.1 limits and authorizeHints).** The host `limits` also bound the receipt (authorizeHints receives them), so with a lowered `maxPayloadBytes` and step A first a receipt can fail its own size budget; that is what M44 changes (S55, S56).

**A-24 (Appendix C coverage).** "Each Ext C0/C1/R0/R1 reject construct placed in every block": done for nine constructs (repeated, typed, computed column; summary; reference cell; missing and extra column; missing and duplicate block) plus an extra meta row, in all 6 + 9 + 5 blocks (190 rows); none was unconstructible.

**A-25 (section 11.3 group S count).** "≈ 48" became 61 rows: the 4 policy-table rows, 5 step-H rows and the first-failure pairs were each written once per variant named in the text, plus order rows for B3 and B4.
