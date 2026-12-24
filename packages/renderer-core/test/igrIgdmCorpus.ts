// Reader and laws for the DRAFT corpus fixtures/oracles-igr-igdm/ (design 41 sections 6, 8). It only READS the corpus; a mismatch is reported,
// never "fixed". Claimed per row (section 8.2): the bytes, or the error class, code and reason (never path or detail).
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { canonicalBytesSigned, sha256Hex, type CJValue } from "isongraph-visualize-scene-core/primitives";
import { verifyEnrichedScene } from "isongraph-visualize-igdm-core/scene";
import { buildEnrichedRenderModel, enrichedModelBytes } from "../src/enriched.js";
import type { EnrichedRenderModel } from "../src/enrichment.js";
import { buildRenderModel, modelBytes } from "../src/model.js";
import { dec, FIXTURES } from "./helpers.js";
import { CORPUS, cread } from "./enrichedHelpers.js";

export const HEADER = ["id", "group", "op", "scene", "layout", "input", "expected", "core", "error", "note"];
export const KNOWN_OPS = ["build", "core-build", "initial", "a11y"];
export const PREFIXES = ["scenes/", "layouts/", "models/", "states/", "a11y/", "../oracles/", "../oracles-igl/", "../oracles-igl-igdm/scenes/",
  "../oracles-igl-igdm/layouts/", "../oracles-igr/models/", "../oracles-igr/states/",
  // design 45 section 9.6 (step 4b): inputs read only, each checked against its sidecar, else its corpus's SHA256SUMS line
  "../oracles-lod-igdm/scenes/", "../oracles-lod-igdm/layouts/", "../oracles-svg-igdm/scenes/", "../oracles-svg-igdm/layouts/"];
/** Section 8.5, design 45 section 9.4 and the corpus README: rows per group (80 rows). */
export const GROUP_COUNTS: Record<string, number> = { GE: 20, GC: 8, GB: 13, GO: 8, GL: 12, GI: 16, GA: 3 };
/** The row ids in EXPECT.tsv order (the append order, design 45 section 9.6): [group, first, last] runs. */
export const ID_RUNS: [string, number, number][] = [["GE", 1, 20], ["GC", 1, 8], ["GB", 1, 13], ["GO", 1, 8], ["GL", 1, 12], ["GI", 1, 7], ["GA", 1, 2], ["GI", 8, 16], ["GA", 3, 3]];
export const ROW_IDS: string[] = ID_RUNS.flatMap(([g, a, b]) => Array.from({ length: b - a + 1 }, (_, i) => g + String(a + i).padStart(2, "0")));
/** Pinned per-(group, op, outcome) counts (README "Row counts"; a retired row is counted, design 45 section 9.4). */
export const OUTCOME_COUNTS: Record<string, number> = {
  "GE build ok": 20, "GC build ok": 4, "GC build error": 2, "GC core-build error": 2, "GB build error": 13, "GO build error": 8,
  "GL build ok": 5, "GL build error": 7, "GI initial ok": 15, "GI initial error": 1, "GA a11y ok": 3,
};
export const RETIRED_HEADER = ["id", "erratum", "successor", "check", "reason"];
export type Retired = Record<(typeof RETIRED_HEADER)[number], string>;
/** RETIRED.tsv (design 45 section 9.2; OD-57 (a)) when present, else []: UTF-8, LF, tab-separated, header first. */
export function readRetired(dir = CORPUS): Retired[] {
  let text: string;
  try { text = readFileSync(join(dir, "RETIRED.tsv"), "utf8"); } catch { return []; }
  const lines = text.split("\n");
  if (lines.at(-1) === "") lines.pop();
  const header = lines.shift()!.split("\t");
  if (JSON.stringify(header) !== JSON.stringify(RETIRED_HEADER)) throw new Error(`RETIRED.tsv header ${header.join(",")} != ${RETIRED_HEADER.join(",")}`);
  return lines.map((l) => {
    const cells = l.split("\t");
    if (cells.length !== RETIRED_HEADER.length || cells.some((c) => c === "")) throw new Error(`RETIRED.tsv: malformed row ${l.slice(0, 40)}`);
    return Object.fromEntries(cells.map((c, i) => [RETIRED_HEADER[i]!, c])) as Retired;
  });
}
/** Section 8.5: the nine strip pins (GEnn core, hashes replaced, = oracles-igr Mnn). */
export const STRIP_PINS: Record<string, string> = { GE01: "M01", GE02: "M02", GE04: "M06", GE05: "M03", GE06: "M04", GE07: "M05", GE08: "M08", GE09: "M09", GE12: "M07" };
export const NONE = "-";

export type Row = Record<(typeof HEADER)[number], string>;
export const outcome = (r: Row): string => (r.error !== NONE ? "error" : "ok");

