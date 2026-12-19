// packages/igdm-core/src/scene/verify.ts — `verifyEnrichedScene`, verification of an exchanged igs-igdm/1 scene (design 39 section 6.11).
// First failure wins; errors are scene-core's IgsError with the IGS/1 codes. A scene that passes says nothing about authorization.
import { IgsError, verifyScene, type WireNodeRef } from "isongraph-visualize-scene-core";
import {
  canonicalBytes, canonicalize, type CJValue, cjViolation, compareNodeRef, compareUtf8, IDENTIFIER, nodeKey, nodeRefFromWire, sha256Hex, snapshotBytes,
} from "isongraph-visualize-scene-core/primitives";
import { KEY_TOKEN, ROLES, VOCABULARY, X_TOKEN } from "../igdc/hints.js";
import { codePointLength } from "../ison/unicode.js";
import { relationViolation } from "./relations.js";
import { type EnrichedScene, EXTENSION, type LayoutIntent, RESERVED_ITEM, RESERVED_TOP, type SceneGroup } from "./types.js";

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const bad = (reason: string, path?: string, detail?: string): IgsError => new IgsError("INVALID_SCENE", reason, path, detail);
const XKEY = /^x-[a-z0-9][a-z0-9._-]*$/;
const HEX64 = /^[0-9a-f]{64}$/;
const RANK = /^(0|[1-9][0-9]*)$/;
const INT64_MAX = (1n << 63n) - 1n;
/** verifyEnrichedScene uses IGDM's default group depth (section 12). */
const MAX_GROUP_DEPTH = 64;
const V1A_TOP = ["address_scheme", "edges", "graph", "igs", "nodes", "source"];

/** An x- key's value stays in the IGS-CJ/1 value domain (as V1a's verifyScene checks it). */
function xValue(v: unknown, path: string): void {
  const viol = cjViolation(v, path, { signed: false, maxDepth: 64 });
  if (viol !== null) throw bad(viol.reason, viol.path);
}
/** A closed object: the listed keys, x- keys after a domain check, anything else UNKNOWN_FIELD; required keys MISSING_FIELD. */
function closed(v: unknown, path: string, keys: readonly string[], required: readonly string[] = []): Obj {
  if (!isObj(v)) throw bad("SCHEMA", path, "object expected");
  for (const k of Object.keys(v)) {
    if (keys.includes(k)) continue;
    if (XKEY.test(k)) { xValue(v[k], `${path}.${k}`); continue; }
    throw bad("UNKNOWN_FIELD", `${path}.${k}`);
  }
  for (const k of required) if (!(k in v)) throw bad("MISSING_FIELD", `${path}.${k}`);
  return v;
}

const hint = (cond: boolean, path: string, detail: string): void => { if (!cond) throw bad("INVALID_HINT_VALUE", path, detail); };
const nonEmpty = (v: unknown): boolean => typeof v === "string" && v !== "";
const inVocab = (col: string, v: unknown, xOk: boolean): boolean => typeof v === "string" && (VOCABULARY[col]!.includes(v) || (xOk && X_TOKEN.test(v)));
const isLod = (v: unknown): boolean => typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= 1024 && !Object.is(v, -0);
const isCc = (cp: number): boolean => cp <= 0x1f || (cp >= 0x7f && cp <= 0x9f);
const badgeOk = (v: unknown): boolean => {
  if (typeof v !== "string") return false;
  const n = codePointLength(v);
  if (n < 1 || n > 16) return false;
  for (const ch of v) if (isCc(ch.codePointAt(0)!)) return false;
  return true;
};

function wireNode(v: unknown, path: string): WireNodeRef {
  const o = closed(v, path, ["id", "type"], ["id", "type"]);
  if (typeof o["id"] !== "string") throw bad("SCHEMA", `${path}.id`, "string expected");
  if (typeof o["type"] !== "string") throw bad("SCHEMA", `${path}.type`, "string expected");
  if (!IDENTIFIER.test(o["type"])) throw bad("INVALID_IDENTIFIER", `${path}.type`);
  const w = { id: o["id"], type: o["type"] };
  nodeRefFromWire(w);                                                     // INVALID_ID
  return w;
}

