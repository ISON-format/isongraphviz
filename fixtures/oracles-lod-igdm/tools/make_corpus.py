#!/usr/bin/env python3
"""Generator of fixtures/oracles-lod-igdm/ (design 44 rev 4, section 16; DRAFT, OD-51).

    python -I -B tools/make_corpus.py --out DIR      # writes every corpus file (everything except tools/) into DIR
    python -I -B tools/make_corpus.py                # writes into the corpus directory itself

Inputs reused from the sibling corpora are read by relative path (44 section 16.3).  The authored scenes, layouts and
states of 16.3 are built here; every expected byte comes from tools/lodigdm.py (this author's step-4 code over lodlib's
IGLOD/1 base, OD-52 (a)) run on the input bytes exactly as they are written, through the same evaluator a runner uses.
The generated inputs of LL01-LL08 are rebuilt from their recipes on every run and recorded in generated/GENERATED.tsv
only.  The self-checks of 44 section 16.5 (S-1, S-2, S-3, T-09, the LC restatements) run before anything is written.
"""
import copy
import hashlib
import importlib.util
import json
import os
import sys

sys.dont_write_bytecode = True
HERE = os.path.dirname(os.path.abspath(__file__))
CORPUS = os.path.dirname(HERE)          # where corpus-local paths are read (tools/mutants_check.py may point it elsewhere)
HOME = os.path.dirname(HERE)            # sibling corpora (`../oracles-...`) are always read beside this directory


def _load(name, path):
    spec = importlib.util.spec_from_file_location(name, path)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


G = _load("lodigdm", os.path.join(HERE, "lodigdm.py"))
L = G.L
sha, cjb, Tok = G.sha, G.cjb, G.Tok

HEADER = ["id", "group", "op", "scene", "layout", "state", "input", "expected", "error", "note"]
OPS = {"view", "hidden", "glyphs", "suggest", "edge", "conserve", "catalog", "initial", "level", "ops", "project", "resolve",
       "core-view", "core-suggest", "core-edge", "core-conserve"}
PREFIXES = ("scenes/", "layouts/", "states/", "calls/", "expected/", "generated/", "../oracles/", "../oracles-lod/",
            "../oracles-igr-igdm/", "../oracles-igl-igdm/")
FAMILIES = ["LW", "LE", "LG", "LS", "LF", "LR", "LM", "LB", "LX", "LC", "LO", "LH", "LA", "LL"]
LP = {"full_degree": 5, "full_zoom_milli": 2000, "short_degree": 3, "short_zoom_milli": 1000}
CAP1 = {"keep_forest": True, "max_view_edges": 1}
R0 = [{"igdm_payload_sha256": "0" * 64, "kind": "IGDC/1",
       "payload_sha256": "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"}]
BIG = {"maxNodes": 100000}

FILES = {}      # corpus path -> bytes (written)
GEN = {}        # generated path -> bytes (never written)
GENTSV = []     # (id, role, recipe, bytes, sha256)
ROWS = []


# ------------------------------------------------------------------------------------------------------ files
def sidecar(rel):
    assert rel.endswith(".json")
    return rel[:-5] + ".sha256"


def put(rel, b, side=True):
    assert rel not in FILES, rel
    assert b"\r" not in b
    FILES[rel] = b
    if side:
        FILES[sidecar(rel)] = (sha(b) + "\n").encode("ascii")
    return rel


def rd(rel):
    if rel in FILES:
        return FILES[rel]
    if rel in GEN:
        return GEN[rel]
    with open(os.path.normpath(os.path.join(HOME if rel.startswith("../") else CORPUS, *rel.split("/"))), "rb") as fh:
        return fh.read()


# raw JSON text writer for `level` and `initial` call files (16.2): canonical text, plus tokens IGL-CJ/1 cannot hold
class Raw:
    def __init__(self, text):
        self.text = text


def rawjson(v):
    if isinstance(v, Raw):
        return v.text
    if v is None:
        return "null"
    if v is True:
        return "true"
    if v is False:
        return "false"
    if isinstance(v, int):
        return str(v)
    if isinstance(v, str):
        return L.jstr(v)
    if isinstance(v, list):
        return "[" + ",".join(rawjson(x) for x in v) + "]"
    if isinstance(v, dict):
        return "{" + ",".join(L.jstr(k) + ":" + rawjson(v[k]) for k in sorted(v, key=L.u16)) + "}"
    raise TypeError(type(v))


def call(rid, api, args, budget=None, raw=False):
    o = {"api": api, "args": args}
    if budget is not None:
        o["options"] = {"budget": budget}
    b = rawjson(o).encode("utf-8") if raw else cjb(o, True)
    return put("calls/%s.call.json" % rid, b)


# ------------------------------------------------------------------------------------------------------ paths
def AS(n): return "scenes/%s.scene.json" % n
def AL(n): return "layouts/%s.layout.json" % n
def ST(n): return "states/%s.state.json" % n
def R(n): return "../oracles-igr-igdm/scenes/R%d.scene.json" % n
def RL(n): return "../oracles-igr-igdm/layouts/LR%d.layout.json" % n
def EI(n): return "../oracles-igl-igdm/scenes/E%d.scene.json" % n
def EF(n): return "../oracles-igl-igdm/layouts/EF%02d.layout.json" % n


CORE = "../oracles-lod/scenes/w.scene.json"
CORE_L = "../oracles-lod/layouts/w.layout.json"
X02S, X02L, X02T = "../oracles-lod/scenes/X02.scene.json", "../oracles-lod/layouts/X02.layout.json", "../oracles-lod/states/X02.state.json"
M21 = "../oracles-lod/scenes/M21-noncanonical.scene.json"
E17S, E17L = "../oracles-lod/scenes/e17.scene.json", "../oracles-lod/layouts/e17.layout.json"


# ------------------------------------------------------------------------------------------------------ authored inputs (16.3)
def ref(x):
    return dict(x) if isinstance(x, dict) else {"id": x, "type": "t"}


def enrich(core, groups=(), nodes=None, edges=None):
    o = json.loads(core.decode("utf-8"))
    o["extensions"] = [G.EXT]
    o["enrichments"] = copy.deepcopy(R0)
    for n in o["nodes"]:
        n.update((nodes or {}).get(n["ref"]["id"], {}))
    for j, e in enumerate(o["edges"]):
        e.update((edges or {}).get(j, {}))
    gs = []
    for g in groups:
        g = dict(g)
        g["members"] = sorted((ref(m) for m in g["members"]), key=L.ref_key)
        gs.append(g)
    if gs:
        o["groups"] = sorted(gs, key=lambda g: g["id"].encode("utf-8"))
    return cjb(o)


def grp(gid, intent, members, **kw):
    g = {"id": gid, "intent": intent, "members": list(members)}
    g.update(kw)
    return g


def rebind(layout, scene_bytes):
    old = json.loads(layout.decode("utf-8"))["scene_sha256"].encode("ascii")
    assert layout.count(old) == 1
    return layout.replace(old, sha(scene_bytes).encode("ascii"))


def v1a_source(ids):
    return ("nodes.t\nid\n" + "".join(i + "\n" for i in ids)).encode("utf-8")


