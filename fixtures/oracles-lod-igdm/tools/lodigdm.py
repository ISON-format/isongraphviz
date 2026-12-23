#!/usr/bin/env python3
"""Step-4 oracle library for fixtures/oracles-lod-igdm/ (design 44 rev 4, DRAFT). Python standard library only.

Under OD-52 (a) the unchanged IGLOD/1 base is imported read-only from fixtures/oracles-lod/tools/lodlib.py (canonical
writers, state verification, aggregate ids, the passes of deriveView, suggestGroups, builders, projectToView,
resolveFromView, resolveAggregateEdge, the work formula W).  Everything step 4 adds is written here from the text of
design 44 (and 39 section 6 for the enriched scene), copied from no other tool:

  * verify_core: an IGS/1 section 5.8 verifier that, unlike lodlib's minimal one, decides `extensions` first
    (39 section 6.11 step 1, A-06; 44 C-3) and admits `x-` keys where IGS/1 section 3 allows them (AMBIGUITIES C-02);
  * verify_layout: an IGL/1 section 6.1 verifier that also admits igl-force/1 artifacts (the reused LR* and EF* layouts; AMBIGUITIES C-03);
  * verify_enriched: 39 section 6.11 steps 1-5, with the step-4 projection;
  * the enriched binding (lodlib's bind_layout with the two verifiers injected: 44 section 5 "one parameter");
  * leaf sets (44 section 6.2), eligibility (6.3), declared collapse (7.1), the declared catalog and its order (7.2),
    the catalog object (4.1), the level filter (8.1), the declared-hidden list (8.3), aggregateGlyphs (13 H-2),
    W_igdm (11), checkViewConservation (29 section 7.4 and 11; lodlib has no exported form of it), every order of 12.

The counterparts are lodlib's own functions run with the verifier injected (`injected(...)`), so no IGLOD/1 pass is
copied.  MUT holds this author's mutant switches (tools/mutants_check.py); it is empty in every normal run.
"""
import contextlib
import hashlib
import importlib.util
import os
import re
import sys
from decimal import Decimal, InvalidOperation

sys.dont_write_bytecode = True
HERE = os.path.dirname(os.path.abspath(__file__))
CORPUS = os.path.dirname(HERE)
FIXTURES = os.path.dirname(CORPUS)


def _load(name, path):
    spec = importlib.util.spec_from_file_location(name, path)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


L = _load("lodlib_readonly", os.path.join(FIXTURES, "oracles-lod", "tools", "lodlib.py"))

sha, cj, cjb, parse_json, plain, Tok, Obj = L.sha, L.cj, L.cjb, L.parse_json, L.plain, L.Tok, L.Obj
LODErr, E, IE, LE = L.LODErr, L.E, L.IE, L.LE
ref_key, wref, agg_id, valid_id, valid_ident, XKEY = L.ref_key, L.wref, L.agg_id, L.valid_id, L.valid_ident, L.XKEY
MAX_INPUT_BYTES, MAX_STATE_BYTES, MAX_NODES, MAX_EDGES = L.MAX_INPUT_BYTES, L.MAX_STATE_BYTES, L.MAX_NODES, L.MAX_EDGES
MAX_GROUPS, MAX_MEMBER_ENTRIES, MAX_AGG_DEPTH = L.MAX_GROUPS, L.MAX_MEMBER_ENTRIES, L.MAX_AGG_DEPTH

MUT = {}
EXT = "igs-igdm/1"
INTENTS = ("hull", "hierarchy", "collapse", "aggregate")
VISIBILITY = ("visible", "collapsed", "hidden")
EMPHASIS = ("none", "low", "medium", "high")
FAMILY = ("force", "layered", "radial", "grid", "geographic", "manual")
NODE_HINTS = ("display_label", "role", "ring", "a11y_role", "emphasis", "badge", "visibility", "lod_min", "interaction", "a11y_text")
EDGE_HINTS = ("display_label", "role", "emphasis", "visibility", "lod_min", "interaction", "a11y_text")
EDGE_FORBIDDEN = ("badge", "ring", "a11y_role")
GROUP_KEYS = ("id", "intent", "members", "parent", "display_label", "role", "collapsed", "visibility", "lod_min", "a11y_text")
GROUP_ID = re.compile(r"[A-Za-z0-9][A-Za-z0-9._-]{0,63}")
MAX_GROUP_DEPTH = 64
LEVEL_MAX = 1024


def xviolation(v):
    """IGS/1 extension-value check (lodlib's cjViolation rules, depth 64)."""
    return L.cjviolation(v, 64)


# ===================================================================================== IGS/1 core scene verifier
def _ref_ok(r, err):
    if not isinstance(r, dict) or "id" not in r or "type" not in r:
        raise err("SCHEMA")
    for k in r:
        if k not in ("id", "type") and not XKEY.fullmatch(k):
            raise err("UNKNOWN_FIELD")
    if not isinstance(r["id"], str) or not isinstance(r["type"], str):
        raise err("SCHEMA")
    if not valid_id(r["id"]):
        raise err("INVALID_ID")
    if not valid_ident(r["type"]):
        raise err("INVALID_IDENTIFIER")


def _xkeys(o, allowed, err):
    """closed object: keys in `allowed` or x- keys (value checked); anything else UNKNOWN_FIELD."""
    for k in o:
        if k in allowed:
            continue
        if XKEY.fullmatch(k):
            r = xviolation(o[k])
            if r:
                raise err(r)
            continue
        raise err("UNKNOWN_FIELD")


def wire_edge(ref):
    return {"ord": ref["ord"], "rel": ref["rel"], "src": wref(ref["src"]), "tgt": wref(ref["tgt"])}


