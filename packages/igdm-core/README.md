# isongraph-visualize-igdm-core

V1b of ISONGraph Visualize: the qualified extension **`igs-igdm/1`**. It reads an Ext hint document (`<graph>.igdc.ison`, IGDC/1) and,
optionally, an admission receipt (`<graph>.igar.ison`, IGAR/1) in TypeScript, checks them, and adds the hints to the IGS/1 scene as
hash-bearing presentation intent: roles, emphasis, badges, rings, display labels, declared visibility and `lod_min`, interaction and
accessibility overrides, groups (hulls, hierarchies, collapse and aggregate groups) and layout intent. It implements
`docs/isongraph-visualize-blueprint/39-V1B-IGS-IGDM-DESIGN.md` (DRAFT rev 3, owner rulings OD-1 to OD-14 approved as recommended).

## Status

**DRAFT: implemented and tested, NOT frozen, NOT audited.**

- Independent oracle corpus `fixtures/oracles-igdm/` (768 rows): **768 / 768** pass (`npm test`, and `npm run corpus` against the built dist).
- Mutation matrix of design section 11.4 plus the oracle's D01, D02 (47 mutants): **47 / 47 killed by the corpus** (`npm run mutants`).
- Route B qualification over the vendored Ext manifests (design section 11.2): **296 / 296 claimed rows** and 14 / 14 cross-checks pass;
  40 Python-only rows are listed, not claimed. The record is [`test/QUALIFICATION.md`](test/QUALIFICATION.md).
- `scene-core` (frozen V1a) is a dependency and is not changed. With no hint document the result **is** the V1a compilation, byte for byte.
- Not done: the adoption of enriched scenes by layout, LOD and renderer packages (OD-8, a separate tranche); measuring the limits of design
  section 12 (all are provisional and unmeasured); a browser smoke run.

## Route B and the reader

Visualize parses the hint document and the receipt itself (Route B, owner ruling R-V1B-1). There is no Python and no Ext code at run time.
The reader under `src/ison/` is a **schema-scoped port** of ison-py 1.2.0's reader and canonical writer (OD-1; ison-ts was measured unfit:
it rounds integers above 2^53 and quotes numeric-looking strings differently). It serves only IGDC/1 hint documents, IGAR/1 receipts and
IGAR-POLICY/1 policy files, never graph sources. Every Unicode-dependent decision uses tables generated from the reference CPython 3.12
(Unicode 15.0.0) by `tools/gen-unicode-tables.py` (`src/ison/unicode-cpython312.ts`, its sha256 pinned in a test), never the JavaScript
engine's `\p{Nd}`, `\s`, `trim()` or `toLowerCase()`. Integers are `bigint`, never `number`.

## The trust boundary, in plain words

- A hint document that passes C0-C3 is **well-formed**, not verified. Checking that it names this graph (B1) and that its addresses exist in
  the scene (B3) proves it points at this graph, not that the hints are true.
- Only `authorizeHints` **authorizes**: the receipt bytes must be pinned by the host (R5), well-formed (R0-R2), about exactly these graph,
  binding, payload and hint bytes (R3), and acceptable to the host's policy (R4). Pins and policy come from the **host configuration**
  given once to `createIgdmConsumer` and compiled into the application; they are never taken from the data being checked.
- The **scene never says whether it was verified**: the same graph and hint bytes give the same scene bytes and hash whatever the receipt.
  "Verified" lives only in the in-process `EnrichmentReceipt`, which cannot be serialized, cloned or imitated; `verificationLabel` is the
  only way a UI may obtain the label. The serialized `igs-igdm-record/1` holds only facts anyone can recompute and proves nothing about trust.
- `presentation: "authorized-only"` refuses unauthorized hints (and never parses them); `"allow-unverified"` shows them, labelled unverified.
  There is no default.

## API (design section 9)

`createIgdmConsumer({ pins, policy, presentation, limits? }).consume(source, "ison-v1", { hints, admission? } | undefined)` returns
`absent` (the V1a compilation), `enriched` (scene, bytes, hash, in-process receipt, record bytes) or `refused` (with the V1a compilation and
an `IgdmError`); a V1a failure is scene-core's `IgsError`, rethrown. Also: `readHintSet` (C0-C3), `parseId`, `tagId`, `compareTypedNode`,
`compareTypedEdge`, `inspectReceipt` (R0-R2), `checkSubject` (R3), `qualifyPolicy` and `TrustPolicy` (R4), `DeliveryPins` (R5),
`buildReceiptPins` (the application-build step of section 11.1), `authorizeHints`, `verificationLabel`, `verifyEnrichedScene`, `groupsOf`,
`layoutIntentOf`, `DEFAULT_IGDM_LIMITS`.

## Commands

- `npm run check`: typecheck, the vitest suite (unit tests, the whole corpus against `src`, the qualification record, the vendored-vector
  proofs), build.
- `npm run corpus`: every corpus row against the built `dist` (`npm run build` first); exits 1 on any mismatch; nothing is skipped.
- `npm run mutants`: the 47 mutants, each applied to a scratch copy of `src`, built and run against the corpus; the repository is never
  written; exits 1 on any survivor. M31 (`\p{Nd}` instead of the pinned digits) is visible only on an engine whose Unicode is newer than
  15.0 (Node 24 here).
- `npm run qualify`: regenerates `test/QUALIFICATION.md` from the built `dist`.
- `npm run differential -- --ext <isongraph-ext/src> <seed> ...`: the seeded differential tier (group D) against Ext's own reader; needs
  CPython 3.12 with ison-py 1.2.0 and an Ext source tree; offline only, not part of `npm test` or CI.

Test fixtures: `test/fixtures/ext/86c463f/` is a byte-for-byte copy of `fixtures/oracles-igdm/ext/86c463f/` (proved by its `VENDOR.sha256`).
