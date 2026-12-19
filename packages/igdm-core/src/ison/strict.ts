// packages/igdm-core/src/ison/strict.ts — port of Ext `strict_ison.read_canonical` (design 39 sections 5.1, 5.4, 5.5).
// Byte gate first (nothing runs before it), then parse and canonical re-emission, then the per-block shape loop, first failure wins.
import type { Doc, IsonCell, Row } from "./document.js";
import { loads } from "./parse.js";
import { dumpsCanonical } from "./write.js";

export interface BlockShape { readonly kind: string; readonly name: string; readonly fields: readonly string[]; readonly singleRow: boolean }

/** `stage` "bytes" maps to C0/R0, "shape" to C1/R1; `kind` is "malformed" or "limit" (section 5.9). */
export class StrictError extends Error {
  constructor(readonly stage: "bytes" | "shape", readonly kind: "malformed" | "limit", readonly field: string, readonly detail: string) {
    super(`${stage} ${kind} ${field}: ${detail}`);
    this.name = "StrictError";
  }
}

export type StrictRow = Readonly<Record<string, IsonCell>>;

/** Section 5.1 in order: byte budget (before decoding), strict UTF-8, leading U+FEFF, any U+000D. Returns the text. */
export function byteGate(bytes: Uint8Array, maxBytes: number): string {
  if (bytes.length > maxBytes) throw new StrictError("bytes", "limit", "size", `${bytes.length} bytes > ${maxBytes}`);
  let text: string;
  try { text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes); }
  catch { throw new StrictError("bytes", "malformed", "document", "not UTF-8"); }
  if (text.startsWith("\ufeff")) throw new StrictError("bytes", "malformed", "canonical_form", "byte-order mark present");
  if (text.includes("\r")) throw new StrictError("bytes", "malformed", "canonical_form", "CR present; the canonical writer emits LF only");
  return text;
}

/** Section 5.4 first half: parse and re-emit; any parser or writer fault is `malformed/document`. */
export function parseCanonical(text: string): Doc {
  let doc: Doc, again: string;
  try { doc = loads(text); again = dumpsCanonical(doc); }
  catch (e) { throw new StrictError("bytes", "malformed", "document", `not ISON: ${(e as Error).message}`); }
  if (again !== text) throw new StrictError("bytes", "malformed", "canonical_form", "bytes are not the canonical writer's output");
  return doc;
}

const shapeFail = (field: string, detail: string): StrictError => new StrictError("shape", "malformed", field, detail);

/** The per-block loop of section 5.5 (not global phases): rows by block key `kind.name`, in file order. */
export function readCanonical(bytes: Uint8Array, shapes: readonly BlockShape[], opts: { maxBytes: number; maxRows: number }): { text: string; blocks: Map<string, StrictRow[]> } {
  const text = byteGate(bytes, opts.maxBytes);
  const doc = parseCanonical(text);
  const allowed = new Map(shapes.map((s) => [`${s.kind}.${s.name}`, s]));
  const found = new Map<string, Doc["blocks"][number]>();
  for (const b of doc.blocks) {                                               // 1. file order: unexpected, then duplicate
    const key = `${b.kind}.${b.name}`;
    if (!allowed.has(key)) throw shapeFail(key, "unexpected block");
    if (found.has(key)) throw shapeFail(key, "duplicate block");
    found.set(key, b);
  }
  const out = new Map<string, StrictRow[]>();
  for (const [where, shape] of allowed) {                                     // 2. SHAPES order, everything for one block before the next
    const b = found.get(where);
    if (b === undefined) throw shapeFail(where, "missing block");
    const seen = new Set<string>();
    const repeated = new Set<string>();
    for (const n of b.fields) (seen.has(n) ? repeated : seen).add(n);
    if (repeated.size > 0) throw shapeFail(`${where}.${b.fields.find((n) => repeated.has(n))!}`, "column declared more than once");
    if (seen.size !== shape.fields.length || !shape.fields.every((f) => seen.has(f))) throw shapeFail(where, "columns differ from the contract");
    if (b.summary !== null) throw shapeFail(where, "summary row (---) is not part of this contract");
    for (const fi of b.fieldInfo) if (fi.type !== null || fi.computed) throw shapeFail(`${where}.${fi.name}`, "typed or computed column declaration");
    if (b.rows.length > opts.maxRows) throw new StrictError("shape", "limit", "max_rows_per_table", `${where} has ${b.rows.length} rows > ${opts.maxRows}`);
    if (shape.singleRow && b.rows.length !== 1) throw shapeFail(where, "exactly one row required");
    const rows: StrictRow[] = [];
    for (const row of b.rows) {                                               // row by row: the key set, then that row's cells
      if (!sameKeys(row, shape.fields)) throw shapeFail(where, "a row does not carry exactly the declared columns");
      const cells: Record<string, IsonCell> = {};
      for (const [col, v] of row) {
        if (v.t === "ref" || v.t === "nested") throw shapeFail(`${where}.${col}`, `cell is not a scalar (${v.t})`);
        if (v.t === "float" && !Number.isFinite(v.v)) throw shapeFail(`${where}.${col}`, "non-finite number");
        cells[col] = v;
      }
      rows.push(Object.freeze(cells));
    }
    out.set(where, rows);
  }
  return { text, blocks: out };
}

/** Section 5.4 second half: re-emit a typed schema model (one block per shape, the contract's columns, no types, no summary). */
export function writeModel(blocks: readonly { shape: BlockShape; rows: readonly StrictRow[] }[]): string {
  return dumpsCanonical({
    blocks: blocks.map(({ shape, rows }) => ({
      kind: shape.kind, name: shape.name, fields: [...shape.fields], summary: null,
      fieldInfo: shape.fields.map((name) => ({ name, type: null, computed: false })),
      rows: rows.map((r) => new Map(shape.fields.map((f) => [f, r[f] ?? { t: "null" }] as const))),
    })),
  });
}

function sameKeys(row: Row, fields: readonly string[]): boolean {
  if (row.size !== fields.length) return false;
  for (const f of fields) if (!row.has(f)) return false;
  return true;
}