def verify_core(b):
    """IGS/1 section 5.8 for a scene without extensions. Returns lodlib's scene dict (directed, nodes, edges, sha)."""
    err = lambda r: IE("INVALID_SCENE", r)
    txt = L.decode_utf8(b, err)
    try:
        o = parse_json(txt)
    except (ValueError, RecursionError):
        raise err("SCHEMA")
    if not isinstance(o, dict):
        raise err("SCHEMA")
    if "extensions" in o:                       # the extensions decision comes first (39 6.11 step 1, A-06; 44 C-3)
        ext = o["extensions"]
        if not isinstance(ext, list) or any(not isinstance(x, str) for x in ext):
            raise err("SCHEMA")
        if len(ext) == 0:
            raise err("NON_CANONICAL")
        raise IE("UNSUPPORTED_EXTENSION", "")
    for k in sorted(o, key=L.u16):
        if k in ("groups", "enrichments", "layout_intent"):
            raise err("RESERVED_FIELD")
        if k == "scene_sha256":
            raise err("SCHEMA")
    _xkeys(o, ("igs", "address_scheme", "source", "graph", "nodes", "edges"), err)
    for k in ("igs", "address_scheme", "source", "graph", "nodes", "edges"):
        if k not in o:
            raise err("SCHEMA")
    if o["igs"] != "IGS/1" or o["address_scheme"] != "igs-addr/1":
        raise err("SCHEMA")
    g, src = o["graph"], o["source"]
    if not isinstance(g, dict) or not isinstance(src, dict):
        raise err("SCHEMA")
    _xkeys(g, ("directed", "profile"), err)
    _xkeys(src, ("artifact_sha256", "serialization_profile"), err)
    if "directed" not in g or "profile" not in g or not isinstance(g["directed"], bool) or g["profile"] != "simple":
        raise err("SCHEMA")
    if src.get("serialization_profile") != "ison-v1" or not isinstance(src.get("artifact_sha256"), str) \
            or not re.fullmatch(r"[0-9a-f]{64}", src["artifact_sha256"]):
        raise err("SCHEMA")
    if not isinstance(o["nodes"], list) or not isinstance(o["edges"], list):
        raise err("SCHEMA")
    for n in o["nodes"]:
        if not isinstance(n, dict):
            raise err("SCHEMA")
        for k in n:
            if k in NODE_HINTS:
                raise err("RESERVED_FIELD")
        _xkeys(n, ("category", "label", "ref"), err)
        if "category" not in n or "label" not in n or "ref" not in n:
            raise err("SCHEMA")
        _ref_ok(n["ref"], err)
        if not isinstance(n["category"], str) or not isinstance(n["label"], str):
            raise err("SCHEMA")
    for e in o["edges"]:
        if not isinstance(e, dict):
            raise err("SCHEMA")
        for k in e:
            if k in NODE_HINTS:
                raise err("RESERVED_FIELD")
        _xkeys(e, ("label", "ref"), err)
        if "label" not in e or "ref" not in e or not isinstance(e["ref"], dict):
            raise err("SCHEMA")
        r = e["ref"]
        _xkeys(r, ("ord", "rel", "src", "tgt"), err)
        if any(k not in r for k in ("ord", "rel", "src", "tgt")):
            raise err("SCHEMA")
        _ref_ok(r["src"], err)
        _ref_ok(r["tgt"], err)
        if not isinstance(r["rel"], str) or not valid_ident(r["rel"]):
            raise err("INVALID_IDENTIFIER")
        if not isinstance(r["ord"], str) or not re.fullmatch(r"0|[1-9][0-9]*", r["ord"]):
            raise err("INVALID_ORDINAL")
        if not isinstance(e["label"], str):
            raise err("SCHEMA")
    p = plain(o)
    p["nodes"] = sorted(p["nodes"], key=lambda n: ref_key(n["ref"]))
    p["edges"] = sorted(p["edges"], key=L.scene_edge_key)
    if cjb(p) != b:
        raise err("NON_CANONICAL")
    seen = set()
    for n in p["nodes"]:
        k = ref_key(n["ref"])
        if k in seen:
            raise err("DUPLICATE_NODE_REF")
        seen.add(k)
    es = set()
    for e in p["edges"]:
        r = e["ref"]
        k = L.scene_edge_key(e)
        if k in es:
            raise err("DUPLICATE_EDGE_REF")
        es.add(k)
        if ref_key(r["src"]) not in seen or ref_key(r["tgt"]) not in seen:
            raise err("DANGLING_EDGE_ENDPOINT")
        if not p["graph"]["directed"] and ref_key(r["src"]) > ref_key(r["tgt"]):
            raise err("NON_CANONICAL_ENDPOINTS")
    for n in p["nodes"]:
        if n["category"] != n["ref"]["type"]:
            raise err("CATEGORY_MISMATCH")
        if n["label"] != n["ref"]["id"][2:]:
            raise err("LABEL_MISMATCH")
    for e in p["edges"]:
        if e["label"] != e["ref"]["rel"]:
            raise err("LABEL_MISMATCH")
        if e["ref"]["ord"] != "0":
            raise err("UNEXPECTED_ORDINAL")
    return {"directed": p["graph"]["directed"], "nodes": [wref(n["ref"]) for n in p["nodes"]],
            "edges": [{"src": wref(e["ref"]["src"]), "tgt": wref(e["ref"]["tgt"]), "rel": e["ref"]["rel"], "ref": wire_edge(e["ref"])}
                      for e in p["edges"]],
            "sha": sha(b)}


# ===================================================================================== IGL/1 layout verifier
FORCE_CONFIG = ("height", "iterations", "margin", "seed", "width")


def verify_layout(b):
    """IGL/1 section 6.1 (schema, canonical form, integrity, policy) for igl-fixed/1 and igl-force/1 artifacts."""
    err = lambda r: LE("INVALID_LAYOUT", r)
    txt = L.decode_utf8(b, err)
    try:
        o = parse_json(txt)
    except (ValueError, RecursionError):
        raise err("SCHEMA")
    req = ("address_scheme", "igl", "nodes", "policy", "scale", "scene_sha256")
    if not isinstance(o, dict):
        raise err("SCHEMA")
    for k in o:
        if k in ("edges", "groups", "stability", "extensions", "bounds", "viewport", "layout_sha256"):
            raise err("RESERVED_FIELD")
    _xkeys(o, req, err)
    for k in req:
        if k not in o:
            raise err("MISSING_FIELD")
    if o["igl"] != "IGL/1":
        raise err("UNSUPPORTED_VERSION")
    if o["address_scheme"] != "igs-addr/1":
        raise err("UNSUPPORTED_ADDRESS_SCHEME")
    if not isinstance(o["scale"], Tok) or o["scale"].s != "1000":
        raise err("INVALID_SCALE")
    if not isinstance(o["scene_sha256"], str) or not re.fullmatch(r"[0-9a-f]{64}", o["scene_sha256"]):
        raise err("INVALID_HASH")
    if not isinstance(o["nodes"], list):
        raise err("SCHEMA")
    for n in o["nodes"]:
        if not isinstance(n, dict):
            raise err("SCHEMA")
        _xkeys(n, ("ref", "x", "y"), err)
        if any(k not in n for k in ("ref", "x", "y")):
            raise err("MISSING_FIELD")
        r = n["ref"]
        if not isinstance(r, dict) or set(r) != {"id", "type"} or not isinstance(r["id"], str) or not isinstance(r["type"], str):
            raise err("SCHEMA")
        if not valid_id(r["id"]):
            raise err("INVALID_ID")
        if not valid_ident(r["type"]):
            raise err("INVALID_IDENTIFIER")
        for c in ("x", "y"):
            t = n[c]
            if not isinstance(t, Tok):
                raise err("SCHEMA")
            if not t.isint or not re.fullmatch(r"0|-?[1-9][0-9]*", t.s) or abs(int(t.s)) > L.MAXSAFE:
                raise LE("INVALID_COORDINATE", "NOT_INTEGER")
    pol = o["policy"]
    if not isinstance(pol, dict) or set(pol) != {"algorithm", "config", "family"}:
        raise err("SCHEMA")
    p = plain(o)
    p["nodes"] = sorted(p["nodes"], key=lambda n: ref_key(n["ref"]))
    if cjb(p, True) != b:
        raise err("NON_CANONICAL")
    ks = [ref_key(n["ref"]) for n in p["nodes"]]
    if len(set(ks)) != len(ks):
        raise err("DUPLICATE_NODE_REF")
    pol = p["policy"]
    if pol["family"] == "FIXED":
        if pol["algorithm"] != "igl-fixed/1":
            raise LE("INVALID_POLICY", "ALGORITHM_FAMILY_MISMATCH")
        if pol["config"] != {}:
            raise LE("INVALID_POLICY", "UNKNOWN_KEY")
    elif pol["family"] == "FORCE":
        if pol["algorithm"] != "igl-force/1":
            raise LE("INVALID_POLICY", "ALGORITHM_FAMILY_MISMATCH")
        c = pol["config"]
        if not isinstance(c, dict):
            raise LE("INVALID_POLICY", "SCHEMA")
        if set(c) != set(FORCE_CONFIG) or any(isinstance(c[k], bool) or not isinstance(c[k], int) for k in FORCE_CONFIG):
            raise LE("INVALID_POLICY", "INVALID_VALUE")
    else:
        raise LE("UNSUPPORTED_FAMILY", "")
    return p


