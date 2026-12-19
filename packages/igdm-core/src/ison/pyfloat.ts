// packages/igdm-core/src/ison/pyfloat.ts — CPython 3.12 float() acceptance (predicate F) and float repr (design 39 section 5.3 W5).
import { decimalValue, isFloatSpace } from "./unicode.js";

const F_RE = /^ *[+-]?(?:(?:[iI][nN][fF](?:[iI][nN][iI][tT][yY])?|[nN][aA][nN])|(?:[0-9](?:_?[0-9])*(?:\.(?:[0-9](?:_?[0-9])*)?)?|\.[0-9](?:_?[0-9])*)(?:[eE][+-]?[0-9](?:_?[0-9])*)?) *$/;

/**
 * Predicate F: Python `float(s)` succeeds under CPython 3.12. FLOATSPACE maps to a space and DECIMAL to its ASCII digit (pinned
 * tables, section 5.0); U+001C..U+001F stay as they are and so make F false (A-01); any other non-ASCII code point makes F false.
 */
/** ASCII characters that can occur in a string float() accepts; any other ASCII character makes F false at once (audit F-09). */
const FLOAT_ASCII = new Set([..."0123456789+-._eEiInNfFtTyYaA"].map((c) => c.charCodeAt(0)));
export function floatAccepts(s: string): boolean {
  let t = "";
  for (const ch of s) {
    const cp = ch.codePointAt(0)!;
    if (isFloatSpace(cp)) { t += " "; continue; }
    if (cp <= 0x7f && !FLOAT_ASCII.has(cp)) return false;                          // early exit: no mapped copy of a long label is built
    const d = decimalValue(cp);
    if (d >= 0) { t += String.fromCharCode(0x30 + d); continue; }
    if (cp > 0x7f) return false;
    t += ch;
  }
  return F_RE.test(t);
}

/** Python repr(float): shortest round-trip digits; fixed notation for decimal exponents -4..15, else m.mmme+XX. */
export function pyRepr(x: number): string {
  if (Number.isNaN(x)) return "nan";
  if (x === Infinity) return "inf";
  if (x === -Infinity) return "-inf";
  if (x === 0) return Object.is(x, -0) ? "-0.0" : "0.0";
  const sign = x < 0 ? "-" : "";
  const m = /^(\d)(?:\.(\d+))?e([+-]\d+)$/.exec(Math.abs(x).toExponential());
  if (m === null) throw new Error(`unexpected toExponential form for ${x}`);
  const digits = m[1]! + (m[2] ?? "");
  const e = Number(m[3]);
  if (e >= -4 && e < 16) {
    if (e < 0) return `${sign}0.${"0".repeat(-e - 1)}${digits}`;
    const intLen = e + 1;
    if (digits.length <= intLen) return `${sign}${digits}${"0".repeat(intLen - digits.length)}.0`;
    return `${sign}${digits.slice(0, intLen)}.${digits.slice(intLen)}`;
  }
  const mant = digits.length > 1 ? `${digits[0]}.${digits.slice(1)}` : digits;
  const ae = Math.abs(e);
  return `${sign}${mant}e${e < 0 ? "-" : "+"}${ae < 10 ? "0" : ""}${ae}`;
}
