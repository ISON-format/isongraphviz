#!/usr/bin/env python3
"""Independent oracle generator for fixtures/oracles-igl-igdm (DRAFT; design 40 rev 3, sections 5-8).

Python only (CPython 3.12 stdlib). No TypeScript produced any expected byte. Inputs, read-only:
the frozen corpora fixtures/oracles and fixtures/oracles-igl, the byte blocks printed in design 40
section 8 (tools/printed_blocks.py), and, for EF13 only, Core Python ison_graph.viz.compute_layout
1.4.1 from the sibling isongraph checkout, named by the environment variable ISON_GRAPH_PY_SRC
(<isongraph>/ison-graph/src), with the UTF-16 transcoding shim of fixtures/oracles-igl generation rule 2.

Usage (from the repository root):
    ISON_GRAPH_PY_SRC=<isongraph>/ison-graph/src python fixtures/oracles-igl-igdm/tools/make_corpus.py [--out DIR]
    python fixtures/oracles-igl-igdm/tools/make_sums.py [--out DIR]

Writes scenes/, positions/, layouts/, EXPECT.tsv and MUTANTS.tsv under DIR (default: the corpus
directory). README.md and AMBIGUITIES.md are hand-written and are not touched. Every derivation is
asserted against the frozen files and the printed blocks; a failed assertion stops the run and
writes nothing further. An expected file is never regenerated to make an implementation pass.
"""
import copy, hashlib, json, math, os, re, shutil, struct, sys

sys.dont_write_bytecode = True      # never leave caches in this corpus or in the sibling Core checkout

HERE = os.path.dirname(os.path.abspath(__file__))
CORPUS = os.path.dirname(HERE)                         # fixtures/oracles-igl-igdm
FIXTURES = os.path.dirname(CORPUS)
ORACLES = os.path.join(FIXTURES, "oracles")            # frozen IGS/1 oracles (read-only)
IGL = os.path.join(FIXTURES, "oracles-igl")            # frozen IGL/1 oracles (read-only)
sys.path.insert(0, HERE)
from printed_blocks import E1_TEXT, EF01_TEXT, S12X_TEXT, EX05_TEXT   # noqa: E402

# ----------------------------------------------------------------------------------------------
# Primitives: IGS-CJ/1 and IGL-CJ/1 writers, NodeRef/2 order, the IGL/1 section 4 quantizer
# ----------------------------------------------------------------------------------------------
MAX_SAFE = 2 ** 53 - 1


def _str(s):
    s.encode("utf-8")                                  # raises on a lone surrogate
    return json.dumps(s, ensure_ascii=False)           # escapes " \ \b \t \n \f \r, other C0 as \u00xx lowercase


def cj(v, signed=False):
    """IGS-CJ/1 (signed=False) or IGL-CJ/1 (signed=True): keys by UTF-16 code units, compact, arrays as given."""
    if isinstance(v, bool):
        return "true" if v else "false"
    if isinstance(v, int):
        if (v < 0 and not signed) or abs(v) > MAX_SAFE:
            raise ValueError("integer outside the canonical domain: %r" % v)
        return str(v)
    if isinstance(v, str):
        return _str(v)
    if isinstance(v, list):
        return "[" + ",".join(cj(x, signed) for x in v) + "]"
    if isinstance(v, dict):
        keys = sorted(v, key=lambda k: k.encode("utf-16-be"))
        return "{" + ",".join(_str(k) + ":" + cj(v[k], signed) for k in keys) + "}"
    raise TypeError("not in the canonical domain: %r" % type(v))


def scene_bytes(obj):
    return cj(obj).encode("utf-8")


def layout_bytes(obj):
    return cj(obj, signed=True).encode("utf-8")


def sha(b):
    return hashlib.sha256(b).hexdigest()


def node_key(ref):
    """NodeRef/2 (IGS/1 section 5.5): type by UTF-8 bytes; INT64 ids (numeric) before STRING ids (UTF-8 bytes)."""
    i = ref["id"]
    if i.startswith("i:"):
        return (ref["type"].encode("utf-8"), 0, int(i[2:]), b"")
    return (ref["type"].encode("utf-8"), 1, 0, i[2:].encode("utf-8"))


def edge_key(e):
    r = e["ref"]
    return (node_key(r["src"]), r["rel"].encode("utf-8"), node_key(r["tgt"]), r["ord"].encode("utf-8"))


def u16(s):
    return s.encode("utf-16-be")                       # byte order of UTF-16BE = UTF-16 code-unit order


def processing_order(nodes):
    """igl-force/1 processing order P (IGL/1 section 7.1): (ref.type, label) in UTF-16 code units."""
    return sorted(nodes, key=lambda n: (u16(n["ref"]["type"]), u16(n["label"])))


def quantize(v):
    """IGL/1 section 4 rule 2: q(v) = floor(s) + (s - floor(s) >= 0.5 ? 1 : 0), s = v * 1000 in binary64."""
    if isinstance(v, bool) or not isinstance(v, (int, float)):
        raise TypeError(v)
    v = float(v)
    if not math.isfinite(v):
        raise ValueError("not finite")
    s = v * 1000.0
    f = math.floor(s)
    q = f + (1 if s - f >= 0.5 else 0)
    if abs(q) > MAX_SAFE:
        raise ValueError("out of range")
    return 0 if q == 0 else q                          # -0 normalized to 0


CORE = {"height": 600, "iterations": 170, "margin": 60, "seed": 42, "width": 900}   # Core's defaults, seed 42 (F01)


def FORCE(cfg):
    return {"algorithm": "igl-force/1", "config": dict(cfg), "family": "FORCE"}


FIXED = {"algorithm": "igl-fixed/1", "config": {}, "family": "FIXED"}


def layout_obj(scene_sha, nodes, policy):
    return {"address_scheme": "igs-addr/1", "igl": "IGL/1", "nodes": sorted(nodes, key=lambda n: node_key(n["ref"])),
            "policy": copy.deepcopy(policy), "scale": 1000, "scene_sha256": scene_sha}


def replace_hash(text_bytes, old, new):
    t = text_bytes.decode("utf-8")
    tail = '"scene_sha256":"%s"}' % old
    assert t.endswith(tail), "scene_sha256 is not the trailing key"
    return (t[: -len(tail)] + '"scene_sha256":"%s"}' % new).encode("utf-8")


# ----------------------------------------------------------------------------------------------
# igs-igdm/1 (design 39 rev 7 sections 6.1-6.9, 6.11): canonical form, projection, self-checks
# ----------------------------------------------------------------------------------------------
TOP_EXT = ("extensions", "enrichments", "groups", "layout_intent")
RESERVED_OBJ = ("display_label", "role", "emphasis", "badge", "ring", "visibility", "lod_min", "interaction", "a11y_text", "a11y_role")
ROLE = {"neutral", "active", "inactive", "selected", "warning", "negative", "positive", "info", "emphasis-high", "emphasis-low"}
X_TOKEN = re.compile(r"x-[a-z0-9-]+\Z")
HEX64 = re.compile(r"[0-9a-f]{64}\Z")
KEY_TOKEN = re.compile(r"[A-Za-z0-9][A-Za-z0-9._-]{0,63}\Z")
RANK = re.compile(r"(0|[1-9][0-9]*)\Z")
R0 = {"igdm_payload_sha256": "0" * 64, "kind": "IGDC/1", "payload_sha256": hashlib.sha256(b"").hexdigest()}
assert R0["payload_sha256"] == "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"