# ===================================================================================== 39 section 6.11 verifyEnrichedScene
def _x_walk(o):
    """step 1a: every x- value of the scene schema objects, depth first in document order (keys in source order)."""
    def visit(obj, kind):
        if not isinstance(obj, dict):
            return
        for k, v in obj.items():
            if XKEY.fullmatch(k):
                r = xviolation(v)
                if r:
                    raise IE("INVALID_SCENE", r)
                continue
            sub = CHILD.get(kind, {}).get(k)
            if sub is None:
                continue
            many, ck = sub
            if many:
                if isinstance(v, list):
                    for x in v:
                        visit(x, ck)
            else:
                visit(v, ck)
    visit(o, "top")


CHILD = {
    "top": {"graph": (False, "plain"), "source": (False, "plain"), "nodes": (True, "node"), "edges": (True, "edge"),
            "groups": (True, "group"), "layout_intent": (False, "li")},
    "node": {"ref": (False, "plain"), "interaction": (False, "plain")},
    "edge": {"ref": (False, "addr"), "interaction": (False, "plain")},
    "addr": {"src": (False, "plain"), "tgt": (False, "plain")},
    "group": {"members": (True, "plain")},
    "li": {"nodes": (True, "lin")},
    "lin": {"ref": (False, "plain")},
}


def _hint_value(k, v, on_edge):
    bad = lambda: IE("INVALID_SCENE", "INVALID_HINT_VALUE")
    if k in ("display_label", "a11y_text"):
        if not isinstance(v, str) or v == "":
            raise bad()
    elif k in ("role", "ring", "a11y_role"):
        if not isinstance(v, str) or v == "":
            raise bad()
    elif k == "emphasis":
        if v not in EMPHASIS:
            raise bad()
    elif k == "badge":
        if not isinstance(v, str) or not (1 <= len(v) <= 16) or any(ord(c) < 0x20 or 0x7F <= ord(c) < 0xA0 for c in v):
            raise bad()
    elif k == "visibility":
        if v not in VISIBILITY:
            raise bad()
    elif k == "lod_min":
        if not isinstance(v, Tok) or not v.isint or not re.fullmatch(r"0|[1-9][0-9]*", v.s) or int(v.s) > LEVEL_MAX:
            raise bad()
    elif k == "interaction":
        if not isinstance(v, dict):
            raise bad()
        allowed = ("selectable", "focusable") if on_edge else ("selectable", "focusable", "expandable", "drilldown")
        for kk, vv in v.items():
            if XKEY.fullmatch(kk):
                continue
            if kk not in allowed:
                raise IE("INVALID_SCENE", "UNKNOWN_FIELD")
            if not isinstance(vv, bool):
                raise bad()


def _schema_enriched(o):
    """step 2 (closed objects of 39 6.1-6.6). The order inside the step is unspecified (39 A-15)."""
    sch = lambda r: IE("INVALID_SCENE", r)
    enr = o.get("enrichments")
    if not isinstance(enr, list) or len(enr) != 1:
        raise sch("INVALID_ENRICHMENT")
    rec = enr[0]
    if not isinstance(rec, dict) or set(rec) != {"kind", "payload_sha256", "igdm_payload_sha256"} or rec["kind"] != "IGDC/1" \
            or any(not isinstance(rec[k], str) or not re.fullmatch(r"[0-9a-f]{64}", rec[k]) for k in ("payload_sha256", "igdm_payload_sha256")):
        raise sch("INVALID_ENRICHMENT")
    for k in o:
        if k == "scene_sha256":
            raise sch("SCHEMA")
        if k not in ("igs", "address_scheme", "source", "graph", "nodes", "edges", "extensions", "enrichments", "groups",
                     "layout_intent") and not XKEY.fullmatch(k):
            raise sch("UNKNOWN_FIELD")
    if not isinstance(o.get("nodes"), list) or not isinstance(o.get("edges"), list):
        raise sch("SCHEMA")
    for n in o["nodes"]:
        if not isinstance(n, dict):
            raise sch("SCHEMA")
        for k, v in n.items():
            if k in NODE_HINTS:
                _hint_value(k, v, False)
            elif k not in ("category", "label", "ref") and not XKEY.fullmatch(k):
                raise sch("UNKNOWN_FIELD")
    for e in o["edges"]:
        if not isinstance(e, dict):
            raise sch("SCHEMA")
        for k, v in e.items():
            if k in EDGE_FORBIDDEN:
                raise sch("RESERVED_FIELD")
            if k in EDGE_HINTS:
                _hint_value(k, v, True)
            elif k not in ("label", "ref") and not XKEY.fullmatch(k):
                raise sch("UNKNOWN_FIELD")
    if "groups" in o:
        gs = o["groups"]
        if not isinstance(gs, list):
            raise sch("SCHEMA")
        for g in gs:
            if not isinstance(g, dict):
                raise sch("SCHEMA")
            for k in g:
                if k not in GROUP_KEYS and not XKEY.fullmatch(k):
                    raise sch("UNKNOWN_FIELD")
            for k in ("id", "intent", "members"):
                if k not in g:
                    raise sch("SCHEMA")
            if not isinstance(g["id"], str) or not GROUP_ID.fullmatch(g["id"]):
                raise sch("INVALID_HINT_VALUE")
            if g["intent"] not in INTENTS:
                raise sch("INVALID_HINT_VALUE")
            if "parent" in g and (not isinstance(g["parent"], str) or not GROUP_ID.fullmatch(g["parent"])):
                raise sch("INVALID_HINT_VALUE")
            if "collapsed" in g and not isinstance(g["collapsed"], bool):
                raise sch("INVALID_HINT_VALUE")
            for k in ("display_label", "role", "visibility", "lod_min", "a11y_text"):
                if k in g:
                    _hint_value(k, g[k], False)
            if not isinstance(g["members"], list):
                raise sch("SCHEMA")
            for m in g["members"]:
                _ref_ok(m, sch)
    if "layout_intent" in o:
        li = o["layout_intent"]
        if not isinstance(li, dict):
            raise sch("SCHEMA")
        for k, v in li.items():
            if XKEY.fullmatch(k):
                continue
            if k == "family":
                if not isinstance(v, str) or not (v in FAMILY or XKEY.fullmatch(v)):
                    raise sch("INVALID_HINT_VALUE")
            elif k == "direction":
                if v not in ("TB", "BT", "LR", "RL"):
                    raise sch("INVALID_HINT_VALUE")
            elif k == "stability":
                if v not in ("stable", "free"):
                    raise sch("INVALID_HINT_VALUE")
            elif k == "nodes":
                if not isinstance(v, list):
                    raise sch("SCHEMA")
                for ent in v:
                    if not isinstance(ent, dict) or "ref" not in ent:
                        raise sch("SCHEMA")
                    for kk, vv in ent.items():
                        if kk == "ref":
                            _ref_ok(vv, sch)
                        elif kk == "rank":
                            if not isinstance(vv, str) or not re.fullmatch(r"0|[1-9][0-9]*", vv) or int(vv) > 2 ** 63 - 1:
                                raise sch("INVALID_HINT_VALUE")
                        elif kk == "anchor":
                            if not isinstance(vv, bool):
                                raise sch("INVALID_HINT_VALUE")
                        elif not XKEY.fullmatch(kk):
                            raise sch("UNKNOWN_FIELD")
            else:
                raise sch("UNKNOWN_FIELD")
        if "direction" in li and "family" not in li:
            raise sch("INVALID_HINT_VALUE")


