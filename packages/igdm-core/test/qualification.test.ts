// The Route B qualification record (design 39 section 11.2): every Ext manifest row a consumer can run (296 claimed, 14 cross-checked, 40 listed as
// Python-only) runs against src; pinned per-(set, op, expect) counts; test/QUALIFICATION.md must equal the generated record (`npm run qualify`).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { canonicalBytes } from "isongraph-visualize-scene-core/primitives";
import { beforeAll, describe, expect, it } from "vitest";
import { recordFacts } from "../scripts/qualify-facts.mjs";
import { countProblems, renderRecord, runQualification } from "../scripts/qualify-lib.mjs";
import * as address from "../src/igdc/address.js";
import * as api from "../src/index.js";
import { loads } from "../src/ison/parse.js";
import { pyRepr } from "../src/ison/pyfloat.js";

const PKG = fileURLToPath(new URL("..", import.meta.url));
const CORPUS = join(PKG, "..", "..", "fixtures", "oracles-igdm");
type Rows = Awaited<ReturnType<typeof runQualification>>;
let res: Rows;
let text = "";

beforeAll(async () => {
  const helpers = { canonicalBytes: canonicalBytes as never, pyRepr };
  res = await runQualification({ api, loads, address, ...helpers }, join(PKG, "test", "fixtures", "ext", "86c463f"), CORPUS);
  text = renderRecord(res, await recordFacts(PKG, CORPUS, api, helpers));
}, 300_000);

describe("Route B qualification over the vendored Ext manifests", () => {
  it("runs every row with the pinned counts: 350 rows, 296 claimed, 14 cross-checked, 40 not claimed", () => {
    expect(countProblems(res.rows)).toEqual([]);
    expect(res.rows.length).toBe(350);
    expect(res.rows.filter((r) => r.claimed === true).length).toBe(296);
    expect(res.rows.filter((r) => r.claimed === "cross-check").length).toBe(14);
    expect(res.rows.filter((r) => r.claimed === false).length).toBe(40);
  });
  it("every claimed and cross-checked row passes with exactly its (code, step)", () => {
    expect(res.rows.filter((r) => r.claimed !== false && !r.ok).map((r) => `${r.set} ${r.op} ${r.id}: ${r.problem}`)).toEqual([]);
  });
  it("test/QUALIFICATION.md is the generated record (regenerate with `npm run build && npm run qualify`)", () => {
    expect(readFileSync(join(PKG, "test", "QUALIFICATION.md"), "utf8")).toBe(text);
  });
});