def canonical_enriched(obj):
    """Re-canonicalization of 39 section 6.11 step 3 for the scenes authored here (orders arrays; omission rules)."""
    s = copy.deepcopy(obj)
    s["nodes"].sort(key=lambda n: node_key(n["ref"]))
    s["edges"].sort(key=edge_key)
    if "enrichments" in s:
        s["enrichments"].sort(key=lambda r: (r["kind"].encode("utf-8"), r["payload_sha256"].encode("utf-8")))
    if "groups" in s:
        s["groups"].sort(key=lambda g: g["id"].encode("utf-8"))
        for g in s["groups"]:
            g["members"].sort(key=node_key)
        if not s["groups"]:
            del s["groups"]
    if "layout_intent" in s:
        li = s["layout_intent"]
        if "nodes" in li:
            li["nodes"] = [e for e in li["nodes"] if "rank" in e or "anchor" in e]
            li["nodes"].sort(key=lambda e: node_key(e["ref"]))
            if not li["nodes"]:
                del li["nodes"]
        if not li:
            del s["layout_intent"]
    for o in s["nodes"] + s["edges"]:
        if o.get("interaction") == {}:
            del o["interaction"]
    return scene_bytes(s)


def project(obj):
    """39 section 6.11 step 4: delete the extension's top-level names and the ten reserved node/edge keys; canonicalize."""
    s = copy.deepcopy(obj)
    for k in TOP_EXT:
        s.pop(k, None)
    for o in s["nodes"] + s["edges"]:
        for k in RESERVED_OBJ:
            o.pop(k, None)
    return scene_bytes(s)


def _check_hint(where, key, v, edge):
    if key in ("display_label", "a11y_text"):
        assert isinstance(v, str) and v, where
    elif key in ("role", "ring", "a11y_role"):
        assert not (edge and key != "role"), where + " RESERVED_FIELD on an edge"
        assert isinstance(v, str) and (v in ROLE or X_TOKEN.match(v)), where
    elif key == "emphasis":
        assert v in ("none", "low", "medium", "high"), where
    elif key == "badge":
        assert not edge, where
        assert isinstance(v, str) and 1 <= len(v) <= 16 and not any(ord(c) < 0x20 or 0x7F <= ord(c) <= 0x9F for c in v), where
    elif key == "visibility":
        assert v in ("visible", "collapsed", "hidden"), where
    elif key == "lod_min":
        assert isinstance(v, int) and not isinstance(v, bool) and 0 <= v <= 1024, where
    elif key == "interaction":
        allowed = ("selectable", "focusable") if edge else ("selectable", "focusable", "expandable", "drilldown")
        assert isinstance(v, dict) and v and all(k in allowed and isinstance(b, bool) for k, b in v.items()), where


def self_check_enriched(b, source_bytes):
    """The author's own acceptance check of a positive authored scene (the normative check is the third-party
    verifyEnrichedScene run of design 40 section 6.1). Returns the projection bytes."""
    s = json.loads(b.decode("utf-8"))
    assert canonical_enriched(s) == b, "not canonical"
    assert s["extensions"] == ["igs-igdm/1"]
    assert len(s["enrichments"]) == 1 and set(s["enrichments"][0]) == {"igdm_payload_sha256", "kind", "payload_sha256"}
    r = s["enrichments"][0]
    assert r["kind"] == "IGDC/1" and HEX64.match(r["payload_sha256"]) and HEX64.match(r["igdm_payload_sha256"])
    proj = project(s)
    assert proj == source_bytes, "projection differs from the source scene"
    refs = {node_key(n["ref"]) for n in s["nodes"]}
    for n in s["nodes"]:
        for k in RESERVED_OBJ:
            if k in n:
                _check_hint("node %s.%s" % (n["ref"]["id"], k), k, n[k], False)
    for e in s["edges"]:
        for k in RESERVED_OBJ:
            if k in e:
                _check_hint("edge.%s" % k, k, e[k], True)
    groups = s.get("groups", [])
    ids = [g["id"] for g in groups]
    assert len(ids) == len(set(ids))
    excl = {}
    for g in groups:
        assert set(g) <= {"id", "intent", "members", "parent", "display_label", "role", "collapsed", "visibility", "lod_min", "a11y_text"}
        assert KEY_TOKEN.match(g["id"]) and g["intent"] in ("hull", "hierarchy", "collapse", "aggregate")
        assert "parent" not in g, "no authored scene uses parent"
        mk = [node_key(m) for m in g["members"]]
        assert len(mk) == len(set(mk)) and all(k in refs for k in mk) and g["members"], "member rule"
        if g["intent"] in ("collapse", "aggregate"):
            for k in mk:
                assert k not in excl, "COLLAPSE_EXCLUSIVITY"
                excl[k] = g["id"]
    hier = {}
    for g in groups:
        if g["intent"] == "hierarchy":
            for m in g["members"]:
                hier.setdefault(node_key(m), []).append(g["id"])
    assert all(len(v) == 1 for v in hier.values()), "HIERARCHY_CHAIN (no parent links are authored)"
    li = s.get("layout_intent")
    if li is not None:
        assert set(li) <= {"family", "direction", "stability", "nodes"} and li
        if "family" in li:
            assert li["family"] in ("force", "layered", "radial", "grid", "geographic", "manual") or X_TOKEN.match(li["family"])
        if "direction" in li:
            assert "family" in li and li["direction"] in ("TB", "BT", "LR", "RL")
        if "stability" in li:
            assert li["stability"] in ("stable", "free")
        lk = [node_key(e["ref"]) for e in li.get("nodes", [])]
        assert len(lk) == len(set(lk)) and all(k in refs for k in lk)
        for e in li.get("nodes", []):
            assert set(e) <= {"ref", "rank", "anchor"} and ("rank" in e or "anchor" in e)
            if "rank" in e:
                assert isinstance(e["rank"], str) and RANK.match(e["rank"]) and int(e["rank"]) <= 2 ** 63 - 1
            if "anchor" in e:
                assert isinstance(e["anchor"], bool)
    return proj