def _canonical_enriched(p):
    """step 3 re-canonicalization (39 6.9 and IGS/1 5.5)."""
    q = dict(p)
    q["nodes"] = sorted(p["nodes"], key=lambda n: ref_key(n["ref"]))
    q["edges"] = sorted(p["edges"], key=L.scene_edge_key)
    if "groups" in p:
        gs = []
        for g in p["groups"]:
            g = dict(g)
            g["members"] = sorted(g["members"], key=ref_key)
            gs.append(g)
        q["groups"] = sorted(gs, key=lambda g: g["id"].encode("utf-8"))
    if "layout_intent" in p and "nodes" in p["layout_intent"]:
        li = dict(p["layout_intent"])
        li["nodes"] = sorted(li["nodes"], key=lambda x: ref_key(x["ref"]))
        q["layout_intent"] = li
    return cjb(q)


def project(p):
    """39 6.11 step 4: delete extensions, enrichments, groups, layout_intent and the ten reserved node/edge keys."""
    q = {k: v for k, v in p.items() if k not in ("extensions", "enrichments", "groups", "layout_intent")}
    q["nodes"] = [{k: v for k, v in n.items() if k not in NODE_HINTS} for n in p["nodes"]]
    q["edges"] = [{k: v for k, v in e.items() if k not in NODE_HINTS} for e in p["edges"]]
    return cjb(q)


def _integrity(p, sc):
    """step 5 (39 6.11) and the relation rules of 39 6.4."""
    bad = lambda r: IE("INVALID_SCENE", r)
    gs = p.get("groups", [])
    ids = [g["id"] for g in gs]
    if len(set(ids)) != len(ids):
        raise bad("DUPLICATE_GROUP")
    gid = {g["id"]: i for i, g in enumerate(gs)}
    for g in gs:
        if "parent" in g and g["parent"] not in gid:
            raise bad("UNKNOWN_PARENT_GROUP")
    par = [gid[g["parent"]] if "parent" in g else -1 for g in gs]
    depth = [None] * len(gs)
    for i in range(len(gs)):
        chain, x = [], i
        on = set()
        while x >= 0 and depth[x] is None:
            if x in on:
                raise bad("GROUP_CYCLE")
            on.add(x)
            chain.append(x)
            x = par[x]
        base = -1 if x < 0 else depth[x]
        for y in reversed(chain):
            base += 1
            depth[y] = base
    if depth and max(depth) > MAX_GROUP_DEPTH:
        raise bad("GROUP_DEPTH")
    nidx = {ref_key(r): i for i, r in enumerate(sc["nodes"])}
    direct = []
    for g in gs:
        ms, seen = [], set()
        for m in g["members"]:
            k = ref_key(m)
            if k not in nidx:
                raise bad("DANGLING_MEMBER")
            if k in seen:
                raise bad("DUPLICATE_MEMBER")
            seen.add(k)
            ms.append(nidx[k])
        direct.append(ms)
    li = p.get("layout_intent", {})
    seen = set()
    for ent in li.get("nodes", []):
        k = ref_key(ent["ref"])
        if k not in nidx:
            raise bad("DANGLING_LAYOUT_NODE")
        if k in seen:
            raise bad("DUPLICATE_LAYOUT_NODE")
        seen.add(k)
    excl = {}
    hier = {}
    for i, g in enumerate(gs):
        for v in direct[i]:
            if g["intent"] in ("collapse", "aggregate"):
                if v in excl:
                    raise bad("COLLAPSE_EXCLUSIVITY")
                excl[v] = i
            if g["intent"] == "hierarchy":
                hier.setdefault(v, []).append(i)

    def anc(i):
        s, x = set(), par[i]
        while x >= 0:
            s.add(x)
            x = par[x]
        return s
    for v, hs in hier.items():
        for a in hs:
            for b2 in hs:
                if a != b2 and a not in anc(b2) and b2 not in anc(a):
                    raise bad("HIERARCHY_CHAIN")
    has = [len(direct[i]) > 0 for i in range(len(gs))]
    order = sorted(range(len(gs)), key=lambda i: -depth[i])
    for i in order:
        if has[i] and par[i] >= 0:
            has[par[i]] = True
    if not all(has):
        raise bad("UNREACHABLE_GROUP")
    return direct, par


