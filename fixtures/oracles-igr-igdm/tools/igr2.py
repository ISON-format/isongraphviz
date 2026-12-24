#!/usr/bin/env python3
"""Independent Python reference for `igr-model/2` (design 41 rev 4) - CPython 3.12 standard library only.

Written from: design 41 rev 4 (sections 3, 5.3, 8, 10), design 27 rev 5 (sections 2.2, 3, 4, 6, 10, 13.3a,
Appendix A), design 39 rev 7 section 6, design 40 rev 3 sections 6.3-6.5 and 8, IGS/1 and IGL/1.
No TypeScript was read or run.  The `core` (igr-model/1) derivation below is this author's own code from
27 section 2.2 and Appendix A.1; fixtures/oracles-igr/tools/igr.py is used only by make_corpus.py, as a
cross-check.

The scene and layout verifiers here are deliberately "lite": they implement the checks that the corpus rows
exercise (and enough of the schema to self-check the authored scenes); the authoritative verifiers are the
TypeScript ones, run by a third party (design 41 section 8.1, 27 section 13.4).

MUT is a set of mutant ids (design 41 section 9) used only by tools/mutants_check.py, which applies a mutant
to this reference and checks that every listed corpus killer changes its outcome.  Empty in generation.

Appended for design 45 rev 4 (renderer-core step 4b; OD-59 (a)), written from its section 4.1 and design 44
section 8.3 by a separate oracle author: initial_enriched_state_4b (the seed that also hides the direct members
of groups hidden by declaration), with group_hidden_flags and hidden_by_group, and mutant switches N49-N56,
N58-N60.  initial_enriched_state (the step-2 seed) is unchanged; it still produces the retired GI03.  The lite
GROUP_DEPTH check now follows design 39's depth convention (AMBIGUITIES A-12).
"""
import hashlib, json, math, re, sys

sys.dont_write_bytecode = True

MUT = set()

SAFE = 2 ** 53 - 1
S = 1_000_000
ZOOM_MIN_MILLI = 10
ZOOM_MAX_MILLI = 100000
ZOOM_DEFAULT_MILLI = 1000
FIT_PADDING_PX = 32
VIEWPORT_MAX_PX = 16384

# 39 section 6.2 / design 41 section 3.3: the ten ROLE tokens, in this order
ROLE = ["neutral", "active", "inactive", "selected", "warning", "negative", "positive", "info",
        "emphasis-high", "emphasis-low"]
EMPHASIS = ["none", "low", "medium", "high"]
VISIBILITY = ["visible", "collapsed", "hidden"]
INTENTS = ["hull", "hierarchy", "collapse", "aggregate"]
FAMILIES = ["force", "layered", "radial", "grid", "geographic", "manual"]
DIRECTIONS = ["TB", "BT", "LR", "RL"]
STABILITY = ["stable", "free"]
NODE_HINT_KEYS = ["display_label", "role", "emphasis", "badge", "ring", "visibility", "lod_min", "interaction",
                  "a11y_text", "a11y_role"]
EDGE_FORBIDDEN = ["badge", "ring", "a11y_role"]

# RenderLimits: the seven keys (design 41 section 3.7).  Default values are immaterial to every row of this
# corpus (all inputs are far below them); the values are those of the independent IGR/1 reference.
LIMIT_KEYS = ["maxSceneBytes", "maxLayoutBytes", "maxNodes", "maxEdges", "maxTotalLabelUnits", "maxStateBytes",
              "maxIntentTargets"]
DEFAULT_LIMITS = dict(maxSceneBytes=8_388_608, maxLayoutBytes=4_194_304, maxNodes=20_000, maxEdges=40_000,
                      maxTotalLabelUnits=4_194_304, maxStateBytes=8_388_608, maxIntentTargets=60_000)

XKEY = re.compile(r"x-[a-z0-9][a-z0-9._-]*")
HEX64 = re.compile(r"[0-9a-f]{64}")
GROUP_ID = re.compile(r"[A-Za-z0-9][A-Za-z0-9._-]{0,63}")
DECIMAL = re.compile(r"0|[1-9][0-9]*")
INT64 = re.compile(r"0|-?[1-9][0-9]*")
# JavaScript whitespace set (27 section 4.2) plus the forbidden identifier characters
_WS = set("\t\n\v\f\r \u00a0\u1680\u2028\u2029\u202f\u205f\u3000\ufeff") | {chr(c) for c in range(0x2000, 0x200B)}
_BADIDENT = _WS | set(':|"\\')


class Err(Exception):
    """A row verdict: prefix 'IGS:' / 'LAYOUT:' / '' (IgrError), code, reason (27 section 13.3a notation)."""
    def __init__(self, prefix, code, reason=""):
        super().__init__(f"{prefix}{code}/{reason}")
        self.tag = f"{prefix}{code}/{reason}"


def igs(reason, code="INVALID_SCENE"):
    return Err("IGS:", code, reason)


def lay(code, reason=""):
    return Err("LAYOUT:", code, reason)


def igr(code, reason=""):
    return Err("", code, reason)


# ------------------------------------------------------------------------------------------------------------
# IGS-CJ/1 / IGL-CJ/1 writer (IGS/1 section 5, IGL/1 section 5): keys in UTF-16 code-unit order, strings per 5.4
# ------------------------------------------------------------------------------------------------------------
def _str(s):
    out = ['"']
    for ch in s:
        c = ord(ch)
        if 0xD800 <= c <= 0xDFFF:
            raise ValueError("lone surrogate")
        if ch == '"':
            out.append('\\"')
        elif ch == "\\":
            out.append("\\\\")
        elif c == 8:
            out.append("\\b")
        elif c == 9:
            out.append("\\t")
        elif c == 10:
            out.append("\\n")
        elif c == 12:
            out.append("\\f")
        elif c == 13:
            out.append("\\r")
        elif c < 0x20:
            out.append("\\u%04x" % c)
        else:
            out.append(ch)
    out.append('"')
    return "".join(out)


def _ser(v):
    if v is True:
        return "true"
    if v is False:
        return "false"
    if isinstance(v, int):
        if abs(v) > SAFE:
            raise ValueError("integer out of range")
        return str(v)
    if isinstance(v, str):
        return _str(v)
    if isinstance(v, list):
        return "[" + ",".join(_ser(x) for x in v) + "]"
    if isinstance(v, dict):
        keys = sorted(v, key=lambda k: k.encode("utf-16-be", "surrogatepass"))
        return "{" + ",".join(_str(k) + ":" + _ser(v[k]) for k in keys) + "}"
    raise TypeError(f"not serializable: {type(v).__name__}")


def cj(v):
    """Canonical bytes (signed integers allowed: IGL-CJ/1 = 'IGR-CJ/1')."""
    return _ser(v).encode("utf-8")


def sha(b):
    return hashlib.sha256(b).hexdigest()


def u16(s):
    return len(s.encode("utf-16-le", "surrogatepass")) // 2


def floor_div(a, b):
    assert b > 0
    return a // b                      # Python // rounds toward -infinity, which is floorDiv (27 section 3)