# ----------------------------------------------------------------------------------------------
# Core Python (EF13 only)
# ----------------------------------------------------------------------------------------------
def core_force_nodes(scene, cfg):
    src = os.environ.get("ISON_GRAPH_PY_SRC")
    if not src:
        sys.exit("ISON_GRAPH_PY_SRC is not set: point it at <isongraph>/ison-graph/src (Core Python 1.4.1); needed for EF13 only")
    if src not in sys.path:
        sys.path.insert(0, src)
    from ison_graph import ISONGraph                    # read-only import of Core Python
    from ison_graph.viz import compute_layout

    def tr(s):     # UTF-16 transcoding shim (fixtures/oracles-igl README generation rule 2)
        b = s.encode("utf-16-le", "surrogatepass")
        return "".join(chr(u) for u in struct.unpack("<%dH" % (len(b) // 2), b))

    def pid(wire):
        return int(wire[2:]) if wire.startswith("i:") else tr(wire[2:])

    g = ISONGraph("g", directed=scene["graph"]["directed"])
    back = {}
    for n in scene["nodes"]:
        t, i = tr(n["ref"]["type"]), pid(n["ref"]["id"])
        g.add_node(t, i)
        back[(t, i)] = n["ref"]
    for e in scene["edges"]:
        r = e["ref"]
        g.add_edge(r["rel"], (tr(r["src"]["type"]), pid(r["src"]["id"])), (tr(r["tgt"]["type"]), pid(r["tgt"]["id"])))
    lay = compute_layout(g, width=cfg["width"], height=cfg["height"], iterations=cfg["iterations"], seed=cfg["seed"], margin=cfg["margin"])
    assert len(lay) == len(scene["nodes"])
    return [{"ref": back[k], "x": quantize(v[0]), "y": quantize(v[1])} for k, v in lay.items()]


# ----------------------------------------------------------------------------------------------
# Output
# ----------------------------------------------------------------------------------------------
OUT = CORPUS
GENERATED_DIRS = ("scenes", "positions", "layouts")
GENERATED_FILES = ("EXPECT.tsv", "MUTANTS.tsv")


def put(rel, data):
    p = os.path.join(OUT, *rel.split("/"))
    os.makedirs(os.path.dirname(p), exist_ok=True)
    with open(p, "wb") as f:
        f.write(data if isinstance(data, bytes) else data.encode("utf-8"))


def get(path):
    with open(path, "rb") as f:
        return f.read()


def frozen(rel):                 # a path as written in EXPECT.tsv (relative to the corpus directory) -> bytes
    return get(os.path.normpath(os.path.join(CORPUS, *rel.split("/"))))


SCENES = {}                      # name -> (path in EXPECT.tsv, bytes)


def emit_scene(name, b):
    rel = "scenes/%s.scene.json" % name
    put(rel, b)
    put("scenes/%s.scene.sha256" % name, sha(b) + "\n")
    SCENES[name] = (rel, b)
    return b


def emit_layout(lid, b):
    rel = "layouts/%s.layout.json" % lid
    put(rel, b)
    put("layouts/%s.layout.sha256" % lid, sha(b) + "\n")
    return rel


def jcompact(o):
    return json.dumps(o, sort_keys=True, separators=(",", ":"), ensure_ascii=False)


ROWS = []


def row(rid, group, op, scene="-", layout="-", inp="-", expected="-", error="-", note="-"):
    if not isinstance(inp, str):
        inp = jcompact(inp)
    for c in (rid, group, op, scene, layout, inp, expected, error, note):
        assert c and "\t" not in c and "\n" not in c, (rid, c)
    assert error == "-" or expected == "-", rid
    ROWS.append((rid, group, op, scene, layout, inp, expected, error, note))


# ----------------------------------------------------------------------------------------------
# Scene construction helpers
# ----------------------------------------------------------------------------------------------
def load(b):
    return json.loads(b.decode("utf-8"))


def base_enriched(src_bytes):
    s = load(src_bytes)
    s["extensions"] = ["igs-igdm/1"]
    s["enrichments"] = [dict(R0)]
    return s


def node_by_id(s, wid, wtype=None):
    hits = [n for n in s["nodes"] if n["ref"]["id"] == wid and (wtype is None or n["ref"]["type"] == wtype)]
    assert len(hits) == 1, wid
    return hits[0]


def wref(wid, wtype):
    return {"id": wid, "type": wtype}


def main():
    global OUT
    args = sys.argv[1:]
    if args[:1] == ["--out"] and len(args) == 2:
        OUT = os.path.abspath(args[1])
    elif args:
        sys.exit("usage: make_corpus.py [--out DIR]")
    for d in GENERATED_DIRS:
        shutil.rmtree(os.path.join(OUT, d), ignore_errors=True)
    for f in GENERATED_FILES:
        p = os.path.join(OUT, f)
        if os.path.exists(p):
            os.remove(p)

    O1 = "../oracles/o1-basic.scene.json"
    O4 = "../oracles/o4-undirected.scene.json"
    ig = lambda p: "../oracles-igl/" + p                                     # noqa: E731
    o1 = frozen(O1)
    assert len(o1) == 504 and sha(o1) == "e8a4357a01a4f47f46a18b8f1c22c15a9f8c26cb06ed6b31588cd5c11407a1dc"
    checks = []

    # ------------------------------------------------------------------ E1 (section 8.1) and variants
    s = base_enriched(o1)
    n1, ann = node_by_id(s, "i:1"), node_by_id(s, "s:ann")
    n1.update(display_label="One", badge="7", role="x-vip")
    ann["emphasis"] = "high"
    s["edges"][0]["role"] = "active"
    s["groups"] = [{"id": "g1", "intent": "hull", "members": [wref("i:1", "person"), wref("s:ann", "person")]}]
    s["layout_intent"] = {"direction": "LR", "family": "layered", "nodes": [{"anchor": True, "ref": wref("s:ann", "person")}]}
    E1 = scene_bytes(s)
    E1_obj = s
    assert E1 == E1_TEXT.encode("ascii"), "E1 differs from the block printed in design 40 section 8.1"
    assert len(E1) == 1050 and sha(E1) == "f1e7b67c94cc481a6840bd7c36f658af84bbbfeea05cd89e02a22758325a305c"
    assert self_check_enriched(E1, o1) == o1
    emit_scene("E1", E1)
    checks.append("E1 = printed block, 1,050 bytes, f1e7b67c...305c; projection = O1")

    s = copy.deepcopy(E1_obj); node_by_id(s, "i:1")["badge"] = "8"
    E1b = scene_bytes(s); self_check_enriched(E1b, o1)
    assert len(E1b) == 1050 and sha(E1b) == "6d2c59e2990dc9d57f02b658f8d7528b7db8caaca76ae40470be4c06592aab80"
    emit_scene("E1b", E1b)
    s = copy.deepcopy(E1_obj); s["layout_intent"]["direction"] = "TB"
    E1c = scene_bytes(s); self_check_enriched(E1c, o1)
    assert len(E1c) == 1050 and sha(E1c) == "a9d7186269fdf5847c65b428bd87cb28c82d0e0daff7b5fa6b520f2b07bb0b95"
    emit_scene("E1c", E1c)
    checks.append("E1b 6d2c59e2..., E1c a9d71862... as printed in section 8.1")

    # ------------------------------------------------------------------ E2-E10 (section 6.3)
    o4 = frozen(O4)
    s = base_enriched(o4)
    loops = [e for e in s["edges"] if e["ref"]["src"] == e["ref"]["tgt"]]
    assert len(loops) == 1 and loops[0]["ref"]["src"] == wref("i:2", "p")
    loops[0]["role"] = "active"
    s["groups"] = [{"id": "h", "intent": "hierarchy", "members": [n["ref"] for n in s["nodes"]]}]
    emit_scene("E2", scene_bytes(s)); self_check_enriched(SCENES["E2"][1], o4)

    parity5 = frozen(ig("scenes/parity5.scene.json"))
    s = base_enriched(parity5)
    for n in s["nodes"]:
        n.update(visibility="collapsed", lod_min=3, interaction={"selectable": False})
    emit_scene("E3", scene_bytes(s)); self_check_enriched(SCENES["E3"][1], parity5)

    mixed20 = frozen(ig("scenes/mixed20.scene.json"))
    s = base_enriched(mixed20)
    assert len(s["nodes"]) == 20
    P = processing_order(s["nodes"])
    rank, anchor = {}, {}
    for k, n in enumerate(P):
        n["display_label"] = "d%02d" % (19 - k)
        rank[node_key(n["ref"])] = str(19 - k)
        anchor[node_key(n["ref"])] = k in (0, 19)
    entries = []
    for n in s["nodes"]:                                  # NodeRef order
        e = {"rank": rank[node_key(n["ref"])], "ref": n["ref"]}
        if anchor[node_key(n["ref"])]:
            e["anchor"] = True
        entries.append(e)
    s["layout_intent"] = {"family": "radial", "nodes": entries, "stability": "stable"}
    s["groups"] = [{"id": "all", "intent": "hull", "members": [n["ref"] for n in s["nodes"]]},
                   {"id": "pair", "intent": "collapse", "members": [n["ref"] for n in s["nodes"][:2]]}]
    s["nodes"][0]["role"] = "x-test"
    E4 = scene_bytes(s)
    self_check_enriched(E4, mixed20)
    assert len(E4) == 8536 and sha(E4).startswith("8a14fe98") and sha(E4).endswith("5d65"), (len(E4), sha(E4))
    emit_scene("E4", E4)
    checks.append("E4 = 8,536 bytes, 8a14fe98...5d65 (design 40 Appendix A); projection = mixed20")
    p0 = node_by_id(s, P[0]["ref"]["id"], P[0]["ref"]["type"])
    assert p0["display_label"] == "d19"
    p0["display_label"] = "e19"
    emit_scene("E4b", scene_bytes(s)); self_check_enriched(SCENES["E4b"][1], mixed20)

    empty = frozen(ig("scenes/empty.scene.json"))
    emit_scene("E5", scene_bytes(base_enriched(empty))); self_check_enriched(SCENES["E5"][1], empty)

    single = frozen(ig("scenes/single.scene.json"))
    s = base_enriched(single); s["nodes"][0].update(badge="1", ring="warning")
    emit_scene("E6", scene_bytes(s)); self_check_enriched(SCENES["E6"][1], single)

    uni = frozen(ig("scenes/unicode.scene.json"))
    s = base_enriched(uni)
    assert s["nodes"] == sorted(s["nodes"], key=lambda n: node_key(n["ref"])) and s["nodes"][0]["ref"]["id"] == "s:\ue000"
    s["nodes"][0]["display_label"] = "\U0001F600"
    emit_scene("E7", scene_bytes(s)); self_check_enriched(SCENES["E7"][1], uni)

    keyb = frozen(ig("scenes/keybound.scene.json"))
    s = base_enriched(keyb)
    for n in s["nodes"]:
        n["a11y_text"] = "k"
    emit_scene("E8", scene_bytes(s)); self_check_enriched(SCENES["E8"][1], keyb)

    for name, src in (("E9", "bind-a"), ("E9b", "bind-b")):
        b = frozen(ig("scenes/%s.scene.json" % src)); s = base_enriched(b)
        for n in s["nodes"]:
            n["emphasis"] = "high"
        emit_scene(name, scene_bytes(s)); self_check_enriched(SCENES[name][1], b)

    s18 = frozen(ig("scenes/S18.scene.json"))
    s = base_enriched(s18)
    for n in s["nodes"]:
        n["display_label"] = "long"
    emit_scene("E10", scene_bytes(s)); self_check_enriched(SCENES["E10"][1], s18)

    E_FROM_S = [("E11", "S01"), ("E12", "S02"), ("E13", "S03"), ("E14", "S04"), ("E15", "S05"), ("E16", "S06"), ("E17", "S07"), ("E18", "S14")]
    for name, src in E_FROM_S:
        b = frozen(ig("scenes/%s.scene.json" % src)); s = base_enriched(b)
        first = min(s["nodes"], key=lambda n: node_key(n["ref"]))
        assert first is s["nodes"][0]
        first["role"] = "info"
        emit_scene(name, scene_bytes(s)); self_check_enriched(SCENES[name][1], b)

    # ------------------------------------------------------------------ S12x (section 8.2, copied)
    S12x = S12X_TEXT.encode("ascii")
    assert len(S12x) == 1360 and sha(S12x) == "0ebc7a89b2e96c60ed95767ee9e206e7278c2d1088e291684e9e70c7b0ef38a6"
    S12x_obj = load(S12x)
    assert canonical_enriched(S12x_obj) == S12x
    S12x_proj = project(S12x_obj)
    assert len(S12x_proj) == 943 and sha(S12x_proj) == "a782186f90c0c104bd9b1f469c0229229ede11997a08d14c2d57104d254b5c81"
    self_check_enriched(S12x, S12x_proj)
    emit_scene("S12x", S12x)
    checks.append("S12x = printed block, 1,360 bytes, 0ebc7a89...38a6; projection 943 bytes a782186f...5c81")

    # ------------------------------------------------------------------ Z01-Z13 (one fault each)
    def z(name, mutate, base=None):
        o = copy.deepcopy(base if base is not None else E1_obj)
        mutate(o)
        emit_scene(name, scene_bytes(o))

    def li_nodes(o):
        return o["layout_intent"]["nodes"]
    z("Z01", lambda o: o.pop("enrichments"))
    z("Z02", lambda o: o.update(extensions=["igs-igdm/2"]))
    z("Z03", lambda o: o["edges"][0].update(badge="x"))
    z("Z04", lambda o: li_nodes(o)[0].update(rank=3))
    z("Z05", lambda o: o["groups"][0]["members"].append(wref("s:zed", "person")))
    z("Z06", lambda o: li_nodes(o).append({"rank": "1", "ref": wref("s:zed", "person")}))
    z("Z07", lambda o: o.update(groups=[]))
    z("Z08", lambda o: o["groups"][0]["members"].reverse())
    z("Z09", lambda o: node_by_id(o, "i:1").update(label="01"))

    def deep(o):
        v = 1
        for _ in range(65):
            v = [v]
        o["layout_intent"]["x-deep"] = v
    z("Z10", deep)
    z("Z11", lambda o: o["enrichments"].append({"igdm_payload_sha256": "0" * 64, "kind": "IGDC/1", "payload_sha256": "1" * 64}))
    z("Z12", lambda o: o.update(scene_sha256="0" * 64))
    E11_obj = load(SCENES["E11"][1])
    z("Z13", lambda o: o.update(groups=[{"id": "g", "intent": "hull", "members": [wref("s:zed", o["nodes"][0]["ref"]["type"])]}]), E11_obj)
    # Z05 is canonical and its projection is valid O1 (the fault is a step-5 fault only)
    z05 = load(SCENES["Z05"][1])
    assert canonical_enriched(z05) == SCENES["Z05"][1] and project(z05) == o1
    # Z13: canonical, projection = frozen S01 (the fault is a step-5 fault only)
    z13 = load(SCENES["Z13"][1])
    assert canonical_enriched(z13) == SCENES["Z13"][1] and project(z13) == frozen(ig("scenes/S01.scene.json"))
    # Z10 has exactly 65 nested arrays
    d, v = 0, load(SCENES["Z10"][1])["layout_intent"]["x-deep"]
    while isinstance(v, list):
        d, v = d + 1, v[0]
    assert d == 65 and v == 1

    # ------------------------------------------------------------------ EF: FORCE, derived from frozen F layouts
    sc = lambda name: SCENES[name][0]                                       # noqa: E731
    EF = [("EF01", "E1", "F01", CORE, O1), ("EF02", "E2", "F02", CORE, O4),
          ("EF03", "E3", "F03", CORE, ig("scenes/parity5.scene.json")),
          ("EF04", "E4", "F04", CORE, ig("scenes/mixed20.scene.json")),
          ("EF05", "E4", "F05", dict(CORE, seed=7), ig("scenes/mixed20.scene.json")),
          ("EF06", "E4", "F06", {"height": 300, "iterations": 60, "margin": 20, "seed": 42, "width": 400}, ig("scenes/mixed20.scene.json")),
          ("EF07", "E5", "F07", CORE, ig("scenes/empty.scene.json")),
          ("EF08", "E6", "F08", CORE, ig("scenes/single.scene.json")),
          ("EF09", "E7", "F09", CORE, ig("scenes/unicode.scene.json")),
          ("EF10", "E4", "F10", dict(CORE, iterations=0), ig("scenes/mixed20.scene.json")),
          ("EF11", "E8", "F13", CORE, ig("scenes/keybound.scene.json")),
          ("EF12", "E4b", "F04", CORE, ig("scenes/mixed20.scene.json"))]
    frozen_expect = {}
    with open(os.path.join(IGL, "EXPECT.tsv"), "rb") as f:
        lines = f.read().decode("utf-8").split("\n")
    assert lines[0] == "id\tgroup\tscene\tinput\texpected_layout\terror" and lines[-1] == ""
    for ln in lines[1:-1]:
        c = ln.split("\t")
        frozen_expect[c[0]] = c
    LAY = {}
    for lid, sname, fid, cfg, proj_path in EF:
        fz = frozen_expect[fid]
        assert json.loads(fz[3]) == cfg and fz[1] == "force"
        fb = frozen(ig(fz[4]))
        fo = load(fb)
        assert fo["policy"] == FORCE(cfg)
        sb = SCENES[sname][1]
        assert project(load(sb)) == frozen(proj_path), "projection of %s is not the scene of %s" % (sname, fid)
        assert sha(frozen(proj_path)) == fo["scene_sha256"]
        fo["scene_sha256"] = sha(sb)
        out = layout_bytes(fo)
        assert out == replace_hash(fb, sha(frozen(proj_path)), sha(sb)), lid       # strip law / textual derivation
        assert layout_bytes(load(fb)) == fb                                         # the author's writer reproduces the frozen bytes
        LAY[lid] = out
        row(lid, "EF", "force", sc(sname), "-", {"config": cfg}, emit_layout(lid, out), "-", "%s positions, %s hash" % (fid, sname))
    assert LAY["EF01"] == EF01_TEXT.encode("ascii") and len(LAY["EF01"]) == 398
    assert sha(LAY["EF01"]) == "6491f600ae4aa1ae8a7ff012d428d770680d0fca3ceb56557219c696776083cf"
    checks.append("EF01 = printed block, 398 bytes, 6491f600...83cf")
    assert all(min(n["x"], n["y"]) >= 60000 for n in load(LAY["EF04"])["nodes"])   # K05 premise (section 7)

    # EF13: Core Python on S12x's graph (positions read no presentation field), bound to the enriched hash
    nodes = core_force_nodes(S12x_obj, CORE)
    ef13 = layout_bytes(layout_obj(sha(S12x), nodes, FORCE(CORE)))
    ef13_proj = layout_bytes(layout_obj(sha(S12x_proj), core_force_nodes(load(S12x_proj), CORE), FORCE(CORE)))
    assert replace_hash(ef13, sha(S12x), sha(S12x_proj)) == ef13_proj               # strip law
    LAY["EF13"] = ef13
    row("EF13", "EF", "force", sc("S12x"), "-", {"config": CORE}, emit_layout("EF13", ef13), "-", "Core Python 1.4.1 on S12x, Core defaults seed 42")
    xcheck = {"i:1": (60000, 60000), "i:2": (293328, 60000), "i:3": (377328, 354586), "i:4": (601380, 540000), "i:5": (840000, 540000)}
    got = {n["ref"]["id"]: (n["x"], n["y"]) for n in load(ef13)["nodes"]}
    ef13_report = "EF13 %d bytes %s; projection-bound %s; design 40 section 8.2 cross-check (546 bytes, cf67a920...ab44, 8472c2ba...2d9e, positions): %s" % (
        len(ef13), sha(ef13), sha(ef13_proj),
        "AGREES" if (got == xcheck and len(ef13) == 546 and sha(ef13) == "cf67a920f5945f69d87ea73a499228f99a00e984be0aaee00697c1beddf3ab44"
                     and sha(ef13_proj) == "8472c2baa4802b49d81a6bf761779a2d67d575dab8ee7ba8057768ae836e2d9e") else "DIFFERS")
    checks.append(ef13_report)

    # ------------------------------------------------------------------ EL: generic computeEnrichedLayout
    row("EL01", "EL", "layout", sc("E1"), "-", {"policy": FORCE(CORE)}, "layouts/EF01.layout.json", "-", "F01 FORCE policy; bytes = EF01")
    row("EL02", "EL", "layout", sc("E1"), "-", {"policy": FIXED}, "-", "INVALID_POLICY/INPUT_REQUIRED", "FIXED policy refused by the generic producer")
    row("EL03", "EL", "layout", sc("E1"), "-", {"options": {"budget": {"maxNodes": 0}}, "policy": FIXED}, "-", "INVALID_POLICY/INVALID_BUDGET",
        "budget before the FIXED refusal (R-01)")

    # ------------------------------------------------------------------ EX: FIXED
    EX05_POS = [("i:1", 0, 0), ("i:2", 120.25, 37.5), ("i:3", 240.5, 75), ("i:4", 360.75, 112.5), ("i:5", 481, 150)]
    put("positions/EX05.positions.json", json.dumps([{"ref": wref(i, "n"), "x": x, "y": y} for i, x, y in EX05_POS], indent=1))
    put("positions/EO03.positions.json", "{}")
    EX = [("EX01", "E1", ig("fixed/X01.positions.json"), "X01", O1), ("EX02", "E1", ig("fixed/X02.positions.json"), "X02", O1),
          ("EX03", "E5", ig("fixed/X03.positions.json"), "X03", ig("scenes/empty.scene.json")),
          ("EX04", "E1", ig("fixed/X04.positions.json"), "X04", O1),
          ("EX05", "S12x", "positions/EX05.positions.json", None, None),
          ("EX06", "E10", ig("fixed/X05.positions.json"), "X05", ig("scenes/S18.scene.json"))]
    for lid, sname, ppath, fid, proj_path in EX:
        sb = SCENES[sname][1]
        pos_bytes = get(os.path.join(OUT, "positions", "EX05.positions.json")) if ppath.startswith("positions/") else frozen(ppath)
        pos = json.loads(pos_bytes.decode("utf-8"))
        nodes = [{"ref": {"id": p["ref"]["id"], "type": p["ref"]["type"]}, "x": quantize(p["x"]), "y": quantize(p["y"])} for p in pos]
        out = layout_bytes(layout_obj(sha(sb), nodes, FIXED))
        assert [n["ref"] for n in load(out)["nodes"]] == [n["ref"] for n in load(sb)["nodes"]]   # covers exactly the scene's nodes
        if fid is not None:
            fz = frozen_expect[fid]
            assert fz[1] == "fixed" and "../oracles-igl/" + fz[3] == ppath
            fb = frozen(ig(fz[4]))
            assert out == replace_hash(fb, sha(frozen(proj_path)), sha(sb)), lid     # strip law against the frozen X layout
            assert project(load(sb)) == frozen(proj_path)
        LAY[lid] = out
        row(lid, "EX", "fixed", sc(sname), "-", {"positions": ppath}, emit_layout(lid, out), "-",
            ("%s positions, %s hash" % (fid, sname)) if fid else "section 8.2 positions, S12x hash")
    assert LAY["EX05"] == EX05_TEXT.encode("ascii") and len(LAY["EX05"]) == 474
    assert sha(LAY["EX05"]) == "e121783abe459de35e8e612f3b8aca5187a715ef170b758c7dc85f8acc9afd71"
    assert sha(replace_hash(LAY["EX05"], sha(S12x), sha(S12x_proj))) == "616fac85f3e7cebedcc930ef5235bfc59bcce32bdf3d497a7bf924325f638e35"
    checks.append("EX05 = printed block, 474 bytes, e121783a...fd71; projection-bound 616fac85...8e35")

    # ------------------------------------------------------------------ EB: bindEnrichedLayout
    EF01 = "layouts/EF01.layout.json"
    F01 = ig("layouts/F01.layout.json")
    ef01 = load(LAY["EF01"])
    row("EB01", "EB", "bind", sc("E1"), EF01, "-", "bound", "-", "enriched layout binds to the enriched scene")
    row("EB02", "EB", "bind", sc("E1"), F01, "-", "-", "SCENE_MISMATCH/", "projection-bound layout (frozen F01) with the enriched scene")
    row("EB03", "EB", "bind", O1, EF01, "-", "-", "SCENE_MISMATCH/", "enriched-bound layout with the projection (frozen O1)")
    row("EB04", "EB", "bind", sc("E1b"), EF01, "-", "-", "SCENE_MISMATCH/", "hint-only difference: badge")
    row("EB05", "EB", "bind", sc("E1c"), EF01, "-", "-", "SCENE_MISMATCH/", "hint-only difference: layout_intent.direction")
    f12b = frozen(ig("layouts/F12.layout.json")); f12 = load(f12b)
    assert f12["scene_sha256"] == sha(frozen(ig("scenes/bind-b.scene.json")))
    f12["scene_sha256"] = sha(SCENES["E9b"][1])
    eb06 = layout_bytes(f12)
    assert eb06 == replace_hash(f12b, sha(frozen(ig("scenes/bind-b.scene.json"))), sha(SCENES["E9b"][1]))
    row("EB06", "EB", "bind", sc("E9"), emit_layout("EB06", eb06), "-", "-", "SCENE_MISMATCH/", "B01 analogue: frozen F12 bound to E9b, presented with E9")
    o = copy.deepcopy(ef01); o["nodes"] = [n for n in o["nodes"] if n["ref"]["id"] != "s:ann"]; assert len(o["nodes"]) == 1
    row("EB07", "EB", "bind", sc("E1"), emit_layout("EB07", layout_bytes(o)), "-", "-", "INCOMPLETE_LAYOUT/MISSING_NODE", "EF01 without s:ann")
    o = copy.deepcopy(ef01); o["nodes"].append({"ref": wref("s:zed", "person"), "x": 0, "y": 0})
    assert o["nodes"] == sorted(o["nodes"], key=lambda n: node_key(n["ref"]))
    row("EB08", "EB", "bind", sc("E1"), emit_layout("EB08", layout_bytes(o)), "-", "-", "INCOMPLETE_LAYOUT/UNKNOWN_NODE", "EF01 plus s:zed (last)")
    o = copy.deepcopy(ef01); node = [n for n in o["nodes"] if n["ref"]["id"] == "s:ann"][0]; node["ref"]["type"] = "persona"
    o["nodes"].sort(key=lambda n: node_key(n["ref"]))
    row("EB09", "EB", "bind", sc("E1"), emit_layout("EB09", layout_bytes(o)), "-", "-", "INCOMPLETE_LAYOUT/MISSING_NODE",
        "s:ann typed persona: missing and unknown, MISSING_NODE first (IGL/1 9.1(e))")
    o = copy.deepcopy(ef01); o["x-note"] = "exchanged"
    row("EB10", "EB", "bind", sc("E1"), emit_layout("EB10", layout_bytes(o)), "-", "bound", "-", "EF01 plus top-level x-note (exchanged artifact)")
    row("EB11", "EB", "bind", sc("E10"), "layouts/EX06.layout.json", "-", "bound", "-", "5,000-character id binds")
    row("EB12", "EB", "bind", sc("S12x"), "layouts/EX05.layout.json", "-", "bound", "-", "scene from the V1b pipeline")

    # ------------------------------------------------------------------ ES: scene verification
    ES_BIND = [("ES01", "Z01", "IGS:INVALID_SCENE/INVALID_ENRICHMENT", "no enrichments (the oracles-lod X02 shape)"),
               ("ES02", "Z02", "IGS:UNSUPPORTED_EXTENSION/", "extensions igs-igdm/2"),
               ("ES03", "Z03", "IGS:INVALID_SCENE/RESERVED_FIELD", "badge on an edge"),
               ("ES04", "Z04", "IGS:INVALID_SCENE/INVALID_HINT_VALUE", "numeric rank"),
               ("ES05", "Z05", "IGS:INVALID_SCENE/DANGLING_MEMBER", "member s:zed in g1"),
               ("ES06", "Z06", "IGS:INVALID_SCENE/DANGLING_LAYOUT_NODE", "layout_intent entry for s:zed"),
               ("ES07", "Z07", "IGS:INVALID_SCENE/NON_CANONICAL", "groups: []"),
               ("ES08", "Z08", "IGS:INVALID_SCENE/NON_CANONICAL", "g1 members reversed"),
               ("ES09", "Z09", "IGS:INVALID_SCENE/LABEL_MISMATCH", "node i:1 label 01 (projection step)"),
               ("ES10", "Z10", "IGS:INVALID_SCENE/TOO_DEEP", "x-deep in layout_intent: 65 nested arrays"),
               ("ES11", "Z11", "IGS:INVALID_SCENE/INVALID_ENRICHMENT", "two enrichment records"),
               ("ES12", "Z12", "IGS:INVALID_SCENE/UNKNOWN_FIELD", "top-level scene_sha256")]
    for rid, zname, err, note in ES_BIND:
        row(rid, "ES", "bind", sc(zname), EF01, "-", "-", err, note)
    ES_FORCE = [("ES13", "E11", "S01"), ("ES14", "E12", "S02"), ("ES15", "E13", "S03"), ("ES16", "E14", "S04"),
                ("ES17", "E15", "S05"), ("ES18", "E16", "S06"), ("ES19", "E17", "S07"), ("ES20", "E18", "S14")]
    for rid, sname, fid in ES_FORCE:
        fz = frozen_expect[fid]
        assert json.loads(fz[3]) == CORE and fz[5]
        row(rid, "ES", "force", sc(sname), "-", {"config": CORE}, "-", fz[5], "frozen %s with a role hint" % fid)
    row("ES21", "ES", "force", sc("E4"), "-", {"config": CORE, "options": {"budget": {"maxNodes": 19}}}, "-", "RESOURCE_LIMIT/NODE_LIMIT", "20 nodes, maxNodes 19")
    row("ES22", "ES", "force", sc("E4"), "-", {"config": CORE, "options": {"budget": {"maxWork": 1}}}, "-", "RESOURCE_LIMIT/WORK_LIMIT", "maxWork 1")

    # ------------------------------------------------------------------ EO: error order
    eo04 = LAY["EF01"].decode("ascii")
    assert eo04.count('"x":173961,') == 1
    eo04 = eo04.replace('"x":173961,', '"x":173961.5,').encode("ascii")
    EO04 = emit_layout("EO04", eo04)
    row("EO01", "EO", "force", sc("Z05"), "-", {"config": dict(CORE, seed=-1)}, "-", "INVALID_POLICY/INVALID_VALUE", "config before scene")
    row("EO02", "EO", "force", sc("Z05"), "-", {"config": CORE, "options": {"budget": {"maxNodes": 0}}}, "-", "INVALID_POLICY/INVALID_BUDGET", "budget before scene")
    row("EO03", "EO", "fixed", sc("Z05"), "-", {"positions": "positions/EO03.positions.json"}, "-", "INVALID_LAYOUT/SCHEMA", "positions snapshot before scene")
    row("EO04", "EO", "bind", sc("Z05"), EO04, "-", "-", "IGS:INVALID_SCENE/DANGLING_MEMBER", "scene before layout")
    row("EO05", "EO", "bind", sc("E1"), EO04, "-", "-", "INVALID_COORDINATE/NOT_INTEGER", "the EO04 layout alone is invalid")
    row("EO06", "EO", "force", sc("Z13"), "-", {"config": CORE}, "-", "IGS:INVALID_SCENE/DANGLING_MEMBER", "scene before Core preflight")
    row("EO07", "EO", "force", sc("E18"), "-", {"config": CORE, "options": {"budget": {"maxWork": 1}}}, "-", "RESOURCE_LIMIT/WORK_LIMIT", "budget before key length")
    row("EO08", "EO", "layout", sc("Z05"), "-", {"policy": dict(FORCE(CORE), family="HIERARCHICAL")}, "-", "UNSUPPORTED_FAMILY/", "policy before scene")
    row("EO09", "EO", "layout", sc("Z05"), "-", {"policy": dict(FORCE(CORE), family="BOGUS")}, "-", "INVALID_LAYOUT/UNKNOWN_FAMILY", "policy before scene")
    row("EO10", "EO", "repro", sc("Z05"), EF01, {"options": {"budget": {"maxWork": 0}}}, "-", "INVALID_POLICY/INVALID_BUDGET", "budget before binding")

    # ------------------------------------------------------------------ ER: verifyEnrichedReproducible
    o = copy.deepcopy(ef01); n = [x for x in o["nodes"] if x["ref"]["id"] == "i:1"][0]; assert n["x"] == 173961; n["x"] = 173962
    ER03 = emit_layout("ER03", layout_bytes(o))
    row("ER01", "ER", "repro", sc("E1"), EF01, "-", "reproduced", "-", "FORCE recomputed and equal")
    row("ER02", "ER", "repro", sc("E1"), "layouts/EX01.layout.json", "-", "not-recomputable", "-", "FIXED")
    row("ER03", "ER", "repro", sc("E1"), ER03, "-", "-", "INVALID_LAYOUT/NOT_REPRODUCED", "EF01 with i:1 x 173962")
    row("ER04", "ER", "repro", sc("E1"), "layouts/EB10.layout.json", "-", "-", "INVALID_LAYOUT/NOT_REPRODUCED", "x- key: not a strict producer output (IGL/1 2)")
    row("ER05", "ER", "repro", sc("E1"), F01, "-", "-", "SCENE_MISMATCH/", "projection-bound frozen F01")

    # ------------------------------------------------------------------ EC: containment (frozen rows by path; no new expected file)
    def igp(p):
        return p if p.startswith("../oracles/") else "../oracles-igl/" + p
    order = ["F%02d" % i for i in range(1, 14)] + ["X%02d" % i for i in range(1, 6)] + ["S%02d" % i for i in range(1, 21)] + ["B%02d" % i for i in range(1, 9)]
    assert len(order) == 46 and all(k in frozen_expect for k in order)
    for i, fid in enumerate(order, 1):
        _, grp, fscene, finput, fexp, ferr = frozen_expect[fid]
        rid = "EC%02d" % i
        err = ferr if ferr else "-"
        if grp in ("force", "scene"):
            row(rid, "EC", "force", igp(fscene), "-", {"config": json.loads(finput)}, igp(fexp) if fexp else "-", err, fid)
        elif grp == "fixed":
            row(rid, "EC", "fixed", igp(fscene), "-", {"positions": igp(finput)}, igp(fexp), err, fid)
        elif grp == "bind":
            row(rid, "EC", "bind", igp(fscene), igp(fexp), "-", "bound" if not ferr else "-", err, fid)
        else:
            raise AssertionError(fid)
    U = "IGS:UNSUPPORTED_EXTENSION/"
    row("EC47", "EC", "core-bind", sc("E1"), EF01, "-", "-", U, "layout-core bindLayout rejects an enriched scene")
    row("EC48", "EC", "core-force", sc("E1"), "-", {"config": CORE}, "-", U, "layout-core computeForceLayout")
    row("EC49", "EC", "core-fixed", sc("E1"), "-", {"positions": ig("fixed/X01.positions.json")}, "-", U, "layout-core computeFixedLayout")
    row("EC50", "EC", "core-layout", sc("E1"), "-", {"policy": FORCE(CORE)}, "-", U, "layout-core computeLayout")
    row("EC51", "EC", "core-repro", sc("E1"), EF01, "-", "-", U, "layout-core verifyReproducible")
    row("EC52", "EC", "layout", O1, "-", {"options": {"budget": {"maxNodes": 0}}, "policy": FIXED}, "-", "INVALID_POLICY/INVALID_BUDGET", "R-01 boundary on a core scene")
    row("EC53", "EC", "core-layout", O1, "-", {"options": {"budget": {"maxNodes": 0}}, "policy": FIXED}, "-", "INVALID_POLICY/INVALID_BUDGET", "R-01 twin through layout-core")

    # ------------------------------------------------------------------ manifest checks
    ids = [r[0] for r in ROWS]
    assert len(ids) == len(set(ids)) == 124, len(ids)
    counts = {}
    for r in ROWS:
        counts[r[1]] = counts.get(r[1], 0) + 1
    assert counts == {"EF": 13, "EL": 3, "EX": 6, "EB": 12, "ES": 22, "EO": 10, "ER": 5, "EC": 53}, counts
    OPS = {"force", "layout", "fixed", "bind", "repro", "core-force", "core-layout", "core-fixed", "core-bind", "core-repro"}
    PREFIX = ("scenes/", "positions/", "layouts/", "../oracles/", "../oracles-igl/")
    for r in ROWS:
        assert r[2] in OPS
        paths = [r[3], r[4]] + ([json.loads(r[5])["positions"]] if r[5] != "-" and "positions" in json.loads(r[5]) else [])
        if r[6].endswith(".layout.json"):
            paths.append(r[6])
        for p in paths:
            if p != "-":
                assert p.startswith(PREFIX), (r[0], p)
                assert os.path.isfile(os.path.join(OUT if not p.startswith("../") else CORPUS, *p.split("/"))), (r[0], p)
    header = "id\tgroup\top\tscene\tlayout\tinput\texpected\terror\tnote\n"
    put("EXPECT.tsv", header + "".join("\t".join(r) + "\n" for r in ROWS))

    put("MUTANTS.tsv", MUTANTS_TSV)
    n_mut = MUTANTS_TSV.count("\nK")
    assert n_mut == 23

    print("%d rows %s" % (len(ROWS), " ".join("%s=%d" % kv for kv in counts.items())))
    print("%d mutants" % n_mut)
    for c in checks:
        print("check:", c)


MUTANTS_TSV = "".join("\t".join(r) + "\n" for r in [
    ("mutant", "rule", "killers"),
    ("K01", "bindEnrichedLayout compares layout.scene_sha256 with SHA-256 of v.coreSceneBytes (the projection) instead of v.sceneSha256", "EB01,EB02,EB03"),
    ("K02", "the enriched producers return the projection-bound result r unchanged (no rebind; projection hash in scene_sha256)", "EF01,EX01,strip-law check of the runner"),
    ("K03", "layout-core bindLayout switched to verifyEnrichedScene (mutation sandbox only)", "EC47"),
    ("K04", "layout-core computeForceLayout switched to verifyEnrichedScene (mutation sandbox only)", "EC48"),
    ("K05", "after computeLayout returns, every node whose layout_intent.nodes entry has anchor true (read from v.scene) is set to x = 0, y = 0", "EF04"),
    ("K06", "the scene given to computeLayout is the projection with each node id replaced by 's:' + display_label (labels adjusted); positions mapped back by display_label", "EF04"),
    ("K07", "as K06 with ids 's:r' + rank zero-padded to 20 digits", "EF04"),
    ("K08", "layout-igdm catches an IgsError with a 39 6.11 step-5 reason, strips the igs-igdm/1 names itself and continues with that projection and the input's hash", "ES05,ES06"),
    ("K09", "layout-igdm strips the igs-igdm/1 names itself and calls verifyScene on the rest instead of verifyEnrichedScene (no schema step)", "ES03,ES04,ES11"),
    ("K10", "computeEnrichedForceLayout awaits the scene before validatePolicy (e.g. computeForceLayout(v.coreSceneBytes, config, options) after the await)", "EO01,EO02"),
    ("K11", "computeEnrichedFixedLayout reads positions after the first await", "inline snapshot test (design 40 5.8)"),
    ("K12", "bindEnrichedLayout checks UNKNOWN_NODE before MISSING_NODE", "EB09"),
    ("K13", "verifyEnrichedReproducible compares the projection-bound recomputation with the layout bytes", "ER01"),
    ("K14", "layout-igdm, seeing no enrichments key in the parsed scene, strips extensions and calls verifyScene instead of verifyEnrichedScene", "ES01"),
    ("K15", "enriched producers add 'x-layout-intent' (the scene's layout_intent) to the layout", "EF04,EF12"),
    ("K16", "bindEnrichedLayout takes a third (hash) parameter", "inline .length test (design 40 5.8)"),
    ("K17", "layout-igdm rewrites 'igs-igdm/<n>' to 'igs-igdm/1' in the scene bytes before calling verifyEnrichedScene", "ES02"),
    ("K18", "bindEnrichedLayout compares the layout's node set with layout_intent.nodes instead of the scene's nodes", "EB01"),
    ("K19", "bindEnrichedLayout verifies the layout before the scene", "EO04"),
    ("K20", "layout-igdm runs its own MAX_CORE_KEY_UNITS key-length check on v.scene before calling computeLayout (key limit before the budget)", "EO07"),
    ("K21", "computeEnrichedLayout refuses a FIXED policy before resolving the budget", "EL03"),
    ("K22", "verifyEnrichedReproducible resolves the budget after binding", "EO10"),
    ("K23", "a copied helper drifts from layout-core's (e.g. validate checks family before MISSING_KEY)", "inline source-identity and differential containment tests (design 40 4.2, 5.8)"),
])


if __name__ == "__main__":
    main()