def verify_enriched(b):
    """verifyEnrichedScene (39 6.11). Returns lodlib's scene dict of the projection, with `sha` the hash of the ENRICHED
    bytes (44 Law 3) and `enr` the hints this step reads (44 Law 4: groups and node/edge lod_min only)."""
    err = lambda r: IE("INVALID_SCENE", r)
    txt = L.decode_utf8(b, err)
    try:
        o = parse_json(txt)
    except (ValueError, RecursionError):
        raise err("SCHEMA")
    if not isinstance(o, dict) or "extensions" not in o or not isinstance(o["extensions"], list) or len(o["extensions"]) == 0:
        sc = verify_core(b)                                    # delegated unchanged
        sc["enr"] = None
        return sc
    if o["extensions"] != [EXT]:
        raise IE("UNSUPPORTED_EXTENSION", "")
    _x_walk(o)                                                 # step 1a
    _schema_enriched(o)                                        # step 2
    p = plain(o)
    if _canonical_enriched(p) != b:                            # step 3
        raise err("NON_CANONICAL")
    pb = project(p)                                            # step 4
    sc = verify_core(pb)
    direct, par = _integrity(p, sc)                            # step 5
    sc["sha"] = sha(b)
    sc["projection"] = pb
    gs = p.get("groups", [])
    sc["enr"] = {
        "groups": [{"id": g["id"], "intent": g["intent"], "parent": par[i], "direct": direct[i],
                    "collapsed": g.get("collapsed") is True, "collapsed_present_false": g.get("collapsed") is False,
                    "visibility": g.get("visibility"), "lod_min": g.get("lod_min", 0),
                    "display_label": g.get("display_label")} for i, g in enumerate(gs)],
        "node_lod": [n.get("lod_min", 0) for n in p["nodes"]],
        "edge_lod": [e.get("lod_min", 0) for e in p["edges"]],
    }
    if MUT:                                                    # node visibility is read by no specified function (44 Law 4);
        sc["enr"]["node_vis"] = [n.get("visibility") for n in p["nodes"]]   # only the mutant switches look at it
    return sc


# ===================================================================================== injection of the verifier (44 section 5)
@contextlib.contextmanager
def injected(scene_verifier):
    """run lodlib's functions with `scene_verifier` in place of its verify_scene and this module's layout verifier in place
    of its verify_layout (lodlib's bind_layout then is bindLayout or bindEnrichedLayout, 40 section 5 order)."""
    old = L.verify_scene, L.verify_layout
    L.verify_scene, L.verify_layout = scene_verifier, verify_layout
    try:
        yield
    finally:
        L.verify_scene, L.verify_layout = old


def V(mode):
    return verify_enriched if mode == "enriched" else verify_core


def derive_view(mode, scene_b, layout_b, state_b, budget=None, trace=None):
    with injected(V(mode)):
        return L.derive_view(scene_b, layout_b, state_b, budget, trace)


def suggest(mode, scene_b, rules, budget=None):
    with injected(V(mode)):
        return L.suggest_groups(scene_b, rules, budget)


def resolve_edge(mode, scene_b, view, edge, budget=None):
    with injected(V(mode)):
        return L.resolve_aggregate_edge(scene_b, view, edge, budget)


def bind(mode, scene_b, layout_b):
    with injected(V(mode)):
        return L.bind_layout(scene_b, layout_b)


def check_view_conservation(mode, scene_b, view, budget=None):
    """checkViewConservation (29 sections 7.4 and 11): view shape, budget, verifyScene (or verifyEnrichedScene), NODE_LIMIT,
    EDGE_LIMIT, STATE_MISMATCH/SCENE, WORK_LIMIT, then C-nodes, C-edges, C-elided (bounds), C-ids and C-scene."""
    L.view_shape(view)
    bud = L.check_budget(budget)
    sc = L.prep_scene(V(mode)(scene_b))
    n, m = len(sc["nodes"]), len(sc["edges"])
    if n > min(bud["maxNodes"], MAX_NODES):
        raise E("RESOURCE_LIMIT", "NODE_LIMIT")
    if m > min(bud["maxEdges"], MAX_EDGES):
        raise E("RESOURCE_LIMIT", "EDGE_LIMIT")
    if view["scene_sha256"] != sc["sha"]:
        raise E("STATE_MISMATCH", "SCENE")
    lkey, lrel, R = L.lkey_lrel(sc)
    Vc = len(view["nodes"]) + sum(len(a["hidden"]) + len(a.get("exposed", [])) for a in view["aggregates"]) + len(view["edges"]) \
        + len(view["aggregate_edges"]) + sum(len(x["rel_counts"]) for x in view["aggregate_edges"]) \
        + sum(len(a["internal_edges"]["rel_counts"]) for a in view["aggregates"]) + len(view.get("elided", {}).get("rel_counts", []))
    pre = 0
    for a in view["aggregates"]:
        pre += agg_id(sc["sha"], sorted(a["hidden"] + a.get("exposed", []), key=ref_key))[1]
    W = 6 * n + 8 * m + 8 * Vc + (n + 2 * m) * L.cdiv(lkey, 64) + L.cdiv(pre, 64) + len(view["aggregates"])
    if W > bud["maxWork"]:
        raise E("RESOURCE_LIMIT", "WORK_LIMIT")
    try:
        L.check_conservation(view, n, m)
    except LODErr:
        raise E("INTERNAL", "CONSERVATION")
    bad = lambda: E("INTERNAL", "CONSERVATION")
    idx = sc["_idx"]
    for a in view["aggregates"]:
        if agg_id(sc["sha"], sorted(a["hidden"] + a.get("exposed", []), key=ref_key))[0] != a["id"]:
            raise bad()
    cover = []
    for x in view["nodes"]:
        if ref_key(x["ref"]) not in idx:
            raise bad()
        cover.append(ref_key(x["ref"]))
    for a in view["aggregates"]:
        for r in a["hidden"] + a.get("exposed", []):
            if ref_key(r) not in idx:
                raise bad()
        cover += [ref_key(r) for r in a["hidden"]]
    if sorted(cover) != sorted(idx):
        raise bad()
    eset = {(ref_key(e["src"]), e["rel"], ref_key(e["tgt"]), e["ref"]["ord"]) for e in sc["edges"]}
    for e in view["edges"]:
        r = e["ref"]
        if (ref_key(r["src"]), r["rel"], ref_key(r["tgt"]), r["ord"]) not in eset:
            raise bad()
    ids = {a["id"] for a in view["aggregates"]}
    for x in view["aggregate_edges"]:
        for end in (x["src"], x["tgt"]):
            if "agg" in end:
                if end["agg"] not in ids:
                    raise bad()
            elif ref_key(end) not in idx:
                raise bad()
    return {"ok": True}