def div_round(a, b):
    return floor_div(2 * a + b, 2 * b)  # round half toward +infinity (27 section 3)


# ------------------------------------------------------------------------------------------------------------
# ordering (IGS/1 section 5.5)
# ------------------------------------------------------------------------------------------------------------
def node_key(ref):
    i = ref["id"]
    t = ref["type"].encode("utf-8")
    if i.startswith("i:"):
        return (t, 0, int(i[2:]), b"")
    return (t, 1, 0, i[2:].encode("utf-8", "surrogatepass"))


def edge_key(ref):
    return (node_key(ref["src"]), ref["rel"].encode("utf-8"), node_key(ref["tgt"]), ref["ord"].encode("utf-8"))


def rkey(ref):
    """identity of a node ref: (type, id) only (39 section 6.11 step 5)."""
    return (ref["type"], ref["id"])


# ------------------------------------------------------------------------------------------------------------
# parsing
# ------------------------------------------------------------------------------------------------------------
def _parse(raw, bad):
    try:
        text = raw.decode("utf-8")
    except UnicodeDecodeError:
        raise bad("INVALID_ENCODING")
    if text.startswith("\ufeff"):
        raise bad("INVALID_ENCODING")
    try:
        return json.loads(text)
    except ValueError:
        raise bad("SCHEMA")


def _is_ident(s):
    return isinstance(s, str) and s != "" and not any(ch in _BADIDENT for ch in s)


def _is_tagged_id(s):
    if not isinstance(s, str):
        return False
    if s.startswith("s:"):
        return True
    if s.startswith("i:"):
        b = s[2:]
        return bool(INT64.fullmatch(b)) and -(2 ** 63) <= int(b) <= 2 ** 63 - 1
    return False


def _is_x(k):
    return isinstance(k, str) and bool(XKEY.fullmatch(k))


def _node_ref_ok(r, bad):
    if not isinstance(r, dict):
        raise bad("SCHEMA")
    for k in r:
        if k not in ("id", "type") and not _is_x(k):
            raise bad("UNKNOWN_FIELD")
    if "id" not in r or "type" not in r:
        raise bad("MISSING_FIELD")
    if not _is_ident(r["type"]):
        raise bad("INVALID_IDENTIFIER")
    if not _is_tagged_id(r["id"]):
        raise bad("INVALID_ID")


# ------------------------------------------------------------------------------------------------------------
# x- values (39 section 6.11 step 1a)
# ------------------------------------------------------------------------------------------------------------
def _xvalue(v, level):
    if isinstance(v, (list, dict)):
        if level >= 64:
            raise igs("TOO_DEEP")
        items = v if isinstance(v, list) else list(v.values())
        for x in items:
            _xvalue(x, level + 1)
        return
    if isinstance(v, bool):
        return
    if isinstance(v, str):
        if any(0xD800 <= ord(c) <= 0xDFFF for c in v):
            raise igs("INVALID_STRING")
        return
    if isinstance(v, int):
        if v < 0 or v > SAFE:
            raise igs("INVALID_NUMBER")
        return
    if isinstance(v, float):
        if v == 0 and math.copysign(1, v) < 0:
            raise igs("INVALID_NUMBER")
        if math.isfinite(v) and v == math.floor(v) and 0 <= v <= SAFE:
            return                     # 1.0: passes 1a, fails at the canonical-form step
        raise igs("INVALID_NUMBER")
    raise igs("INVALID_VALUE")         # null


def _xcheck(obj):
    if isinstance(obj, dict):
        for k, v in obj.items():
            if _is_x(k):
                _xvalue(v, 0)


def _step1a(sc):
    _xcheck(sc)
    for k in ("graph", "source"):
        if isinstance(sc.get(k), dict):
            _xcheck(sc[k])
    for n in sc.get("nodes", []) if isinstance(sc.get("nodes"), list) else []:
        if isinstance(n, dict):
            _xcheck(n)
            _xcheck(n.get("ref"))
            _xcheck(n.get("interaction"))
    for e in sc.get("edges", []) if isinstance(sc.get("edges"), list) else []:
        if isinstance(e, dict):
            _xcheck(e)
            r = e.get("ref")
            _xcheck(r)
            if isinstance(r, dict):
                _xcheck(r.get("src"))
                _xcheck(r.get("tgt"))
            _xcheck(e.get("interaction"))
    for g in sc.get("groups", []) if isinstance(sc.get("groups"), list) else []:
        if isinstance(g, dict):
            _xcheck(g)
            for m in g.get("members", []) if isinstance(g.get("members"), list) else []:
                _xcheck(m)
    li = sc.get("layout_intent")
    if isinstance(li, dict):
        _xcheck(li)
        for ent in li.get("nodes", []) if isinstance(li.get("nodes"), list) else []:
            if isinstance(ent, dict):
                _xcheck(ent)
                _xcheck(ent.get("ref"))


# ------------------------------------------------------------------------------------------------------------
# core scene verification, lite (IGS/1 section 5.8)
# ------------------------------------------------------------------------------------------------------------
TOP_CORE = ["address_scheme", "edges", "graph", "igs", "nodes", "source"]
RESERVED_TOP = ["groups", "enrichments", "layout_intent"]


def canonical_core(sc):
    c = dict(sc)
    c["nodes"] = sorted(sc["nodes"], key=lambda n: node_key(n["ref"]))
    c["edges"] = sorted(sc["edges"], key=lambda e: edge_key(e["ref"]))
    return cj(c)