/** Step 2, per node or edge: the reserved names with their section 6.2 / 6.3 domains. */
function itemHints(o: Obj, path: string, isEdge: boolean): void {
  for (const k of RESERVED_ITEM) {
    if (!(k in o)) continue;
    const v = o[k], p = `${path}.${k}`;
    if (isEdge && (k === "badge" || k === "ring" || k === "a11y_role")) throw bad("RESERVED_FIELD", p);
    switch (k) {
      case "display_label": case "a11y_text": hint(nonEmpty(v), p, "non-empty string"); break;
      case "role": case "ring": case "a11y_role": hint(typeof v === "string" && ((ROLES as readonly string[]).includes(v) || X_TOKEN.test(v)), p, "ROLE or an x- token"); break;
      case "emphasis": case "visibility": hint(inVocab(k, v, false), p, "outside the vocabulary"); break;
      case "badge": hint(badgeOk(v), p, "1..16 scalar values, none in Cc"); break;
      case "lod_min": hint(isLod(v), p, "integer 0..1024"); break;
      case "interaction": {
        hint(isObj(v), p, "object");
        const allowed = isEdge ? ["selectable", "focusable"] : ["selectable", "focusable", "expandable", "drilldown"];
        for (const [ik, iv] of Object.entries(v as Obj)) {
          if (XKEY.test(ik)) { xValue(iv, `${p}.${ik}`); continue; }
          hint(allowed.includes(ik), `${p}.${ik}`, "not an interaction member here");
          hint(typeof iv === "boolean", `${p}.${ik}`, "boolean");
        }
        break;
      }
    }
  }
}

function groupSchema(v: unknown, path: string): void {
  const g = closed(v, path, ["id", "intent", "members", "parent", "display_label", "role", "collapsed", "visibility", "lod_min", "a11y_text"], ["id", "intent", "members"]);
  hint(typeof g["id"] === "string" && KEY_TOKEN.test(g["id"]), `${path}.id`, "key token");
  hint(inVocab("intent", g["intent"], false), `${path}.intent`, "outside the vocabulary");
  if (!Array.isArray(g["members"])) throw bad("SCHEMA", `${path}.members`, "array expected");
  g["members"].forEach((m, i) => wireNode(m, `${path}.members[${i}]`));
  if ("parent" in g) hint(typeof g["parent"] === "string" && KEY_TOKEN.test(g["parent"]), `${path}.parent`, "key token");
  if ("display_label" in g) hint(nonEmpty(g["display_label"]), `${path}.display_label`, "non-empty string");
  if ("role" in g) hint(inVocab("role", g["role"], true), `${path}.role`, "ROLE or an x- token");
  if ("collapsed" in g) hint(typeof g["collapsed"] === "boolean", `${path}.collapsed`, "boolean");
  if ("visibility" in g) hint(inVocab("visibility", g["visibility"], false), `${path}.visibility`, "outside the vocabulary");
  if ("lod_min" in g) hint(isLod(g["lod_min"]), `${path}.lod_min`, "integer 0..1024");
  if ("a11y_text" in g) hint(nonEmpty(g["a11y_text"]), `${path}.a11y_text`, "non-empty string");
}

function layoutSchema(v: unknown, path: string): void {
  const l = closed(v, path, ["family", "direction", "stability", "nodes"]);
  if ("family" in l) hint(inVocab("family", l["family"], true), `${path}.family`, "outside the vocabulary");
  if ("direction" in l) hint(inVocab("direction", l["direction"], false), `${path}.direction`, "outside the vocabulary");
  if ("stability" in l) hint(inVocab("stability", l["stability"], false), `${path}.stability`, "outside the vocabulary");
  hint(!("direction" in l) || "family" in l, `${path}.direction`, "direction needs a family");
  if ("nodes" in l) {
    if (!Array.isArray(l["nodes"])) throw bad("SCHEMA", `${path}.nodes`, "array expected");
    l["nodes"].forEach((e, i) => {
      const p = `${path}.nodes[${i}]`;
      const o = closed(e, p, ["ref", "rank", "anchor"], ["ref"]);
      wireNode(o["ref"], `${p}.ref`);
      if ("rank" in o) hint(typeof o["rank"] === "string" && RANK.test(o["rank"]) && BigInt(o["rank"]) <= INT64_MAX, `${p}.rank`, "canonical decimal string of an INT64 >= 0");
      if ("anchor" in o) hint(typeof o["anchor"] === "boolean", `${p}.anchor`, "boolean");
    });
  }
}

function enrichmentSchema(v: unknown): void {
  const fail = (detail: string): IgsError => bad("INVALID_ENRICHMENT", "$.enrichments", detail);
  if (!Array.isArray(v) || v.length !== 1) throw fail("exactly one EnrichmentRecord");
  const r = v[0];
  if (!isObj(r)) throw fail("an object");
  const keys = Object.keys(r).sort();
  if (keys.join(",") !== "igdm_payload_sha256,kind,payload_sha256") throw fail("closed: kind, payload_sha256, igdm_payload_sha256 and no other key");
  if (r["kind"] !== "IGDC/1") throw fail("kind IGDC/1");
  for (const k of ["payload_sha256", "igdm_payload_sha256"]) if (typeof r[k] !== "string" || !HEX64.test(r[k] as string)) throw fail(`${k}: 64 lowercase hex`);
}