def v1a_scene(ids):
    """the V1a compilation of `nodes.t` / `id` / one id per line (string ids, type t, no edges, directed, simple)."""
    src = v1a_source(ids)
    return L.build_scene([("t", "s:" + i) for i in ids], [], True, sha(src))


def fixed_layout(scene_b, unit_x):
    """computeEnrichedFixedLayout(scene, positions) with node i at (unit_x * i, 0) layout units: IGL/1 integers
    (1000 * unit_x * i, 0), bound to the hash of the given (enriched) scene bytes."""
    sc = G.verify_enriched(scene_b)
    return L.build_layout(sha(scene_b), [(r, 1000 * unit_x * i, 0) for i, r in enumerate(sc["nodes"])])


AUTHORED = []          # (name, scene path, layout path)


def authored():
    W14, L14 = rd(CORE), rd(CORE_L)

    def add(name, scene_b, layout_b):
        put(AS(name), scene_b)
        put(AL("L" + name), layout_b)
        AUTHORED.append((name, AS(name), AL("L" + name)))

    def w14(name, groups, nodes=None, edges=None):
        b = enrich(W14, groups, nodes, edges)
        add(name, b, rebind(L14, b))

    w14("W", [grp("fold", "collapse", ["s:d", "s:e"], collapsed=True, parent="outer"),
              grp("outer", "hierarchy", ["s:a", "s:b", "s:c"], collapsed=True, display_label="Outer", lod_min=2),
              grp("ring", "hull", ["i:1", "s:a"], lod_min=1),
              grp("solo", "collapse", ["i:2"], collapsed=True)],
        nodes={"i:2": {"lod_min": 3}, "s:c": {"visibility": "collapsed"}}, edges={6: {"lod_min": 2}})
    w14("NS", [grp("C", "collapse", ["s:a", "s:b"], collapsed=True, parent="P"), grp("P", "hierarchy", ["s:e"], collapsed=True)])
    w14("OV", [grp("c1", "collapse", ["s:b", "s:c"], collapsed=True), grp("h1", "hierarchy", ["s:a", "s:b"], collapsed=True)])
    w14("OVh", [grp("c1", "collapse", ["s:b", "s:c"], collapsed=True), grp("h1", "hierarchy", ["s:a", "s:b"], collapsed=False)])
    w14("DU", [grp("C", "collapse", ["s:d", "s:e"], collapsed=True, parent="P"), grp("P", "hierarchy", [], collapsed=True)])
    w14("VC", [grp("v", "hierarchy", ["s:a", "s:b"], visibility="collapsed"),
               grp("x", "collapse", ["s:d", "s:e"], collapsed=True, visibility="hidden")])
    w14("AG", [grp("g", "aggregate", ["s:d", "s:e"], collapsed=False)])
    w14("HU", [grp("h", "hull", ["s:d", "s:e"], collapsed=True)])
    w14("XK", [grp("g", "collapse", [{"id": "s:d", "type": "t", "x-k": 1}, "s:e"], collapsed=True, role="x-team", **{"x-g": {"a": [1]}})])
    for k in (16, 17):
        ids = ["n%02d" % i for i in range(k + 1)]
        core = v1a_scene(ids)
        gs = [grp("g%02d" % i, "hierarchy", ["s:n%02d" % (i - 1)], collapsed=True, **({"parent": "g%02d" % (i - 1)} if i > 1 else {}))
              for i in range(1, k)]
        gs.append(grp("g%02d" % k, "hierarchy", ["s:n%02d" % (k - 1), "s:n%02d" % k], collapsed=True, parent="g%02d" % (k - 1)))
        b = enrich(core, gs)
        CORES["C%d" % k] = core
        add("C%d" % k, b, fixed_layout(b, 10))
    w14("HX", [grp("c", "collapse", ["s:a", "s:b"], collapsed=True), grp("k", "collapse", ["s:d"], collapsed=True),
               grp("q", "hull", ["s:b", "s:e"], parent="k")])
    w14("AGH", [grp("g", "aggregate", ["s:d"]), grp("h", "hull", ["s:e"], parent="g")])
    w14("CH", [grp("k", "collapse", ["s:c", "s:d"], collapsed=True), grp("h", "hierarchy", ["s:e"], parent="k")])
    w14("CV", [grp("v", "hierarchy", ["s:a", "s:b"], collapsed=False, visibility="collapsed")])
    w14("HCH", [grp("outer", "hierarchy", ["s:a", "s:b"], collapsed=True), grp("fold", "collapse", ["s:d", "s:e"], parent="outer"),
                grp("inner", "hierarchy", ["s:c"], parent="fold")])
    w14("HHX", [grp("h1", "hierarchy", ["s:a"], collapsed=True), grp("c", "collapse", ["s:b", "s:c"], parent="h1"),
                grp("h2", "hierarchy", ["s:b", "s:d"], collapsed=True)])
    w14("HHA", [grp("p", "hierarchy", ["s:a"], collapsed=True), grp("q", "hull", ["s:b", "s:c"], parent="p"),
                grp("g", "aggregate", ["s:d", "s:e"], parent="p")])
    w14("HG", [grp("hp", "hierarchy", ["s:a"], visibility="hidden"), grp("c", "collapse", ["s:b", "s:c"], collapsed=True, parent="hp"),
               grp("q", "hull", ["s:d"], parent="c"), grp("k", "collapse", ["i:2"], visibility="hidden"),
               grp("h2", "hierarchy", ["i:1"], parent="k"), grp("v", "hierarchy", ["s:c", "s:e"], visibility="visible")],
        nodes={"s:b": {"visibility": "visible"}})
    w14("HGO", [grp("g", "hierarchy", ["s:a", "s:b"], visibility="hidden")], nodes={"s:a": {"visibility": "hidden"}})
    w14("DUH", [grp("C", "collapse", ["s:d", "s:e"], collapsed=True, visibility="hidden", parent="P"),
                grp("P", "hierarchy", [], collapsed=True)])
    w14("TC", [grp("p", "collapse", ["i:1", "s:a"], collapsed=True), grp("q", "collapse", ["i:2", "s:b"], collapsed=True)])
    ub = enrich(rd(E17S), [grp("u1", "collapse", ["s:a", "s:b"], collapsed=True), grp("u2", "collapse", ["s:x", "s:y"], collapsed=True)])
    add("UD", ub, rebind(rd(E17L), ub))


CORES = {}


def initial_args(**extra):
    a = {"label_policy": dict(LP), "zoom_milli": 500}
    a.update(extra)
    return a


def tokens(v):
    """the call-file reading of a value: parse its raw JSON text back with lodlib's token-keeping parser."""
    return L.parse_json(rawjson(v))


def state_of(scene, layout, **extra):
    return cjb(G.initial_enriched_lod_state(rd(scene), rd(layout), tokens(initial_args(**extra))))


