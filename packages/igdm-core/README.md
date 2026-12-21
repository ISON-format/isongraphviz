# isongraph-visualize-igdm-core

V1b of ISONGraph Visualize: the qualified extension **`igs-igdm/1`**. It reads an Ext hint document (`<graph>.igdc.ison`, IGDC/1) and,
optionally, an admission receipt (`<graph>.igar.ison`, IGAR/1) in TypeScript, checks them, and adds the hints to the IGS/1 scene as
hash-bearing presentation intent: roles, emphasis, badges, rings, display labels, declared visibility and `lod_min`, interaction and
accessibility overrides, groups (hulls, hierarchies, collapse and aggregate groups) and layout intent. It implements
`docs/isongraph-visualize-blueprint/39-V1B-IGS-IGDM-DESIGN.md` (DRAFT rev 5, owner rulings OD-1 to OD-14 approved as recommended).

## Status

**DRAFT: implemented and tested, audited once (`reviews/39-implementation-audit.md`, F-01 to F-12 addressed), NOT frozen.**

- Independent oracle corpus `fixtures/oracles-igdm/` (853 rows, digest `e55a27d1…`): **853 / 853** pass (`npm test`, and `npm run corpus` against the built dist).
- Mutation matrix: design section 11.4 (M01-M45), the oracle's D01-D09, the audit's X04, X05 and H15 (the OD-15 host default) (57 mutants), each run against the corpus, then
  the qualification record, then the package tests: **57 / 57 killed** (`npm run mutants`). Not mutated, by decision: the second canonical checks
  of design section 5.4 (`igdc/hints.ts`, `igar/receipt.ts`) are unreachable once C1/R1 pass (the typed model re-emits the parsed document exactly,
  as in Ext); they are kept as defence in depth. M41 and M43 are written for the module-private reader: weakening only the brand check of
  `verificationLabel` is equivalent now (the `#private` read throws `TypeError` for any unbranded object), so each mutant adds the lenient path it names.
- Route B qualification over the vendored Ext manifests (design section 11.2): **296 / 296 claimed rows** and 14 / 14 cross-checks pass;
  40 Python-only rows are listed, not claimed. The record is [`test/QUALIFICATION.md`](test/QUALIFICATION.md).
- `scene-core` (frozen V1a) is a dependency and is not changed. With no hint document the result **is** the V1a compilation, byte for byte.
- Not done: the adoption of enriched scenes by layout, LOD and renderer packages (OD-8, a separate tranche); a browser smoke run and a browser
  measurement (section 12 asks for one browser too).

## Limits: the 8 MiB host default (OD-15 B) and Ext's 64 MiB ceiling

`createIgdmConsumer` applies `HOST_DEFAULT_IGDM_LIMITS` (`maxPayloadBytes` **8 MiB** = 8,388,608; 1,048,576 rows per table; group depth 64) to every
field the host omits, so `limits: { maxRowsPerTable: 1000 }` still has the 8 MiB byte budget. The budget bounds the hint document (step H, C0) and
the receipt (step A). A host that must read larger documents raises it explicitly, up to Ext's ceiling `DEFAULT_IGDM_LIMITS` (64 MiB), for example
`createIgdmConsumer({ pins, policy, presentation, limits: { maxPayloadBytes: 67108864 } })`; anything above the ceiling is a `RangeError`. The
Ext-parity functions (`readHintSet`, `inspectReceipt`, `TrustPolicy.fromIson`, `DeliveryPins.fromSha256Sums`, `authorizeHints`) keep Ext's
limits as their default, and `verifyEnrichedScene` always uses them. **Above about 1 MiB, call `consume` in a Worker**: the measurements below
show multi-second main-thread blocks from 8 MiB on.

### Measurements (Node), and why 64 MiB is not the host default

`node scripts/measure.mjs` (Node 24.18.0, Windows x64, one process per point, `--max-old-space-size=8192`), `allow-unverified`, no admission data:

| Hint document | Bytes | `readHintSet` (C0-C3) | `consume` (incl. V1a compile, B0-B5) | Peak RSS |
|---|---|---|---|---|
| node rows, about 1 MiB (6,168 rows) | 1,035,028 | 0.41 s | 0.64 s | 247 MiB |
| node rows, about 8 MiB (49,344 rows) | 8,367,286 | 2.9 s | 3.6 s | 933 MiB |
| node rows, just under 64 MiB (381,300 rows) | 65,362,408 | 23.8 s | 36.3 s | 4,718 MiB |
| one bare label token, about 1 MiB | 1,045,615 | 0.02 s | 0.04 s | 77 MiB |
| one bare label token, about 8 MiB | 8,385,647 | 0.12 s | 0.25 s | 195 MiB |
| one bare label token, just under 64 MiB | 67,105,903 | 0.77 s | 1.8 s | 893 MiB |