def verify_core(raw):
    """Returns the scene object; raises Err with the IGS/1 verdict."""
    sc = _parse(raw, igs)
    if not isinstance(sc, dict):
        raise igs("SCHEMA")
    ext = sc.get("extensions", None)
    if "extensions" in sc:
        if not isinstance(ext, list):
            raise igs("SCHEMA")
        if ext:
            # IGS/1 3.4 rule 2: a core consumer rejects an extension it does not support (AMBIGUITIES A-05:
            # decided before the schema walk, so a scene that also carries reserved names reports this)
            raise Err("IGS:", "UNSUPPORTED_EXTENSION")
    for k in sc:
        if k in RESERVED_TOP:
            raise igs("RESERVED_FIELD")
        if k not in TOP_CORE + ["extensions"] and not _is_x(k):
            raise igs("UNKNOWN_FIELD")
    for k in TOP_CORE:
        if k not in sc:
            raise igs("MISSING_FIELD")
    if not isinstance(sc["nodes"], list) or not isinstance(sc["edges"], list):
        raise igs("SCHEMA")
    for n in sc["nodes"]:
        for k in n:
            if k in NODE_HINT_KEYS:
                raise igs("RESERVED_FIELD")
            if k not in ("ref", "category", "label") and not _is_x(k):
                raise igs("UNKNOWN_FIELD")
        _node_ref_ok(n["ref"], igs)
    for e in sc["edges"]:
        for k in e:
            if k in NODE_HINT_KEYS:
                raise igs("RESERVED_FIELD")
            if k not in ("ref", "label") and not _is_x(k):
                raise igs("UNKNOWN_FIELD")
        r = e["ref"]
        _node_ref_ok(r["src"], igs)
        _node_ref_ok(r["tgt"], igs)
        if not _is_ident(r["rel"]):
            raise igs("INVALID_IDENTIFIER")
        if not isinstance(r["ord"], str) or not DECIMAL.fullmatch(r["ord"]):
            raise igs("INVALID_ORDINAL")
    try:
        canon = canonical_core(sc)
    except (TypeError, ValueError, KeyError):
        raise igs("SCHEMA")
    if canon != raw:
        raise igs("NON_CANONICAL")
    seen = set()
    for n in sc["nodes"]:
        k = rkey(n["ref"])
        if k in seen:
            raise igs("DUPLICATE_NODE_REF")
        seen.add(k)
    eseen = set()
    for e in sc["edges"]:
        r = e["ref"]
        k = (rkey(r["src"]), r["rel"], rkey(r["tgt"]), r["ord"])
        if k in eseen:
            raise igs("DUPLICATE_EDGE_REF")
        eseen.add(k)
    for e in sc["edges"]:
        r = e["ref"]
        if rkey(r["src"]) not in seen or rkey(r["tgt"]) not in seen:
            raise igs("DANGLING_EDGE_ENDPOINT")
        if not sc["graph"]["directed"] and node_key(r["src"]) > node_key(r["tgt"]):
            raise igs("NON_CANONICAL_ENDPOINTS")
    for n in sc["nodes"]:
        if n["category"] != n["ref"]["type"]:
            raise igs("CATEGORY_MISMATCH")
        if n["label"] != n["ref"]["id"][2:]:
            raise igs("LABEL_MISMATCH")
    for e in sc["edges"]:
        if e["label"] != e["ref"]["rel"]:
            raise igs("LABEL_MISMATCH")
        if e["ref"]["ord"] != "0":
            raise igs("UNEXPECTED_ORDINAL")
    return sc


# ------------------------------------------------------------------------------------------------------------
# enriched scene verification, lite (39 section 6.11)
# ------------------------------------------------------------------------------------------------------------
def _role_or_x(v):
    return isinstance(v, str) and (v in ROLE or bool(XKEY.fullmatch(v)))


def _nonempty_str(v):
    return isinstance(v, str) and v != ""


def _badge_ok(v):
    if not isinstance(v, str):
        return False
    n = len(v)                      # Python str = scalar values
    return 1 <= n <= 16 and not any(ord(c) < 0x20 or 0x7F <= ord(c) <= 0x9F for c in v)


def _lod_ok(v):
    return isinstance(v, int) and not isinstance(v, bool) and 0 <= v <= 1024


def _hint_domain(obj, keys, interaction_keys):
    H = lambda: igs("INVALID_HINT_VALUE")
    for k in keys:
        if k not in obj:
            continue
        v = obj[k]
        if k in ("display_label", "a11y_text") and not _nonempty_str(v):
            raise H()
        if k in ("role", "ring", "a11y_role") and not _role_or_x(v):
            raise H()
        if k == "emphasis" and v not in EMPHASIS:
            raise H()
        if k == "visibility" and v not in VISIBILITY:
            raise H()
        if k == "lod_min" and not _lod_ok(v):
            raise H()
        if k == "badge" and not _badge_ok(v):
            raise H()
        if k == "interaction":
            if not isinstance(v, dict):
                raise H()
            for ik, iv in v.items():
                if _is_x(ik):
                    continue
                if ik not in interaction_keys:
                    raise igs("UNKNOWN_FIELD")
                if not isinstance(iv, bool):
                    raise H()
        if k == "collapsed" and not isinstance(v, bool):
            raise H()


def canonical_enriched(sc):
    c = dict(sc)
    c["nodes"] = sorted(sc["nodes"], key=lambda n: node_key(n["ref"]))
    c["edges"] = sorted(sc["edges"], key=lambda e: edge_key(e["ref"]))
    for coll in ("nodes", "edges"):
        out = []
        for o in c[coll]:
            o = dict(o)
            if "interaction" in o and isinstance(o["interaction"], dict) and not o["interaction"]:
                del o["interaction"]
            out.append(o)
        c[coll] = out
    if "groups" in c:
        gs = []
        for g in sorted(c["groups"], key=lambda g: g["id"].encode("utf-8")):
            g = dict(g)
            g["members"] = sorted(g["members"], key=node_key)
            gs.append(g)
        if gs:
            c["groups"] = gs
        else:
            del c["groups"]
    if "layout_intent" in c:
        li = dict(c["layout_intent"])
        if "nodes" in li:
            ents = [e for e in li["nodes"] if "rank" in e or "anchor" in e]
            ents = sorted(ents, key=lambda e: node_key(e["ref"]))
            if ents:
                li["nodes"] = ents
            else:
                del li["nodes"]
        if li:
            c["layout_intent"] = li
        else:
            del c["layout_intent"]
    return cj(c)


def projection(sc):
    """39 section 6.11 step 4: delete extensions, enrichments, groups, layout_intent and the ten reserved
    node/edge keys; canonicalize."""
    p = {k: v for k, v in sc.items() if k not in ("extensions", "enrichments", "groups", "layout_intent")}
    p["nodes"] = [{k: v for k, v in n.items() if k not in NODE_HINT_KEYS} for n in sc["nodes"]]
    p["edges"] = [{k: v for k, v in e.items() if k not in NODE_HINT_KEYS} for e in sc["edges"]]
    return canonical_core(p)


