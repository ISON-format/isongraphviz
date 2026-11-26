// Audit D21 finding V-3 / M-2 (reviews/38-runner-audit.md): the conformance kit adds every K id of the corpus to `rows_run` by PRESENCE (src/conformance/run.ts,
// "K rows are kit code"), so `rows_run 354 of 354` includes 82 K ids of which nine are bound to NO executable check: no mutant in test/slow/mutants.ts, no test
// that names the id. This test pins the EXACT current set of unbound K ids. A new unbound id, or an id that gets a mutant/test, changes the set and fails here:
// the failure is the prompt to update UNBOUND (and, for a newly bound id, the map below) consciously. Writing the nine mutants is a separate decision (the
// owner has not asked for new mutants); this file only makes the gap visible.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { REQUIRED_IDS, checksFor } from "../src/conformance/run.js";
import { FIXTURES } from "./helpers.js";
import { MUTANTS } from "./slow/mutants.js";

/** K ids that have no entry in MUTANTS but ARE bound to a test that names them (the test title or file comment says so). */
const NAMED_ELSEWHERE: Readonly<Record<string, string>> = {
  K01: "test/slow/kit-run.test.ts: describe K01 (the reference passes every applicable vector)",
  K37: "test/kit.test.ts: K37 a file AND SHA256SUMS edited together",
  K38: "test/kit.test.ts: K38 a corpus file edited",
  K39: "test/slow/mutants-oracle.test.ts: K39 (canned replay) and K40 fail only the differential tier",
  K40: "test/slow/mutants-oracle.test.ts: K39 and K40 (random-only divergence)",
  K54: "test/slow/mutants.test.ts: describe K54 (the announcement uses the effective hidden count)",
};
/**
 * K63-K67, K70, K71, K77 ("core-function mutants", design 27 section 13.1, attributed to CHK-CORE) are named nowhere under packages/renderer-core/test.
 * K79 has a unit test of the same rule (test/core-mutants.test.ts, "N4 duplicate degradations are SCHEMA") that is not bound to the id.
 * Until a mutant or a named test exists for each, `rows_run` counts them as run without anything having tried the fault (audit V-3).
 */
const UNBOUND = ["K63", "K64", "K65", "K66", "K67", "K70", "K71", "K77", "K79"];

const kIds = (ids: readonly string[]): string[] => ids.filter((id) => id[0] === "K");

describe("audit V-3: which K ids of the kit's 354 are bound to an executable check", () => {
  it("the K ids are K01-K82 (82), in the required list and in the real corpus EXPECT.tsv", () => {
    const required = kIds(REQUIRED_IDS);
    expect(required).toHaveLength(82);
    expect(required).toEqual(Array.from({ length: 82 }, (_, i) => `K${String(i + 1).padStart(2, "0")}`));
    const lines = readFileSync(join(FIXTURES, "oracles-igr", "EXPECT.tsv"), "utf8").split("\n").slice(1).filter((l) => l !== "");
    expect(kIds(lines.map((l) => l.split("\t")[0]!))).toEqual(required);
  });
  it("67 mutants + 6 named tests = 73 bound ids; the unbound set is exactly K63-K67, K70, K71, K77, K79 (nine)", () => {
    const mutantIds = Object.keys(MUTANTS);
    expect(mutantIds).toHaveLength(67);
    for (const id of Object.keys(NAMED_ELSEWHERE)) expect(mutantIds, `${id} must not be in both places`).not.toContain(id);
    const bound = new Set([...mutantIds, ...Object.keys(NAMED_ELSEWHERE)]);
    for (const id of bound) expect(REQUIRED_IDS, `${id} is not a required id`).toContain(id);
    const unbound = kIds(REQUIRED_IDS).filter((id) => !bound.has(id));
    expect(bound.size).toBe(73);
    expect(unbound).toEqual(UNBOUND); // a new gap or a newly bound id fails here: update UNBOUND consciously
    expect(unbound).toHaveLength(9);
  });
});

// Audit D21 L-1: run.ts skips a subject-tier row that no check lists (`if (checks.length === 0) continue`), which would let such a row count for nothing. None exists today.
describe("audit L-1: every subject-tier row of the kit is attributed to at least one check", () => {
  it("the 179 rows of tier subject or both in groups S R H A L each have a non-empty checksFor", () => {
    const lines = readFileSync(join(FIXTURES, "oracles-igr", "EXPECT.tsv"), "utf8").split("\n").slice(1).filter((l) => l !== "");
    const rows = lines.map((l) => l.split("\t")).filter(([, g, tier]) => (tier === "subject" || tier === "both") && !["M", "P", "C", "K", "D"].includes(g!));
    expect(rows.length).toBe(179);
    expect(rows.filter(([id]) => checksFor(id!).length === 0).map(([id]) => id)).toEqual([]);
  });
});