Time and memory grow linearly. At the default `maxPayloadBytes` (64 MiB, IGDM's own `max_payload_bytes`) a row-heavy document costs about 36 s of
main-thread time and close to 5 GB in Node, which is not acceptable for a browser tab. Ext's 64 MiB is
therefore only the ceiling; the owner ruled OD-15 (B), the 8 MiB host default above (design 39 rev 7, sections 3.1, 9, 12). No browser was measured.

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

## API (design section 9) and its deviations

Deviations from the design text, all accepted by the audit (F-10) and reflected in design rev 4/5: `tagId` takes a raw INT64 `bigint` or a
well-formed string (and a `NodeId`); R4's `field` names are Ext's (`verification`, `verifier`, `profile`, `core_commit`, `runtime`,
`admission`, `resolution`); a limit that is not a non-negative integer is a `TypeError`, one raised above its default a `RangeError`;
`verifyEnrichedScene` uses scene-core's own `SCHEMA` and `MISSING_FIELD` for containers; `x-` keys are allowed inside `interaction` as in every
IGS/1 object. `DeliveryPins`, `Receipt`, `TrustedAdmission` and `EnrichmentReceipt` are minted only by their factories (a module-private token
refuses `new` at run time); their classes and prototypes are frozen, and the trust checks and `verificationLabel` read module-private state,
never a member a caller could redefine.


`createIgdmConsumer({ pins, policy, presentation, limits? }).consume(source, "ison-v1", { hints, admission? } | undefined)` returns
`absent` (the V1a compilation), `enriched` (scene, bytes, hash, in-process receipt, record bytes) or `refused` (with the V1a compilation and
an `IgdmError`); a V1a failure is scene-core's `IgsError`, rethrown. Also: `readHintSet` (C0-C3), `parseId`, `tagId`, `compareTypedNode`,
`compareTypedEdge`, `inspectReceipt` (R0-R2), `checkSubject` (R3), `qualifyPolicy` and `TrustPolicy` (R4), `DeliveryPins` (R5),
`buildReceiptPins` (the application-build step of section 11.1), `authorizeHints`, `verificationLabel`, `verifyEnrichedScene`, `groupsOf`,
`layoutIntentOf`, `DEFAULT_IGDM_LIMITS` (Ext's ceiling), `HOST_DEFAULT_IGDM_LIMITS` (the consumer's default).

### The `./scene` subpath (design 40, OD-20)

`isongraph-visualize-igdm-core/scene` is for packages that only read enriched scenes (layout, LOD, renderers). It exports
`verifyEnrichedScene`, `groupsOf`, `layoutIntentOf`, the errors they throw (`IgsError`, `HashUnavailableError`) and the scene types
(`EnrichedScene`, `EnrichedSceneNode`, `EnrichedSceneEdge`, `SceneGroup`, `LayoutIntent`, `LayoutNodeIntent`, `NodeInteraction`,
`EdgeInteraction`, `EnrichmentRecord`). It does not load the CPython Unicode tables, the ISON reader, IGDC or IGAR. Its exports are the
same objects as the root's, so `instanceof` works across the two entry points. The root still exports everything.
`"sideEffects": false` is set because no module's import-time code writes to state outside its own module. It may read imported
constants: `ison/unicode.ts`, for example, builds its sets from the imported tables. A bundler that drops a module none of whose exports
is used therefore changes nothing else. The brand `WeakSet`s, mint symbols and frozen classes belong to the module that defines them.
`test/import-time.test.ts` enforces this with an allow-list of the forms import-time code may use (`test/import-time.ts`); any other
form fails the test until it is reviewed. `test/scene-subpath.test.ts` bundles with esbuild 0.28.2 (`--bundle --format=esm --minify
--platform=browser`) and checks design 40's bound: `verifyEnrichedScene` from `./scene` is at most 20 KB minified over `verifyScene`,
with no Unicode table data, and the same holds from the root. Measured: 46,342 bytes from either entry point (92,135 from the root before
this change); `verifyScene` alone is 33,801.

## Commands

- `npm run check`: typecheck, the vitest suite (unit tests, the whole corpus against `src`, the qualification record, the vendored-vector
  proofs), build.
- `npm run corpus`: every corpus row against the built `dist` (`npm run build` first); exits 1 on any mismatch; nothing is skipped.
- `npm run mutants`: the 57 mutants, each applied to a scratch copy of the package, built and run against the corpus, the qualification record
  and the package tests; the repository is never written; exits 1 on any survivor (`--fixtures <dir>` runs against a corpus snapshot). M31 (`\p{Nd}` instead of the pinned digits) is visible only on an engine whose Unicode is newer than
  15.0 (Node 24 here).
- `npm run qualify`: regenerates `test/QUALIFICATION.md` from the built `dist` (`-- --check` compares only).
- `node scripts/measure.mjs [MiB ...]`: the section 12 measurements above (built `dist`; not part of the suite).
- `npm run differential -- --ext <isongraph-ext/src> <seed> ...`: the seeded differential tier (group D) against Ext's own reader; needs
  CPython 3.12 with ison-py 1.2.0 and an Ext source tree; offline only, not part of `npm test` or CI.

Test fixtures: `test/fixtures/ext/86c463f/` is a byte-for-byte copy of `fixtures/oracles-igdm/ext/86c463f/` (proved by its `VENDOR.sha256`).