const wireCmp = (a: WireNodeRef, b: WireNodeRef): number => compareNodeRef(nodeRefFromWire(a), nodeRefFromWire(b));
const edgeCmp = (a: Obj, b: Obj): number => {
  const x = a["ref"] as Obj, y = b["ref"] as Obj;
  return wireCmp(x["src"] as WireNodeRef, y["src"] as WireNodeRef) || compareUtf8(x["rel"] as string, y["rel"] as string)
    || wireCmp(x["tgt"] as WireNodeRef, y["tgt"] as WireNodeRef) || compareUtf8(x["ord"] as string, y["ord"] as string);
};

/** Step 3: section 6.9 and IGS/1 section 5.5 ordering plus the omission rules; returns the canonical text. */
function recanonical(parsed: Obj): string {
  const c = structuredClone(parsed) as Obj;
  const nodes = c["nodes"] as Obj[], edges = c["edges"] as Obj[];
  nodes.sort((a, b) => wireCmp(a["ref"] as WireNodeRef, b["ref"] as WireNodeRef));
  edges.sort(edgeCmp);
  for (const o of [...nodes, ...edges]) if (isObj(o["interaction"]) && Object.keys(o["interaction"]).length === 0) delete o["interaction"];
  if (Array.isArray(c["groups"])) {
    const groups = c["groups"] as Obj[];
    for (const g of groups) (g["members"] as WireNodeRef[]).sort(wireCmp);
    groups.sort((a, b) => compareUtf8(a["id"] as string, b["id"] as string));
    if (groups.length === 0) delete c["groups"];
  }
  if (isObj(c["layout_intent"])) {
    const l = c["layout_intent"];
    if (Array.isArray(l["nodes"])) {
      const entries = (l["nodes"] as Obj[]).filter((e) => "rank" in e || "anchor" in e).sort((a, b) => wireCmp(a["ref"] as WireNodeRef, b["ref"] as WireNodeRef));
      if (entries.length > 0) l["nodes"] = entries; else delete l["nodes"];
    }
    if (Object.keys(l).length === 0) delete c["layout_intent"];
  }
  return canonicalize(c as CJValue);
}

/** Step 4: delete every igs-igdm/1 name and canonicalize: the V1a projection. */
function projection(parsed: Obj): Uint8Array {
  const c = structuredClone(parsed) as Obj;
  for (const k of ["extensions", ...RESERVED_TOP]) delete c[k];
  for (const list of [c["nodes"], c["edges"]]) if (Array.isArray(list)) for (const o of list) if (isObj(o)) for (const k of RESERVED_ITEM) delete o[k];
  return canonicalBytes(c as CJValue);
}

/** Step 5: extension integrity, in the listed order. */
function integrity(scene: EnrichedScene): void {
  const groups = scene.groups ?? [];
  const byId = new Map<string, SceneGroup>();
  for (const g of groups) { if (byId.has(g.id)) throw bad("DUPLICATE_GROUP", `$.groups.${g.id}`); byId.set(g.id, g); }
  for (const g of groups) if (g.parent !== undefined && !byId.has(g.parent)) throw bad("UNKNOWN_PARENT_GROUP", `$.groups.${g.id}.parent`);
  const done = new Set<string>();
  for (const g of groups) {
    const path = new Set<string>();
    for (let cur: string | undefined = g.id; cur !== undefined && !done.has(cur); cur = byId.get(cur)!.parent) {
      if (path.has(cur)) throw bad("GROUP_CYCLE", `$.groups.${cur}`);
      path.add(cur);
    }
    for (const id of path) done.add(id);
  }
  const depth = new Map<string, number>();
  for (const g of groups) {
    const path: string[] = [];
    let cur: string | undefined = g.id;
    while (cur !== undefined && !depth.has(cur)) { path.push(cur); cur = byId.get(cur)!.parent; }
    let d = cur !== undefined ? depth.get(cur)! : -1;
    for (let i = path.length - 1; i >= 0; i--) depth.set(path[i]!, ++d);
    if (depth.get(g.id)! > MAX_GROUP_DEPTH) throw bad("GROUP_DEPTH", `$.groups.${g.id}`);
  }
  const sceneNodes = new Set(scene.nodes.map((n) => nodeKey(nodeRefFromWire(n.ref))));
  for (const g of groups) for (const m of g.members) if (!sceneNodes.has(nodeKey(nodeRefFromWire(m)))) throw bad("DANGLING_MEMBER", `$.groups.${g.id}.members`);
  const entries = scene.layout_intent?.nodes ?? [];
  for (const e of entries) if (!sceneNodes.has(nodeKey(nodeRefFromWire(e.ref)))) throw bad("DANGLING_LAYOUT_NODE", "$.layout_intent.nodes");
  for (const g of groups) {
    const seen = new Set<string>();
    for (const m of g.members) { const k = nodeKey(nodeRefFromWire(m)); if (seen.has(k)) throw bad("DUPLICATE_MEMBER", `$.groups.${g.id}.members`); seen.add(k); }
  }
  const seenLayout = new Set<string>();
  for (const e of entries) { const k = nodeKey(nodeRefFromWire(e.ref)); if (seenLayout.has(k)) throw bad("DUPLICATE_LAYOUT_NODE", "$.layout_intent.nodes"); seenLayout.add(k); }
  const memberships = groups.flatMap((g) => g.members.map((m) => ({ gid: g.id, node: nodeKey(nodeRefFromWire(m)), key: `${g.id}/${m.type}:${m.id}` })))
    .sort((a, b) => compareUtf8(a.key, b.key));
  const v = relationViolation([...groups].sort((a, b) => compareUtf8(a.id, b.id)).map((g) => ({ id: g.id, intent: g.intent, parent: g.parent ?? null })), memberships);
  if (v !== null) throw bad(v.reason, v.reason === "UNREACHABLE_GROUP" ? `$.groups.${v.group}` : `$.groups.${v.membership.gid}.members`);
}

