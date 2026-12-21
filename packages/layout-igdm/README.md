Visualize-level binding of IGL/1 layout bytes to `igs-igdm/1` scenes; not IGL/1 §6.2 binding; DRAFT until `igs-igdm/1` freezes (design 40, OD-16 (b), OD-17)

# isongraph-visualize-layout-igdm

Step 1 of the OD-8 adoption tranche (`docs/isongraph-visualize-blueprint/40-OD8-ADOPTION-DESIGN.md` rev 3, sections 4.2 and 5-8; OD-16 to
OD-25 approved): IGL/1 layouts for enriched (`igs-igdm/1`) scenes. Five additive, opt-in entry points (OD-18), each the `layout-core`
function it parallels with exactly one change: the scene is verified with `igdm-core`'s `verifyEnrichedScene` instead of `scene-core`'s
`verifyScene`.

| Function | Counterpart in `layout-core` |
|---|---|
| `bindEnrichedLayout(sceneBytes, layoutBytes)` | `bindLayout` |
| `computeEnrichedLayout(sceneBytes, policy, options?)` | `computeLayout` |
| `computeEnrichedForceLayout(sceneBytes, config, options?)` | `computeForceLayout` |
| `computeEnrichedFixedLayout(sceneBytes, positions)` | `computeFixedLayout` |
| `verifyEnrichedReproducible(sceneBytes, layoutBytes, options?)` | `verifyReproducible` |

`HashUnavailableError`, `IgsError` and `LayoutError` are re-exported from `layout-core`. No new error code or reason; no hash parameter.

- **Bind to what is presented.** A layout of an enriched scene carries `scene_sha256` = SHA-256 of the exact enriched scene bytes, never the
  projection's (design 40 section 5.4). Positions are those `layout-core` computes for the projection (`coreSceneBytes`): `igl-force/1` reads no
  presentation field and `igl-fixed/1` reads only node refs.
- **Carried, not used.** `layout_intent`, `groups` and every hint are carried in the bound scene (`BoundEnrichedLayout.scene`, read with
  `igdm-core`'s `layoutIntentOf`) and in its hash; no function reads them (OD-22).
- **Containment** (design 40 Law 3: for a scene that does not declare exactly `extensions: ["igs-igdm/1"]` every function returns the same
  bytes and throws the same error class, code and reason as its counterpart). What is tested: the EC rows of the corpus (every frozen
  `oracles-igl` row that takes a scene), and `test/containment.test.ts`, which runs each function and its counterpart on frozen core scenes
  with the hostile config, policy, budget and positions cases of design 40 section 4.2 and, for `bindEnrichedLayout` and
  `verifyEnrichedReproducible`, frozen, tampered and invalid layouts and hostile `options`, and requires equal outcomes. Inputs outside those
  cases are not compared.
- **`layout-core` is not edited** (OD-19 C''). `src/copied-from-layout-core.ts` holds verbatim copies of `validatePolicy`, `resolveBudget`,
  `snapshotPositions` and the declarations they use; `test/copied.test.ts` compares them with `layout-core`'s source (TypeScript compiler API,
  top-level declarations by name), so a change to one of them in `layout-core` fails the suite until the copy is renewed. The rest of
  `src/enriched.ts` re-composes `layout-core`'s `bindLayout`, `budgetOf`, `computeLayout`, `verifyReproducible`, `computeForceLayout` and
  `computeFixedLayout` by hand (their order of checks, with `verifyEnrichedScene` in place of `verifyScene`): those six declarations are not
  copied but their source text is pinned by SHA-256 in `test/copied.test.ts`, so a change to one of them fails the suite until
  `enriched.ts` is re-checked and the pin renewed; their behaviour is guarded only by the differential cases and EC rows above. Enriched
  results are rebound by replacing the trailing scene hash and re-verifying with the public `verifyLayout`.

Dependencies: `isongraph-visualize-scene-core`, `isongraph-visualize-layout-core`, `isongraph-visualize-igdm-core` (all `file:`); no
third-party runtime dependency; browser-safe source (no `node:` import).

## Status

**DRAFT: implemented test-first against the DRAFT corpus; audited once (`reviews/40-implementation-audit.md`, F-01 to F-06 addressed); NOT frozen.** No conformance claim is made for enriched scenes before
`igs-igdm/1` and `fixtures/oracles-igdm` freeze (OD-17), and none about IGL/1 section 6.2 (OD-16 (b)); no public document is edited (OD-25).

- Oracle corpus `fixtures/oracles-igl-igdm/` (DRAFT, 124 rows, written by a separate Python oracle author): **124 / 124** (`npm test`, and
  `npm run corpus` against the built dist). The runner also checks `SHA256SUMS` and the `.sha256` sidecars, the pinned per-(group, op, outcome)
  counts and the exact row ids in order (the DRAFT digest is not pinned), the path rules, every EC restatement against the frozen
  `oracles-igl/EXPECT.tsv`, the strip law on every positive EF/EL/EX row, and that every positive row's layout verifies and binds through
  `bindEnrichedLayout`. `--only` with an unknown or no row id exits non-zero; a partial run prints how many rows it skipped.
- Mutation matrix K01-K23 (design 40 section 7, `fixtures/oracles-igl-igdm/MUTANTS.tsv`): `npm run mutants` applies each mutant to a scratch
  copy (K03/K04 to a scratch copy of `layout-core`; the repository is never written), builds it and runs both the corpus and the package
  tests. Killers are strict: every killer `MUTANTS.tsv` lists, after the corrections of `ERRATA.tsv` (ER-01 removes EB03 from K01), must be
  observed, or the run fails. Five audit mutants (A-X1 to A-X4, A-X6: the auditor's mutants of `verifyEnrichedReproducible`,
  `bindEnrichedLayout` and the `options.budget` snapshot; not in `MUTANTS.tsv`) run beside K01-K23 with their inline killers.
  **28 / 28 killed** (23 + 5), each by all of its listed killers (K11, K16, K23 and the audit mutants by the inline tests named, the others by
  corpus rows). `--work` refuses a directory that is not empty and was not created by the runner, and any path inside the repository.

## Scripts

```text
npm ci && npm run check      # typecheck, tests (corpus included), build
npm run corpus               # the corpus against dist/ (build first)
npm run mutants              # K01-K23 (build of the siblings first)
```
