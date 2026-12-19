// scripts/qualify-facts.mjs — the fixed facts of the qualification record: pins, table digest, the corpus's group H result, and the recorded
// group D (differential) run, which needs the Ext reference and is therefore not re-run by npm test (scripts/differential.mjs).
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { CORPUS_DIGEST, runCorpus } from "./corpus-lib.mjs";

const sha = (p) => createHash("sha256").update(readFileSync(p)).digest("hex");

export const DIFFERENTIAL_RUN = "seeds 0 to 7, 3,000 generated documents each (24,000: hint documents, receipts and policy files mutated with the hazard "
  + "alphabet of `scripts/differential.mjs`, including U+10D40, U+1CCF0, U+1E5F1, U+001C-U+001F, U+0085, U+00A0, U+FEFF, U+2028 and CR, every Object.prototype "
  + "property name as a cell value, and typed or repeated column declarations in field lines), **0 disagreements on (code, step), 0 Ext crashes** "
  + "(`node scripts/differential.mjs --ext <isongraph-ext/src> 0 1 2 3 4 5 6 7`, 2026-12-19, CPython 3.12.7, ison-py 1.2.0). "
  + "Ext's reader came from a local Ext clone at `7e6b5d3` (`v0.4.1-28`), not the pin: its `vectors/igdc1`, `vectors/igar1` and `vectors/igs-addr` trees "
  + "equal the pin's, and the implementation audit (`reviews/39-implementation-audit.md`, F-12) records that `git diff 7e6b5d3 86c463f -- isongraph-ext/src` "
  + "changes only the version string in `__init__.py` and that the same script at the pin `86c463f` (seeds 101, 202, 303, 404; 12,000 documents) gave 0 "
  + "disagreements. Not part of `npm test` or CI (it needs Python and the Ext source).";

export async function recordFacts(pkg, corpusDir, api, helpers) {
  const V = join(pkg, "test", "fixtures", "ext", "86c463f", "vectors");
  const { results } = await runCorpus(api, helpers, corpusDir, { only: undefined });
  const h = results.filter((r) => r.group === "H");
  return {
    tablesSha: sha(join(pkg, "src", "ison", "unicode-cpython312.ts")),
    sums: Object.fromEntries(["igdc1", "igar1", "igs-addr"].map((s) => [s, sha(join(V, s, "SHA256SUMS"))])),
    corpusDigest: CORPUS_DIGEST,
    h: { rows: h.length, ok: h.filter((r) => r.ok).length },
    d: DIFFERENTIAL_RUN,
  };
}
