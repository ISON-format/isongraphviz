// packages/igdm-core/src/ison/document.ts — the in-memory model of the port (ison-py 1.2.0's Document/Block, design 39 section 5.2).

/** A raw typed cell, type-for-type comparable with ison-py's parse (section 9, group M). */
export type IsonCell =
  | { t: "null" }
  | { t: "bool"; v: boolean }
  | { t: "int"; v: bigint }
  | { t: "float"; v: number; text: string }
  | { t: "str"; v: string };

/** An ison-py Reference cell (`:type:id` or `:id`); never a contract value (refused at C1/R1). */
export interface RefCell { t: "ref"; type: string | null; id: string }

export type Cell = IsonCell | RefCell;
/** A row value: a cell, or a nested object built from a dotted field name (ison-py `_set_nested_value`). */
export type Value = Cell | Nested;
export interface Nested { t: "nested"; m: Map<string, Value> }
/** A row: field name to value, in insertion (declaration) order like a Python dict. */
export type Row = Map<string, Value>;

export interface FieldInfo { name: string; type: string | null; computed: boolean }

export interface Block {
  kind: string;
  name: string;
  /** declared field names, in declaration order, repeats kept */
  fields: string[];
  fieldInfo: FieldInfo[];
  rows: Row[];
  summary: string | null;
}

export interface Doc { blocks: Block[] }

/** A syntax error of the parser or the writer: always `malformed/document` (section 5.2). */
export class IsonSyntaxError extends Error {
  constructor(detail: string) { super(detail); this.name = "IsonSyntaxError"; }
}

export const NULL_CELL: IsonCell = Object.freeze({ t: "null" }) as IsonCell;