# ===================================================================================== 44 section 6: leaf sets
def _follow(top_intent, child_intent):
    """the descent rule of 44 6.2 (OD-43 (e)): the condition belongs to the group whose leaf set is computed."""
    if child_intent == "hull":
        if MUT.get("hull_children") and top_intent in ("collapse", "aggregate"):
            return True
        if MUT.get("hier_hull") and top_intent == "hierarchy":
            return True
        return False
    if MUT.get("same_intent"):
        return child_intent == top_intent
    if top_intent in ("collapse", "aggregate"):
        if MUT.get("ca_any"):
            return True
        return child_intent in ("collapse", "aggregate")
    if top_intent == "hierarchy":
        return not (MUT.get("hier_skip_agg") and child_intent == "aggregate")
    return False


def children_lists(enr):
    ch = [[] for _ in enr["groups"]]
    for i, g in enumerate(enr["groups"]):
        if g["parent"] >= 0:
            ch[g["parent"]].append(i)                         # scene order (ids ascending)
    return ch


def leaf_set(enr, ch, g):
    """normative walk of 44 6.2: depth first, direct members before children, children in scene order, a node kept at its
    first visit; the kept nodes are then sorted by scene index (iterative; one walk with a per-walk mark)."""
    gs = enr["groups"]
    top_intent = gs[g]["intent"]
    if MUT.get("direct_only"):
        out = list(gs[g]["direct"])
        return sorted(set(out))
    mark, out = set(), []
    stack = [(g, None)]
    while stack:
        x, via = stack.pop()
        for v in gs[x]["direct"]:
            if v not in mark:
                mark.add(v)
                out.append(v)
        kids = []
        for c in ch[x]:
            ci = gs[c]["intent"]
            if MUT.get("per_link"):
                if ci == "hull":
                    continue
                link_from = gs[x]["intent"]
                if link_from in ("collapse", "aggregate") and ci not in ("collapse", "aggregate"):
                    continue
                if top_intent in ("collapse", "aggregate") and ci not in ("collapse", "aggregate"):
                    continue
                kids.append(c)
                continue
            if _follow(top_intent, ci):
                kids.append(c)
        for c in reversed(kids):
            stack.append((c, x))
    if MUT.get("first_visit"):
        return out
    return sorted(out)


def cnt_all(enr, ch):
    """cnt(g) = |D(g)| + sum over children of cnt(c) (44 section 11), every child of any intent."""
    gs = enr["groups"]
    cnt = [len(g["direct"]) for g in gs]
    depth = [0] * len(gs)
    for i in range(len(gs)):
        d, x = 0, gs[i]["parent"]
        while x >= 0:
            d += 1
            x = gs[x]["parent"]
        depth[i] = d
    for i in sorted(range(len(gs)), key=lambda i: -depth[i]):
        if gs[i]["parent"] >= 0:
            cnt[gs[i]["parent"]] += cnt[i]
    return cnt


def w_igdm(sc, T):
    """W_igdm(T) = 4n + 3*G_s + D_s + C_T*(6 + 2*lg(|T|+1)) (44 section 11, PROVISIONAL)."""
    enr = sc["enr"]
    n = len(sc["nodes"])
    if enr is None:
        return 4 * n
    gs = enr["groups"]
    ch = children_lists(enr)
    cnt = cnt_all(enr, ch)
    Ds = sum(len(g["direct"]) for g in gs)
    CT = sum(cnt[g] for g in T)
    return 4 * n + 3 * len(gs) + Ds + CT * (6 + 2 * (len(T) + 1).bit_length())


def declared(g):
    """44 7.1: aggregate always; collapse/hierarchy with collapsed true or visibility collapsed; hidden irrelevant."""
    if g["intent"] == "aggregate":
        if MUT.get("agg_needs_flag"):
            return g["collapsed"]
        return True
    if g["intent"] in ("collapse", "hierarchy"):
        if MUT.get("hidden_blocks") and g["visibility"] == "hidden":
            return False
        if MUT.get("no_vis_collapsed"):
            return g["collapsed"]
        if MUT.get("false_overrides") and g.get("collapsed_present_false"):
            return False
        return g["collapsed"] or g["visibility"] == "collapsed"
    return False


def _limits_prelude(budget, total_bytes):
    bud = L.check_budget(budget)
    if total_bytes > MAX_INPUT_BYTES:
        raise E("RESOURCE_LIMIT", "INPUT_BYTES")
    return bud


def _node_edge_limits(sc, bud):
    if len(sc["nodes"]) > min(bud["maxNodes"], MAX_NODES):
        raise E("RESOURCE_LIMIT", "NODE_LIMIT")
    if len(sc["edges"]) > min(bud["maxEdges"], MAX_EDGES):
        raise E("RESOURCE_LIMIT", "EDGE_LIMIT")


def enriched_group_catalog(scene_b, budget=None, verifier=None):
    """enrichedGroupCatalog (44 4.1, 6, 11, 12)."""
    bud = _limits_prelude(budget, len(scene_b))
    sc = (verifier or verify_enriched)(scene_b)
    _node_edge_limits(sc, bud)
    enr = sc["enr"]
    if enr is None:
        if 4 * len(sc["nodes"]) > bud["maxWork"]:
            raise E("RESOURCE_LIMIT", "WORK_LIMIT")
        return {"groups": [], "scene_sha256": sc["sha"]}
    gs = enr["groups"]
    W = w_igdm(sc, list(range(len(gs))))
    if W > bud["maxWork"] and not MUT.get("no_catalog_work"):
        raise E("RESOURCE_LIMIT", "WORK_LIMIT")
    ch = children_lists(enr)
    entries, count, total = [], 0, 0
    for i, g in enumerate(gs):
        e = {"eligible": False, "id": g["id"], "intent": g["intent"], "seeded": False}
        if g["intent"] == "hull" and not MUT.get("hull_eligible"):
            e["reason"] = "HULL"
            if MUT.get("count_hulls"):
                count += 1
                if count > MAX_GROUPS:
                    raise E("RESOURCE_LIMIT", "GROUP_LIMIT")
            entries.append((e, None))
            continue
        ls = leaf_set(enr, ch, i)
        if len(ls) < 2 and not MUT.get("one_leaf"):
            e["reason"] = "SINGLE_LEAF"
            entries.append((e, None))
            continue
        count += 1
        if count > MAX_GROUPS:
            raise E("RESOURCE_LIMIT", "GROUP_LIMIT")
        total += len(ls)
        if (total >= MAX_MEMBER_ENTRIES) if MUT.get("member_ge") else (total > MAX_MEMBER_ENTRIES):
            raise E("RESOURCE_LIMIT", "MEMBER_LIMIT")
        e["eligible"] = True
        e["seeded"] = declared(g) and g["intent"] != "hull"
        entries.append((e, ls))
    hsh = sha(sc["projection"]) if MUT.get("proj_hash") else sc["sha"]
    out = []
    for e, ls in entries:
        if ls is not None:
            e["members"] = [sc["nodes"][x] for x in ls]
            e["agg"] = agg_id(hsh, [sc["nodes"][x] for x in sorted(ls)])[0]
        out.append(e)
    return {"groups": out, "scene_sha256": sc["sha"]}


