// The Route B reader (design 39 section 5): pinned Unicode tables, predicate F, Python float repr, the parser and canonical writer.
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { IgdmError, readHintSet } from "../src/index.js";
import { loads } from "../src/ison/parse.js";
import { floatAccepts, pyRepr } from "../src/ison/pyfloat.js";
import { TABLE_COUNTS } from "../src/ison/unicode-cpython312.js";
import { compareCodePoints, decimalValue, isPySpace, pyLower, pyStrip } from "../src/ison/unicode.js";
import { dumpsCanonical, needsQuote } from "../src/ison/write.js";

const SRC = fileURLToPath(new URL("../src/", import.meta.url));
const VECTORS = fileURLToPath(new URL("./fixtures/ext/86c463f/vectors/", import.meta.url));
const enc = (s: string): Uint8Array => new TextEncoder().encode(s);
const code = (t: string): string => t.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");   // comments may name what the code must not use
const walk = (d: string): string[] => readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? walk(join(d, f)) : [join(d, f)]));
const codeOf = (f: () => unknown): string => { try { f(); return "ok"; } catch (e) { return e instanceof IgdmError ? `${e.code} ${e.step}` : String(e); } };

describe("pinned CPython 3.12 / Unicode 15.0.0 tables (section 5.0, OD-14)", () => {
  it("the generated table file has its pinned sha256 and the design's counts (680 / 29 / 1,433)", () => {
    const text = readFileSync(join(SRC, "ison", "unicode-cpython312.ts"));
    expect(createHash("sha256").update(text).digest("hex")).toBe("7b48872391fa2d06d322e4f560c57ea7067c941f4a4e0d56f54787ef35b000ef");
    expect(TABLE_COUNTS).toEqual({ decimal: 680, pyspace: 29, lowers: 1433 });
  });
  it("follows CPython, not the engine: U+10D40 is no decimal digit, U+001C..U+001F and U+0085 are spaces, U+FEFF is not", () => {
    expect(decimalValue(0x0663)).toBe(3);
    expect(decimalValue(0xff11)).toBe(1);
    expect(decimalValue(0x10d40)).toBe(-1);
    expect(decimalValue(0x1ccf0)).toBe(-1);
    for (const c of [0x1c, 0x1f, 0x85, 0xa0, 0x3000]) expect(isPySpace(c), c.toString(16)).toBe(true);
    expect(isPySpace(0xfeff)).toBe(false);
    expect(pyStrip("\u001c a\u00a0\u0085")).toBe("a");
    expect(pyLower("INT")).toBe("int");
    expect(pyLower("\u03a3") !== "\u03a3").toBe(true);
  });
  it("src never uses the engine's Unicode facilities for these decisions (no \\p{Nd}, \\s, trim, toLowerCase)", () => {
    for (const f of walk(join(SRC, "ison")).concat(walk(join(SRC, "igdc")), walk(join(SRC, "igar")))) {
      const t = code(readFileSync(f, "utf8"));
      expect(t, f).not.toMatch(/\\p\{Nd\}|\\s(?![\\]?S)|\.trim\(|toLowerCase|toUpperCase/);
    }
  });
  it("code-point order is not UTF-16 order", () => {
    expect(compareCodePoints("\uff5e", "\u{1f600}")).toBe(-1);
    expect("\uff5e" < "\u{1f600}").toBe(false);
  });
});

describe("predicate F and float repr (section 5.3)", () => {
  it("F is CPython float() acceptance", () => {
    for (const s of ["1", "+5", "1e3", "1E5", "inf", "-Infinity", "nan", ".5", "5.", "1_0", "\u0663", "\uff11", " 1 ", "1\u00a0", "9\u0085"]) expect(floatAccepts(s), s).toBe(true);
    for (const s of ["", "1__0", "_1", "1_", "e3", "infinit", "0x10", "9\u001c", "\u001c9", "\u{10d40}", "1\u{1ccf0}", "1 2", "--1"]) expect(floatAccepts(s), s).toBe(false);
  });
  it("repr uses fixed notation for decimal exponents -4..15 and shortest digits", () => {
    const cases: [number, string][] = [[0, "0.0"], [-0, "-0.0"], [1, "1.0"], [0.1, "0.1"], [0.0001, "0.0001"], [0.00001, "1e-05"], [9.999999999999999e-5, "9.999999999999999e-05"],
      [1e16, "1e+16"], [1e15, "1000000000000000.0"], [123.456, "123.456"], [1.5e300, "1.5e+300"], [Infinity, "inf"], [-Infinity, "-inf"], [NaN, "nan"], [-2.5, "-2.5"]];
    for (const [x, s] of cases) expect(pyRepr(x), String(x)).toBe(s);
  });
  it("quotes exactly what a reader would not read back as the same string", () => {
    for (const s of ["", "a b", "true", "~", "#x", ":x", "+5", "inf", "1_0", "\u0663", "a.b", 'say "hi"']) expect(needsQuote(s), s).toBe(true);
    for (const s of ["abc", "a.b.c", "\u{10d40}", "9\u001c", "x-y", "1a", "a|b"]) expect(needsQuote(s), s).toBe(false);
  });
});

describe("parser and canonical writer (sections 5.1-5.4)", () => {
  it("every canonical vector hint document, receipt and policy file re-emits byte for byte", () => {
    let n = 0;
    for (const f of walk(VECTORS).filter((p) => /[\\/](hints|receipts|policies)[\\/]ok/.test(p) || /accept\.policy/.test(p))) {
      const text = readFileSync(f, "utf8");
      expect(dumpsCanonical(loads(text)), f).toBe(text);
      n++;
    }
    expect(n).toBeGreaterThan(20);
  });
  it("integers stay exact bigints; a 4,301-digit integer is a syntax error", () => {
    const d = loads("t.a\nx\n9223372036854775807");
    expect(d.blocks[0]!.rows[0]!.get("x")).toEqual({ t: "int", v: 9223372036854775807n });
    expect(() => loads(`t.a\nx\n${"1".repeat(4301)}`)).toThrow(/4300/);
    expect(() => loads(`t.a\nx\n${"1".repeat(4300)}`)).not.toThrow();
  });
  it("the byte gate refuses BOM and CR before parsing, and the budget before decoding", () => {
    const ok = readFileSync(join(VECTORS, "igdc1", "hints", "ok--node-hints-full-row.igdc.ison"));
    expect(codeOf(() => readHintSet(new Uint8Array(ok)))).toBe("ok");
    expect(codeOf(() => readHintSet(new Uint8Array([0xef, 0xbb, 0xbf, ...ok])))).toBe("MALFORMED_CONSUMPTION C0");
    expect(codeOf(() => readHintSet(enc(ok.toString("utf8").replace("\n", "\r\n"))))).toBe("MALFORMED_CONSUMPTION C0");
    expect(codeOf(() => readHintSet(new Uint8Array([0xff])))).toBe("MALFORMED_CONSUMPTION C0");
    expect(codeOf(() => readHintSet(new Uint8Array(ok), { limits: { maxPayloadBytes: 10 } }))).toBe("DATAMATICS_LIMIT_EXCEEDED C0");
  });
  it("the typed model keeps int and float distinct and ids as tagged strings", () => {
    const h = readHintSet(new Uint8Array(readFileSync(join(VECTORS, "igdc1", "hints", "ok--int64-hint-values.igdc.ison"))));
    const cells = h.nodes.flatMap((r) => Object.values(r));
    expect(cells.some((c) => c.t === "int" && c.v > 9007199254740992n)).toBe(true);
    expect(h.nodes.every((r) => r["node_id"]!.t === "str" && /^[is]:/.test((r["node_id"] as { v: string }).v))).toBe(true);
  });
});