def verify_enriched(raw):
    """verifyEnrichedScene, lite.  Returns (scene, sceneSha256, coreSceneBytes)."""
    sc = _parse(raw, igs)
    if not isinstance(sc, dict):
        raise igs("SCHEMA")
    ext = sc.get("extensions", None)
    if "extensions" not in sc or not isinstance(ext, list) or ext == []:
        return verify_core(raw), sha(raw), raw
    if ext != ["igs-igdm/1"]:
        raise Err("IGS:", "UNSUPPORTED_EXTENSION")
    # step 1a
    _step1a(sc)
    # step 2: schema
    for k in sc:
        if k not in TOP_CORE + ["extensions", "enrichments", "groups", "layout_intent"] and not _is_x(k):
            raise igs("UNKNOWN_FIELD")
    for k in TOP_CORE:
        if k not in sc:
            raise igs("MISSING_FIELD")
    enr = sc.get("enrichments")
    if not isinstance(enr, list) or len(enr) != 1 or not isinstance(enr[0], dict) or \
            set(enr[0]) != {"kind", "payload_sha256", "igdm_payload_sha256"} or enr[0]["kind"] != "IGDC/1" or \
            not all(isinstance(enr[0][k], str) and HEX64.fullmatch(enr[0][k]) for k in ("payload_sha256", "igdm_payload_sha256")):
        raise igs("INVALID_ENRICHMENT")
    for n in sc["nodes"]:
        for k in n:
            if k not in ["ref", "category", "label"] + NODE_HINT_KEYS and not _is_x(k):
                raise igs("UNKNOWN_FIELD")
        _hint_domain(n, NODE_HINT_KEYS, ["selectable", "focusable", "expandable", "drilldown"])
    for e in sc["edges"]:
        for k in e:
            if k in EDGE_FORBIDDEN:
                raise igs("RESERVED_FIELD")
            if k not in ["ref", "label"] + NODE_HINT_KEYS and not _is_x(k):
                raise igs("UNKNOWN_FIELD")
        _hint_domain(e, NODE_HINT_KEYS, ["selectable", "focusable"])
    gkeys = ["id", "intent", "members", "parent", "display_label", "role", "collapsed", "visibility", "lod_min",
             "a11y_text"]
    if "groups" in sc:
        if not isinstance(sc["groups"], list):
            raise igs("INVALID_HINT_VALUE")
        for g in sc["groups"]:
            if not isinstance(g, dict):
                raise igs("INVALID_HINT_VALUE")
            for k in g:
                if k not in gkeys and not _is_x(k):
                    raise igs("UNKNOWN_FIELD")
            for k in ("id", "intent", "members"):
                if k not in g:
                    raise igs("MISSING_FIELD")
            if not isinstance(g["id"], str) or not GROUP_ID.fullmatch(g["id"]):
                raise igs("INVALID_HINT_VALUE")
            if g["intent"] not in INTENTS:
                raise igs("INVALID_HINT_VALUE")
            if "parent" in g and (not isinstance(g["parent"], str) or not GROUP_ID.fullmatch(g["parent"])):
                raise igs("INVALID_HINT_VALUE")
            if not isinstance(g["members"], list):
                raise igs("INVALID_HINT_VALUE")
            for m in g["members"]:
                _node_ref_ok(m, igs)
            _hint_domain(g, ["display_label", "role", "collapsed", "visibility", "lod_min", "a11y_text"], [])
    if "layout_intent" in sc:
        li = sc["layout_intent"]
        if not isinstance(li, dict):
            raise igs("INVALID_HINT_VALUE")
        for k in li:
            if k not in ("family", "direction", "stability", "nodes") and not _is_x(k):
                raise igs("UNKNOWN_FIELD")
        if "family" in li and not (li["family"] in FAMILIES or (isinstance(li["family"], str) and XKEY.fullmatch(li["family"]))):
            raise igs("INVALID_HINT_VALUE")
        if "direction" in li and (li["direction"] not in DIRECTIONS or "family" not in li):
            raise igs("INVALID_HINT_VALUE")
        if "stability" in li and li["stability"] not in STABILITY:
            raise igs("INVALID_HINT_VALUE")
        if "nodes" in li:
            if not isinstance(li["nodes"], list):
                raise igs("INVALID_HINT_VALUE")
            for ent in li["nodes"]:
                if not isinstance(ent, dict):
                    raise igs("INVALID_HINT_VALUE")
                for k in ent:
                    if k not in ("ref", "rank", "anchor") and not _is_x(k):
                        raise igs("UNKNOWN_FIELD")
                if "ref" not in ent:
                    raise igs("MISSING_FIELD")
                _node_ref_ok(ent["ref"], igs)
                if "rank" in ent:
                    r = ent["rank"]
                    if not isinstance(r, str) or not DECIMAL.fullmatch(r) or int(r) > 2 ** 63 - 1:
                        raise igs("INVALID_HINT_VALUE")
                if "anchor" in ent and not isinstance(ent["anchor"], bool):
                    raise igs("INVALID_HINT_VALUE")
    # step 3: canonical form
    try:
        canon = canonical_enriched(sc)
    except (TypeError, ValueError, KeyError):
        raise igs("SCHEMA")
    if canon != raw:
        raise igs("NON_CANONICAL")
    # step 4: V1a projection
    core = projection(sc)
    verify_core(core)
    # step 5: extension integrity
    nodes = {rkey(n["ref"]) for n in sc["nodes"]}
    groups = sc.get("groups", [])
    ids = {}
    for g in groups:
        if g["id"] in ids:
            raise igs("DUPLICATE_GROUP")
        ids[g["id"]] = g
    for g in groups:
        if "parent" in g and g["parent"] not in ids:
            raise igs("UNKNOWN_PARENT_GROUP")
    for g in groups:
        seen, cur, depth = set(), g, 1
        while "parent" in cur:
            if cur["id"] in seen:
                raise igs("GROUP_CYCLE")
            seen.add(cur["id"])
            cur = ids[cur["parent"]]
            depth += 1
            if cur["id"] == g["id"]:
                raise igs("GROUP_CYCLE")
        # depth counted from 1 here; design 39 section 5.7 / 6.11 counts the root at depth 0 and refuses depth > 64,
        # so a chain of 65 groups passes and 66 fail (AMBIGUITIES A-12: was "depth > 64", one level too strict;
        # no row before the design 45 append has a chain longer than 3)
        if depth > 65:
            raise igs("GROUP_DEPTH")
    for g in groups:
        for m in g["members"]:
            if rkey(m) not in nodes:
                raise igs("DANGLING_MEMBER")
    for ent in sc.get("layout_intent", {}).get("nodes", []):
        if rkey(ent["ref"]) not in nodes:
            raise igs("DANGLING_LAYOUT_NODE")
    for g in groups:
        ms = [rkey(m) for m in g["members"]]
        if len(set(ms)) != len(ms):
            raise igs("DUPLICATE_MEMBER")
    ents = [rkey(e["ref"]) for e in sc.get("layout_intent", {}).get("nodes", [])]
    if len(set(ents)) != len(ents):
        raise igs("DUPLICATE_LAYOUT_NODE")
    owner = {}
    for g in groups:
        if g["intent"] in ("collapse", "aggregate"):
            for m in g["members"]:
                if rkey(m) in owner:
                    raise igs("COLLAPSE_EXCLUSIVITY")
                owner[rkey(m)] = g["id"]

    def ancestors(gid):
        out, cur = [], ids[gid]
        while "parent" in cur:
            cur = ids[cur["parent"]]
            out.append(cur["id"])
        return out
    hier = {}
    for g in groups:
        if g["intent"] == "hierarchy":
            for m in g["members"]:
                hier.setdefault(rkey(m), []).append(g["id"])
    for k, gl in hier.items():
        for a in gl:
            for b in gl:
                if a != b and a not in ancestors(b) and b not in ancestors(a):
                    raise igs("HIERARCHY_CHAIN")
    has = {g["id"]: bool(g["members"]) for g in groups}
    for g in groups:
        if g["members"]:
            for a in ancestors(g["id"]):
                has[a] = True
    if not all(has.values()):
        raise igs("UNREACHABLE_GROUP")
    return sc, sha(raw), core


# ------------------------------------------------------------------------------------------------------------
# layout verification, lite (IGL/1 section 6.1)
# ------------------------------------------------------------------------------------------------------------
def canonical_layout(lo):
    c = dict(lo)
    c["nodes"] = sorted(lo["nodes"], key=lambda n: node_key(n["ref"]))
    return cj(c)