def authored_states():
    W, LW = AS("W"), AL("LW")
    sw = state_of(W, LW)
    put(ST("SW"), sw)
    st = L.plain(L.parse_json(sw.decode("utf-8")))
    swa = dict(st)
    swa["collapsed"] = st["collapsed"][1:]
    put(ST("SWa"), cjb(L.verify_state(cjb(swa))[0]))
    put(ST("SWpin"), cjb(L.set_pinned(st, [{"id": "s:b", "type": "t"}])))
    put(ST("SWcap"), state_of(W, LW, edge_policy=dict(CAP1)))
    for i in range(1, 6):
        put(ST("SR%d" % i), state_of(R(i), RL(i)))
    put(ST("SE4"), state_of(EI(4), EF(4)))
    for n in ("C16", "XK", "UD", "HG", "VC", "DUH"):
        put(ST("S" + n), state_of(AS(n), AL("L" + n)))
    put(ST("SWt"), cjb(L.replace_groups(st, [{"members": [{"id": "i:1", "type": "t"}, {"id": "i:2", "type": "t"}]}])))
    put(ST("STCcap"), state_of(AS("TC"), AL("LTC"), edge_policy=dict(CAP1)))
    proj = dict(st)
    proj["scene_sha256"] = sha(G.verify_enriched(rd(W))["projection"])
    proj["layout_sha256"] = sha(rd(CORE_L))
    put(ST("SWproj"), cjb(L.verify_state(cjb(proj))[0]))
    e1, ef1 = rd(EI(1)), rd(EF(1))
    sc, lay, pos, lsha = G.bind("enriched", e1, ef1)
    se1 = {"collapsed": [], "label_policy": dict(LP), "layout_sha256": lsha, "lod": "IGLOD/1", "pinned": [], "scene_sha256": sc["sha"],
           "zoom_milli": 500}
    put(ST("SE1"), cjb(L.verify_state(cjb(se1))[0]))
    put(ST("Sempty"), b"{}")


# ------------------------------------------------------------------------------------------------------ generated inputs (16.3, LL01-LL08)
RECIPE_NODES = "V1a(nodes.t; id; %s)"


def gen_pairs(n, groups, hull, collapsed):
    ids = ["n%06d" % i for i in range(n)]
    gs = [grp("c%05d" % j, "collapse", ["s:n%06d" % (2 * j), "s:n%06d" % (2 * j + 1)], **({"collapsed": True} if collapsed else {}))
          for j in range(groups)]
    if hull:
        gs.append(grp("a", "hull", ["s:n000000", "s:n000001"]))
    return enrich(v1a_scene(ids), gs)


def gen_chain(n, k, idfun, all_from, single, collapsed):
    """hierarchy chain g1 > ... > gk; single=True: gi (i<k) the one member node i-1 and gk every node from k-1 on;
    single=False: every gi empty except gk with every node."""
    ids = [idfun(i) for i in range(n)]
    gs = []
    for i in range(1, k + 1):
        kw = {"parent": "g%d" % (i - 1)} if i > 1 else {}
        if collapsed:
            kw["collapsed"] = True
        if i < k:
            ms = ["s:" + ids[i - 1]] if single else []
        else:
            ms = ["s:" + x for x in ids[all_from:]]
        gs.append(grp("g%d" % i, "hierarchy", ms, **kw))
    return enrich(v1a_scene(ids), gs)


def ll05_id(i, extra0):
    s = ("n%06d" % i).ljust(44, "x")
    if 5 <= i <= 10946 or (extra0 and i == 0):
        s += "x"
    return s


GENSPEC = {
    "LL01": ("catalog", lambda: gen_pairs(40002, 20001, False, False), None,
             RECIPE_NODES % "n000000..n040001" + " + R0 + groups c00000..c20000 collapse, c{j} = {s:n(2j), s:n(2j+1)}, no collapsed"),
    "LL02": ("catalog", lambda: gen_pairs(40000, 20000, True, False), None,
             RECIPE_NODES % "n000000..n039999" + " + R0 + groups c00000..c19999 collapse, c{j} = {s:n(2j), s:n(2j+1)}, no collapsed; hull a = {s:n000000, s:n000001}"),
    "LL03": ("catalog", lambda: gen_chain(83334, 6, lambda i: "n%06d" % i, 0, False, False), None,
             RECIPE_NODES % "n000000..n083333" + " + R0 + hierarchy g1..g6, g(i) parent g(i-1), members [] except g6 = every node"),
    "LL04": ("catalog", lambda: gen_chain(100000, 5, lambda i: "n%06d" % i, 0, False, False), None,
             RECIPE_NODES % "n000000..n099999" + " + R0 + hierarchy g1..g5, g(i) parent g(i-1), members [] except g5 = every node"),
    "LL05": ("initial", lambda: gen_chain(100000, 5, lambda i: ll05_id(i, True), 4, True, True), 1,
             RECIPE_NODES % "id(i) = n + 6 digits of i, right-padded with x to 44 characters, one more x for i in 5..10946 and for i = 0, i = 0..99999"
             + " + R0 + hierarchy g1..g5 collapsed true, g(i) parent g(i-1), g(i<5) = {node i-1}, g5 = nodes 4..99999"),
    "LL06": ("initial", lambda: gen_chain(100000, 5, lambda i: ll05_id(i, False), 4, True, True), 1,
             RECIPE_NODES % "id(i) = n + 6 digits of i, right-padded with x to 44 characters, one more x for i in 5..10946, i = 0..99999"
             + " + R0 + hierarchy g1..g5 collapsed true, g(i) parent g(i-1), g(i<5) = {node i-1}, g5 = nodes 4..99999"),
    "LL07": ("initial", lambda: gen_pairs(40002, 20001, False, True), 1,
             RECIPE_NODES % "n000000..n040001" + " + R0 + groups c00000..c20000 collapse collapsed true, c{j} = {s:n(2j), s:n(2j+1)}"),
    "LL08": ("initial", lambda: gen_chain(83336, 6, lambda i: "n%06d" % i, 5, True, True), 1,
             RECIPE_NODES % "n000000..n083335" + " + R0 + hierarchy g1..g6 collapsed true, g(i) parent g(i-1), g(i<6) = {node i-1}, g6 = nodes 5..83335"),
}
LAYOUT_RECIPE = "computeEnrichedFixedLayout(scene, node i at (i, 0) layout units) = igl-fixed/1, x = 1000*i, y = 0, scene_sha256 = SHA-256(scene)"


def generate(rid):
    op, fn, unit, recipe = GENSPEC[rid]
    sb = fn()
    GEN["generated/%s.scene.json" % rid] = sb
    GENTSV.append((rid, "scene", recipe, len(sb), sha(sb)))
    lay = "-"
    if unit is not None:
        lb = fixed_layout(sb, unit)
        lay = "generated/%s.layout.json" % rid
        GEN[lay] = lb
        GENTSV.append((rid, "layout", LAYOUT_RECIPE, len(lb), sha(lb)))
    return "generated/%s.scene.json" % rid, lay


# ------------------------------------------------------------------------------------------------------ rows
def row(rid, op, scene="-", layout="-", state="-", inp="-", note="-", group=None, expected_path=None, error=None):
    assert op in OPS, op
    for c in (scene, layout, state, inp):
        assert c == "-" or c.startswith(PREFIXES), c
    ROWS.append({"id": rid, "group": group or rid[:2], "op": op, "scene": scene, "layout": layout, "state": state, "input": inp,
                 "note": note, "expected_path": expected_path, "error_fixed": error})