# ===================================================================================== 44 section 7: initial state
def _judge_args(args):
    """args judged by emptyState's rules with 64 x "0" placeholder hashes (44 section 12): the candidate state object,
    numbers still as JSON tokens, goes through lodlib's state schema check, then THRESHOLD_ORDER."""
    cand = Obj()
    cand["collapsed"] = []
    if "edge_policy" in args:
        cand["edge_policy"] = args["edge_policy"]
    if "label_policy" in args:
        cand["label_policy"] = args["label_policy"]
    cand["layout_sha256"] = "0" * 64
    cand["lod"] = "IGLOD/1"
    cand["pinned"] = []
    cand["scene_sha256"] = "0" * 64
    if "zoom_milli" in args:
        cand["zoom_milli"] = args["zoom_milli"]
    L._check_object("top", cand, top=True)
    st = plain(cand)
    lp = st["label_policy"]
    if lp["short_zoom_milli"] > lp["full_zoom_milli"] or lp["short_degree"] > lp["full_degree"]:
        raise E("INVALID_POLICY", "THRESHOLD_ORDER")
    return st


def initial_enriched_lod_state(scene_b, layout_b, args, budget=None):
    """initialEnrichedLODState (44 7.2, 12). `args` as parsed from a raw JSON call file (numbers as tokens)."""
    if not isinstance(args, dict):
        if not MUT.get("no_args_check"):
            raise E("INVALID_LOD", "SCHEMA")
        args = Obj()
    if MUT.get("args_late"):
        bud = _limits_prelude(budget, len(scene_b) + len(layout_b))
        sc, lay, pos, lay_sha = bind("enriched", scene_b, layout_b)
        st0 = _judge_args(args)
    else:
        bud = L.check_budget(budget)
        st0 = _judge_args(args)
        if len(scene_b) + len(layout_b) > MAX_INPUT_BYTES:
            raise E("RESOURCE_LIMIT", "INPUT_BYTES")
        sc, lay, pos, lay_sha = bind("core" if MUT.get("init_core") else "enriched", scene_b, layout_b)
    _node_edge_limits(sc, bud)
    enr = sc["enr"]
    lists = []
    if enr is not None:
        gs = enr["groups"]
        cand = [i for i, g in enumerate(gs) if g["intent"] in ("collapse", "hierarchy", "aggregate") and declared(g)]
        ch = children_lists(enr)
        T = cand
        if MUT.get("work_seeded"):
            T = [i for i in cand if len(leaf_set(enr, ch, i)) >= 2]
        if w_igdm(sc, T) > bud["maxWork"]:
            raise E("RESOURCE_LIMIT", "WORK_LIMIT")
        for i in cand:
            ls = leaf_set(enr, ch, i)
            if len(ls) >= 2 or MUT.get("one_leaf"):
                lists.append((ls, gs[i]))
    else:
        if 4 * len(sc["nodes"]) > bud["maxWork"]:
            raise E("RESOURCE_LIMIT", "WORK_LIMIT")
    if MUT.get("no_assemble"):
        groups = [x[0] for x in lists]
    else:
        # the declared catalog: sorted, deduplicated, then GROUP_LIMIT, MEMBER_LIMIT, OVERLAPPING_GROUPS, DEPTH_LIMIT
        uniq = sorted({tuple(x[0]) for x in lists})
        groups = [list(g) for g in uniq]
        if len(groups) > MAX_GROUPS:
            raise E("RESOURCE_LIMIT", "GROUP_LIMIT")
        if sum(len(g) for g in groups) > MAX_MEMBER_ENTRIES:
            raise E("RESOURCE_LIMIT", "MEMBER_LIMIT")
        if MUT.get("skip_overlap"):
            keep = []
            for g in groups:
                try:
                    L.paint(keep + [g], len(sc["nodes"]))
                    keep.append(g)
                except LODErr:
                    pass
            groups = keep
        parent, depth, owner = L.paint(groups, len(sc["nodes"]))
        if depth and max(depth) > MAX_AGG_DEPTH:
            raise E("RESOURCE_LIMIT", "DEPTH_LIMIT")
    st = {"collapsed": [], "label_policy": st0["label_policy"], "layout_sha256": lay_sha, "lod": "IGLOD/1", "pinned": [],
          "scene_sha256": sc["sha"], "zoom_milli": st0["zoom_milli"]}
    if "edge_policy" in st0:
        st["edge_policy"] = st0["edge_policy"]
    gl = []
    for g in groups:
        o = {"members": [sc["nodes"][x] for x in g]}
        if MUT.get("label"):
            src = [x[1] for x in lists if x[0] == g]
            if src and src[0].get("display_label") is not None:
                o["label"] = src[0]["display_label"]
        gl.append(o)
    if MUT.get("no_assemble"):
        st = L.replace_groups(st, gl)
        return st
    st = _replace_groups_unsized(st, gl)
    if len(cjb(st)) > MAX_STATE_BYTES and not MUT.get("no_state_bytes"):
        raise E("RESOURCE_LIMIT", "STATE_BYTES")
    return st


def _replace_groups_unsized(st, gl):
    """lodlib's replace_groups re-verifies through verify_state, which also applies MAX_STATE_BYTES (the standalone
    verifier's size limit); replaceGroups itself checks no byte length (44 7.2), so the size limit of verify_state is
    lifted for this one call and the size check of initialEnrichedLODState is made last, as 44 7.2 orders it."""
    old = L.MAX_STATE_BYTES
    L.MAX_STATE_BYTES = 1 << 62
    try:
        return L.replace_groups(st, gl)
    finally:
        L.MAX_STATE_BYTES = old


# ===================================================================================== 44 section 8: level filter, declared hidden
def level_ok(v):
    """44 12: a level that is not a number, NaN, not a safe integer, negative, -0 or above 1024 is INVALID_LEVEL. Judged on the
    JSON token (16.2): `-0` is negative zero; a fractional token is not an integer; an integral non-integer spelling such as
    1.0 is the integer a JavaScript reader makes of it (AMBIGUITIES C-05)."""
    if not isinstance(v, Tok):
        return None
    try:
        d = Decimal(v.s)
    except InvalidOperation:
        return None
    if v.s.startswith("-"):
        if MUT.get("level_range") and d == -1:
            return -1
        return None
    if d != d.to_integral_value():
        return None
    k = int(d)
    if k > LEVEL_MAX and not (MUT.get("level_range") and k == LEVEL_MAX + 1):
        return None
    return k