def verify_layout(raw):
    bad = lambda r: lay("INVALID_LAYOUT", r)
    lo = _parse(raw, bad)
    if not isinstance(lo, dict):
        raise bad("SCHEMA")
    for k in lo:
        if k in ("edges", "groups", "stability", "extensions", "bounds", "viewport", "layout_sha256"):
            raise bad("RESERVED_FIELD")
        if k not in ("address_scheme", "igl", "nodes", "policy", "scale", "scene_sha256") and not _is_x(k):
            raise bad("UNKNOWN_FIELD")
    for k in ("address_scheme", "igl", "nodes", "policy", "scale", "scene_sha256"):
        if k not in lo:
            raise bad("MISSING_FIELD")
    if lo["igl"] != "IGL/1":
        raise bad("UNSUPPORTED_VERSION")
    if lo["address_scheme"] != "igs-addr/1":
        raise bad("UNSUPPORTED_ADDRESS_SCHEME")
    if lo["scale"] != 1000 or isinstance(lo["scale"], bool):
        raise bad("INVALID_SCALE")
    if not isinstance(lo["scene_sha256"], str) or not HEX64.fullmatch(lo["scene_sha256"]):
        raise bad("INVALID_HASH")
    if not isinstance(lo["nodes"], list):
        raise bad("SCHEMA")
    for n in lo["nodes"]:
        if not isinstance(n, dict):
            raise bad("SCHEMA")
        for k in n:
            if k not in ("ref", "x", "y") and not _is_x(k):
                raise bad("UNKNOWN_FIELD")
        _node_ref_ok(n["ref"], bad)
        for c in ("x", "y"):
            v = n[c]
            if isinstance(v, bool) or not isinstance(v, (int, float)):
                raise bad("SCHEMA")
            if isinstance(v, float):
                if not math.isfinite(v):
                    raise lay("INVALID_COORDINATE", "NOT_FINITE")
                if v != math.floor(v):
                    raise lay("INVALID_COORDINATE", "NOT_INTEGER")
                if v == 0 and math.copysign(1, v) < 0:
                    raise lay("INVALID_COORDINATE", "NEGATIVE_ZERO")
            if abs(v) > SAFE:
                raise lay("INVALID_COORDINATE", "OUT_OF_RANGE")
    try:
        canon = canonical_layout(lo)
    except (TypeError, ValueError):
        raise bad("NON_CANONICAL")
    if canon != raw:
        raise bad("NON_CANONICAL")
    refs = [rkey(n["ref"]) for n in lo["nodes"]]
    if len(set(refs)) != len(refs):
        raise bad("DUPLICATE_NODE_REF")
    pol = lo["policy"]
    fam = {"FORCE": "igl-force/1", "FIXED": "igl-fixed/1"}
    if not isinstance(pol, dict) or pol.get("family") not in fam:
        raise lay("UNSUPPORTED_FAMILY")
    if pol.get("algorithm") != fam[pol["family"]]:
        raise lay("INVALID_POLICY", "ALGORITHM_FAMILY_MISMATCH")
    return lo


# ------------------------------------------------------------------------------------------------------------
# binding (IGL/1 section 6.2; design 40 section 5: bindEnrichedLayout)
# ------------------------------------------------------------------------------------------------------------
def bind(scene_raw, layout_raw, enriched):
    if enriched:
        sc, ssha, core = verify_enriched(scene_raw)
    else:
        sc, ssha, core = verify_core(scene_raw), sha(scene_raw), scene_raw
    lo = verify_layout(layout_raw)
    if lo["scene_sha256"] != ssha:
        raise lay("SCENE_MISMATCH")
    sref = {rkey(n["ref"]) for n in sc["nodes"]}
    lref = {rkey(n["ref"]) for n in lo["nodes"]}
    if sref - lref:
        raise lay("INCOMPLETE_LAYOUT", "MISSING_NODE")
    if lref - sref:
        raise lay("INCOMPLETE_LAYOUT", "UNKNOWN_NODE")
    return dict(scene=sc, sceneSha256=ssha, layout=lo, layoutSha256=sha(layout_raw), core=core)


# ------------------------------------------------------------------------------------------------------------
# core derivation (27 section 2.2, Appendix A.1) - this author's own code
# ------------------------------------------------------------------------------------------------------------
def derive_core(sc, lo, scene_sha, layout_sha, declared_hidden_edges=()):
    pos = {rkey(n["ref"]): (n["x"], n["y"]) for n in lo["nodes"]}
    idx = {}
    nodes = []
    for i, n in enumerate(sc["nodes"]):
        k = rkey(n["ref"])
        idx[k] = i
        x, y = pos[k]
        label = n["label"]
        if "N12" in MUT and "display_label" in n:
            label = n["display_label"]
        nodes.append(dict(category=n["category"], degree=0, label=label, ref=_ref(n["ref"]), x=x, y=y))
    edges = []
    for j, e in enumerate(sc["edges"]):
        r = e["ref"]
        s, t = idx[rkey(r["src"])], idx[rkey(r["tgt"])]
        edges.append(dict(label=e["label"], ref=_eref(r), src=s, tgt=t))
        if "N30" in MUT and j in declared_hidden_edges:
            continue
        nodes[s]["degree"] += 1
        if t != s:
            nodes[t]["degree"] += 1
    m = {"artifact_sha256": sc["source"]["artifact_sha256"],
         "categories": sorted({n["category"] for n in nodes}, key=lambda c: c.encode("utf-8")),
         "directed": sc["graph"]["directed"], "edges": edges, "igr_model": "igr-model/1",
         "layout_sha256": layout_sha, "nodes": nodes, "scale": 1000, "scene_sha256": scene_sha}
    if nodes:
        m["bounds"] = {"max_x": max(n["x"] for n in nodes), "max_y": max(n["y"] for n in nodes),
                       "min_x": min(n["x"] for n in nodes), "min_y": min(n["y"] for n in nodes)}
    return m


def _ref(r):
    return {"id": r["id"], "type": r["type"]}         # x- keys of a ref are not carried (27 2.2, M28)


def _eref(r):
    return {"ord": r["ord"], "rel": r["rel"], "src": _ref(r["src"]), "tgt": _ref(r["tgt"])}


# ------------------------------------------------------------------------------------------------------------
# hints (design 41 section 3.3)
# ------------------------------------------------------------------------------------------------------------
def role_q(v):
    roles = ROLE if "N07" not in MUT else ROLE[:-1]
    if v in roles:
        return v
    return None


