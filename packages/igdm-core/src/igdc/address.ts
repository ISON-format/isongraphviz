// packages/igdm-core/src/igdc/address.ts — typed addresses of igs-addr/1 (design 39 section 5.6; port of Ext `igdc/address.py`).
import type { EdgeAddress, NodeId, NodeRef } from "isongraph-visualize-scene-core";
import { compareNodeRef, compareUtf8, hasLoneSurrogate } from "isongraph-visualize-scene-core/primitives";
import { IgdmError } from "../errors.js";
import { isPySpace } from "../ison/unicode.js";

export const INT64_MIN = -(1n << 63n);
export const INT64_MAX = (1n << 63n) - 1n;
const INT64_DECIMAL = /^(0|-?[1-9][0-9]*)$/;
/** INT64 text is at most 20 characters; a longer `i:` body is refused before BigInt (as scene-core's decodeNodeId; Q9 divergence). */
const MAX_INT64_TEXT = 20;

const bad = (detail: string, field = "node_id"): IgdmError => new IgdmError("INVALID_ADDRESS", "C2", { field, detail });

/** `i:` + canonical INT64 decimal, or `s:` + a well-formed string (empty allowed); anything else is INVALID_ADDRESS C2. */
export function parseId(tagged: string): NodeId {
  if (typeof tagged !== "string" || hasLoneSurrogate(tagged)) throw bad("a tagged id is a well-formed string");
  if (tagged.startsWith("s:")) return { kind: "str", value: tagged.slice(2) };
  if (!tagged.startsWith("i:")) throw bad("a tagged id starts with 'i:' or 's:'");
  const body = tagged.slice(2);
  if (body.length > MAX_INT64_TEXT || !INT64_DECIMAL.test(body)) throw bad("not a canonical INT64 decimal");
  const value = BigInt(body);
  if (value < INT64_MIN || value > INT64_MAX) throw bad("integer lies outside INT64");
  return { kind: "int", value };
}

/** The inverse of parseId: an INT64 bigint or a well-formed string (or a NodeId of either); booleans, numbers, null are not ids. */
export function tagId(id: bigint | string | NodeId): string {
  if (typeof id === "bigint") {
    if (id < INT64_MIN || id > INT64_MAX) throw bad("integer lies outside INT64");
    return `i:${id.toString()}`;
  }
  if (typeof id === "string") {
    if (hasLoneSurrogate(id)) throw bad("string is not UTF-8-encodable (lone surrogate)");
    return `s:${id}`;
  }
  if (typeof id === "object" && id !== null && (id.kind === "int" || id.kind === "str")) {
    if (id.kind === "int" && typeof id.value === "bigint") return tagId(id.value);
    if (id.kind === "str" && typeof id.value === "string") return tagId(id.value);
  }
  throw bad("an id is an INT64 integer or a string (booleans, floats, null are not ids)");
}

/** Ext `is_identifier`: non-empty, no Python-whitespace code point, none of : | " \ (not scene-core's JavaScript \s rule; Q4). */
export function isIdentifier(s: unknown): s is string {
  if (typeof s !== "string" || s === "") return false;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (isPySpace(c) || c === 0x3a || c === 0x7c || c === 0x22 || c === 0x5c) return false;
  }
  return true;
}

/** NodeId of a raw INT64 bigint or string id (after tagId accepted it). */
const nodeIdOf = (raw: bigint | string): NodeId => (typeof raw === "bigint" ? { kind: "int", value: raw } : { kind: "str", value: raw });

/** Ext `node_address`: the type is a Core identifier (field `node_type`), the id an INT64 or a well-formed string (field `node_id`). */
export function nodeAddress(type: unknown, id: unknown): { ref: NodeRef; tagged: string } {
  if (!isIdentifier(type)) throw bad('must be a Core identifier (non-empty, no whitespace, none of : | " \\)', "node_type");
  const tagged = tagId(id as bigint | string | NodeId);
  const ref: NodeRef = { type, id: typeof id === "object" && id !== null ? (id as NodeId) : nodeIdOf(id as bigint | string) };
  return { ref, tagged };
}

const ORDINAL = /^(0|[1-9][0-9]*)$/;
/**
 * Ext `edge_address`, first failure wins: relation identifier, ordinal canonical, `"0"` unless multigraph, source and target node addresses,
 * and for an undirected graph `source <= target` in semantic order. Field names are bare columns; callers prefix the row key.
 */
export function edgeAddress(e: { srcType: unknown; srcId: unknown; rel: unknown; tgtType: unknown; tgtId: unknown; ord: unknown }, g: { directed: boolean; multigraph: boolean }): EdgeAddress & { srcTagged: string; tgtTagged: string } {
  if (!isIdentifier(e.rel)) throw bad('must be a Core identifier (non-empty, no whitespace, none of : | " \\)', "relation");
  if (typeof e.ord !== "string" || !ORDINAL.test(e.ord)) throw bad("canonical decimal string 0|[1-9][0-9]*", "ordinal");
  if (!g.multigraph && e.ord !== "0") throw bad('a simple graph carries ordinal "0"', "ordinal");
  const src = nodeAddress(e.srcType, e.srcId), tgt = nodeAddress(e.tgtType, e.tgtId);
  if (!g.directed && compareNodeRef(src.ref, tgt.ref) > 0) throw bad("endpoints are not in canonical semantic order for an undirected graph", "source_id");
  return { src: src.ref, rel: e.rel, tgt: tgt.ref, ord: e.ord, srcTagged: src.tagged, tgtTagged: tgt.tagged };
}

/** Semantic node order (IGS/1 section 5.5): type by UTF-8 bytes, INT64 before STRING, integers numerically, strings by UTF-8 bytes. */
export const compareTypedNode = (a: NodeRef, b: NodeRef): number => compareNodeRef(a, b);
/** Semantic edge order (IGDC section 1.3): source, relation bytes, target, ordinal bytes ("10" sorts before "2"). */
export const compareTypedEdge = (a: EdgeAddress, b: EdgeAddress): number =>
  compareNodeRef(a.src, b.src) || compareUtf8(a.rel, b.rel) || compareNodeRef(a.tgt, b.tgt) || compareUtf8(a.ord, b.ord);

/** The untagged spelling Ext's IGDM keys use (decimal for an integer, the string itself otherwise; ERRATA E-8). */
export const untagged = (id: NodeId): string => (id.kind === "int" ? id.value.toString() : id.value);

/** ID-TWIN-INVARIANT (IGDC section 1.4): within one node_type, i:<d> and s:<d> never both occur. */
export class TwinGuard {
  private readonly ints = new Set<string>();
  private readonly strs = new Set<string>();
  see(ref: NodeRef, field: string): void {
    const k = JSON.stringify([ref.type, untagged(ref.id)]);
    if (ref.id.kind === "int") {
      if (this.strs.has(k)) throw new IgdmError("TWIN_IDS", "C2", { field, detail: "INT64 id is a twin of a STRING id" });
      this.ints.add(k);
    } else {
      if (this.ints.has(k)) throw new IgdmError("TWIN_IDS", "C2", { field, detail: "STRING id is a twin of an INT64 id" });
      this.strs.add(k);
    }
  }
}
