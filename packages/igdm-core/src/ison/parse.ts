// packages/igdm-core/src/ison/parse.ts — port of ison-py 1.2.0 `loads` (ISON, not ISONL), design 39 section 5.2 rules P1-P6, T1-T3.
// Where ison-py is lenient the port is lenient in exactly the same way, so the C0 verdict and the C1 step agree with Ext.
// "Strip", "whitespace" and "split" always mean the pinned PYSPACE table (section 5.0).
import { type Block, type Cell, type Doc, type FieldInfo, IsonSyntaxError, NULL_CELL, type Nested, type Row, type Value } from "./document.js";
import { pyLower, pySplit, pyStrip } from "./unicode.js";

/** CPython's default int string limit (sys.int_info.default_max_str_digits); P6. */
export const MAX_INT_DIGITS = 4300;

interface Token { text: string; quoted: boolean }

const ESCAPES = new Map<string, string>([['"', '"'], ["\\", "\\"], ["n", "\n"], ["t", "\t"], ["r", "\r"], ["|", "|"]]);

/** T1: split on space and tab only; a token starting with `"` is quoted and ends at its closing quote. */
function tokenize(line: string): Token[] {
  const out: Token[] = [];
  let i = 0;
  const n = line.length;
  while (i < n) {
    const c = line[i];
    if (c === " " || c === "\t") { i++; continue; }
    if (c === '"') {
      i++;
      let buf = "";
      let closed = false;
      while (i < n) {
        const ch = line[i]!;
        if (ch === "\\") {
          if (i + 1 >= n) throw new IsonSyntaxError("backslash at end of line");
          const nx = line[i + 1]!;
          buf += ESCAPES.get(nx) ?? nx;               // any other escaped character stands for itself
          i += 2;
          continue;
        }
        if (ch === '"') { closed = true; i++; break; }
        buf += ch;
        i++;
      }
      if (!closed) throw new IsonSyntaxError("unterminated quoted string");
      out.push({ text: buf, quoted: true });      // text right after the closing quote starts a new token (A-20)
      continue;
    }
    const start = i;
    while (i < n && line[i] !== " " && line[i] !== "\t") i++;
    out.push({ text: line.slice(start, i), quoted: false });
  }
  return out;
}

const INT_RE = /^-?[0-9]+$/;
const FLOAT_RE = /^-?[0-9]+\.[0-9]+$/;
const REF_RE = /^:([\s\S]+)$/;

/** P6: the typed value of a row token. */
function value(tok: Token): Cell {
  if (tok.quoted) return { t: "str", v: tok.text };
  const s = tok.text;
  if (s === "true") return { t: "bool", v: true };
  if (s === "false") return { t: "bool", v: false };
  if (s === "null" || s === "~") return NULL_CELL;
  if (INT_RE.test(s)) {
    const digits = s.startsWith("-") ? s.length - 1 : s.length;
    if (digits > MAX_INT_DIGITS) throw new IsonSyntaxError(`integer of ${digits} digits exceeds the ${MAX_INT_DIGITS}-digit limit`);
    return { t: "int", v: BigInt(s) };
  }
  if (FLOAT_RE.test(s)) return { t: "float", v: Number(s), text: s };   // binary64, round to nearest, overflow to infinity
  const r = REF_RE.exec(s);
  if (r !== null) {
    const rest = r[1]!;
    const k = rest.indexOf(":");
    return k >= 0 ? { t: "ref", type: rest.slice(0, k), id: rest.slice(k + 1) } : { t: "ref", type: null, id: rest };
  }
  return { t: "str", v: s };
}

/** T3, ison-py `_set_nested_value`: a dotted field name builds nested objects; a non-object in the way is an error. */
function setNested(row: Row, name: string, v: Value): void {
  const parts = name.split(".");
  let cur = row;
  for (let k = 0; k < parts.length - 1; k++) {
    const key = parts[k]!;
    const existing = cur.get(key);
    if (existing === undefined) { const nested: Nested = { t: "nested", m: new Map() }; cur.set(key, nested); cur = nested.m; }
    else if (existing.t === "nested") cur = existing.m;
    else throw new IsonSyntaxError(`field ${name}: ${key} is not an object`);
  }
  cur.set(parts[parts.length - 1]!, v);
}

const HEADER_PART = /^[a-zA-Z_][a-zA-Z0-9_-]*$/;
/** P5: a stripped line that ends the rows because it looks like the next block header. */
function headerLike(stripped: string): boolean {
  if (!stripped.includes(".")) return false;
  if (pySplit(stripped).length !== 1) return false;
  const parts = stripped.split(".");
  return parts.length === 2 && HEADER_PART.test(parts[0]!) && HEADER_PART.test(parts[1]!);
}

/** P4: the field line, tokenized from the raw (unstripped) line by T1 only (A-02). */
function fieldsOf(raw: string): FieldInfo[] {
  return tokenize(raw).map(({ text }) => {
    const k = text.indexOf(":");
    if (k < 0) return { name: text, type: null, computed: false };
    const type = pyLower(text.slice(k + 1));
    return { name: text.slice(0, k), type, computed: type === "computed" };
  });
}

function rowOf(raw: string, fields: string[]): Row {
  let toks = tokenize(raw);
  const hash = toks.findIndex((t) => !t.quoted && t.text.startsWith("#"));        // T2
  if (hash >= 0) toks = toks.slice(0, hash);
  if (toks.length > fields.length) throw new IsonSyntaxError(`row has ${toks.length} values but ${fields.length} fields`);
  const row: Row = new Map();
  fields.forEach((f, j) => setNested(row, f, j < toks.length ? value(toks[j]!) : NULL_CELL));   // a repeated name keeps the last cell
  return row;
}

export function loads(text: string): Doc {
  const lines = text.split("\n");                                                 // P1
  const blocks: Block[] = [];
  let i = 0;
  while (i < lines.length) {
    const s = pyStrip(lines[i]!);
    if (s === "" || s.startsWith("#")) { i++; continue; }                         // P2
    const dot = s.indexOf(".");                                                   // P3
    if (dot < 0) throw new IsonSyntaxError(`not a block header: ${JSON.stringify(s.slice(0, 40))}`);
    const block: Block = { kind: s.slice(0, dot), name: s.slice(dot + 1), fields: [], fieldInfo: [], rows: [], summary: null };
    i++;
    while (i < lines.length) { const t = pyStrip(lines[i]!); if (t === "" || t.startsWith("#")) i++; else break; }
    if (i >= lines.length) throw new IsonSyntaxError(`block ${block.kind}.${block.name} has no field line`);
    block.fieldInfo = fieldsOf(lines[i]!);
    block.fields = block.fieldInfo.map((f) => f.name);
    i++;
    rows: while (i < lines.length) {                                              // P5
      const raw = lines[i]!;
      const t = pyStrip(raw);
      if (t === "" || headerLike(t)) break;
      if (t.startsWith("#")) { i++; continue; }
      if (t.startsWith("---")) {
        i++;
        while (i < lines.length) {
          const u = pyStrip(lines[i]!);
          if (u === "") break rows;                                               // a blank line right after --- ends the block (A-18)
          i++;
          if (u.startsWith("#")) continue;
          block.summary = u;
          break;
        }
        continue;
      }
      block.rows.push(rowOf(raw, block.fields));
      i++;
    }
    blocks.push(block);
  }
  return { blocks };
}