def lw_le_rows(outer_agg, fold_agg):
    W, LW = AS("W"), AL("LW")
    row("LW01", "catalog", W, note="WE-2")
    row("LW02", "initial", W, LW, inp=call("LW02", "initialEnrichedLODState", initial_args(), raw=True), note="WE-3 state SW")
    row("LW03", "view", W, LW, ST("SW"), note="WE-3 view: 29 Example B without the label, enriched hashes and ids")
    row("LW04", "level", W, inp=call("LW04", "deriveLevelFilter", {"level": 1}, raw=True), note="WE-4")
    le = [("LE01", W, LW, "SWa", "29 Example A's shape with fold's id"), ("LE02", R(4), RL(4), "SR4", "B with Z9 inside; a, a.b not declared"),
          ("LE03", R(1), RL(1), "SR1", "every node in one aggregate"), ("LE04", R(2), RL(2), "SR2", "aggregate gy seeded"),
          ("LE05", R(3), RL(3), "SR3", "identity view"), ("LE06", EI(4), EF(4), "SE4", "identity view: pair not declared"),
          ("LE07", W, LW, "SWpin", "exposed member s:b"), ("LE08", W, LW, "SWcap", "density cap, one aggregate"),
          ("LE09", AS("C16"), AL("LC16"), "SC16", "depth 16"), ("LE10", EI(1), EF(1), "SE1", "emptyState of E1's hashes"),
          ("LE11", R(5), RL(5), "SR5", "x- keys in nodes, edges, groups and layout_intent"), ("LE12", AS("XK"), AL("LXK"), "SXK", "x- keys ignored"),
          ("LE13", AS("TC"), AL("LTC"), "STCcap", "two aggregates under a binding cap: S-1 does not apply; pins S-2 (elided differs from the projection's)"),
          ("LE14", AS("UD"), AL("LUD"), "SUD", "undirected aggregate-to-aggregate bundle (S-1 re-orientation)")]
    for rid, s, l, t, note in le:
        row(rid, "view", s, l, ST(t), note=note)


def lg_rows():
    sc = [("LG01", R(4), "R4"), ("LG02", R(1), "R1"), ("LG03", R(2), "R2"), ("LG04", R(3), "R3"), ("LG05", EI(4), "E4"), ("LG06", EI(1), "E1"),
          ("LG07", AS("DU"), "equal leaf sets, one agg"), ("LG08", AS("NS"), "walk order is not node order"), ("LG09", CORE, "29 section 14 core scene (C-2)"),
          ("LG10", AS("OV"), "overlapping hierarchy and collapse groups"), ("LG11", AS("VC"), "visibility collapsed and collapsed true"),
          ("LG12", AS("C17"), "17 nested hierarchy groups"), ("LG13", R(5), "R5"), ("LG14", AS("XK"), "x- keys ignored"),
          ("LG15", X02S, "X02: no enrichments"), ("LG16", AS("HX"), "hull members never propagate"),
          ("LG17", AS("AGH"), "a hull child does not make a one-member aggregate eligible"), ("LG18", AS("CH"), "collapse does not descend into hierarchy"),
          ("LG19", AS("CV"), "collapsed false with visibility collapsed"), ("LG20", M21, "invalid core scene: delegated verifyScene verdict"),
          ("LG21", AS("HCH"), "hierarchy reaches a hierarchy grandchild through a collapse child"), ("LG22", AS("HHX"), "two hierarchy groups overlap"),
          ("LG23", AS("HHA"), "hierarchy skips its hull child, descends into its aggregate child")]
    for rid, s, note in sc:
        row(rid, "catalog", s, note=note)


def ls_rows():
    def ini(rid, s, l, note, args="default", budget=None):
        row(rid, "initial", s, l, inp=call(rid, "initialEnrichedLODState", initial_args() if args == "default" else args, budget, raw=True), note=note)
    lp6 = dict(LP, short_degree=6)
    ini("LS01", R(4), RL(4), "R4")
    ini("LS02", R(1), RL(1), "R1")
    ini("LS03", R(2), RL(2), "R2: aggregate gy always seeded")
    ini("LS04", R(3), RL(3), "R3: empty collapsed")
    ini("LS05", EI(4), EF(4), "E4: pair not declared")
    ini("LS06", AS("OV"), AL("LOV"), "OV: declared set not laminar, fail closed")
    ini("LS07", AS("OVh"), AL("LOVh"), "OVh: the same overlap, one declared")
    ini("LS08", AS("DU"), AL("LDU"), "DU: equal leaf sets, one group")
    ini("LS09", AS("VC"), AL("LVC"), "VC: both seeded; hidden does not block")
    ini("LS10", AS("AG"), AL("LAG"), "AG: aggregate seeded, collapsed false ignored")
    ini("LS11", AS("HU"), AL("LHU"), "HU: a hull never seeds")
    ini("LS12", AS("C16"), AL("LC16"), "C16: 16 groups, depth 16")
    ini("LS13", AS("C17"), AL("LC17"), "C17: depth 17")
    ini("LS14", CORE, CORE_L, "29 section 14 core pair (C-2): emptyState")
    ini("LS15", AS("W"), CORE_L, "W with the section 14 layout (bound to the projection)")
    ini("LS16", AS("W"), AL("LW"), "label_policy.short_degree 6", args={"label_policy": lp6, "zoom_milli": 500})
    ini("LS17", AS("W"), AL("LW"), "edge_policy (= SWcap)", args=initial_args(edge_policy=dict(CAP1)))
    ini("LS18", X02S, X02L, "X02")
    ini("LS19", AS("NS"), AL("LNS"), "NS")
    ini("LS20", AS("XK"), AL("LXK"), "XK")
    ini("LS21", AS("HX"), AL("LHX"), "HX: c alone")
    ini("LS22", AS("AGH"), AL("LAGH"), "AGH: empty")
    ini("LS23", AS("CH"), AL("LCH"), "CH")
    ini("LS24", AS("CV"), AL("LCV"), "CV: contradictory signals seed")
    ini("LS25", AS("W"), AL("LW"), "args null (raw JSON call file)", args=None)
    ini("LS26", AS("TC"), AL("LTC"), "TC + edge_policy (= STCcap)", args=initial_args(edge_policy=dict(CAP1)))
    ini("LS27", AS("HCH"), AL("LHCH"), "HCH: L(outer) = the five s: nodes")
    ini("LS28", AS("HHX"), AL("LHHX"), "HHX: OVERLAPPING_GROUPS")
    ini("LS29", AS("HHA"), AL("LHHA"), "HHA")


def lf_rows():
    W = AS("W")
    cases = [("LF01", W, 0), ("LF02", W, 2), ("LF03", W, 3), ("LF04", W, 1024), ("LF05", R(1), 0), ("LF06", R(1), 3), ("LF07", R(3), 0),
             ("LF08", R(3), 3), ("LF09", R(3), 6), ("LF10", R(3), 7), ("LF11", R(4), 0), ("LF12", CORE, 0), ("LF13", W, -1), ("LF14", W, 1025),
             ("LF15", W, "1"), ("LF16", W, Raw("1.5")), ("LF17", X02S, 0), ("LF18", X02S, -1), ("LF19", W, Raw("-0"))]
    for rid, s, lv in cases:
        txt = lv.text if isinstance(lv, Raw) else json.dumps(lv)
        row(rid, "level", s, inp=call(rid, "deriveLevelFilter", {"level": lv}, raw=True), note="level %s" % txt)


