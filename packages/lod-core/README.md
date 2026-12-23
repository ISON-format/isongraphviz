# isongraph-visualize-lod-core

Generic semantic level of detail (IGLOD/1), implementing `docs/isongraph-visualize-blueprint/29-LOD-DESIGN.md` (rev 5), and, on the subpath
`isongraph-visualize-lod-core/enriched`, IGLOD/1 over enriched `igs-igdm/1` scenes (design 44, OD-8 adoption step 4; DRAFT, no conformance claim).

```
(verified scene, bound layout, LODState)  ->  View          (deriveView)
```

A pure, deterministic derivation: which scene nodes and edges are visible, which aggregate stands in for hidden nodes, how many edges each
aggregate edge stands for, and at which level (`hidden`, `short`, `full`) each label is shown. Inputs are graph topology and
application-supplied hints only. It never changes a scene, a layout or either hash, never measures pixels or text, and has no domain vocabulary.

## Status

**Implemented, tested, NOT frozen, NOT qualified.** This is the first implementation of the design. The design itself is a draft (rev 5).
The `./enriched` subpath (design 44) is **DRAFT until `igs-igdm/1` freezes; no conformance claim** is made for enriched scenes.

- Depends on `isongraph-visualize-scene-core` and `isongraph-visualize-layout-core` by `file:` path (both frozen; neither is modified here), and,
  for `./enriched` only, on `isongraph-visualize-layout-igdm` (`bindEnrichedLayout`) and `isongraph-visualize-igdm-core/scene` (`verifyEnrichedScene`,
  `groupsOf`). Only `src/enriched.ts` and `src/igdm.ts` import those two; the root entry point reaches neither (its bundle is unchanged).
- The package source imports no Core (`ison-graph-ts`), no Ext and no renderer. Core is nevertheless loaded at run time transitively through
  scene-core and layout-core (design section 12).
- The worked Examples A, B and C of design section 14 are reproduced byte for byte (state, aggregate ids, views, `view_sha256` and the work
  formula values 3,127 / 3,492 / 3,507); the test reads the printed bytes out of the design document.
- The independent oracle corpus `fixtures/oracles-lod/` is not part of `npm test`; `scripts/corpus-check.mjs` runs it against the built `dist` through the real
  verifiers (see `docs/isongraph-visualize-blueprint/reviews/29-implementation-notes.md` for what was run, the design defects found and the ambiguities).
- Tests: 301 in 17 files (32 of them for `./enriched`, T-01..T-18 of design 44 section 15). The new DRAFT corpus `fixtures/oracles-lod-igdm/` (164 rows) runs through `scripts/corpus-igdm.mjs`; `npm run corpus` runs both corpora. `node scripts/mutation.mjs` (on a scratch copy; green baseline required) reports its mutants as killed, survived or inconclusive.
- The independent audit (`reviews/29-code-audit.md`) findings I-1, I-2, I-3 and the cheap minors are fixed; see the implementation notes for the rest.

## API

`verifyLODState`, `hashLODState`, `serializeLODState`, `emptyState`, `collapseGroup`, `expandGroup`, `replaceGroups`, `setPinned`, `withZoom`,
`withLayout`, `deriveAggregateId`, `isAggregateId`, `suggestGroups` (`pendant-fold/1`, `components/1`; `kcore/1` is reserved and unqualified),
`deriveView`, `serializeView`, `projectToView`, `resolveFromView`, `resolveAggregateEdge`, `checkViewConservation`, `LODError`,
`DEFAULT_LOD_BUDGET`, `LOD_HARD_LIMITS`. Everything that derives an aggregate id is `async` (WebCrypto SHA-256).

Every root function refuses an enriched scene with `IgsError` `UNSUPPORTED_EXTENSION` (`fixtures/oracles-lod` row X02 keeps its verdict);
the reserved state names (`groups`, `group_source`, `levels`, `lod_min`, `visibility`, ...) stay refused everywhere.

## `isongraph-visualize-lod-core/enriched` (design 44; DRAFT, no claim)

Nine functions, additive and opt-in; error classes are the root's (import `LODError`, `IgsError`, `LayoutError` from the root).