export function readRows(dir = CORPUS): Row[] {
  const lines = readFileSync(join(dir, "EXPECT.tsv"), "utf8").split("\n");
  if (lines.at(-1) === "") lines.pop();
  const header = lines.shift()!.split("\t");
  if (JSON.stringify(header) !== JSON.stringify(HEADER)) throw new Error(`EXPECT.tsv header ${header.join(",")} != ${HEADER.join(",")}`);
  return lines.map((l) => {
    const cells = l.split("\t");
    if (cells.length !== HEADER.length) throw new Error(`EXPECT.tsv: ${cells.length} cells in ${l.slice(0, 40)}`);
    return Object.fromEntries(cells.map((c, i) => [HEADER[i]!, c])) as Row;
  });
}

/** Path rule (section 8.2): one of the allowed prefixes, no further `..`, no backslash. */
export function pathProblem(p: string): string | undefined {
  if (p === NONE) return undefined;
  const prefix = PREFIXES.find((x) => p.startsWith(x));
  if (!prefix) return `${p}: prefix not allowed`;
  if (p.includes("\\") || p.slice(prefix.length).split("/").includes("..")) return `${p}: path not allowed`;
  return undefined;
}

const sha256 = (b: Uint8Array | Buffer): string => createHash("sha256").update(b).digest("hex");
function walk(dir: string, base = dir, out: string[] = []): string[] {
  for (const f of readdirSync(dir)) {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) { if (relative(base, p) !== "tools") walk(p, base, out); } else out.push(relative(base, p).replace(/\\/g, "/"));
  }
  return out;
}
/** SHA256SUMS lists exactly every file except tools/ and itself, every digest matches, and each .scene.sha256 / .layout.sha256 is its file's digest + LF. */
export function verifyCorpusSums(dir = CORPUS): string[] {
  const problems: string[] = [];
  const listed = new Set<string>();
  for (const line of readFileSync(join(dir, "SHA256SUMS"), "utf8").split("\n")) {
    if (line === "") continue;
    const m = /^([0-9a-f]{64}) [ *](.+)$/.exec(line);
    if (!m) { problems.push(`bad SHA256SUMS line ${line}`); continue; }
    listed.add(m[2]!);
    let got: string;
    try { got = sha256(readFileSync(join(dir, m[2]!))); } catch { problems.push(`missing ${m[2]}`); continue; }
    if (got !== m[1]) problems.push(`digest mismatch ${m[2]}`);
  }
  const files = walk(dir).filter((f) => f !== "SHA256SUMS");
  for (const f of files) if (!listed.has(f)) problems.push(`not in SHA256SUMS: ${f}`);
  for (const f of files.filter((x) => /\.(scene|layout)\.sha256$/.test(x))) {
    const target = f.replace(/\.sha256$/, ".json");
    if (readFileSync(join(dir, f), "utf8") !== sha256(readFileSync(join(dir, target))) + "\n") problems.push(`sidecar ${f} is not the digest of ${target} + LF`);
  }
  return problems;
}

/**
 * A file of another DRAFT or frozen corpus (`rel` relative to fixtures/, "<corpus>/<path>"), checked against its .sha256 sidecar (its digest + LF)
 * when one exists, else against its line in its own corpus's SHA256SUMS (design 45 sections 8 T-18 and 9.4: this corpus cannot list foreign files
 * in its own SHA256SUMS). undefined when it matches, else the problem.
 */
export function foreignDigestProblem(rel: string): string | undefined {
  const slash = rel.indexOf("/");
  const corpus = rel.slice(0, slash), inner = rel.slice(slash + 1);
  let bytes: Buffer;
  try { bytes = readFileSync(join(FIXTURES, rel)); } catch { return `${rel}: missing`; }
  const sidecar = join(FIXTURES, rel.replace(/\.json$/, ".sha256"));
  if (rel.endsWith(".json") && existsSync(sidecar)) return readFileSync(sidecar, "utf8") === sha256(bytes) + "\n" ? undefined : `${rel}: not the digest in its sidecar`;
  let sums: string;
  try { sums = readFileSync(join(FIXTURES, corpus, "SHA256SUMS"), "utf8"); } catch { return `${rel}: no sidecar and no ${corpus}/SHA256SUMS`; }
  const line = sums.split("\n").map((l) => /^([0-9a-f]{64}) [ *](.+)$/.exec(l)).find((m) => m?.[2] === inner);
  if (!line) return `${rel}: no sidecar and no line in ${corpus}/SHA256SUMS`;
  return line[1] === sha256(bytes) ? undefined : `${rel}: not the digest of its ${corpus}/SHA256SUMS line`;
}

/** A row's scene or layout path outside this corpus as a path relative to fixtures/ ("../x/y" -> "x/y"), else undefined. */
export const foreignPath = (p: string): string | undefined => (p.startsWith("../") ? p.slice(3) : undefined);

