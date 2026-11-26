// Audit D21 finding V-1 (reviews/38-runner-audit.md): fixtures/oracles-lp (374 rows, the independent oracle of LP/1, design 37) had no committed
// runner. This test runs placeLabels (src/labelplace.ts) over EVERY row of fixtures/oracles-lp/EXPECT.tsv and compares the serialised result
// with the stored expected file byte for byte. The corpus is read through the helpers below (no copy of the data); SHA256SUMS is verified first.
// Every row kind is executable by placeLabels: all 374 rows (E C W F G O B I D T N M X H R R2 S) have inputs/<id>.json = the function input and
// expected/<id>.json = its output. The R2 rows use inputs/R2-*.json, which are already extracted data; the pre-LP/1 `sources/*.dl` files are only
// the provenance of those inputs (they are pinned by SHA256SUMS, checked here, and are never executed by this test).
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { placeLabels } from "../src/labelplace.js";
import type { LabelPlacement, PlaceLabelsInput } from "../src/labelplace.js";
import { FIXTURES } from "./helpers.js";

const DIR = join(FIXTURES, "oracles-lp");
const ROWS_EXPECTED = 374;
const sha256 = (b: Uint8Array | string): string => createHash("sha256").update(b).digest("hex");

interface Row { id: string; group: string; tier: string; input: string; expected: string; error: string }
type Place = (input: PlaceLabelsInput) => LabelPlacement[];
type Raw = { labels: Array<{ kind: "node" | "edge"; units: number; x: string; y: string }>; nodes: Array<{ cx: string; cy: string }> };

/** EXPECT.tsv: header `id group tier input expected error note`, one row per id. */
function loadRows(dir: string): Row[] {
  const lines = readFileSync(join(dir, "EXPECT.tsv"), "utf8").split("\n").filter((l) => l !== "");
  expect(lines[0]).toBe("id\tgroup\ttier\tinput\texpected\terror\tnote");
  return lines.slice(1).map((l) => { const [id, group, tier, input, expected, error] = l.split("\t"); return { id: id!, group: group!, tier: tier!, input: input!, expected: expected!, error: error ?? "" }; });
}
/** SHA256SUMS: `<sha256> *<path>` per file of the corpus; returns the failures (an empty list = verified) and the number of files checked. */
function verifySums(dir: string): { checked: number; failures: string[] } {
  const failures: string[] = [];
  const lines = readFileSync(join(dir, "SHA256SUMS"), "utf8").split("\n").filter((l) => l !== "");
  for (const l of lines) {
    const m = /^([0-9a-f]{64}) \*(.+)$/.exec(l);
    if (!m) { failures.push(`bad line: ${l}`); continue; }
    let got: string;
    try { got = sha256(readFileSync(join(dir, m[2]!))); } catch { failures.push(`missing: ${m[2]}`); continue; }
    if (got !== m[1]) failures.push(`digest: ${m[2]}`);
  }
  return { checked: lines.length, failures };
}
/** README "File formats": cx, cy, x, y are decimal strings of integers (micro-pixels), converted to BigInt. */
function toInput(raw: Raw): PlaceLabelsInput {
  return {
    nodes: raw.nodes.map((n) => ({ cx: BigInt(n.cx), cy: BigInt(n.cy) })),
    labels: raw.labels.map((l) => ({ kind: l.kind, units: l.units, x: BigInt(l.x), y: BigInt(l.y) })),
  };
}
/** The canonical JSON of the corpus: sorted keys, no whitespace, exactly one trailing LF. */
const serialise = (out: readonly LabelPlacement[]): string => `[${out.map((p) => `{"dx":${p.dx},"dy":${p.dy}}`).join(",")}]\n`;
const inputOf = (dir: string, row: Row): PlaceLabelsInput => toInput(JSON.parse(readFileSync(join(dir, row.input), "utf8")) as Raw);
const expectedOf = (dir: string, row: Row): string => readFileSync(join(dir, row.expected), "utf8");

/** Runs every row with `place`; returns the ids that ran and the ids whose bytes differ from the stored expected file. */
function runAll(dir: string, rows: Row[], place: Place): { ran: string[]; mismatched: string[] } {
  const ran: string[] = [], mismatched: string[] = [];
  for (const row of rows) {
    const got = serialise(place(inputOf(dir, row)));
    ran.push(row.id);
    if (got !== expectedOf(dir, row)) mismatched.push(row.id);
  }
  return { ran, mismatched };
}

const rows = loadRows(DIR);

