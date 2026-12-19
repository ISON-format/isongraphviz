// packages/igdm-core/src/igar/trust.ts — R4 policy qualification, IGAR-POLICY/1 policy files and R5 delivery pins (design 39 section 5.8,
// port of Ext `igar/trust.py`). Policy-fit says nothing about provenance; pinned says nothing about truth; only authorizeHints authorizes.
import { IgdmError } from "../errors.js";
import { type IgdmLimits, resolveLimits } from "../limits.js";
import type { IsonCell } from "../ison/document.js";
import { type BlockShape, readCanonical, StrictError, type StrictRow } from "../ison/strict.js";
import { isPySpace } from "../ison/unicode.js";
import { assertReceipt, passed, type Receipt } from "./receipt.js";

const HEX64 = /^[0-9a-f]{64}$/, HEX40 = /^[0-9a-f]{40}$/;

/** An owned copy of a collection; a bare string would give substring membership, so it is refused rather than iterated (Ext `_frozen`). */
function collection(name: string, v: unknown): unknown[] {
  if (typeof v === "string" || v instanceof Uint8Array || v === null || typeof v !== "object" || typeof (v as Iterable<unknown>)[Symbol.iterator] !== "function") {
    throw new TypeError(`${name} must be a collection, got ${v === null ? "null" : typeof v}`);
  }
  return [...(v as Iterable<unknown>)];
}

const policyError = (field: string, detail: string): IgdmError => new IgdmError("MALFORMED_POLICY", "R4", { field, detail });

/** Pair membership compares both strings exactly: a Map of Sets, never a Set of arrays (reference equality) or joined strings (collisions). */
class PairSet {
  private readonly m = new Map<string, Set<string>>();
  add(a: string, b: string): void { let s = this.m.get(a); if (!s) { s = new Set(); this.m.set(a, s); } s.add(b); }
  has(a: string | null | undefined, b: string | null | undefined): boolean { return typeof a === "string" && typeof b === "string" && (this.m.get(a)?.has(b) ?? false); }
  get size(): number { let n = 0; for (const s of this.m.values()) n += s.size; return n; }
}

export interface TrustPolicyInit {
  verifiers: Iterable<readonly [string, string]>;
  coreCommits: Iterable<string>;
  profiles: Iterable<string>;
  runtime?: Iterable<readonly [string, string]>;
  requireAdmission?: boolean;
  requireFullResolution?: boolean;
}

const POLICIES = new WeakSet<object>();

interface PolicyState {
  verifiers: PairSet; coreCommits: ReadonlySet<string>; profiles: ReadonlySet<string>; runtime: PairSet; requireAdmission: boolean; requireFullResolution: boolean;
}
/** Module-private reader of a policy's state (set by the class's static block): R4 never goes through a member a caller could redefine (audit F-05). */
let policyState: (p: TrustPolicy) => PolicyState;