def lr_rows():
    W = AS("W")
    pf, co = {"min_leaves": 2, "rule": "pendant-fold/1"}, {"min_size": 2, "rule": "components/1"}
    cases = [("LR01", W, [pf], "pendant-fold/1 2: fold's leaf set"), ("LR02", W, [co], "components/1 2"),
             ("LR03", W, [{"rule": "igdm/declared/1"}], "igdm/ ids stay UNSUPPORTED_RULE"), ("LR04", R(4), [pf], "R4: empty"),
             ("LR05", X02S, [pf], "X02"), ("LR06", W, [pf, co], "union of both rules")]
    for rid, s, rules, note in cases:
        row(rid, "suggest", s, inp=call(rid, "suggestEnrichedGroups", {"rules": rules}), note=note)


def lm_rows(outer_agg, fold_agg, lw03_view):
    W, LW, SW = AS("W"), AL("LW"), ST("SW")
    i1, i2 = {"id": "i:1", "type": "t"}, {"id": "i:2", "type": "t"}
    row("LM01", "edge", W, LW, SW, call("LM01", "resolveEnrichedAggregateEdge", {"src": i1, "tgt": {"agg": outer_agg}}), "bundle (i:1, outer)")
    row("LM02", "edge", W, LW, SW, call("LM02", "resolveEnrichedAggregateEdge", {"src": {"agg": outer_agg}, "tgt": i2}), "bundle (outer, i:2)")
    row("LM03", "conserve", W, LW, SW, note="LW03's view")
    row("LM04", "conserve", CORE, inp=call("LM04", "checkEnrichedViewConservation", {"view": lw03_view}),
        note="LW03's view (literal args.view) against the section 14 core scene")
    row("LM05", "project", W, LW, SW, call("LM05", "projectToView", {"refs": [{"id": "s:d", "type": "t"}, i1]}), "[s:d, i:1]")
    row("LM06", "resolve", W, LW, SW, call("LM06", "resolveFromView", {"refs": [{"agg": outer_agg}]}), "outer's agg")
    row("LM07", "resolve", W, LW, SW, call("LM07", "resolveFromView", {"refs": [{"agg": fold_agg}]}), "fold's agg: a child, not emitted")


def lb_rows(outer_agg, outer_members):
    row("LB01", "ops", state=ST("SW"), inp=call("LB01", "ops", {"ops": [{"api": "expandGroup", "args": {"target": {"agg": outer_agg}}}]}),
        note="expandGroup {agg: outer} -> wrapper with SWa")
    row("LB02", "ops", state=ST("SWa"), inp=call("LB02", "ops", {"ops": [{"api": "collapseGroup", "args": {"group": {"members": outer_members}}}]}),
        note="collapseGroup with outer's catalog members -> LW02's bytes")
    row("LB03", "ops", state=ST("SW"), inp=call("LB03", "ops", {"ops": [{"api": "setPinned", "args": {"refs": [{"id": "s:b", "type": "t"}]}}]}),
        note="setPinned [s:b] (= SWpin)")
    row("LB04", "ops", state=ST("SW"), inp=call("LB04", "ops", {"ops": [{"api": "withZoom", "args": {"zoom_milli": 2000}}]}), note="withZoom 2000")


def lx_rows(outer_agg, lw03_view):
    W, LW, SW = AS("W"), AL("LW"), ST("SW")
    pf = {"min_leaves": 2, "rule": "pendant-fold/1"}
    row("LX01", "core-view", W, LW, SW, note="root deriveView refuses W")
    row("LX02", "core-suggest", W, inp=call("LX02", "suggestGroups", {"rules": [pf]}), note="root suggestGroups refuses W")
    row("LX03", "core-edge", W, inp=call("LX03", "resolveAggregateEdge", {"src": {"id": "i:1", "type": "t"}, "tgt": {"agg": outer_agg},
                                                                         "view": lw03_view}), note="root resolveAggregateEdge refuses W (literal args.view)")
    row("LX04", "core-conserve", W, inp=call("LX04", "checkViewConservation", {"view": lw03_view}), note="root checkViewConservation refuses W (literal args.view)")
    row("LX05", "view", X02S, X02L, X02T, note="X02 through the counterpart")
    row("LX06", "core-view", X02S, X02L, X02T, note="restates oracles-lod X02")


def lc_rows():
    with open(os.path.join(HOME, "..", "oracles-lod", "EXPECT.tsv"), encoding="utf-8") as fh:
        lines = [ln.rstrip("\n").split("\t") for ln in fh]
    hdr = lines[0]
    rows = {ln[0]: dict(zip(hdr, ln)) for ln in lines[1:]}
    plan = [("LC01", "W01", "view"), ("LC02", "W02", "view"), ("LC03", "W03", "view"), ("LC04", "E07", "view"), ("LC05", "M15", "view"),
            ("LC06", "M21a", "view"), ("LC07", "T01", "suggest"), ("LC08", "R01", "edge")]
    LCMAP.clear()
    for rid, src, op in plan:
        r = rows[src]
        cell = lambda c: "-" if r.get(c, "-") in ("-", "") else "../oracles-lod/" + r[c]
        exp = cell("expected")
        err = r.get("error") or None
        row(rid, op, cell("scene"), cell("layout"), cell("state"), cell("input"), note="restates oracles-lod %s" % src,
            expected_path=None if exp == "-" else exp, error=err)
        LCMAP[rid] = (src, r)


LCMAP = {}


def lo_rows():
    W, LW, SW = AS("W"), AL("LW"), ST("SW")
    lp6 = dict(LP, short_degree=6)
    row("LO01", "view", X02S, X02L, ST("Sempty"), note="state {} first: MISSING_FIELD before the scene")
    row("LO02", "view", X02S, X02L, SW, call("LO02", "deriveEnrichedView", {}, {"maxNodes": 0}), "budget first")
    row("LO03", "catalog", W, inp=call("LO03", "enrichedGroupCatalog", {}, {"maxNodes": 6}), note="7 nodes")
    row("LO04", "initial", W, LW, inp=call("LO04", "initialEnrichedLODState", initial_args(), {"maxWork": 1}, raw=True), note="maxWork 1")
    row("LO05", "catalog", W, inp=call("LO05", "enrichedGroupCatalog", {}, {"maxWork": 1}), note="maxWork 1")
    row("LO06", "view", W, LW, SW, call("LO06", "deriveEnrichedView", {}, {"maxWork": 4151}), "W = 4152")
    row("LO07", "view", W, LW, SW, call("LO07", "deriveEnrichedView", {}, {"maxWork": 4152}), "W = 4152: LW03's bytes")
    row("LO08", "initial", X02S, X02L, inp=call("LO08", "initialEnrichedLODState", {"label_policy": lp6, "zoom_milli": 500}, raw=True),
        note="args before the scene")
    row("LO09", "catalog", X02S, inp=call("LO09", "enrichedGroupCatalog", {}, {"maxWork": 0}), note="budget before the scene")
    row("LO10", "level", X02S, inp=call("LO10", "deriveLevelFilter", {"level": 0}, {"bogus": 1}, raw=True), note="budget before the scene")
    row("LO11", "initial", W, LW, inp=call("LO11", "initialEnrichedLODState", initial_args(), {"maxNodes": 6}, raw=True), note="7 nodes")
    row("LO12", "level", W, inp=call("LO12", "deriveLevelFilter", {"level": 0}, {"maxEdges": 9}, raw=True), note="10 edges")
    row("LO13", "catalog", W, inp=call("LO13", "enrichedGroupCatalog", {}, {"maxWork": 167}), note="W_igdm = 168")
    row("LO14", "catalog", W, inp=call("LO14", "enrichedGroupCatalog", {}, {"maxWork": 168}), note="W_igdm = 168: LW01's bytes")
    row("LO15", "initial", W, LW, inp=call("LO15", "initialEnrichedLODState", initial_args(), {"maxWork": 143}, raw=True), note="W_igdm = 144")
    row("LO16", "initial", W, LW, inp=call("LO16", "initialEnrichedLODState", initial_args(), {"maxWork": 144}, raw=True), note="W_igdm = 144: LW02's bytes")
    row("LO17", "view", W, LW, ST("SWproj"), note="a state bound to the projection")