def node_hints(n):
    h = {}
    v = n.get("role")
    if v is None:
        if "N08" not in MUT:
            h["role"] = "neutral"
    elif role_q(v) is not None:
        h["role"] = v
    elif "N01" in MUT:
        h["role"] = v
    elif "N02" not in MUT:
        h["role"] = "neutral"
    for k, d in (("emphasis", "none"), ("visibility", "visible"), ("lod_min", 0)):
        if k in n:
            h[k] = n[k]
        elif "N08" not in MUT:
            h[k] = d
    it = n.get("interaction", {})
    dflt = {"drilldown": False, "expandable": False, "focusable": True, "selectable": True}
    if "N09" in MUT:
        dflt["expandable"] = True
    if "interaction" in n and "N11" in MUT:
        h["interaction"] = {k: v for k, v in it.items() if k in dflt}
    elif "interaction" in n or "N08" not in MUT:
        h["interaction"] = {k: it.get(k, d) for k, d in dflt.items()}
    for k in ("display_label", "badge", "a11y_text"):
        if k in n:
            h[k] = n[k]
    for k in ("ring", "a11y_role"):
        if k in n:
            if role_q(n[k]) is not None:
                h[k] = n[k]
            elif (k == "ring" and "N03" in MUT) or (k == "a11y_role" and "N04" in MUT):
                h[k] = n[k]
    if "N28" in MUT:
        for k, v in n.items():
            if _is_x(k):
                h[k] = v
        if "interaction" in h:
            for k, v in it.items():
                if _is_x(k):
                    h["interaction"][k] = v
    return h


def edge_hints(e):
    h = {}
    v = e.get("role")
    if v is None:
        if "N08" not in MUT:
            h["role"] = "neutral"
    elif role_q(v) is not None:
        h["role"] = v
    elif "N06" in MUT:
        h["role"] = v
    else:
        h["role"] = "neutral"
    for k, d in (("emphasis", "none"), ("visibility", "visible"), ("lod_min", 0)):
        if k in e:
            h[k] = e[k]
        elif "N08" not in MUT:
            h[k] = d
    it = e.get("interaction", {})
    dflt = {"focusable": True, "selectable": True}
    if "N10" in MUT:
        dflt = {"drilldown": False, "expandable": False, "focusable": True, "selectable": True}
    if "interaction" in e and "N11" in MUT:
        h["interaction"] = {k: v for k, v in it.items() if k in dflt}
    elif "interaction" in e or "N08" not in MUT:
        h["interaction"] = {k: it.get(k, d) for k, d in dflt.items()}
    for k in ("display_label", "a11y_text"):
        if k in e:
            h[k] = e[k]
    if "N28" in MUT:
        for k, v in e.items():
            if _is_x(k):
                h[k] = v
    return h


def group_records(sc):
    groups = list(sc.get("groups", []))
    if "N15" in MUT:
        groups = sorted(groups, key=lambda g: g["intent"])
    nidx = {rkey(n["ref"]): i for i, n in enumerate(sc["nodes"])}
    gidx = {g["id"]: k for k, g in enumerate(groups)}
    out = []
    for g in groups:
        r = {"id": g["id"], "intent": g["intent"]}
        if "N13" in MUT:
            r["members"] = [_ref(m) for m in g["members"]]
        else:
            r["members"] = [nidx[rkey(m)] for m in g["members"]]
        if "parent" in g:
            r["parent"] = g["parent"] if "N14" in MUT else gidx[g["parent"]]
        v = g.get("role")
        if v is None:
            if "N16" not in MUT:
                r["role"] = "neutral"
        elif role_q(v) is not None or "N05" in MUT:
            r["role"] = v
        else:
            r["role"] = "neutral"
        for k, d in (("collapsed", False), ("visibility", "visible"), ("lod_min", 0)):
            if k in g:
                r[k] = g[k]
            elif "N16" not in MUT:
                r[k] = d
        for k in ("display_label", "a11y_text"):
            if k in g:
                r[k] = g[k]
        if "N28" in MUT:
            for k, v in g.items():
                if _is_x(k):
                    r[k] = v
        out.append(r)
    return out


# ------------------------------------------------------------------------------------------------------------
# label budget (design 41 section 3.7)
# ------------------------------------------------------------------------------------------------------------
def _len(s):
    return len(s) if "N21" in MUT else u16(s)


def label_units(sc, enriched=True):
    t = sum(_len(n["label"]) + _len(n["category"]) for n in sc["nodes"]) + sum(_len(e["label"]) for e in sc["edges"])
    if not enriched or "N20" in MUT:
        return t
    nkeys = ["display_label", "badge", "a11y_text"]
    if "N40" in MUT:
        nkeys.remove("badge")
    if "N42" in MUT:
        nkeys.remove("a11y_text")
    for n in sc["nodes"]:
        t += sum(_len(n[k]) for k in nkeys if k in n)
    if "N41" not in MUT:
        for e in sc["edges"]:
            t += sum(_len(e[k]) for k in ("display_label", "a11y_text") if k in e)
    if "N22" not in MUT:
        for g in sc.get("groups", []):
            t += sum(_len(g[k]) for k in ("display_label", "a11y_text") if k in g)
    if "N43" in MUT:
        t += role_token_units(sc)
    return t


def role_token_units(sc):
    """UTF-16 units of role, ring, a11y_role (nodes), role (edges) and group role present in the scene."""
    t = 0
    for n in sc["nodes"]:
        t += sum(u16(n[k]) for k in ("role", "ring", "a11y_role") if k in n)
    for e in sc["edges"]:
        t += u16(e["role"]) if "role" in e else 0
    for g in sc.get("groups", []):
        t += u16(g["role"]) if "role" in g else 0
    return t


# ------------------------------------------------------------------------------------------------------------
# limits (design 41 section 5.3 steps 3-5)
# ------------------------------------------------------------------------------------------------------------
def resolve_limits(inp):
    lim = dict(DEFAULT_LIMITS)
    if "limits" not in inp:
        return lim
    L = inp["limits"]
    if not isinstance(L, dict):
        raise igr("INVALID_INPUT", "SCHEMA")
    for k in L:
        if k not in LIMIT_KEYS:
            raise igr("INVALID_INPUT", "SCHEMA")
    for k in LIMIT_KEYS:
        if k not in L:
            continue
        v = L[k]
        if isinstance(v, bool) or not isinstance(v, (int, float)):
            raise igr("INVALID_INPUT", "SCHEMA")
        if isinstance(v, float):
            if not math.isfinite(v):
                raise igr("INVALID_INPUT", "NOT_FINITE")
            if v != math.floor(v):
                raise igr("INVALID_INPUT", "INVALID_VALUE")
        if v < 0 or v > SAFE:
            raise igr("INVALID_INPUT", "OUT_OF_RANGE")
        lim[k] = int(v)
    return lim


# ------------------------------------------------------------------------------------------------------------
# buildEnrichedRenderModel (design 41 section 5.2, 5.3) and buildRenderModel (27 section 2.1)
# ------------------------------------------------------------------------------------------------------------
class EM:
    pass


