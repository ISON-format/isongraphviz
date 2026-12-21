// packages/igdm-core/src/ison/unicode.ts — CPython 3.12 string behaviour over the pinned tables (design 39 section 5.0).
// Never \p{Nd}, \s, String.prototype.trim or toLowerCase: the engine's Unicode version is not the reference's.
import { DECIMAL_RUNS, LOWERS, PYSPACE } from "./unicode-cpython312.js";

const SPACE = new Set<number>(PYSPACE);
/** FLOATSPACE = PYSPACE minus U+001C..U+001F: the whitespace CPython 3.12's float() accepts around a number (A-01). */
const FLOATSPACE = new Set<number>(PYSPACE.filter((c) => c < 0x1c || c > 0x1f));
const LOWER = new Map<number, string>(LOWERS.map(([c, l]) => [c, l]));

export const isPySpace = (cp: number): boolean => SPACE.has(cp);
export const isFloatSpace = (cp: number): boolean => FLOATSPACE.has(cp);

/** unicodedata.decimal for str.isdecimal() code points, else -1. */
export function decimalValue(cp: number): number {
  let lo = 0, hi = DECIMAL_RUNS.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const [a, b, v] = DECIMAL_RUNS[mid]!;
    if (cp < a) hi = mid - 1;
    else if (cp > b) lo = mid + 1;
    else return v + (cp - a);
  }
  return -1;
}

/** Python str.strip() with no argument. */
export function pyStrip(s: string): string {
  let a = 0, b = s.length;
  while (a < b) { const c = s.codePointAt(a)!; if (!SPACE.has(c)) break; a += c > 0xffff ? 2 : 1; }
  while (b > a) { const c = s.charCodeAt(b - 1); if (!SPACE.has(c)) break; b--; }   // every PYSPACE code point is in the BMP
  return s.slice(a, b);
}

/** Python str.rstrip() with no argument. */
export function pyRstrip(s: string): string {
  let b = s.length;
  while (b > 0 && SPACE.has(s.charCodeAt(b - 1))) b--;
  return s.slice(0, b);
}

/** Python str.split() with no argument: runs of whitespace separate, no empty words. */
export function pySplit(s: string): string[] {
  const out: string[] = [];
  let cur = "";
  for (const ch of s) {
    if (SPACE.has(ch.codePointAt(0)!)) { if (cur !== "") { out.push(cur); cur = ""; } }
    else cur += ch;
  }
  if (cur !== "") out.push(cur);
  return out;
}

export const hasPySpace = (s: string): boolean => { for (let i = 0; i < s.length; i++) if (SPACE.has(s.charCodeAt(i))) return true; return false; };

/** Python str.lower() per code point (U+03A3's context-dependent result only matters as "changed", which is exact). */
export function pyLower(s: string): string {
  let out = "";
  for (const ch of s) out += LOWER.get(ch.codePointAt(0)!) ?? ch;
  return out;
}

/** Code-point order (equal to UTF-8 byte order), never JavaScript's UTF-16 default. */
export function compareCodePoints(a: string, b: string): number {
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) {
    let x = a.charCodeAt(i), y = b.charCodeAt(i);
    if (x === y) continue;
    // surrogates (D800-DFFF) encode code points above FFFF, so they sort after E000-FFFF in code-point order
    if (x >= 0xd800 && y >= 0xd800) { x = x >= 0xe000 ? x - 0x800 : x + 0x2000; y = y >= 0xe000 ? y - 0x800 : y + 0x2000; }
    return x < y ? -1 : 1;
  }
  return a.length === b.length ? 0 : a.length < b.length ? -1 : 1;
}

// codePointLength needs no table: it lives in ../vocabulary.ts (design 40, OD-20) and is re-exported here for the reader's callers
export { codePointLength } from "../vocabulary.js";