- **Counterparts** `deriveEnrichedView`, `suggestEnrichedGroups`, `resolveEnrichedAggregateEdge`, `checkEnrichedViewConservation`: the root functions
  with `bindEnrichedLayout` / `verifyEnrichedScene` injected in place of `bindLayout` / `verifyScene`; same budgets, limits, work formulas, orders and
  outputs. Views stay `IGLOD-VIEW/1` and states plain `IGLOD/1`, bound to the SHA-256 of the **enriched** scene bytes (aggregate ids are hashed over
  it). For a scene without `extensions` each returns exactly what its root function returns. `igdm/` rule ids stay `UNSUPPORTED_RULE`.
- **`enrichedGroupCatalog(scene)`**: one entry per IGDM group (scene order) with its eligibility, leaf set and `igagg1:` id. A `collapse`,
  `hierarchy` or `aggregate` group with at least two leaves is eligible; its leaf set is its direct members plus those of the descendants its walk
  reaches (a `collapse`/`aggregate` group passes only `collapse`/`aggregate` groups, a `hierarchy` group every group that is not a `hull`).
  A `hull` group is never an IGLOD/1 group and its members never propagate (reason `HULL`); fewer than two leaves is `SINGLE_LEAF`.
- **`initialEnrichedLODState(scene, layout, {label_policy, zoom_milli, edge_policy?})`**: the initial state whose `collapsed` are the leaf sets of the
  eligible groups that declare collapse (`aggregate` always; `collapse`/`hierarchy` with `collapsed: true` or `visibility: "collapsed"`),
  deduplicated; fails closed (`OVERLAPPING_GROUPS`, `DEPTH_LIMIT`, `GROUP_LIMIT`, `MEMBER_LIMIT`, `STATE_BYTES`). Seeded groups carry no label.
- **`deriveLevelFilter(scene, level)`** (`IGLOD-LEVEL/1`): the nodes, edges and groups whose own `lod_min` exceeds the host's integer `level`
  (0 ... 1024; anything else is `INVALID_POLICY/INVALID_LEVEL`). No cascade between a group and its members. Mapping zoom to a level is the host's.
- **`deriveDeclaredHidden(scene)`** (`IGLOD-HIDDEN/1`): the groups hidden by declaration (their own `visibility: "hidden"` or an ancestor's,
  through `parent`, any intent) and the nodes that are direct members of such a group, whatever their own `visibility`.
- **`aggregateGlyphs(view, catalog, hidden, filter, base)`** (rule H-2, synchronous): an aggregate's glyph is drawn iff some leaf is not in the base
  hidden set B **and** no IGDM group maps to it or some mapped group is neither hidden by declaration nor below the level.

**Host rule H-1 (normative for hosts).** IGR/1 keeps one runtime hidden set. Keep the **base set** B yourself: initially `initialEnrichedState`'s
hidden nodes and edges plus `deriveDeclaredHidden(...).nodes`, then the user's hides and shows. Whenever the level, the LOD state or B changes, set
the IGR/1 hidden set to exactly **B ∪ filter(level).nodes/edges ∪ the `hidden` members of the view's emitted aggregates** (send `set-hidden`
intents in chunks of at most `maxIntentTargets`, 60,000 by default, and keep exported states within `maxStateBytes`). Never show an element
because it left the filter or an aggregate (that would reveal a declared-hidden or user-hidden one); apply every user hide or show to B and recompute,
never directly to IGR/1; a user "show" of an element that the filter lists or an aggregate hides has no visible effect until the level or the LOD state
changes. Apply the filter **through the state** (the hidden-set bridge), never by styling, so the drawing and the accessible model stay in step.

**Until the `renderer-core` follow-up step 4b lands, a group's `visibility: "hidden"` is opt-in for hosts:** the default enriched render path
(`renderer-svg` with `igdm: true`, seeded by `initialEnrichedState`) applies only each node's and edge's own visibility and still draws the members
of hidden groups; a host that follows H-1 hides them (design 44 OD-54 (a1)). Node and edge `visibility: "collapsed"` has no LOD effect.

## Limits and the work model are PROVISIONAL and UNMEASURED