def lh_rows():
    W = AS("W")
    row("LH01", "hidden", W, note="no hidden group: empty lists", group="LH")
    row("LH02", "hidden", AS("VC"), note="x -> s:d, s:e", group="LH")
    row("LH03", "hidden", R(3), note="hull h -> s:p1; s:alice (hidden itself) not listed", group="LH")
    row("LH04", "hidden", AS("HG"), note="subtree of any intent, overlap with a visible group, explicit visible member", group="LH")
    row("LH05", "hidden", CORE, note="core scene (C-2): empty", group="LH")
    row("LH06", "hidden", X02S, note="X02", group="LH")
    row("LH07", "hidden", X02S, inp=call("LH07", "deriveDeclaredHidden", {}, {"maxNodes": 0}), note="budget first", group="LH")
    row("LH08", "hidden", W, inp=call("LH08", "deriveDeclaredHidden", {}, {"maxNodes": 6}), note="7 nodes", group="LH")
    row("LH09", "hidden", R(1), note="collapsed group visibility is not hidden: empty", group="LH")
    row("LH10", "hidden", AS("HGO"), note="an own-hidden node inside a hidden group is listed", group="LH")
    row("LS30", "initial", AS("HG"), AL("LHG"), inp=call("LS30", "initialEnrichedLODState", initial_args(), raw=True),
        note="HG: seeding unchanged (c)", group="LH")
    row("LE15", "view", AS("HG"), AL("LHG"), ST("SHG"), note="HG: views unchanged", group="LH")


def la_rows():
    W, LW = AS("W"), AL("LW")
    r = lambda *ids: [{"id": i, "type": "t"} for i in ids]
    cases = [("LA01", W, LW, "SW", 0, [], "outer below the level: not drawn"), ("LA02", W, LW, "SW", 2, [], "level 2: drawn"),
             ("LA03", AS("VC"), AL("LVC"), "SVC", 1024, r("s:d", "s:e"), "v drawn, x not"),
             ("LA04", AS("VC"), AL("LVC"), "SVC", 1024, r("s:e"), "the user showed s:d: unchanged"),
             ("LA05", AS("DUH"), AL("LDUH"), "SDUH", 1024, r("s:e"), "two groups, one hidden: drawn (P visible)"),
             ("LA06", W, LW, "SWt", 0, r("i:1", "i:2"), "topology aggregate, every leaf in B: not drawn (G1)"),
             ("LA07", W, LW, "SWt", 0, [], "topology aggregate: drawn")]
    for rid, s, l, t, lv, base, note in cases:
        row(rid, "glyphs", s, l, ST(t), call(rid, "aggregateGlyphs", {"base": {"nodes": base}, "level": lv}), note)


def ll_rows():
    for rid in ("LL01", "LL02", "LL03", "LL04", "LL05", "LL06", "LL07", "LL08"):
        op = GENSPEC[rid][0]
        s, l = generate(rid)
        if op == "catalog":
            inp = call(rid, "enrichedGroupCatalog", {}, dict(BIG))
        else:
            inp = call(rid, "initialEnrichedLODState", initial_args(), dict(BIG), raw=True)
        row(rid, op, s, l, inp=inp, note="generated (GENERATED.tsv)")


# ------------------------------------------------------------------------------------------------------ evaluator (a runner's reading)
def apply_ops(stbytes, ops):
    st = L.plain(L.parse_json(stbytes.decode("utf-8")))
    last = None
    for op in ops:
        a, g = op["api"], op["args"]
        last = None
        if a == "collapseGroup":
            st = L.collapse_group(st, g["group"])
        elif a == "expandGroup":
            st, last = L.expand_group(st, g["target"])
        elif a == "replaceGroups":
            st = L.replace_groups(st, g["groups"])
        elif a == "setPinned":
            st = L.set_pinned(st, g["refs"])
        elif a == "withZoom":
            st = L.with_zoom(st, g["zoom_milli"])
        elif a == "withLayout":
            st = L.with_layout(st, g["layout_sha256"])
        else:
            raise AssertionError(a)
    if last is not None:
        return cjb({"removed": last, "state": st}, True)
    return cjb(st)


MUT_SIGNED = False   # True only under the level-range mutant L23 (a negative level then reaches the writer)
EMUT = {}     # evaluator-level mutant switches (L01-L06, L31; tools/mutants_check.py)


def evaluate(r):
    """returns ("ok", kind, bytes) or ("err", tag)."""
    op = r["op"]
    get = lambda c: None if r[c] == "-" else rd(r[c])
    S, Lb, T = get("scene"), get("layout"), get("state")
    callo = L.parse_json(rd(r["input"]).decode("utf-8")) if r["input"] != "-" else None
    rawargs = callo.get("args") if callo is not None else Obj()
    args = L.plain(rawargs) if isinstance(rawargs, dict) else rawargs
    budget = L.plain(callo["options"]["budget"]) if callo is not None and "options" in callo else None
    enr = "core" if EMUT.get("view_core") else "enriched"
    try:
        if op in ("view", "core-view"):
            mode = enr if op == "view" else ("enriched" if EMUT.get("coreview_enriched") else "core")
            return ("ok", "view", G.derive_view(mode, S, Lb, T, budget)[1])
        if op in ("suggest", "core-suggest"):
            mode = ("core" if EMUT.get("suggest_core") else "enriched") if op == "suggest" else ("enriched" if EMUT.get("coresuggest_enriched") else "core")
            return ("ok", "catalog", cjb(G.suggest(mode, S, args["rules"], budget)))
        if op in ("edge", "core-edge", "conserve", "core-conserve"):
            core = op.startswith("core-")
            mode = ("enriched" if EMUT.get("coremap_enriched") else "core") if core else ("core" if EMUT.get("map_core") else "enriched")
            view = args["view"] if "view" in args else G.derive_view("enriched", S, Lb, T)[0]
            if op.endswith("edge"):
                return ("ok", "edges", cjb(G.resolve_edge(mode, S, view, {"src": args["src"], "tgt": args["tgt"]}, budget), True))
            return ("ok", "conserve", cjb(G.check_view_conservation(mode, S, view, budget)))
        ver = G.verify_core if EMUT.get("catalog_core") else None
        if op == "catalog":
            return ("ok", "catalog", cjb(G.enriched_group_catalog(S, budget, ver)))
        if op == "initial":
            return ("ok", "state", cjb(G.initial_enriched_lod_state(S, Lb, rawargs, budget)))
        if op == "level":
            return ("ok", "level", cjb(G.derive_level_filter(S, rawargs["level"], budget, ver), MUT_SIGNED))
        if op == "hidden":
            return ("ok", "hidden", cjb(G.derive_declared_hidden(S, budget)))
        if op == "glyphs":
            view = G.derive_view("enriched", S, Lb, T)[0]
            res = G.aggregate_glyphs(view, G.enriched_group_catalog(S), G.derive_declared_hidden(S),
                                     G.derive_level_filter(S, rawargs["level"]), args["base"])
            return ("ok", "glyphs", cjb(res))
        if op == "ops":
            return ("ok", "state", apply_ops(T, args["ops"]))
        if op in ("project", "resolve"):
            view = G.derive_view("enriched", S, Lb, T)[0]
            fn = L.project_to_view if op == "project" else L.resolve_from_view
            return ("ok", "refs", cjb({"refs": fn(view, args["refs"])}, True))
    except G.LODErr as e:
        return ("err", e.tag())
    raise AssertionError(op)


