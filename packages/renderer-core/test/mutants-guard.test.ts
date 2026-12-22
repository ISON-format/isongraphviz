// The mutation harness (scripts/mutants.mjs, design 41 section 9.1) deletes its work directory recursively: its guard (scripts/workdir.mjs, copied
// from layout-igdm, audit 40 F-06) accepts only a directory that does not exist, is empty, or carries the runner's marker; never the repository or
// a path inside it, never a filesystem root, never a file. Killer attribution: a failing inline test counts for the T-id its top-level describe
// title begins with.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, parse, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, describe, expect, it } from "vitest";
import { tIdOf, WORK_MARKER, workDirProblem } from "../scripts/workdir.mjs";

const repoRoot = resolve(fileURLToPath(new URL("../../..", import.meta.url)));

describe("mutants --work guard", () => {
  const base = mkdtempSync(join(tmpdir(), "renderer-core-workdir-test-"));
  afterAll(() => rmSync(base, { recursive: true, force: true }));
  it("the marker is the renderer-core runner's own", () => {
    expect(WORK_MARKER).toBe(".renderer-core-mutants-workdir");
  });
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
    expect(workDirProblem(join(repoRoot, "packages", "renderer-core", "tmp-work"), repoRoot)).toMatch(/repository/);
    expect(workDirProblem(parse(repoRoot).root, repoRoot)).toMatch(/root/);
  });
});

describe("mutants killer attribution", () => {
  it("a test counts for the T-id its top-level describe title begins with; anything else is unattributed", () => {
    expect(tIdOf(["T-05 brand", "isEnrichedRenderModel: ..."])).toBe("T-05");
    expect(tIdOf(["T-15 enrichmentOf", "a branded look-alike"])).toBe("T-15");
    expect(tIdOf(["T-1 nothing"])).toBeUndefined();
    expect(tIdOf(["public surface", "T-05 inside"])).toBeUndefined();
    expect(tIdOf([])).toBeUndefined();
  });
});