/** Accepted verifiers, baselines, profiles and runtimes. No permissive default: an empty set accepts none (an empty runtime set does not constrain). */
export class TrustPolicy {
  static { policyState = (p) => ({ verifiers: p.#verifiers, coreCommits: p.#coreCommits, profiles: p.#profiles, runtime: p.#runtime, requireAdmission: p.#requireAdmission, requireFullResolution: p.#requireFullResolution }); }
  readonly #verifiers = new PairSet();
  readonly #coreCommits = new Set<string>();
  readonly #profiles = new Set<string>();
  readonly #runtime = new PairSet();
  readonly #requireAdmission: boolean;
  readonly #requireFullResolution: boolean;

  constructor(init: TrustPolicyInit) {
    if (typeof init !== "object" || init === null) throw new TypeError("TrustPolicy needs an init object");
    const lists: [string, string, number][] = [["verifiers", "verifiers", 2], ["runtime", "runtime", 2], ["coreCommits", "core_commits", 1], ["profiles", "profiles", 1]];
    for (const [key, table, arity] of lists) {
      const raw = (init as unknown as Record<string, unknown>)[key];
      // every element is read ONCE into an owned copy, and only the copy is checked and kept (audit F-06)
      const items: unknown[] = (key === "runtime" && raw === undefined ? [] : collection(key, raw)).map((x) => (arity === 2 && Array.isArray(x) && x.length === 2 ? [x[0], x[1]] : x));
      for (const x of items) {
        const cells = arity === 2 ? (Array.isArray(x) && x.length === 2 ? x : null) : [x];
        if (cells === null || !cells.every((c) => typeof c === "string" && c !== "")) throw policyError(`table.${table}`, "non-empty strings" + (arity === 2 ? " in pairs" : ""));
      }
      if (key === "coreCommits" && !items.every((c) => HEX40.test(c as string))) throw policyError("table.core_commits", "core_commit is 40 lowercase hex");
      if (key === "profiles" && !items.every((p) => HEX64.test(p as string))) throw policyError("table.profiles", "profile_sha256 is 64 lowercase hex");
      for (const x of items) {
        if (key === "verifiers") this.#verifiers.add((x as string[])[0]!, (x as string[])[1]!);
        else if (key === "runtime") this.#runtime.add((x as string[])[0]!, (x as string[])[1]!);
        else if (key === "coreCommits") this.#coreCommits.add(x as string);
        else this.#profiles.add(x as string);
      }
    }
    const ra = init.requireAdmission ?? true, rf = init.requireFullResolution ?? true;
    if (typeof ra !== "boolean") throw new TypeError("requireAdmission must be a boolean");
    if (typeof rf !== "boolean") throw new TypeError("requireFullResolution must be a boolean");
    this.#requireAdmission = ra;
    this.#requireFullResolution = rf;
    Object.freeze(this);
    POLICIES.add(this);
  }

  get requireAdmission(): boolean { return this.#requireAdmission; }
  get requireFullResolution(): boolean { return this.#requireFullResolution; }

  /** The IGAR section 4.3 policy file, read with the same reader; every failure is MALFORMED_POLICY R4 (Ext `TrustPolicy.from_ison` order). */
  static fromIson(bytes: Uint8Array, opts?: { limits?: Partial<IgdmLimits> }): TrustPolicy {
    if (!(bytes instanceof Uint8Array)) throw new TypeError("bytes must be a Uint8Array");
    const limits = resolveLimits(opts?.limits);
    let blocks: Map<string, StrictRow[]>;
    try { ({ blocks } = readCanonical(bytes, POLICY_SHAPES, { maxBytes: limits.maxPayloadBytes, maxRows: limits.maxRowsPerTable })); }
    catch (e) { if (e instanceof StrictError) throw policyError(e.field, e.detail); throw e; }
    const m = blocks.get("meta.policy")![0]!;
    const s = (c: IsonCell | undefined): string | undefined => (c !== undefined && c.t === "str" ? c.v : undefined);
    if (s(m["policy_spec"]) !== "IGAR-POLICY/1") throw policyError("meta.policy.policy_spec", "must be IGAR-POLICY/1");
    for (const c of ["require_admission", "require_full_resolution"]) if (s(m[c]) !== "true" && s(m[c]) !== "false") throw policyError(`meta.policy.${c}`, 'the string token "true" or "false"');
    const strs = (table: string, ...cols: string[]): string[][] => {
      const out: string[][] = [];
      const seen = new Set<string>();
      for (const r of blocks.get(`table.${table}`)!) {
        const vals = cols.map((c) => s(r[c]));
        if (!vals.every((v) => v !== undefined && v !== "")) throw policyError(`table.${table}`, "non-empty strings");
        const k = JSON.stringify(vals);
        if (seen.has(k)) throw policyError(`table.${table}`, "duplicate row");
        seen.add(k);
        out.push(vals as string[]);
      }
      return out;
    };
    const commits = strs("core_commits", "core_commit").map((x) => x[0]!);
    const profiles = strs("profiles", "profile_sha256").map((x) => x[0]!);
    if (!commits.every((c) => HEX40.test(c))) throw policyError("table.core_commits", "core_commit is 40 lowercase hex");
    if (!profiles.every((p) => HEX64.test(p))) throw policyError("table.profiles", "profile_sha256 is 64 lowercase hex");
    const verifiers = strs("verifiers", "verifier", "verifier_version") as [string, string][];
    const runtime = strs("runtime", "runtime_ison_graph", "runtime_ison_py") as [string, string][];
    return new TrustPolicy({ verifiers, coreCommits: commits, profiles, runtime, requireAdmission: s(m["require_admission"]) === "true", requireFullResolution: s(m["require_full_resolution"]) === "true" });
  }
}

export const POLICY_SHAPES: readonly BlockShape[] = [
  { kind: "meta", name: "policy", fields: ["policy_spec", "require_admission", "require_full_resolution"], singleRow: true },
  { kind: "table", name: "verifiers", fields: ["verifier", "verifier_version"], singleRow: false },
  { kind: "table", name: "core_commits", fields: ["core_commit"], singleRow: false },
  { kind: "table", name: "profiles", fields: ["profile_sha256"], singleRow: false },
  { kind: "table", name: "runtime", fields: ["runtime_ison_graph", "runtime_ison_py"], singleRow: false },
];

export function assertPolicy(p: unknown): asserts p is TrustPolicy {
  if (typeof p !== "object" || p === null || !POLICIES.has(p)) throw new TypeError("policy must be a TrustPolicy");
}

/**
 * R4: is the verifier this receipt CLAIMS acceptable to the policy? Not a trust decision: a forged receipt can be policy-fit.
 * Order: verification, verifier, profile, core_commit, runtime, admission, resolution.
 */
export function qualifyPolicy(r: Receipt, p: TrustPolicy): void {
  assertReceipt(r, "r");
  assertPolicy(p);
  const v = r.verifier;
  const st = policyState(p);
  const inSet = (set: ReadonlySet<string>, x: string | null | undefined): boolean => typeof x === "string" && set.has(x);
  const no = (field: string, detail: string): IgdmError => new IgdmError("RECEIPT_POLICY_UNSATISFIED", "R4", { field, detail });
  if (!passed(r)) throw no("verification", "a rejection receipt is evidence of rejection, never of approval");
  if (!st.verifiers.has(v["verifier"], v["verifier_version"])) throw no("verifier", "not an accepted verifier");
  if (!inSet(st.profiles, v["profile_sha256"])) throw no("profile", "verifier profile not accepted");
  if (!inSet(st.coreCommits, v["core_commit"])) throw no("core_commit", "baseline not accepted");
  if (st.runtime.size > 0 && !st.runtime.has(v["runtime_ison_graph"], v["runtime_ison_py"])) throw no("runtime", "runtime versions not accepted");
  if (st.requireAdmission && r.result["admission"] !== "admitted") throw no("admission", "not admitted");
  if (st.requireFullResolution && !(v["semantic_verification"] === "full" && v["object_resolution"] === "full")) throw no("resolution", "verification was not full");
}

const PINS = new WeakSet<object>();
const pinsError = (field: string, detail: string): IgdmError => new IgdmError("MALFORMED_PINS", "R5", { field, detail });
/** Ext `_SEPARATORS`: the str.splitlines separators plus CR, refused inside a pin line. */
const SEPARATORS = /[\r\x0b\x0c\x1c\x1d\x1e\x85\u2028\u2029]/;
const PIN_LINE = /^([0-9a-f]{64}) {2}([\s\S]+)$/;

const PINS_MINT = Symbol("DeliveryPins");
/** Module-private R5 membership (set by the class's static block), never a member a caller could redefine (audit F-05). */
let pinnedDigests: (p: DeliveryPins) => ReadonlySet<string>;
/** R5: are these receipt bytes (their digest) in the host's pin set? `pins` must be branded (assertPins). */
export const isPinned = (pins: DeliveryPins, digest: string): boolean => pinnedDigests(pins).has(digest);

/** The host's statement of which receipt bytes its controlled channel delivers: sha256 digests. A pin set an attacker can edit pins nothing. */
export class DeliveryPins {
  static { pinnedDigests = (p) => p.#digests; }
  readonly #digests: ReadonlySet<string>;
  /** @internal minted only by DeliveryPins.of and DeliveryPins.fromSha256Sums (module-private at run time too, audit F-10) */
  constructor(token: symbol, digests: Iterable<unknown>) {
    if (token !== PINS_MINT) throw new TypeError("DeliveryPins are created only by DeliveryPins.of or DeliveryPins.fromSha256Sums");
    const items = collection("digests", digests);
    if (!items.every((d) => typeof d === "string" && HEX64.test(d))) throw pinsError("receipts", "every pin is 64 lowercase hex");
    this.#digests = new Set(items as string[]);
    Object.freeze(this);
    PINS.add(this);
  }
  static of(...digests: string[]): DeliveryPins { return new DeliveryPins(PINS_MINT, digests); }

  /**
   * Ext `from_sha256sums`: byte budget, strict UTF-8, lines split on \r?\n with exactly one final terminator dropped; every line
   * `<64 lowercase hex><two spaces><name>` with a first name character outside PYSPACE and no line separator; every name unique,
   * requested or not; every requested name present. Pins only the requested names.
   */
  static fromSha256Sums(text: Uint8Array, names: Iterable<string>, opts?: { limits?: Partial<IgdmLimits> }): DeliveryPins {
    const limits = resolveLimits(opts?.limits);
    const wanted = collection("names", names);
    if (!(text instanceof Uint8Array)) throw new TypeError("text must be a Uint8Array");
    if (text.length > limits.maxPayloadBytes) throw new IgdmError("RECEIPT_LIMIT_EXCEEDED", "R5", { field: "max_payload_bytes", detail: `${text.length} bytes > ${limits.maxPayloadBytes}` });
    let data: string;
    try { data = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(text); }
    catch { throw pinsError("sha256sums", "not valid UTF-8"); }
    const lines = data.split(/\r?\n/);
    if (lines.length > 0 && lines[lines.length - 1] === "") lines.pop();
    const found = new Map<string, string>();
    for (const line of lines) {
      const m = PIN_LINE.exec(line);
      if (m === null || isPySpace(m[2]!.codePointAt(0)!) || SEPARATORS.test(line)) throw pinsError("sha256sums", `not a sha256sum line: ${JSON.stringify(line.slice(0, 80))}`);
      if (found.has(m[2]!)) throw pinsError("sha256sums", `${JSON.stringify(m[2])} is pinned more than once`);
      found.set(m[2]!, m[1]!);
    }
    const missing = wanted.filter((n) => typeof n !== "string" || !found.has(n));
    if (missing.length > 0) throw pinsError("sha256sums", `no pin for ${JSON.stringify(missing)}`);
    return new DeliveryPins(PINS_MINT, wanted.map((n) => found.get(n as string)!));
  }

  /** The pinned digests, sorted. */
  get digests(): readonly string[] { return Object.freeze([...this.#digests].sort()); }
}

export function assertPins(p: unknown): asserts p is DeliveryPins {
  if (typeof p !== "object" || p === null || !PINS.has(p)) throw new TypeError("pins must be DeliveryPins");
}

/**
 * The application-build step of section 11.1 (OD-12): read the receipt pin file `igdm-receipts.sha256` with `fromSha256Sums`, passing
 * as names the relative paths of the `*.igar.ison` files ACTUALLY SHIPPED (enumerated from the artifact set, never from the pin file,
 * which would make the presence check vacuous; review N-04). A shipped receipt with no pin fails the build; pins of receipts not
 * shipped are ignored. Returns the digests and the text of the generated module compiled into the bundle.
 */
export function buildReceiptPins(pinFile: Uint8Array, shippedReceipts: Iterable<string>, opts?: { limits?: Partial<IgdmLimits> }): { digests: readonly string[]; moduleText: string } {
  const shipped = collection("shippedReceipts", shippedReceipts);
  const pins = DeliveryPins.fromSha256Sums(pinFile, shipped as string[], opts);
  const digests = pins.digests;
  const moduleText = "// GENERATED at application build time from igdm-receipts.sha256 (design 39 section 11.1). Do not edit.\n"
    + `export const RECEIPT_PINS: readonly string[] = Object.freeze(${JSON.stringify(digests)});\n`;
  return { digests, moduleText };
}

// Classes and prototypes are frozen: no caller can redefine a member the trust checks or the label could read (audit F-05).
for (const c of [TrustPolicy, DeliveryPins]) { Object.freeze(c.prototype); Object.freeze(c); }