Obj = L.Obj


# ------------------------------------------------------------------------------------------------------ self-checks (16.5)
def relabel(VP, P, E_b, LE_b, SE_b, SP_state, directed):
    """the map M of 44 S-1."""
    v = copy.deepcopy(VP)
    hp, he = sha(P), sha(E_b)
    old2new = {}
    for g in SP_state["collapsed"]:
        old2new[G.agg_id(hp, g["members"])[0]] = G.agg_id(he, g["members"])[0]
    v["scene_sha256"], v["layout_sha256"], v["state_sha256"] = he, sha(LE_b), sha(SE_b)
    for a in v["aggregates"]:
        a["id"] = old2new[a["id"]]
        if "children" in a:
            a["children"] = sorted(old2new[c] for c in a["children"])
    v["aggregates"].sort(key=lambda a: a["id"])
    n = len(v["nodes"]) + sum(len(a["hidden"]) for a in v["aggregates"])
    sc = G.verify_core(P)
    nr = {L.ref_key(x): i for i, x in enumerate(sc["nodes"])}
    ar = {a["id"]: n + j for j, a in enumerate(v["aggregates"])}
    rank = lambda e: ar[e["agg"]] if "agg" in e else nr[L.ref_key(e)]
    for b in v["aggregate_edges"]:
        for k in ("src", "tgt"):
            if "agg" in b[k]:
                b[k] = {"agg": old2new[b[k]["agg"]]}
        if not directed and rank(b["src"]) > rank(b["tgt"]):
            b["src"], b["tgt"] = b["tgt"], b["src"]
    v["aggregate_edges"].sort(key=lambda b: (rank(b["src"]), rank(b["tgt"])))
    return cjb(v, True)


def strip_check(r, view_bytes):
    """S-1 (and S-2 on LE13): M(deriveView(P, L_P, S_P)) against the enriched view."""
    E_b, LE_b, SE_b = rd(r["scene"]), rd(r["layout"]), rd(r["state"])
    sc = G.verify_enriched(E_b)
    if sc["enr"] is None:
        return None
    P = sc["projection"]
    LP_b = LE_b.replace(sha(E_b).encode("ascii"), sha(P).encode("ascii"))
    st = L.plain(L.parse_json(SE_b.decode("utf-8")))
    sp = dict(st, scene_sha256=sha(P), layout_sha256=sha(LP_b))
    SP_b = cjb(sp)
    VP = G.derive_view("core", P, LP_b, SP_b)[0]
    return relabel(VP, P, E_b, LE_b, SE_b, sp, sc["directed"]) == view_bytes


def s3_check(scene_b, catalog, state=None):
    for e in catalog["groups"]:
        if e["eligible"]:
            assert e["agg"] == G.agg_id(catalog["scene_sha256"], e["members"])[0]
    if state is not None:
        want = sorted({tuple(L.ref_key(m) for m in e["members"]) for e in catalog["groups"] if e["seeded"]})
        got = [tuple(L.ref_key(m) for m in g["members"]) for g in state["collapsed"]]
        assert got == want, "S-3"


def t09_check(scene_b):
    sc = G.verify_enriched(scene_b)
    if sc["enr"] is None:
        return
    enr = sc["enr"]
    prev = None
    for lv in list(range(0, 12)) + [1023, 1024]:
        f = G.derive_level_filter(scene_b, Tok(str(lv), True))
        want_n = [sc["nodes"][i] for i, x in enumerate(enr["node_lod"]) if x > lv]
        want_e = [sc["edges"][j]["ref"] for j, x in enumerate(enr["edge_lod"]) if x > lv]
        want_g = [g["id"] for g in enr["groups"] if g["lod_min"] > lv]
        assert (f["nodes"], f["edges"], f["groups"]) == (want_n, want_e, want_g), "T-09 iff"
        if prev is not None and prev[0] == lv - 1:
            for k in ("nodes", "edges", "groups"):
                assert all(x in prev[1][k] for x in f[k]), "T-09 subset"
        prev = (lv, f)
    assert not (f["nodes"] or f["edges"] or f["groups"]), "T-09 1024"


def brute_leaf_and_hidden(scene_b):
    """T-08 / T-17 style brute force over one scene: naive recursive closures."""
    sc = G.verify_enriched(scene_b)
    if sc["enr"] is None:
        return
    gs = sc["enr"]["groups"]
    kids = lambda i: [j for j, g in enumerate(gs) if g["parent"] == i]

    def leaves(top, i):
        s = set(gs[i]["direct"])
        for c in kids(i):
            ci = gs[c]["intent"]
            if ci == "hull":
                continue
            if gs[top]["intent"] in ("collapse", "aggregate") and ci not in ("collapse", "aggregate"):
                continue
            s |= leaves(top, c)
        return s
    ch = G.children_lists(sc["enr"])
    for i, g in enumerate(gs):
        if g["intent"] != "hull":
            assert G.leaf_set(sc["enr"], ch, i) == sorted(leaves(i, i)), "leaf set"

    def hidden(i):
        while i >= 0:
            if gs[i]["visibility"] == "hidden":
                return True
            i = gs[i]["parent"]
        return False
    h = G.derive_declared_hidden(scene_b)
    assert h["groups"] == [g["id"] for i, g in enumerate(gs) if hidden(i)]
    assert h["nodes"] == [sc["nodes"][v] for v in sorted({v for i, g in enumerate(gs) if hidden(i) for v in g["direct"]})]