def build(scene_raw, layout_raw, inp, enriched=True):
    lim = resolve_limits(inp)
    if "N23" not in MUT:
        if len(scene_raw) > lim["maxSceneBytes"] or len(layout_raw) > lim["maxLayoutBytes"]:
            raise igr("RESOURCE_LIMIT", "BYTES_LIMIT")
    if "N24" in MUT:
        sc0 = json.loads(scene_raw.decode("utf-8"))
        if len(sc0["nodes"]) > lim["maxNodes"]:
            raise igr("RESOURCE_LIMIT", "NODE_LIMIT")
    if enriched and "N18" in MUT:
        sc_, ssha_, core_ = verify_enriched(scene_raw)
        b = bind(core_, layout_raw, False)
        b["scene"] = sc_
    elif not enriched and "N35" in MUT:
        b = bind(scene_raw, layout_raw, True)
    else:
        b = bind(scene_raw, layout_raw, enriched)
    if "N23" in MUT:
        if len(scene_raw) > lim["maxSceneBytes"] or len(layout_raw) > lim["maxLayoutBytes"]:
            raise igr("RESOURCE_LIMIT", "BYTES_LIMIT")
    sc, lo = b["scene"], b["layout"]
    if len(sc["nodes"]) > lim["maxNodes"]:
        raise igr("RESOURCE_LIMIT", "NODE_LIMIT")
    if len(sc["edges"]) > lim["maxEdges"]:
        raise igr("RESOURCE_LIMIT", "EDGE_LIMIT")
    if label_units(sc, enriched) > lim["maxTotalLabelUnits"]:
        raise igr("RESOURCE_LIMIT", "LABEL_LIMIT")
    ssha = b["sceneSha256"]
    if "N17" in MUT and enriched:
        ssha = sha(b["core"])
    hidden_edges = {j for j, e in enumerate(sc["edges"]) if e.get("visibility") == "hidden"}
    em = EM()
    em.scene = sc
    em.core = derive_core(sc, lo, ssha, b["layoutSha256"], hidden_edges)
    if not enriched:
        return em
    em.nodeHints = [node_hints(n) for n in sc["nodes"]]
    em.edgeHints = [edge_hints(e) for e in sc["edges"]]
    em.groups = group_records(sc)
    em.extensions = list(sc["extensions"]) if "extensions" in sc else None
    if "N29" in MUT:
        keepn = [i for i, h in enumerate(em.nodeHints) if h.get("visibility") != "hidden"]
        keepe = [j for j, h in enumerate(em.edgeHints) if h.get("visibility") != "hidden"]
        em.core["nodes"] = [em.core["nodes"][i] for i in keepn]
        em.nodeHints = [em.nodeHints[i] for i in keepn]
        em.core["edges"] = [em.core["edges"][j] for j in keepe]
        em.edgeHints = [em.edgeHints[j] for j in keepe]
    em.layout_intent = sc.get("layout_intent")
    return em


def model_bytes(em):
    return cj(em.core)


def enriched_model_bytes(em):
    """design 41 section 3.5"""
    c = em.core
    o = {k: v for k, v in c.items() if k not in ("nodes", "edges", "igr_model")}
    o["igr_model"] = "igr-model/2"
    o["nodes"] = [dict(n, **h) for n, h in zip(c["nodes"], em.nodeHints)]
    o["edges"] = [dict(e, **h) for e, h in zip(c["edges"], em.edgeHints)]
    o["groups"] = em.groups
    ext = em.extensions
    if "N27" in MUT:                   # one transform for "always omitted, or always present": the inverted condition
        ext = None if ext is not None else ["igs-igdm/1"]
    if ext is not None:
        o["extensions"] = ext
    if "N26" in MUT and em.layout_intent is not None:
        o["layout_intent"] = em.layout_intent
    return cj(o)


# ------------------------------------------------------------------------------------------------------------
# state (27 sections 4, 6) and initialEnrichedState (design 41 section 3.4)
# ------------------------------------------------------------------------------------------------------------
def default_padding(w, h):
    return min(FIT_PADDING_PX, floor_div(min(w, h) - 1, 2))


def fit(core, hidden_nodes, w, h, padding, cur):
    vis = [n for i, n in enumerate(core["nodes"]) if i not in hidden_nodes]
    vp = dict(cur)
    if not vis:
        return vp
    min_x, max_x = min(n["x"] for n in vis), max(n["x"] for n in vis)
    min_y, max_y = min(n["y"] for n in vis), max(n["y"] for n in vis)
    ax, ay = w - 2 * padding, h - 2 * padding
    sx, sy = max_x - min_x, max_y - min_y
    c = []
    if sx > 0:
        c.append(floor_div(ax * S, sx))
    if sy > 0:
        c.append(floor_div(ay * S, sy))
    z = min(c) if c else ZOOM_DEFAULT_MILLI
    vp["center_x"] = div_round(min_x + max_x, 2)
    vp["center_y"] = div_round(min_y + max_y, 2)
    vp["zoom"] = max(ZOOM_MIN_MILLI, min(ZOOM_MAX_MILLI, z))
    return vp


def check_size(size):
    if not isinstance(size, dict):
        raise igr("INVALID_INPUT", "SCHEMA")
    for k in ("width", "height"):
        v = size.get(k)
        if isinstance(v, bool) or not isinstance(v, (int, float)):
            raise igr("INVALID_INPUT", "SCHEMA")
        if isinstance(v, float) and not math.isfinite(v):
            raise igr("INVALID_INPUT", "NOT_FINITE")
        if v != math.floor(v):
            raise igr("INVALID_INPUT", "INVALID_VALUE")
        if not 1 <= v <= VIEWPORT_MAX_PX:
            raise igr("INVALID_INPUT", "OUT_OF_RANGE")
    return int(size["width"]), int(size["height"])


def initial_state(core, w, h):
    vp = dict(center_x=0, center_y=0, height=h, width=w, zoom=ZOOM_DEFAULT_MILLI)
    if core["nodes"]:
        vp = fit(core, set(), w, h, default_padding(w, h), vp)
    return {"hidden": {"edges": [], "nodes": []}, "igr": "IGR/1", "layout_sha256": core["layout_sha256"],
            "scene_sha256": core["scene_sha256"], "selection": {"edges": [], "nodes": []}, "viewport": vp}


def initial_enriched_state(em, size):
    w, h = check_size(size)
    core = em.core
    s = initial_state(core, w, h)
    hn = [i for i, hh in enumerate(em.nodeHints) if hh["visibility"] == "hidden" or
          ("N32" in MUT and hh["visibility"] == "collapsed")]
    if "N38" in MUT:
        for g in em.groups:
            if g["visibility"] == "hidden":
                hn = sorted(set(hn) | set(g["members"]))
    he = [j for j, hh in enumerate(em.edgeHints) if hh["visibility"] == "hidden"]
    if "N31" in MUT:
        he = []
    if "N34" in MUT:
        hs = set(hn)
        he = sorted(set(he) | {j for j, e in enumerate(core["edges"]) if e["src"] in hs or e["tgt"] in hs})
    s["hidden"] = {"edges": [core["edges"][j]["ref"] for j in he], "nodes": [core["nodes"][i]["ref"] for i in hn]}
    s["viewport"] = fit(core, set() if "N33" in MUT else set(hn), w, h, default_padding(w, h), s["viewport"])
    em._hidden = (set(hn), set(he))
    return s