/** The `input` cell: compact JSON with sorted keys, `limits` and/or `size`, or `-`. */
export function inputOf(r: Row): { limits?: Record<string, number>; size?: { width: number; height: number } } {
  if (r.input === NONE) return {};
  const v = JSON.parse(r.input) as Record<string, unknown>;
  for (const k of Object.keys(v)) if (k !== "limits" && k !== "size") throw new Error(`${r.id}: unknown input key ${k}`);
  return v as never;
}

const reserialize = (v: unknown): Uint8Array => canonicalBytesSigned(v as CJValue);
const withHashes = (bytes: Uint8Array, scene: string, layout: string): Uint8Array => {
  const v = JSON.parse(dec(bytes)) as Record<string, unknown>;
  v["scene_sha256"] = scene; v["layout_sha256"] = layout;
  return reserialize(v);
};

/**
 * Strip law (section 6.2): with p = verifyEnrichedScene(s).coreSceneBytes and l' = canonicalBytesSigned(parsed l with scene_sha256 = SHA-256(p)),
 * modelBytes(em.model) with its two hashes replaced by SHA-256(p) and SHA-256(l') equals modelBytes(buildRenderModel(p, l')). Problems, or [].
 */
export async function stripLawProblems(em: EnrichedRenderModel, sceneBytes: Uint8Array, layoutBytes: Uint8Array): Promise<string[]> {
  const p = (await verifyEnrichedScene(sceneBytes)).coreSceneBytes;
  const pSha = await sha256Hex(p);
  const lv = JSON.parse(dec(layoutBytes)) as Record<string, unknown>;
  lv["scene_sha256"] = pSha;
  const lPrime = reserialize(lv);
  const want = modelBytes(await buildRenderModel(p, lPrime));
  const got = withHashes(modelBytes(em.model), pSha, await sha256Hex(lPrime));
  return Buffer.from(got).equals(Buffer.from(want)) ? [] : ["strip law"];
}

const NODE_HINT_KEYS = ["a11y_role", "a11y_text", "badge", "display_label", "emphasis", "interaction", "lod_min", "ring", "role", "visibility"];
const EDGE_HINT_KEYS = ["a11y_text", "display_label", "emphasis", "interaction", "lod_min", "role", "visibility"];
/** Projection law (section 6.3): delete the hint keys from enrichedModelBytes(em), rename the derivation: modelBytes(em.model) byte for byte. */
export function projectionLawProblems(em: EnrichedRenderModel): string[] {
  const v = JSON.parse(dec(enrichedModelBytes(em))) as Record<string, unknown> & { nodes: Record<string, unknown>[]; edges: Record<string, unknown>[] };
  for (const n of v.nodes) for (const k of NODE_HINT_KEYS) delete n[k];
  for (const e of v.edges) for (const k of EDGE_HINT_KEYS) delete e[k];
  delete v["extensions"]; delete v["groups"];
  v["igr_model"] = "igr-model/1";
  return Buffer.from(reserialize(v)).equals(Buffer.from(modelBytes(em.model))) ? [] : ["projection law"];
}

/** The oracles-igr row that produced an Mnn model file: its layout path (relative to fixtures/oracles-igr/). */
export function oraclesIgrLayoutOf(id: string): string {
  const line = readFileSync(join(CORPUS, "../oracles-igr/EXPECT.tsv"), "utf8").split("\n").find((l) => l.startsWith(`${id}\t`));
  if (!line) throw new Error(`oracles-igr has no row ${id}`);
  return line.split("\t")[4]!;
}

/** Section 8.5 strip pin: the core file with scene_sha256 = SHA-256(projection) and layout_sha256 = SHA-256(the frozen layout) = oracles-igr Mnn. */
export async function stripPinProblems(r: Row): Promise<string[]> {
  const m = STRIP_PINS[r.id];
  if (!m) return [];
  const p = (await verifyEnrichedScene(cread(r.scene))).coreSceneBytes;
  const frozenLayout = readFileSync(join(CORPUS, "../oracles-igr", oraclesIgrLayoutOf(m)));
  const got = withHashes(cread(r.core), await sha256Hex(p), sha256(frozenLayout));
  const want = cread(`../oracles-igr/models/${m}.model.json`);
  return Buffer.from(got).equals(Buffer.from(want)) ? [] : [`strip pin ${m}`];
}

/** buildEnrichedRenderModel for a row's scene, layout and limits. */
export const buildRow = (r: Row): Promise<EnrichedRenderModel> => {
  const i = inputOf(r);
  return buildEnrichedRenderModel(cread(r.scene), cread(r.layout), i.limits === undefined ? undefined : { limits: i.limits });
};