def derive_level_filter(scene_b, level_tok, budget=None, verifier=None):
    """deriveLevelFilter (44 8.1, 12)."""
    late = MUT.get("level_late")
    if not late:
        lvl = level_ok(level_tok)
        if lvl is None:
            raise E("INVALID_POLICY", "INVALID_LEVEL")
    bud = _limits_prelude(budget, len(scene_b))
    sc = (verifier or verify_enriched)(scene_b)
    if late:
        lvl = level_ok(level_tok)
        if lvl is None:
            raise E("INVALID_POLICY", "INVALID_LEVEL")
    _node_edge_limits(sc, bud)
    enr = sc["enr"]
    out = {"edges": [], "groups": [], "level": lvl, "lod_level": "IGLOD-LEVEL/1", "nodes": [], "scene_sha256": sc["sha"]}
    if enr is None:
        return out
    below = (lambda x: x >= lvl) if MUT.get("ge") else (lambda x: x > lvl)
    nodes = [i for i, x in enumerate(enr["node_lod"]) if below(x)]
    if MUT.get("cascade"):
        ch = children_lists(enr)
        s = set(nodes)
        for gi, g in enumerate(enr["groups"]):
            if below(g["lod_min"]) and g["intent"] != "hull":
                s |= set(leaf_set(enr, ch, gi))
        nodes = sorted(s)
    if MUT.get("filter_hidden"):
        nodes = sorted(set(nodes) | {i for i, v in enumerate(enr.get("node_vis", [])) if v == "hidden"})
    out["nodes"] = [sc["nodes"][i] for i in nodes]
    ns = set(nodes)
    idx = {ref_key(r): i for i, r in enumerate(sc["nodes"])}
    for j, e in enumerate(sc["edges"]):
        if below(enr["edge_lod"][j]) or (MUT.get("edge_endpoint") and (idx[ref_key(e["src"])] in ns or idx[ref_key(e["tgt"])] in ns)):
            out["edges"].append(e["ref"])
    out["groups"] = [g["id"] for g in enr["groups"] if below(g["lod_min"])]
    return out


def derive_declared_hidden(scene_b, budget=None, verifier=None):
    """deriveDeclaredHidden (44 8.3, OD-48 (b), OD-54 (a1), OD-55 (b)): one memoized pass hidden(g) = own(g) or hidden(parent(g)),
    then the direct members of hidden groups, scene order."""
    if MUT.get("hidden_verify_first"):
        if len(scene_b) > MAX_INPUT_BYTES:
            raise E("RESOURCE_LIMIT", "INPUT_BYTES")
        sc = (verifier or verify_enriched)(scene_b)
        bud = L.check_budget(budget)
    else:
        bud = _limits_prelude(budget, len(scene_b))
        sc = (verifier or verify_enriched)(scene_b)
    _node_edge_limits(sc, bud)
    out = {"groups": [], "lod_hidden": "IGLOD-HIDDEN/1", "nodes": [], "scene_sha256": sc["sha"]}
    enr = sc["enr"]
    if enr is None:
        return out
    gs = enr["groups"]
    memo = [None] * len(gs)
    for i in range(len(gs)):
        path, x = [], i
        while x >= 0 and memo[x] is None:
            path.append(x)
            x = gs[x]["parent"]
        val = False if x < 0 else memo[x]
        for y in reversed(path):
            own = gs[y]["visibility"] == "hidden"
            if MUT.get("hidden_self_only"):
                memo[y] = own
                continue
            if MUT.get("hidden_skip_hull") and gs[y]["intent"] == "hull":
                val = own
            else:
                val = val or own
            memo[y] = val
    hg = [i for i in range(len(gs)) if memo[i]]
    out["groups"] = [gs[i]["id"] for i in hg]
    if MUT.get("hidden_leafset"):
        ch = children_lists(enr)
        ns = set()
        for i in range(len(gs)):
            if gs[i]["visibility"] == "hidden":
                ns |= set(gs[i]["direct"]) if gs[i]["intent"] == "hull" else set(leaf_set(enr, ch, i))
    elif MUT.get("hidden_direct_only"):
        ns = {v for i in range(len(gs)) if gs[i]["visibility"] == "hidden" for v in gs[i]["direct"]}
    else:
        ns = {v for i in hg for v in gs[i]["direct"]}
    if MUT.get("visible_unhides"):
        ns -= {v for g in gs if g["visibility"] == "visible" for v in g["direct"]}
    if MUT.get("member_visible_overrides"):
        ns = {v for v in ns if enr["node_vis"][v] != "visible"}
    if MUT.get("own_hidden_listed"):
        ns |= {i for i, v in enumerate(enr["node_vis"]) if v == "hidden"}
    if MUT.get("own_hidden_dropped"):
        ns = {v for v in ns if enr["node_vis"][v] != "hidden"}
    out["nodes"] = [sc["nodes"][i] for i in sorted(ns)]
    return out


# ===================================================================================== 44 section 13: aggregateGlyphs (H-2)
def aggregate_glyphs(view, catalog, hidden, filt, base):
    """aggregateGlyphs: drawn iff (G1) some leaf is not in B and (G2) M(a) is empty or some mapped group is neither hidden by
    declaration nor below the level. Errors: view shape, base shape, then any scene_sha256 other than the view's."""
    L.view_shape(view)
    if not isinstance(base, dict) or "nodes" not in base or not isinstance(base["nodes"], list):
        raise E("INVALID_LOD", "SCHEMA")
    for r in base["nodes"]:
        if not isinstance(r, dict) or set(r) != {"id", "type"} or not isinstance(r["id"], str) or not isinstance(r["type"], str) \
                or not valid_id(r["id"]) or not valid_ident(r["type"]):
            raise E("INVALID_LOD", "SCHEMA")
    for o in (catalog, hidden, filt):
        if o["scene_sha256"] != view["scene_sha256"]:
            raise E("STATE_MISMATCH", "SCENE")
    B = {ref_key(r) for r in base["nodes"]}
    hid = set(hidden["groups"])
    low = set() if MUT.get("ignore_level") else set(filt["groups"])
    if MUT.get("ignore_declared"):
        hid = set()
    drawn, not_drawn = [], []
    for a in view["aggregates"]:
        Mg = [e["id"] for e in catalog["groups"] if e.get("eligible") and e.get("agg") == a["id"]]
        leaves = a["hidden"] + a.get("exposed", [])
        g1 = any(ref_key(r) not in B for r in leaves) or MUT.get("no_g1")
        if MUT.get("g2_every"):
            g2 = not Mg or all(g not in hid and g not in low for g in Mg)
        else:
            g2 = not Mg or any(g not in hid and g not in low for g in Mg)
        (drawn if (g1 and g2) else not_drawn).append(a["id"])
    return {"drawn": drawn, "not_drawn": not_drawn}