# ------------------------------------------------------------------------------------------------------------
# initialEnrichedState after renderer-core step 4b (design 45 rev 4 section 4.1; design 44 section 8.3; OD-59 (a):
# a new function, initial_enriched_state above stays byte for byte the step-2 seed, used for the retired GI03)
# ------------------------------------------------------------------------------------------------------------
def group_hidden_flags(em):
    """flags[k] is True when group k of em.groups is hidden by declaration: its own visibility is "hidden" or its
    parent (a group index) is hidden by declaration (design 45 section 4.1).  Verified models only: the parent
    relation is acyclic and at most 65 groups deep, so a memoized recursion over `parent` needs no chain bound."""
    G = em.groups

    def own(g):
        return g["visibility"] == "hidden" or ("N59" in MUT and g["visibility"] == "collapsed")
    memo = {}

    def hid(k):
        if k not in memo:
            g = G[k]
            if own(g):
                memo[k] = True
            elif "parent" in g and "N51" not in MUT:
                memo[k] = own(G[g["parent"]]) if "N52" in MUT else hid(g["parent"])
            else:
                memo[k] = False
        return memo[k]
    return [hid(k) for k in range(len(G))]


def hidden_by_group(em):
    """by[i] is True when model node i is a direct member of a group hidden by declaration (design 45 section 4.1)."""
    n = len(em.core["nodes"])
    flags = group_hidden_flags(em)
    if "N49" in MUT:                   # the step-2 seed: the group term is not used
        return [False] * n
    if "N53" in MUT:                   # hidden only if every containing group is hidden by declaration
        member, allh = [False] * n, [True] * n
        for k, g in enumerate(em.groups):
            for i in g["members"]:
                member[i] = True
                if not flags[k]:
                    allh[i] = False
        return [member[i] and allh[i] for i in range(n)]
    by = [False] * n
    for k, g in enumerate(em.groups):
        if flags[k] and not ("N50" in MUT and g["intent"] == "hull"):
            for i in g["members"]:
                by[i] = True
    return by


def initial_enriched_state_4b(em, size):
    """design 45 section 4.1: initialState; hidden.nodes = own-hidden or hidden by a group, once each, model index
    ascending; hidden.edges = own-hidden edges, scene order; viewport fitted over the effectively visible nodes.
    Honours N31-N34 with the meaning they have in initial_enriched_state (N34 read as in AMBIGUITIES A-13), and N49-N56, N58-N60 (design 45
    section 11.1).  N57, N61, N62 (chain bound, forged indexes) are not expressible here."""
    w, h = check_size(size)
    core = em.core
    n = len(core["nodes"])
    s = initial_state(core, w, h)
    by = hidden_by_group(em)
    own = [i for i, hh in enumerate(em.nodeHints) if hh["visibility"] == "hidden" or
           ("N32" in MUT and hh["visibility"] == "collapsed")]
    owns = set(own)
    if "N60" in MUT:                   # own-hidden nodes dropped
        hn = [i for i in range(n) if by[i]]
    elif "N54" in MUT:                 # own-hidden first, then group-hidden
        hn = own + [i for i in range(n) if by[i] and i not in owns]
    elif "N55" in MUT:                 # a node both own- and group-hidden listed twice
        hn = sorted(own + [i for i in range(n) if by[i]])
    else:
        hn = [i for i in range(n) if i in owns or by[i]]
    he = [j for j, hh in enumerate(em.edgeHints) if hh["visibility"] == "hidden"]
    if "N31" in MUT:
        he = []
    if "N34" in MUT:                   # edges incident to the own-hidden nodes (AMBIGUITIES A-13)
        he = sorted(set(he) | {j for j, e in enumerate(core["edges"]) if e["src"] in owns or e["tgt"] in owns})
    if "N58" in MUT:                   # edges incident to group-hidden nodes listed
        he = sorted(set(he) | {j for j, e in enumerate(core["edges"]) if by[e["src"]] or by[e["tgt"]]})
    s["hidden"] = {"edges": [core["edges"][j]["ref"] for j in he], "nodes": [core["nodes"][i]["ref"] for i in hn]}
    if "N33" in MUT:
        fit_set = set()
    elif "N56" in MUT:                 # viewport fitted over the own-hidden seed only
        fit_set = {i for i, hh in enumerate(em.nodeHints) if hh["visibility"] == "hidden"}
    else:
        fit_set = set(hn)
    s["viewport"] = fit(core, fit_set, w, h, default_padding(w, h), s["viewport"])
    em._hidden = (set(hn), set(he))
    return s


def state_bytes(state):
    return cj(state)


# ------------------------------------------------------------------------------------------------------------
# accessibility (27 section 10, igr-a11y/1, applied to em.model)
# ------------------------------------------------------------------------------------------------------------
def _plural(n, noun):
    return f"{n} {noun}" if n == 1 else f"{n} {noun}s"


def graph_summary(core):
    cats = [{"category": c, "count": sum(1 for n in core["nodes"] if n["category"] == c)} for c in core["categories"]]
    return {"categories": cats, "directed": core["directed"], "edges": len(core["edges"]), "nodes": len(core["nodes"])}


def summary_text(gs):
    s = f"{'Directed' if gs['directed'] else 'Undirected'} graph with {_plural(gs['nodes'], 'node')} and {_plural(gs['edges'], 'edge')}."
    if gs["nodes"] > 0:
        lst = ", ".join(f"{c['category']} ({c['count']})" for c in gs["categories"][:8])
        if len(gs["categories"]) > 8:
            lst += f", and {len(gs['categories']) - 8} more"
        s += f" Node categories: {lst}."
    return s


def a11y_bytes(em, state):
    core = em.core
    hn, he = em._hidden
    eh_edges = set(he) | {j for j, e in enumerate(core["edges"]) if e["src"] in hn or e["tgt"] in hn}
    order = [("n", i) for i in range(len(core["nodes"])) if i not in hn] + \
            [("e", j) for j in range(len(core["edges"])) if j not in eh_edges]
    items = []

    def nname(i):
        n = core["nodes"][i]
        if "N39" in MUT and "display_label" in em.nodeHints[i]:
            return f"{n['category']} {em.nodeHints[i]['display_label']}"
        return f"{n['category']} {n['label']}"
    for k, (kind, i) in enumerate(order):
        it = {"focused": False, "position": k + 1, "selected": False, "set_size": len(order)}
        if kind == "n":
            it["address"] = {"node": core["nodes"][i]["ref"]}
            it["name"], it["role"] = nname(i), "node"
        else:
            e = core["edges"][i]
            it["address"] = {"edge": e["ref"]}
            it["name"], it["role"] = e["label"], "edge"
            it["description"] = f"{core['nodes'][e['src']]['label']} {e['label']} {core['nodes'][e['tgt']]['label']}"
        items.append(it)
    gs = graph_summary(core)
    status = f"0 selected, {len(hn) + len(eh_edges)} hidden."
    acc = {"items": items, "status": status, "summary": summary_text(gs)}
    return cj({"accessible": acc, "announcements": [], "summary": gs})
