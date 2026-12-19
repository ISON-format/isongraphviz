// The vendored Ext vectors (design 39 section 11.1, A-08): a byte-for-byte copy of fixtures/oracles-igdm/ext/86c463f/, proven by its VENDOR.sha256;
// the three Ext SHA256SUMS verify and have the pinned digests; file counts 143 / 134 / 3 (each including its SHA256SUMS), 281 VENDOR entries.
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const HERE = fileURLToPath(new URL("./fixtures/ext/86c463f/", import.meta.url));
const ORACLE = fileURLToPath(new URL("../../../fixtures/oracles-igdm/ext/86c463f/", import.meta.url));
const sha = (p: string): string => createHash("sha256").update(readFileSync(p)).digest("hex");
const walk = (d: string): string[] => readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? walk(join(d, f)) : [join(d, f)]));
const rel = (base: string, p: string): string => relative(base, p).split("\\").join("/");

describe("vendored Ext vectors at 86c463f", () => {
  it("VENDOR.sha256 verifies every one of its 281 entries, and lists every vector file plus LICENSE", () => {
    const lines = readFileSync(join(HERE, "VENDOR.sha256"), "utf8").split("\n").filter((l) => l !== "");
    expect(lines.length).toBe(281);
    for (const l of lines) {
      const m = /^([0-9a-f]{64}) \*(.+)$/.exec(l);
      expect(m, l).not.toBeNull();
      expect(sha(join(HERE, m![2]!)), m![2]).toBe(m![1]);
    }
    const listed = new Set(lines.map((l) => l.slice(66)));
    for (const f of walk(join(HERE, "vectors"))) expect(listed.has(rel(HERE, f)), rel(HERE, f)).toBe(true);
    expect(listed.has("LICENSE")).toBe(true);
  });
  it("each Ext SHA256SUMS verifies and has the pinned digest; counts 143 / 134 / 3", () => {
    const pins: Record<string, [string, number]> = {
      igdc1: ["bf92f4838443301896bd51714500a0ba90fc2e44253a367ca42707e83a29fed4", 143],
      igar1: ["ea408cb2fd2c29056a45ce7b7a20ba849ed186ff2ff75a8ec95b5170055a4d59", 134],
      "igs-addr": ["469a9cb4c4a7c81e2d9d08ae58a0b44166eafe6c4a8be85186804e5dd0ee5e73", 3],
    };
    for (const [set, [digest, count]] of Object.entries(pins)) {
      const dir = join(HERE, "vectors", set);
      expect(sha(join(dir, "SHA256SUMS")), set).toBe(digest);
      expect(walk(dir).length, set).toBe(count);
      for (const l of readFileSync(join(dir, "SHA256SUMS"), "utf8").split("\n").filter((x) => x !== "")) {
        const m = /^([0-9a-f]{64}) [ *](.+)$/.exec(l)!;
        expect(sha(join(dir, m[2]!)), `${set}/${m[2]}`).toBe(m[1]);
      }
    }
    expect(sha(join(HERE, "LICENSE"))).toBe("1f64d3ac0020110d5db3f228d97de760c265213a04a4d7a9cdc259c1759aab28");
  });
  it("is byte for byte the oracle corpus's copy (copied, not re-vendored)", () => {
    const mine = walk(HERE).map((f) => rel(HERE, f)).sort();
    const theirs = walk(ORACLE).map((f) => rel(ORACLE, f)).sort();
    expect(mine).toEqual(theirs);
    for (const f of mine) expect(sha(join(HERE, f)), f).toBe(sha(join(ORACLE, f)));
  });
});
