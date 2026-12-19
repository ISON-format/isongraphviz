// packages/igdm-core/src/ison/write.ts — port of ison-py 1.2.0 `dumps_canonical`, design 39 section 5.3 rules W1-W7.
import { type Block, type Cell, type Doc, IsonSyntaxError, type Row, type Value } from "./document.js";
import { floatAccepts, pyRepr } from "./pyfloat.js";
import { compareCodePoints, pyRstrip } from "./unicode.js";

const HEADER_PART = /^[a-zA-Z_][a-zA-Z0-9_-]*$/;
const looksLikeHeader = (s: string): boolean => { const p = s.split("."); return p.length === 2 && HEADER_PART.test(p[0]!) && HEADER_PART.test(p[1]!); };
const NEEDS_QUOTE_CHAR = /[ \t"\n\r\\]/;

/** W5: a string is quoted iff a reader would not read the bare token back as the same string. */
export function needsQuote(s: string): boolean {
  return s === "" || NEEDS_QUOTE_CHAR.test(s) || s.startsWith("#") || s.startsWith(":") || s === "true" || s === "false" || s === "null" || s === "~"
    || floatAccepts(s) || looksLikeHeader(s);
}

const quote = (s: string): string => `"${s.replace(/[\\"\n\t\r]/g, (c) => (c === "\\" ? "\\\\" : c === '"' ? '\\"' : c === "\n" ? "\\n" : c === "\t" ? "\\t" : "\\r"))}"`;

/** W2: block kind/name refuse empty, space, tab, LF; a field name additionally a leading `#` and any `|` (calibrated, A-19). */
function checkBlockName(s: string): void {
  if (s === "" || /[ \t\n]/.test(s)) throw new IsonSyntaxError(`invalid block name ${JSON.stringify(s)}`);
}
function checkFieldName(s: string): void {
  if (s === "" || /[ \t\n|]/.test(s) || s.startsWith("#")) throw new IsonSyntaxError(`invalid field name ${JSON.stringify(s)}`);
}

function format(v: Value): string {
  switch (v.t) {
    case "null": return "null";
    case "bool": return v.v ? "true" : "false";
    case "int": return v.v.toString();
    case "float": return pyRepr(v.v);
    case "str": return needsQuote(v.v) ? quote(v.v) : v.v;
    case "ref":
      if (v.id === "") throw new IsonSyntaxError("reference with an empty id");     // _validate_reference (A-20)
      return v.type ? `:${v.type}:${v.id}` : `:${v.id}`;
    case "nested": throw new IsonSyntaxError("a nested object is not a cell");
  }
}

/** W4: ison-py's row key text: the raw string, the decimal, the repr, true/false, or the Reference repr. */
function keyText(v: Cell): string {
  switch (v.t) {
    case "str": return v.v;
    case "int": return v.v.toString();
    case "float": return pyRepr(v.v);
    case "bool": return v.v ? "true" : "false";
    case "ref": return v.type ? `Reference(${v.type}:${v.id})` : `Reference(${v.id})`;
    case "null": return "";
  }
}

/** ison-py `_get_nested_value`: a missing step is null. */
function get(row: Row, name: string): Value {
  if (!name.includes(".")) return row.get(name) ?? { t: "null" };
  let cur: Value | undefined = { t: "nested", m: row };
  for (const k of name.split(".")) {
    if (cur === undefined || cur.t !== "nested") return { t: "null" };
    cur = cur.m.get(k);
  }
  return cur ?? { t: "null" };
}

type Key = [number, string][];
function rowKey(row: Row, fields: string[]): Key {
  return fields.map((f) => {
    const v = get(row, f);
    if (v.t === "null") return [1, ""];
    if (v.t === "nested") throw new IsonSyntaxError("a nested object is not a cell");
    return [0, keyText(v)];
  });
}
function compareKeys(a: Key, b: Key): number {
  for (let i = 0; i < a.length; i++) {
    const [fa, ta] = a[i]!, [fb, tb] = b[i]!;
    if (fa !== fb) return fa - fb;
    const c = compareCodePoints(ta, tb);
    if (c !== 0) return c;
  }
  return 0;
}

function writeBlock(b: Block): string {
  checkBlockName(b.kind);
  checkBlockName(b.name);
  const infos = [...b.fieldInfo];
  for (const f of infos) checkFieldName(f.name);
  const sorted = [...infos.filter((f) => f.name === "id"), ...infos.filter((f) => f.name !== "id").sort((x, y) => compareCodePoints(x.name, y.name))];  // W3
  const names = sorted.map((f) => f.name);
  // ison-py 1.2.0 writes, for every occurrence of a name, the type of the FIRST declaration of that name (audit F-02): so a repeated column
  // declared with different types re-emits differently and fails C0/R0 canonical_form, as in Ext
  const firstType = new Map<string, string | null>();
  for (const f of infos) if (!firstType.has(f.name)) firstType.set(f.name, f.type);
  const lines = [`${b.kind}.${b.name}`, sorted.map((f) => { const t = firstType.get(f.name); return t ? `${f.name}:${t}` : f.name; }).join(" ")];
  const keyed = b.rows.map((r) => ({ r, k: rowKey(r, names) }));
  keyed.sort((x, y) => compareKeys(x.k, y.k));                                            // stable, like Python's sorted
  for (const { r } of keyed) lines.push(pyRstrip(names.map((f) => format(get(r, f))).join(" ")));   // W6
  if (b.summary !== null) lines.push("---", b.summary);                                     // W7
  return lines.join("\n");
}

/** W1: blocks by `kind.name` in code-point order, joined by a blank line, no trailing newline. */
export function dumpsCanonical(doc: Doc): string {
  const blocks = [...doc.blocks].sort((a, b) => compareCodePoints(`${a.kind}.${a.name}`, `${b.kind}.${b.name}`));
  return blocks.map(writeBlock).join("\n\n");
}