/** Verification of an exchanged scene (section 6.11). Returns the scene, its digest, and the V1a projection's bytes (step 4). */
export async function verifyEnrichedScene(bytes: Uint8Array): Promise<{ scene: EnrichedScene; sceneSha256: string; coreSceneBytes: Uint8Array }> {
  const input = snapshotBytes(bytes);
  // 1. decode and parse exactly as verifyScene does; delegate every case that is not an igs-igdm/1 scene
  if (input.length >= 3 && input[0] === 0xef && input[1] === 0xbb && input[2] === 0xbf) throw bad("INVALID_ENCODING", undefined, "byte-order mark");
  let text: string;
  try { text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(input); }
  catch { throw bad("INVALID_ENCODING", undefined, "not valid UTF-8"); }
  let parsed: unknown;
  try { parsed = JSON.parse(text); } catch { throw bad("SCHEMA", undefined, "not JSON"); }
  if (!isObj(parsed) || !Array.isArray(parsed["extensions"]) || parsed["extensions"].length === 0) {
    const r = await verifyScene(input);
    return { scene: r.scene as unknown as EnrichedScene, sceneSha256: r.sceneSha256, coreSceneBytes: input };
  }
  const ext = parsed["extensions"];
  if (ext.length !== 1 || ext[0] !== EXTENSION) throw new IgsError("UNSUPPORTED_EXTENSION", undefined, "$.extensions");

  // 2. schema of the igs-igdm/1 names (V1a's own fields are checked by the projection, step 4)
  for (const k of Object.keys(parsed)) {
    if (V1A_TOP.includes(k) || k === "extensions" || (RESERVED_TOP as readonly string[]).includes(k)) continue;
    if (XKEY.test(k)) { xValue(parsed[k], `$.${k}`); continue; }
    throw bad("UNKNOWN_FIELD", `$.${k}`);
  }
  enrichmentSchema(parsed["enrichments"]);
  for (const [list, isEdge] of [[parsed["nodes"], false], [parsed["edges"], true]] as const) {
    if (Array.isArray(list)) list.forEach((o, i) => { if (isObj(o)) itemHints(o, `$.${isEdge ? "edges" : "nodes"}[${i}]`, isEdge); });
  }
  if ("groups" in parsed) {
    if (!Array.isArray(parsed["groups"])) throw bad("SCHEMA", "$.groups", "array expected");
    parsed["groups"].forEach((g, i) => groupSchema(g, `$.groups[${i}]`));
  }
  if ("layout_intent" in parsed) layoutSchema(parsed["layout_intent"], "$.layout_intent");

  // 3. canonical form (a V1a field that cannot be ordered is left to the projection, step 4)
  let canonical: string | null = null;
  try { canonical = recanonical(parsed); } catch { canonical = null; }
  if (canonical !== null && canonical !== text) throw bad("NON_CANONICAL");

  // 4. the V1a projection must pass scene-core's verifyScene; its error is returned unchanged
  const coreSceneBytes = projection(parsed);
  await verifyScene(coreSceneBytes);
  if (canonical === null) throw bad("NON_CANONICAL");

  // 5. extension integrity
  const scene = parsed as unknown as EnrichedScene;
  integrity(scene);
  return { scene, sceneSha256: await sha256Hex(input), coreSceneBytes };
}

/** Read-only accessors for downstream tranches (section 10); pure functions of a verified scene. */
export function groupsOf(scene: EnrichedScene): readonly SceneGroup[] { return scene.groups ?? []; }
export function layoutIntentOf(scene: EnrichedScene): LayoutIntent | undefined { return scene.layout_intent; }