describe("oracles-lp: corpus integrity", () => {
  it("SHA256SUMS verifies every file it lists (before any comparison)", () => {
    const v = verifySums(DIR);
    expect(v.failures).toEqual([]);
    expect(v.checked).toBeGreaterThan(700); // 782 today: inputs, expected, sources, tools and the reports
  });
  it(`EXPECT.tsv has ${ROWS_EXPECTED} rows, unique ids, every row core or stress, no error cell, files at the stated paths`, () => {
    expect(rows.length).toBe(ROWS_EXPECTED);
    expect(new Set(rows.map((r) => r.id)).size).toBe(ROWS_EXPECTED);
    expect(rows.filter((r) => r.tier === "core").length).toBe(371);
    expect(rows.filter((r) => r.tier === "stress").length).toBe(3);
    for (const r of rows) {
      expect(r.error, r.id).toBe(""); // the function is total: no error rows exist
      expect(r.input, r.id).toBe(`inputs/${r.id}.json`);
      expect(r.expected, r.id).toBe(`expected/${r.id}.json`);
    }
  });
});

describe("oracles-lp: placeLabels equals the independent oracle on every row", () => {
  it("runs all rows (none skipped) and every serialised result equals the stored expected bytes", () => {
    const { ran, mismatched } = runAll(DIR, rows, placeLabels);
    expect(mismatched).toEqual([]);
    expect(ran.length).toBe(ROWS_EXPECTED); // guard: rows run == EXPECT rows == 374
    expect(ran).toEqual(rows.map((r) => r.id)); // every id, in EXPECT order, exactly once
  }, 120_000);
});

describe("oracles-lp: negative controls (the comparison can fail)", () => {
  // Faults are applied to the INPUT of the real function (scratch in-memory copies); the stored corpus is never modified.
  const shiftLabels = (input: PlaceLabelsInput): PlaceLabelsInput => ({ nodes: input.nodes, labels: input.labels.map((l) => ({ ...l, x: l.x + 500_000n })) });
  const perturbNodes = (input: PlaceLabelsInput): PlaceLabelsInput => ({ labels: input.labels, nodes: input.nodes.map((n) => ({ cx: n.cx + 3_000_000n, cy: n.cy })) });

  it("a wrong input (every label shifted by half a pixel) makes many rows differ", () => {
    const { ran, mismatched } = runAll(DIR, rows, (i) => placeLabels(shiftLabels(i)));
    expect(ran.length).toBe(ROWS_EXPECTED);
    expect(mismatched.length).toBeGreaterThan(0);
  }, 120_000);
  it("a wrong node position (every node 3 px to the right) makes rows differ", () => {
    const { mismatched } = runAll(DIR, rows, (i) => placeLabels(perturbNodes(i)));
    expect(mismatched.length).toBeGreaterThan(50);
  }, 120_000);
  it("a wrong gap (labels treated as 1 px wider on every side: input widened by one unit) makes at least 50 rows differ", () => {
    // `units + 1` widens each label box by 9 px, which is a gross stand-in for a collision-gap fault; the audit measured 101 failing rows for a
    // real gap-0 mutant of labelplace.ts, and this input-side fault must also be seen by well over 50 rows.
    const { mismatched } = runAll(DIR, rows, (i) => placeLabels({ nodes: i.nodes, labels: i.labels.map((l) => ({ ...l, units: l.units + 1 })) }));
    expect(mismatched.length).toBeGreaterThan(50);
  }, 120_000);
  it("a corrupted expected file in a scratch copy of the comparison is detected (the oracle bytes decide)", () => {
    const row = rows.find((r) => r.id === "E03")!;
    const good = expectedOf(DIR, row);
    expect(serialise(placeLabels(inputOf(DIR, row)))).toBe(good);
    expect(serialise(placeLabels(inputOf(DIR, row)))).not.toBe(good.replace('"dx":0', '"dx":1'));
    expect(serialise(placeLabels(inputOf(DIR, row)))).not.toBe(good.replace("\n", ""));
  });
  it("the sums check can fail: a changed file, a missing file and a malformed line are each reported", () => {
    const tmp = mkdtempSync(join(tmpdir(), "lp-sums-"));
    writeFileSync(join(tmp, "a.txt"), "a");
    writeFileSync(join(tmp, "SHA256SUMS"), `${sha256("a")} *a.txt\n`);
    expect(verifySums(tmp)).toEqual({ checked: 1, failures: [] });
    writeFileSync(join(tmp, "a.txt"), "a changed");
    expect(verifySums(tmp).failures).toEqual(["digest: a.txt"]);
    writeFileSync(join(tmp, "SHA256SUMS"), `${sha256("a")} *gone.txt\nnot a sums line\n`);
    expect(verifySums(tmp).failures).toEqual(["missing: gone.txt", "bad line: not a sums line"]);
  });
});
