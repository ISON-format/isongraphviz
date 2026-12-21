// Audit 40 F-05 and F-06: the corpus runner pins row identity (the exact ids, in order, without pinning the DRAFT digest); `--only` fails on an
// id it does not know; the mutation runner refuses a work directory it did not create before deleting anything.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { ROW_IDS, idProblems, readRows, selectRows } from "../scripts/corpus-lib.mjs";
import { WORK_MARKER, workDirProblem } from "../scripts/workdir.mjs";
import { CORPUS } from "./helpers.js";

const repoRoot = resolve(fileURLToPath(new URL("../../..", import.meta.url)));

describe("row identity is pinned (audit F-05)", () => {
  it("EXPECT.tsv has exactly the pinned 124 ids, in order", () => {
    expect(ROW_IDS.length).toBe(124);
    expect(ROW_IDS.slice(0, 2)).toEqual(["EF01", "EF02"]);
    expect(ROW_IDS.at(-1)).toBe("EC53");
    expect(idProblems(readRows(CORPUS))).toEqual([]);
  });
  it("a renamed, reordered, dropped or added row is reported", () => {
    const rows = readRows(CORPUS);
    expect(idProblems(rows.map((r) => (r["id"] === "EB02" ? { ...r, id: "EBXX" } : r)))).not.toEqual([]);
    const swapped = [...rows]; [swapped[0], swapped[1]] = [swapped[1]!, swapped[0]!];
    expect(idProblems(swapped)).not.toEqual([]);
    expect(idProblems(rows.slice(1))).not.toEqual([]);
    expect(idProblems([...rows, { ...rows[0]!, id: "EF14" }])).not.toEqual([]);
  });
});

describe("--only (audit F-06)", () => {
  it("selects the named rows and reports how many were skipped", () => {
    const rows = readRows(CORPUS);
    const s = selectRows(rows, ["EF01", "EC53"]);
    expect(s.rows.map((r) => r["id"])).toEqual(["EF01", "EC53"]);
    expect(s.skipped).toBe(122);
    expect(selectRows(rows, undefined)).toEqual({ rows, skipped: 0 });
  });
  it("throws on an id that is not in the corpus, and on an empty selection", () => {
    const rows = readRows(CORPUS);
    expect(() => selectRows(rows, ["NOPE"])).toThrow(/NOPE/);
    expect(() => selectRows(rows, ["EF01", "NOPE"])).toThrow(/NOPE/);
    expect(() => selectRows(rows, [])).toThrow();
  });
});

describe("mutants --work (audit F-06)", () => {
  const base = mkdtempSync(join(tmpdir(), "layout-igdm-workdir-test-"));
  it("accepts a path that does not exist, an empty directory and a directory carrying the runner's marker", () => {
    expect(workDirProblem(join(base, "fresh"), repoRoot)).toBeNull();
    mkdirSync(join(base, "empty"));
    expect(workDirProblem(join(base, "empty"), repoRoot)).toBeNull();
    mkdirSync(join(base, "marked")); writeFileSync(join(base, "marked", WORK_MARKER), ""); writeFileSync(join(base, "marked", "x"), "");
    expect(workDirProblem(join(base, "marked"), repoRoot)).toBeNull();
  });
  it("refuses a non-empty directory without the marker, a file, the repository or anything inside it, and a filesystem root", () => {
    mkdirSync(join(base, "full")); writeFileSync(join(base, "full", "keep.txt"), "");
    expect(workDirProblem(join(base, "full"), repoRoot)).toMatch(/not empty/);
    writeFileSync(join(base, "afile"), "");
    expect(workDirProblem(join(base, "afile"), repoRoot)).toMatch(/not a directory/);
    expect(workDirProblem(repoRoot, repoRoot)).toMatch(/repository/);
    expect(workDirProblem(join(repoRoot, "packages", "layout-igdm"), repoRoot)).toMatch(/repository/);
    expect(workDirProblem(join(repoRoot, "nonexistent-scratch"), repoRoot)).toMatch(/repository/);
    expect(workDirProblem(resolve("/"), repoRoot)).toMatch(/root/);
    rmSync(base, { recursive: true, force: true });
  });
});