All values of `LOD_HARD_LIMITS`, `DEFAULT_LOD_BUDGET` and the weights of the work formula `W` are the design's *proposed* numbers. **None has been
measured**; nothing here claims a latency, a throughput or that `W` bounds wall time. `W` is a proposal validated by test only: the instrumented
counter (one tick per elementary step of the formula's classes) is asserted `<=` each class term on the worked examples and on 400 generated
scenes, and a violation is `INTERNAL/WORK_MODEL`. The meter is **not a complete count** of the work: conservation key building, union-find, `children`, coordinate copies, allocations and the key length of pin lookups are not charged, and the meter charges `ceil(L/64)` per aggregate-id hash, which can be one block below the true SHA-256 compressions (`W` bounds counted ticks, not hashing time). Not counted, and not bounded: `verifyScene` and `verifyLayout` inside `bindLayout`, JSON parse
cost of scene and layout, `Map`/`Set` cost for very long keys (design section 11, the IGL-1 hazard), garbage collection, wall time.

The performance task of the design (measure every limit, re-rule the values, identifier-length effects) has not been done.

**`./enriched` (design 44 section 11).** The counterparts have exactly the budgets, hard limits, work formulas and check orders of the
functions they parallel; `Hscene` in `W` is the length of the **enriched** bytes, so an enriched scene can reach `WORK_LIMIT` where its projection
does not. The adapter uses the same `LodBudget` shape and hard limits and no new hard limit. `enrichedGroupCatalog` and
`initialEnrichedLODState` add the work term (**PROVISIONAL, UNMEASURED** as a bound on time)
`W_igdm(T) = 4n + 3·G_s + D_s + C_T · (6 + 2·lg(|T| + 1))`, `C_T = Σ_{g ∈ T} cnt(g)`, `cnt(g) = |D(g)| + Σ_{c child of g} cnt(c)`, checked after
`NODE_LIMIT` and `EDGE_LIMIT` (`n` scene nodes, `G_s` scene groups, `D(g)` the direct members of `g`, `D_s = Σ_g |D(g)|`; `T` is every group
for the catalog and the candidates, intent eligible and declared collapsed before the size test, for the initial state). Not counted:
`verifyEnrichedScene`, `bindEnrichedLayout`, JSON parsing, `replaceGroups` inside `initialEnrichedLODState`, `Map` cost for long keys, and the
final `STATE_BYTES` serialization; the `igdm` meter also does not charge the group visits of the leaf-set walks (see the implementation notes).
`deriveLevelFilter` and `deriveDeclaredHidden` have no work term: `options.budget.maxWork` is validated (shape and bounds) but never binds there;
only `NODE_LIMIT` and `EDGE_LIMIT` apply. **Catalog limits:** `enrichedGroupCatalog` counts eligible groups in scene order: the 20,001st is
`RESOURCE_LIMIT/GROUP_LIMIT`; it sums `|L(g)|` over eligible groups in scene order: exceeding 500,000 is `RESOURCE_LIMIT/MEMBER_LIMIT` (both limits
inclusive); hulls and one-node groups are not counted. The declared set of `initialEnrichedLODState` is checked as a `suggestGroups` catalog
(`GROUP_LIMIT`, `MEMBER_LIMIT`, `OVERLAPPING_GROUPS`, `DEPTH_LIMIT`) and its state against `MAX_STATE_BYTES` (`STATE_BYTES`).

Not run: a browser smoke (WebCrypto in a secure context); any performance measurement. The hard `MAX_NODES` / `MAX_EDGES` boundaries are exercised by the lowered-budget unit tests and by the corpus rows B02 and B03 (generated).

## Scripts

- `npm run check` : typecheck, the whole vitest suite, build.
- `node scripts/mutation.mjs [--work dir] [--timeout s] [id ...]` : the mutation sample (46 seeded mutants; each must be killed by at least one test, M14 is a known equivalent mutant). It copies the package to a scratch directory and never touches the repository; it requires a green baseline and reports timeouts, crashes and build errors as inconclusive, not killed.
- `node scripts/corpus-check.mjs [corpusDir] [--verbose]` : throwaway runner of the independent oracle corpus against the built `dist` (`npm run build` first). Read-only.
- `node scripts/corpus-igdm.mjs [corpusDir] [--verbose]` : runner of the DRAFT corpus `fixtures/oracles-lod-igdm/` against the built `dist`: checks `SHA256SUMS`, the pinned ids and counts and the LC restatements, rebuilds the generated LL inputs from their recipes, runs all 164 rows and asserts the strip law S-1 (and S-2 on LE13). Read-only.
- `npm run mutants` (`node scripts/mutate-igdm.mjs [--work dir] [--jobs N] [--check] [id ...]`) : the strict harness of design 44 section 17.2 (mutants L01-L53 of the corpus's `MUTANTS.tsv`); each mutant must be killed by every listed killer (vitest T-ids, `oracles-lod` rows, `oracles-lod-igdm` rows) on a sandbox copy; run in CI.