# ------------------------------------------------------------------------------------------------------ build
def build_all():
    authored()
    authored_states()
    W = AS("W")
    cat = G.enriched_group_catalog(rd(W))
    by = {e["id"]: e for e in cat["groups"]}
    outer_agg, fold_agg, outer_members = by["outer"]["agg"], by["fold"]["agg"], by["outer"]["members"]
    lw03_view = G.derive_view("enriched", rd(W), rd(AL("LW")), rd(ST("SW")))[0]
    lw_le_rows(outer_agg, fold_agg)
    lg_rows()
    ls_rows()
    lf_rows()
    lr_rows()
    lm_rows(outer_agg, fold_agg, lw03_view)
    lb_rows(outer_agg, outer_members)
    lx_rows(outer_agg, lw03_view)
    lc_rows()
    lo_rows()
    lh_rows()
    la_rows()
    ll_rows()
    assert len(ROWS) == 164, len(ROWS)
    ids = [r["id"] for r in ROWS]
    assert len(set(ids)) == 164
    results = {}
    for r in ROWS:
        res = evaluate(r)
        results[r["id"]] = res
        if r["id"] in LCMAP:
            src, orow = LCMAP[r["id"]]
            if res[0] == "ok":
                assert r["expected_path"] and rd(r["expected_path"]) == res[2], ("LC", r["id"])
            else:
                assert r["error_fixed"] == res[1], ("LC", r["id"], res)
            r["expected"], r["error"] = (r["expected_path"] or "-"), (r["error_fixed"] or "-")
            continue
        if res[0] == "ok":
            kind, data = res[1], res[2]
            if r["id"].startswith("LL"):
                path = "generated/%s.%s.json" % (r["id"], kind)
                GEN[path] = data
                GENTSV.append((r["id"], "expected", "result of op %s on the generated inputs of the row (EXPECT.tsv)" % r["op"], len(data), sha(data)))
                r["expected"] = path
            else:
                r["expected"] = put("expected/%s.%s.json" % (r["id"], kind), data)
            r["error"] = "-"
        else:
            r["expected"], r["error"] = "-", res[1]
    self_checks(results)
    return results


def self_checks(results):
    n_s1 = 0
    for r in ROWS:
        res = results[r["id"]]
        if r["op"] == "view" and res[0] == "ok" and not r["scene"].startswith("../oracles-lod/"):
            ok = strip_check(r, res[2])
            if r["id"] == "LE13":
                assert ok is False, "S-2 divergence on LE13"
            elif ok is not None:
                assert ok, ("S-1", r["id"])
                n_s1 += 1
        if r["op"] == "catalog" and res[0] == "ok":
            s3_check(rd(r["scene"]), L.plain(L.parse_json(res[2].decode("utf-8"))))
        if r["op"] == "initial" and res[0] == "ok" and not r["id"].startswith("LL"):
            cat = G.enriched_group_catalog(rd(r["scene"]))
            s3_check(rd(r["scene"]), cat, L.plain(L.parse_json(res[2].decode("utf-8"))))
            L.verify_state(res[2])                                         # an ordinary IGLOD/1 state (T-15)
    scenes = sorted({r["scene"] for r in ROWS if r["scene"] != "-" and not r["scene"].startswith("generated/")})
    for s in scenes:
        try:
            G.verify_enriched(rd(s))
        except G.LODErr:
            continue
        t09_check(rd(s))
        brute_leaf_and_hidden(rd(s))
    for name, sp, lp in AUTHORED:                                          # every authored pair verifies and binds
        G.bind("enriched", rd(sp), rd(lp))
        assert G.verify_enriched(rd(sp))["enr"] is not None
    SELF["S-1 rows"] = n_s1


SELF = {}


# ------------------------------------------------------------------------------------------------------ writing
def tsv_cell(v):
    s = "-" if v in (None, "") else v
    assert "\t" not in s and "\n" not in s and "\r" not in s
    return s


def mutants_tsv():
    with open(os.path.join(HERE, "mutants.in"), "r", encoding="utf-8") as fh:
        body = fh.read()
    lines = ["mutant\trule\tkillers"]
    for ln in body.split("\n"):
        if not ln.strip() or ln.startswith("#"):
            continue
        mid, rule, killers = ln.split("\t")
        lines.append("%s\t%s\t%s" % (mid, rule, killers))
    ids = [ln.split("\t")[0] for ln in lines[1:]]
    assert ids == ["L%02d" % i for i in range(1, 54)], ids
    return ("\n".join(lines) + "\n").encode("utf-8")


def generated_tsv():
    lines = ["id\trole\trecipe\tbytes\tsha256"]
    for rid, role, recipe, n, h in GENTSV:
        lines.append("%s\t%s\t%s\t%d\t%s" % (rid, role, tsv_cell(recipe), n, h))
    return ("\n".join(lines) + "\n").encode("utf-8")


def readme(files):
    with open(os.path.join(HERE, "README.in"), "r", encoding="utf-8") as fh:
        t = fh.read()
    counts = {}
    for r in ROWS:
        counts[r["group"]] = counts.get(r["group"], 0) + 1
    pos = sum(1 for r in ROWS if r["error"] == "-")
    t = t.replace("@COUNTS@", ", ".join("%s %d" % (g, counts.get(g, 0)) for g in FAMILIES) + " = **%d**" % len(ROWS))
    t = t.replace("@POSNEG@", "%d positive, %d negative" % (pos, len(ROWS) - pos))
    dirs = {}
    for p in files:
        d = p.split("/")[0] if "/" in p else "."
        dirs[d] = dirs.get(d, 0) + 1
    t = t.replace("@FILES@", ", ".join("`%s/` %d" % (d, dirs[d]) for d in sorted(dirs) if d != "."))
    return t.encode("utf-8")


def write_corpus(out):
    files = dict(FILES)
    lines = ["\t".join(HEADER)]
    for r in ROWS:
        lines.append("\t".join(tsv_cell(r[k]) for k in HEADER))
    files["EXPECT.tsv"] = ("\n".join(lines) + "\n").encode("utf-8")
    files["MUTANTS.tsv"] = mutants_tsv()
    files["generated/GENERATED.tsv"] = generated_tsv()
    with open(os.path.join(HERE, "AMBIGUITIES.in"), "rb") as fh:
        files["AMBIGUITIES.md"] = fh.read()
    files["README.md"] = readme(files)
    sums = ["%s *%s" % (sha(files[p]), p) for p in sorted(files, key=lambda s: s.encode("utf-8"))]
    files["SHA256SUMS"] = ("\n".join(sums) + "\n").encode("utf-8")
    for p, b in files.items():
        assert b"\r" not in b, p
        dst = os.path.join(out, *p.split("/"))
        os.makedirs(os.path.dirname(dst), exist_ok=True)
        with open(dst, "wb") as fh:
            fh.write(b)
    return files


def main(argv):
    out = CORPUS
    if "--out" in argv:
        out = os.path.abspath(argv[argv.index("--out") + 1])
    results = build_all()
    files = write_corpus(out)
    pos = sum(1 for r in ROWS if r["error"] == "-")
    print("wrote %d files, %d rows (%d positive, %d negative) into %s" % (len(files), len(ROWS), pos, len(ROWS) - pos,
                                                                         out if out != CORPUS else "the corpus directory"))
    print("self-checks passed: S-1 on %d view rows, S-2 divergence on LE13, S-3, T-09, LC restatements, leaf/hidden brute force"
          % SELF["S-1 rows"])
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
