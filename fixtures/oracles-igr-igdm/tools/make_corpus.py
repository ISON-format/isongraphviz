#!/usr/bin/env python3
"""Generates the DRAFT corpus fixtures/oracles-igr-igdm (design 41 rev 4, section 8) - CPython 3.12 stdlib only.

Usage (from the corpus directory):   python tools/make_corpus.py [--out DIR]
Inputs are always read relative to this corpus directory (../oracles, ../oracles-igl, ../oracles-igl-igdm,
../oracles-igr); outputs go to DIR (default: the corpus directory).  Then run tools/make_sums.py.

Order (design 41 section 8.6): (1) reproduce every printed byte string of section 10 and the section 8.3 /
10.4 cross-check values; (2) build R1-R6 and LR1-LR6 with the asserts of step 2; (3) compute every row with
tools/igr2.py; (4) cross-check core bytes, states and accessibility with fixtures/oracles-igr/tools/igr.py;
(5) write the files.  A cross-check difference is printed and makes the run fail.

Appended for design 45 rev 4 (renderer-core step 4b; OD-56 (a2), OD-57..OD-61 (a)), section 9.7: reproduce the
worked examples WE-1..WE-4 and every cross-check value of sections 9.3 and 10 (tools/printed45.py) before any
row is written; build R7, LR7, R8, LR8 (section 9.3); rows GI08-GI16 and GA03 appended after GA02 (section 9.4);
every row listed in RETIRED.tsv (GI03) regenerates with the step-2 function initial_enriched_state, every other
initial and a11y row with initial_enriched_state_4b (OD-59 (a)); RETIRED.tsv and ERRATA.tsv (sections 9.2, 9.5)
and MUTANTS.tsv lines N49-N62 (section 11.1) are written here.  New inputs outside this corpus
(../oracles-lod-igdm/scenes/, layouts/, ../oracles-svg-igdm/scenes/, layouts/) are checked against their
.sha256 sidecars before use.
"""
import json, os, sys

sys.dont_write_bytecode = True
HERE = os.path.dirname(os.path.abspath(__file__))
CORPUS = os.path.dirname(HERE)
sys.path.insert(0, HERE)
import igr2 as R                                        # noqa: E402
import printed as P                                     # noqa: E402
import printed45 as P45                                 # noqa: E402

PROBLEMS = []


def rd(rel):
    with open(os.path.normpath(os.path.join(CORPUS, rel)), "rb") as f:
        return f.read()


def check(cond, msg):
    if not cond:
        PROBLEMS.append(msg)
        print("CHECK FAILED:", msg)


def wr(out, rel, data):
    p = os.path.join(out, rel)
    os.makedirs(os.path.dirname(p), exist_ok=True)
    with open(p, "wb") as f:
        f.write(data)


def jin(o):
    return json.dumps(o, sort_keys=True, separators=(",", ":"), ensure_ascii=False)


# ------------------------------------------------------------------------------------------------------------
# input paths
# ------------------------------------------------------------------------------------------------------------
def E(n):
    return f"../oracles-igl-igdm/scenes/{n}.scene.json"


def EL(n):
    return f"../oracles-igl-igdm/layouts/{n}.layout.json"


def IS(n):
    return f"../oracles-igl/scenes/{n}.scene.json"


def IL(n):
    return f"../oracles-igl/layouts/{n}.layout.json"


def RS(n):
    return f"scenes/{n}.scene.json"


def RL(n):
    return f"layouts/L{n}.layout.json"


def LS(n):
    return f"../oracles-lod-igdm/scenes/{n}.scene.json"


def LL(n):
    return f"../oracles-lod-igdm/layouts/{n}.layout.json"


def VS(n):
    return f"../oracles-svg-igdm/scenes/{n}.scene.json"


def VL(n):
    return f"../oracles-svg-igdm/layouts/{n}.layout.json"


# foreign inputs that design 45 adds (section 9.4): each is checked against its .sha256 sidecar before use
FOREIGN45 = [LS("HG"), LL("LHG"), LS("HGO"), LL("LHGO"), LS("VC"), LL("LVC"), LS("DUH"), LL("LDUH"), LS("W"), LL("LW"),
             VS("H1"), VL("LH1")]

O1 = "../oracles/o1-basic.scene.json"
O4 = "../oracles/o4-undirected.scene.json"
B01 = "../oracles-igl/bind/B01.layout.json"
M = lambda n: f"../oracles-igr/models/{n}.model.json"     # noqa: E731

AUTHORED = {}      # rel path -> bytes (scenes/ and layouts/ of this corpus)


def read_input(rel):
    if rel in AUTHORED:
        return AUTHORED[rel]
    return rd(rel)


# ------------------------------------------------------------------------------------------------------------
# authored scenes R1-R6, layouts LR1-LR6 (design 41 section 8.3)
# ------------------------------------------------------------------------------------------------------------
R0 = [{"igdm_payload_sha256": "0" * 64, "kind": "IGDC/1",
       "payload_sha256": "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"}]
ROLE = R.ROLE


def enrich(base_rel):
    sc = json.loads(rd(base_rel).decode("utf-8"))
    sc["extensions"] = ["igs-igdm/1"]
    sc["enrichments"] = json.loads(json.dumps(R0))
    return sc


def ref(sc, k):
    r = sc["nodes"][k]["ref"]
    return {"id": r["id"], "type": r["type"]}


def build_R():
    out = {}
    # R1: O4 (section 10.2)
    s = enrich(O4)
    n0, n1 = s["nodes"]
    n0.update({"a11y_role": "x-tree", "a11y_text": "first node", "interaction": {"selectable": False},
               "ring": "x-halo", "visibility": "hidden"})
    n1.update({"a11y_role": "info", "display_label": "Two", "emphasis": "low", "lod_min": 3, "ring": "info",
               "role": "warning", "visibility": "collapsed", "x-note": "ignored"})
    s["edges"][0].update({"display_label": "one to two", "interaction": {"focusable": False}})
    s["edges"][1].update({"lod_min": 1024, "role": "x-loop", "visibility": "hidden"})
    s["groups"] = [
        {"a11y_text": "inner group", "id": "inner", "intent": "hierarchy", "members": [ref(s, 1)], "parent": "outer",
         "role": "positive", "visibility": "collapsed"},
        {"collapsed": True, "display_label": "Outer", "id": "outer", "intent": "hierarchy", "lod_min": 2,
         "members": [ref(s, 0)], "role": "x-team"}]
    out["R1"] = (s, O4, IL("F02"))
    # R2: mixed20, F04
    s = enrich(IS("mixed20"))
    for k, n in enumerate(s["nodes"]):
        if k < 10:
            n.update({"role": ROLE[k], "ring": ROLE[(k + 1) % 10], "a11y_role": ROLE[(k + 2) % 10]})
        else:
            n.update({"role": "x-r%d" % k, "ring": "x-ring", "a11y_role": "x-a11y"})
    for j, e in enumerate(s["edges"]):
        e["role"] = ROLE[j % 10] if j < 20 else "x-e"
    s["groups"] = [{"id": "gx", "intent": "hull", "members": [ref(s, k) for k in (0, 1, 2)], "role": "x-g"},
                   {"id": "gy", "intent": "aggregate", "members": [ref(s, k) for k in (3, 4)], "role": "info"}]
    out["R2"] = (s, IS("mixed20"), IL("F04"))
    # R3: parity5, F03
    s = enrich(IS("parity5"))
    N, Ed = s["nodes"], s["edges"]
    N[0].update({"emphasis": "none", "visibility": "visible", "lod_min": 0, "interaction": {"selectable": True}})
    N[1].update({"emphasis": "low", "visibility": "hidden", "lod_min": 1, "interaction": {"expandable": True}})
    N[2].update({"emphasis": "medium", "visibility": "collapsed", "lod_min": 1024,
                 "interaction": {"drilldown": True, "focusable": False}})
    N[3].update({"emphasis": "high", "badge": "+5", "a11y_text": "third person", "display_label": "Carol"})
    Ed[0].update({"emphasis": "high", "interaction": {"selectable": False}})
    Ed[1].update({"visibility": "hidden", "a11y_text": "works at"})
    Ed[2].update({"display_label": "knows", "lod_min": 7})
    s["groups"] = [{"id": "h", "intent": "hull", "members": [ref(s, 4)], "visibility": "hidden"}]
    out["R3"] = (s, IS("parity5"), IL("F03"))
    # R4: mixed20, F04 (groups written in UTF-8 id order)
    s = enrich(IS("mixed20"))
    s["groups"] = [
        {"id": "B", "intent": "collapse", "members": [ref(s, k) for k in (3, 4, 5)], "collapsed": True, "lod_min": 4},
        {"id": "Z9", "intent": "aggregate", "parent": "B", "members": [ref(s, k) for k in (6, 7)]},
        {"id": "a", "intent": "hierarchy", "members": [], "display_label": "root"},
        {"id": "a.b", "intent": "hierarchy", "parent": "a", "members": [ref(s, k) for k in (0, 1)]},
        {"id": "a.b.c", "intent": "hierarchy", "parent": "a.b", "members": [ref(s, 2)]},
        {"id": "z", "intent": "hull", "members": [ref(s, k) for k in (0, 3, 19)], "a11y_text": "hull z"}]
    out["R4"] = (s, IS("mixed20"), IL("F04"))
    # R5: O1, F01
    s = enrich(O1)
    s["nodes"][0].update({"interaction": {"selectable": False, "x-k": 1}, "x-n": "v"})
    s["edges"][0]["x-e"] = [1, 2]
    s["groups"] = [{"id": "g", "intent": "hull", "members": [ref(s, 0)], "x-g": {"a": True}}]
    s["layout_intent"] = {"family": "x-fam", "x-l": 0,
                          "nodes": [{"ref": ref(s, 1), "rank": "5", "x-r": "q"}]}
    out["R5"] = (s, O1, IL("F01"))
    # R6: O1, F01, everything hidden
    s = enrich(O1)
    for o in s["nodes"] + s["edges"]:
        o["visibility"] = "hidden"
    out["R6"] = (s, O1, IL("F01"))
    return out


def build_R45():
    """design 45 section 9.3: R7 (parity5, F03) and R8 (O1, F01); groups written in UTF-8 id order."""
    out = {}
    # R7
    s = enrich(IS("parity5"))
    s["nodes"][4]["visibility"] = "hidden"                      # s:p1
    s["groups"] = [
        {"id": "a", "intent": "hierarchy", "members": [], "visibility": "hidden"},
        {"id": "a.k", "intent": "collapse", "members": [ref(s, 0)], "parent": "a"},                     # s:acme
        {"id": "b", "intent": "hierarchy", "members": [ref(s, 2)], "visibility": "collapsed"},          # s:bob
        {"id": "b.h", "intent": "hull", "members": [ref(s, 3)], "parent": "b", "visibility": "hidden"}]  # s:carol
    out["R7"] = (s, IS("parity5"), IL("F03"))
    out["R8"] = (chain_scene(65), O1, IL("F01"))
    return out


def chain_scene(n):
    """O1 with groups g00 .. g(n-1), intent hierarchy: g00 hidden without members or parent; gk parent g(k-1);
    the last group has the member i:1 (design 45 section 9.3 R8 for n = 65; n = 66 is R8x, refused)."""
    s = enrich(O1)
    gs = []
    for k in range(n):
        g = {"id": "g%02d" % k, "intent": "hierarchy", "members": []}
        if k == 0:
            g["visibility"] = "hidden"
        else:
            g["parent"] = "g%02d" % (k - 1)
        if k == n - 1:
            g["members"] = [ref(s, 0)]
            assert g["members"][0] == {"id": "i:1", "type": "person"}
        gs.append(g)
    s["groups"] = gs
    return s


def make_authored():
    authored = dict(build_R())
    authored.update(build_R45())
    for name, (sc, base_rel, lay_rel) in authored.items():
        sb = R.cj(sc)
        check(R.canonical_enriched(json.loads(sb.decode("utf-8"))) == sb, f"{name}: not canonical")
        try:
            v, ssha, core = R.verify_enriched(sb)
        except R.Err as e:
            check(False, f"{name}: lite verifier refuses: {e.tag}")
            continue
        # step-4 projection versus the base scene (design 41 section 8.6 step 2)
        base = rd(base_rel)
        xk = [(c, i, k) for c in ("nodes", "edges") for i, o in enumerate(sc[c]) for k in o if R._is_x(k)]
        if xk:
            # AMBIGUITIES A-02: node/edge x- keys are not reserved names, so the step-4 projection keeps them;
            # assert the projection equals the base scene plus exactly those keys (R1: x-note; R5: x-n, x-e)
            b = json.loads(base.decode("utf-8"))
            for c, i, k in xk:
                b[c][i][k] = sc[c][i][k]
            check(core == R.canonical_core(b), f"{name}: projection is not the base scene + {[k for _, _, k in xk]}")
            check(core != base, f"{name}: projection unexpectedly equals the base scene")
            print(f"{name}: projection = base scene + node/edge x- keys {[k for _, _, k in xk]} (A-02)")
        else:
            check(core == base, f"{name}: projection differs from its base scene")
        lo = json.loads(rd(lay_rel).decode("utf-8"))
        frozen_hash = lo["scene_sha256"]
        lo["scene_sha256"] = ssha
        lb = R.cj(lo)
        check(lb == rd(lay_rel).replace(frozen_hash.encode(), ssha.encode()), f"L{name}: not the frozen layout with 64 hex replaced")
        lsha = R.sha(lb)
        if name in P.SCENE_XCHECK:
            n, p1, s1, p2, s2 = P.SCENE_XCHECK[name]
            check(len(sb) == n and ssha.startswith(p1) and ssha.endswith(s1), f"{name}: scene cross-check {len(sb)} {ssha}")
            check(lsha.startswith(p2) and lsha.endswith(s2), f"L{name}: layout cross-check {lsha}")
        else:                       # design 45 section 9.3: full sizes and hashes
            check((len(sb), ssha) == (getattr(P45, name + "_LEN"), getattr(P45, name + "_SHA")), f"{name}: design 45 9.3 scene {len(sb)} {ssha}")
            check((len(lb), lsha) == (getattr(P45, "L" + name + "_LEN"), getattr(P45, "L" + name + "_SHA")), f"L{name}: design 45 9.3 layout {len(lb)} {lsha}")
        AUTHORED[RS(name)] = sb
        AUTHORED[RL(name)] = lb


# ------------------------------------------------------------------------------------------------------------
# rows (design 41 section 8.5)
# ------------------------------------------------------------------------------------------------------------
ROWS = []


def row(id_, op, scene, layout, input_=None, expected="-", core="-", claim="", note="", reuse=False):
    ROWS.append(dict(id=id_, group=id_[:2], op=op, scene=scene, layout=layout,
                     input="-" if input_ is None else jin(input_), inp=input_ or {}, expected=expected, core=core,
                     claim=claim, note=note, reuse=reuse))


SZ = {"size": {"height": 600, "width": 900}}


def define_rows(label_n):
    ge = [("GE01", E("E1"), EL("EF01"), "worked example 10.1"), ("GE02", E("E2"), EL("EF02"), "E2 self-loop role, hierarchy group"),
          ("GE03", E("E3"), EL("EF03"), "every node collapsed, lod_min 3, not selectable"),
          ("GE04", E("E4"), EL("EF04"), "display labels, x-test role, hull and collapse groups"),
          ("GE05", E("E5"), EL("EF07"), "no node: no bounds, groups [], extensions present"),
          ("GE06", E("E6"), EL("EF08"), "badge 1, ring warning"), ("GE07", E("E7"), EL("EF09"), "display_label U+1F600"),
          ("GE08", E("E8"), EL("EF11"), "1,022-unit labels, a11y_text k"), ("GE09", E("E10"), EL("EX06"), "5,000-character id"),
          ("GE10", E("S12x"), EL("EX05"), "V1b pipeline scene: layout_intent dropped"), ("GE11", E("S12x"), EL("EF13"), "S12x FORCE"),
          ("GE12", E("E1"), EL("EX01"), "FIXED, negative and fractional coordinates"), ("GE13", E("E4b"), EL("EF12"), "E4b"),
          ("GE14", RS("R1"), RL("R1"), "worked example 10.2"), ("GE15", RS("R2"), RL("R2"), "every ROLE token; x- degradation"),
          ("GE16", RS("R3"), RL("R3"), "closed values, explicit defaults, partial interaction, hidden"),
          ("GE17", RS("R4"), RL("R4"), "group order, member and parent indexes"), ("GE18", RS("R5"), RL("R5"), "x- keys ignored; layout_intent not carried"),
          ("GE19", RS("R6"), RL("R6"), "everything hidden"), ("GE20", E("E1"), EL("EB10"), "layout x- key ignored; only layout_sha256 differs from GE01")]
    for i, s, l, note in ge:
        row(i, "build", s, l, expected=f"models/{i}.model.json", core=f"models/{i}.core.json", note=note)
    gc = [("GC01", O1, IL("F01"), "M01"), ("GC02", O4, IL("F02"), "M02"), ("GC03", IS("empty"), IL("F07"), "M03"),
          ("GC04", IS("unicode"), IL("F09"), "M05")]
    for i, s, l, m in gc:
        row(i, "build", s, l, expected=f"models/{i}.model.json", core=M(m), note=f"core scene: defaults, no extensions, groups []; core = {m}")
    row("GC05", "build", IS("bind-a"), B01, claim="LAYOUT:SCENE_MISMATCH/", note="frozen B01 forged-hash case")
    row("GC06", "build", IS("B07"), IL("F11"), claim="IGS:INVALID_SCENE/NON_CANONICAL", note="frozen B07 non-canonical scene")
    row("GC07", "core-build", E("E1"), EL("EF01"), claim="IGS:UNSUPPORTED_EXTENSION/", note="buildRenderModel refuses an enriched scene")
    row("GC08", "core-build", RS("R1"), RL("R1"), claim="IGS:UNSUPPORTED_EXTENSION/", note="buildRenderModel refuses an enriched scene")
    gb = [("GB01", E("E1"), IL("F01"), "LAYOUT:SCENE_MISMATCH/", "layout bound to the projection"),
          ("GB02", O1, EL("EF01"), "LAYOUT:SCENE_MISMATCH/", "core scene, enriched-bound layout"),
          ("GB03", E("E1b"), EL("EF01"), "LAYOUT:SCENE_MISMATCH/", "hint-only difference"),
          ("GB04", E("E1"), EL("EB07"), "LAYOUT:INCOMPLETE_LAYOUT/MISSING_NODE", ""),
          ("GB05", E("E1"), EL("EB08"), "LAYOUT:INCOMPLETE_LAYOUT/UNKNOWN_NODE", ""),
          ("GB06", E("Z01"), EL("EF01"), "IGS:INVALID_SCENE/INVALID_ENRICHMENT", "no enrichments"),
          ("GB07", E("Z02"), EL("EF01"), "IGS:UNSUPPORTED_EXTENSION/", "igs-igdm/2"),
          ("GB08", E("Z03"), EL("EF01"), "IGS:INVALID_SCENE/RESERVED_FIELD", "edge badge"),
          ("GB09", E("Z04"), EL("EF01"), "IGS:INVALID_SCENE/INVALID_HINT_VALUE", "numeric rank"),
          ("GB10", E("Z05"), EL("EF01"), "IGS:INVALID_SCENE/DANGLING_MEMBER", "member s:zed"),
          ("GB11", E("Z07"), EL("EF01"), "IGS:INVALID_SCENE/NON_CANONICAL", "groups []"),
          ("GB12", E("Z10"), EL("EF01"), "IGS:INVALID_SCENE/TOO_DEEP", "65 nested arrays in layout_intent x-deep"),
          ("GB13", E("E1"), EL("EO04"), "LAYOUT:INVALID_COORDINATE/NOT_INTEGER", "x 173961.5")]
    for i, s, l, c, note in gb:
        row(i, "build", s, l, claim=c, note=note)
    go = [("GO01", E("Z05"), EL("EF01"), {"limits": {"maxNodes": -1}}, "INVALID_INPUT/OUT_OF_RANGE", "limits before the scene"),
          ("GO02", E("Z05"), EL("EF01"), {"limits": {"maxSceneBytes": 0}}, "RESOURCE_LIMIT/BYTES_LIMIT", "bytes before the scene"),
          ("GO03", E("E4"), IL("F04"), {"limits": {"maxNodes": 19}}, "LAYOUT:SCENE_MISMATCH/", "binding before counts"),
          ("GO04", E("E4"), EL("EF04"), {"limits": {"maxNodes": 19, "maxTotalLabelUnits": 0}}, "RESOURCE_LIMIT/NODE_LIMIT", "nodes before labels"),
          ("GO05", E("E4"), EL("EF04"), {"limits": {"maxEdges": 36, "maxTotalLabelUnits": 0}}, "RESOURCE_LIMIT/EDGE_LIMIT", "edges before labels"),
          ("GO06", E("Z05"), EL("EF01"), {"limits": {"maxNodez": 1}}, "INVALID_INPUT/SCHEMA", "unknown limit key"),
          ("GO07", E("Z05"), EL("EO04"), None, "IGS:INVALID_SCENE/DANGLING_MEMBER", "scene before layout"),
          ("GO08", E("E4"), EL("EF04"), {"limits": {"maxLayoutBytes": 0, "maxNodes": 0}}, "RESOURCE_LIMIT/BYTES_LIMIT", "bytes before counts")]
    for i, s, l, inp, c, note in go:
        row(i, "build", s, l, inp, claim=c, note=note)
    nE7, nR4, nR3, nR2 = label_n
    lenE10, lenEF04 = len(rd(E("E10"))), len(rd(EL("EF04")))
    row("GL01", "build", E("E7"), EL("EF09"), {"limits": {"maxTotalLabelUnits": nE7}}, "models/GE07.model.json", "models/GE07.core.json", note=f"N = {nE7}", reuse=True)
    row("GL02", "build", E("E7"), EL("EF09"), {"limits": {"maxTotalLabelUnits": nE7 - 1}}, claim="RESOURCE_LIMIT/LABEL_LIMIT", note=f"N - 1 = {nE7 - 1}")
    row("GL03", "build", RS("R4"), RL("R4"), {"limits": {"maxTotalLabelUnits": nR4}}, "models/GE17.model.json", "models/GE17.core.json", note=f"N = {nR4} (group strings)", reuse=True)
    row("GL04", "build", RS("R4"), RL("R4"), {"limits": {"maxTotalLabelUnits": nR4 - 1}}, claim="RESOURCE_LIMIT/LABEL_LIMIT", note=f"N - 1 = {nR4 - 1}")
    row("GL05", "build", E("E10"), EL("EX06"), {"limits": {"maxSceneBytes": lenE10}}, "models/GE09.model.json", "models/GE09.core.json", note=f"maxSceneBytes = scene length {lenE10}", reuse=True)
    row("GL06", "build", E("E10"), EL("EX06"), {"limits": {"maxSceneBytes": lenE10 - 1}}, claim="RESOURCE_LIMIT/BYTES_LIMIT", note="scene length - 1")
    row("GL07", "build", E("E4"), EL("EF04"), {"limits": {"maxNodes": 19}}, claim="RESOURCE_LIMIT/NODE_LIMIT", note="20 nodes")
    row("GL08", "build", E("E4"), EL("EF04"), {"limits": {"maxEdges": 36}}, claim="RESOURCE_LIMIT/EDGE_LIMIT", note="37 edges")
    row("GL09", "build", E("E4"), EL("EF04"), {"limits": {"maxLayoutBytes": lenEF04 - 1}}, claim="RESOURCE_LIMIT/BYTES_LIMIT", note="layout length - 1")
    row("GL10", "build", RS("R3"), RL("R3"), {"limits": {"maxTotalLabelUnits": nR3}}, "models/GE16.model.json", "models/GE16.core.json", note=f"N = {nR3} (badge, node a11y_text, edge strings)", reuse=True)
    row("GL11", "build", RS("R3"), RL("R3"), {"limits": {"maxTotalLabelUnits": nR3 - 1}}, claim="RESOURCE_LIMIT/LABEL_LIMIT", note=f"N - 1 = {nR3 - 1}")
    row("GL12", "build", RS("R2"), RL("R2"), {"limits": {"maxTotalLabelUnits": nR2}}, "models/GE15.model.json", "models/GE15.core.json", note=f"{nR2} = core sum; role tokens not counted", reuse=True)
    gi = [("GI01", E("E1"), EL("EF01"), SZ, "= initialState"), ("GI02", RS("R1"), RL("R1"), SZ, "worked example 10.2"),
          ("GI03", RS("R3"), RL("R3"), SZ, "hidden s:alice and WORKS_AT; group h not applied"),
          ("GI04", RS("R6"), RL("R6"), SZ, "everything hidden: initialState viewport"),
          ("GI05", RS("R1"), RL("R1"), {"size": {"height": 1, "width": 1}}, "1x1")]
    for i, s, l, inp, note in gi:
        row(i, "initial", s, l, inp, f"states/{i}.state.json", note=note)
    row("GI06", "initial", RS("R1"), RL("R1"), {"size": {"height": 600, "width": 0}}, claim="INVALID_INPUT/OUT_OF_RANGE", note="width 0")
    row("GI07", "initial", O1, IL("F01"), SZ, "../oracles-igr/states/S01.state.json", note="core scene: equals S01", reuse=True)
    row("GA01", "a11y", RS("R1"), RL("R1"), SZ, "a11y/GA01.a11y.json", note="worked example 10.2: p 2, not Two")
    row("GA02", "a11y", E("E1"), EL("EF01"), SZ, "a11y/GA02.a11y.json", note="person 1, person ann, KNOWS: not One")
    # appended from design 45 rev 4 section 9.4 (renderer-core step 4b), in this order
    gi45 = [("GI08", RS("R3"), RL("R3"), "supersedes GI03: s:alice (own) and s:p1 (hidden hull h); WORKS_AT (own); viewport refitted; design 45 WE-1"),
            ("GI09", LS("HG"), LL("LHG"), "subtree of any intent (hull q under collapse c under hidden hp; hierarchy h2 under hidden k), overlap with the visible v, explicit visible member s:b; design 45 WE-4"),
            ("GI10", LS("HGO"), LL("LHGO"), "own-hidden s:a inside hidden g: listed once"),
            ("GI11", LS("VC"), LL("LVC"), "hidden collapse group x; v's visibility collapsed hides nothing"),
            ("GI12", LS("DUH"), LL("LDUH"), "hidden child C of a non-hidden parent P without members"),
            ("GI13", LS("W"), LL("LW"), "control: four groups, none hidden, node s:c collapsed: equals the step-2 seed"),
            ("GI14", VS("H1"), VL("LH1"), "hidden hull g4 hides s:bob, although s:bob is also in the visible hulls g1, g6"),
            ("GI15", RS("R7"), RL("R7"), "R7 (design 45 section 9.3): group-hidden s:acme before own-hidden s:p1; b collapsed hides nothing; hidden hull b.h under b hides s:carol only; design 45 WE-2"),
            ("GI16", RS("R8"), RL("R8"), "R8 (design 45 section 9.3): the only hidden group is 64 parent steps above the member's group; design 45 WE-3")]
    for i, s, l, note in gi45:
        row(i, "initial", s, l, SZ, f"states/{i}.state.json", note=note)
    row("GA03", "a11y", RS("R3"), RL("R3"), SZ, "a11y/GA03.a11y.json", note="the accessible model follows the seed: neither s:alice nor s:p1 is listed")


# design 45 section 9.2 (OD-57 (a)): retired rows; id erratum successor check reason
RETIRED = [("GI03", "RT-01", "GI08", "differs",
            "design 45 (owner OD-48 (b), OD-54 (a1), OD-55 (b)): initialEnrichedState also seeds the members of hidden groups; "
            "R3's hidden hull h now hides s:p1, and the viewport is refitted")]
RETIRED_IDS = {r[0] for r in RETIRED}
# design 45 section 9.5 (OD-58 (a)): corrections to MUTANTS.tsv; id file subject correction reason
ERRATA = [
    ("ER-01", "MUTANTS.tsv", "N31", "killers: remove GI03", "GI03 is retired (RT-01)"),
    ("ER-02", "MUTANTS.tsv", "N31", "killers: add GI08",
     "GI08 supersedes GI03; under N31 its WORKS_AT is not listed (measured on the design author's prototype and sandbox; "
     "the oracle author confirms it with the Python reference's N31 switch on the new function, \u00a79.7)"),
    ("ER-03", "MUTANTS.tsv", "N32", "killers: remove GI03", "GI03 is retired (RT-01)"),
    ("ER-04", "MUTANTS.tsv", "N32", "killers: add GI08", "under N32 R3's collapsed s:bob is listed (measured as for ER-02; confirmed likewise)"),
    ("ER-05", "MUTANTS.tsv", "N33", "killers: add GI08",
     "answers A-03: in GI08 the group-hidden s:p1 is on the bounding box, so a fit over all nodes differs (measured as for ER-02; confirmed likewise)"),
    ("ER-06", "MUTANTS.tsv", "N38", "retired",
     "per design 45 \u00a74.1, \u00a79.5 and \u00a711.1: N38 (MUTANTS.tsv: \"initialEnrichedState hides the members of a group with visibility hidden\") "
     "is now in the specification's direction (design 45 \u00a74.1 seeds those members), its transform no longer applies to the specified code "
     "(design 45 \u00a711.1), and the faults it stood for are N49-N53 (design 45 \u00a711.1)")]


def compute(r):
    """Returns ('ok', {kind: bytes}) or ('err', tag)."""
    s, l = read_input(r["scene"]), read_input(r["layout"])
    try:
        if r["op"] == "core-build":
            em = R.build(s, l, r["inp"], enriched=False)
            return "ok", {"core": R.model_bytes(em)}
        em = R.build(s, l, r["inp"], enriched=True)
        if r["op"] == "build":
            return "ok", {"model": R.enriched_model_bytes(em), "core": R.model_bytes(em), "em": em}
        seed = R.initial_enriched_state if r["id"] in RETIRED_IDS else R.initial_enriched_state_4b
        st = seed(em, r["inp"]["size"])
        if r["op"] == "initial":
            return "ok", {"state": R.state_bytes(st), "em": em}
        return "ok", {"a11y": R.a11y_bytes(em, st), "em": em}
    except R.Err as e:
        return "err", e.tag


def expected_outcome(r, files):
    """What the row pins: the bytes of 'expected' (+ 'core' for build), or the error."""
    if r["error"] != "-":
        return ("err", r["error"])
    out = [files[r["expected"]]]
    if r["op"] == "build":
        out.append(files[r["core"]])
    return ("ok", tuple(out))


def outcome(r, res):
    kind, v = res
    if kind == "err":
        return ("err", v)
    if r["op"] == "build":
        return ("ok", (v["model"], v["core"]))
    if r["op"] == "core-build":
        return ("ok", (v["core"],))
    return ("ok", (v["state"] if r["op"] == "initial" else v["a11y"],))


# ------------------------------------------------------------------------------------------------------------
# mutants (design 41 section 9; killers as listed there, except where AMBIGUITIES records a finding)
# ------------------------------------------------------------------------------------------------------------
MUTANTS = [
    ("N01", "an x- role kept verbatim", "GE01,GE15"),
    ("N02", "an x- role omitted instead of neutral", "GE01,GE15"),
    ("N03", "an x- ring kept, or materialized as neutral", "GE14,GE15"),
    ("N04", "an x- a11y_role kept", "GE14,GE15"),
    ("N05", "an x- group role kept", "GE14,GE15"),
    ("N06", "an x- edge role kept", "GE14,GE15"),
    ("N07", "the ROLE copy lacks emphasis-low (so that token degrades)", "GE15,T-10"),
    ("N08", "defaults not materialized (absent stays absent)", "GE01"),
    ("N09", "node interaction defaults wrong (expandable true or focusable false)", "GE01"),
    ("N10", "edge interaction gains expandable/drilldown", "GE01"),
    ("N11", "an explicit partial interaction replaces the defaults instead of merging (missing keys dropped)", "GE16,GE14"),
    ("N12", "label replaced by display_label", "GE01,GE14"),
    ("N13", "group members written as wire refs", "GE01"),
    ("N14", "group parent written as the parent's id", "GE14,GE17"),
    ("N15", "groups re-ordered (by intent)", "GE17"),
    ("N16", "group defaults not materialized (collapsed, visibility, lod_min, role absent)", "GE01,GE17"),
    ("N17", "src/enriched.ts: the BoundPair passed to deriveModel carries sceneSha256 = SHA-256(coreSceneBytes)", "GE01,GE20"),
    ("N18", "src/enriched.ts: bindEnrichedLayout(s, l) replaced by verifyEnrichedScene(s) then bindLayout(coreSceneBytes, l)", "GB01,GE01"),
    ("N19", "src/enriched.ts: the sceneBytes argument of deriveModel is coreSceneBytes instead of the snapshot", "T-05"),
    ("N20", "label budget ignores hint strings", "GL02"),
    ("N21", "label budget counts code points", "GL02"),
    ("N22", "label budget ignores group strings", "GL04"),
    ("N23", "BYTES_LIMIT after binding", "GO02"),
    ("N24", "NODE_LIMIT before binding", "GO03"),
    ("N25", "limits resolved after the first await", "T-04"),
    ("N26", "layout_intent carried into the model", "GE10,GE18"),
    ("N27", "extensions always omitted, or always present", "GE01,GC01"),
    ("N28", "an x- key (node, edge, interaction, group) copied into the model", "GE14,GE18"),
    ("N29", "a declared-hidden element dropped from nodes/edges", "GE14,GE19"),
    ("N30", "degree ignores declared-hidden edges", "GE14"),
    ("N31", "initialEnrichedState ignores edge visibility", "GI02,GI03"),
    ("N32", "initialEnrichedState treats collapsed as hidden", "GI02,GI03"),
    ("N33", "initialEnrichedState fits over all nodes", "GI02"),
    ("N34", "initialEnrichedState lists edges incident to hidden nodes in hidden.edges", "GI02"),
    ("N35", "buildRenderModel switched to bindEnrichedLayout", "GC07,GC08"),
    ("N36", "isRenderModel accepts igr-model/2 (or em carries the /1 brand)", "T-05"),
    ("N37", "a verification field written into em or its bytes", "T-09"),
    ("N38", "initialEnrichedState hides the members of a group with visibility hidden", "GI03"),
    ("N39", "accessible names built from display_label", "GA01,GA02"),
    ("N40", "label budget ignores badge", "GL11"),
    ("N41", "label budget ignores edge display_label and a11y_text", "GL11"),
    ("N42", "label budget ignores node a11y_text", "GL11"),
    ("N43", "label budget counts role, ring, a11y_role and group role tokens", "GL12"),
    ("N44", "enrichmentOf returns undefined for em.model (link not defined), or returns em for any branded model", "T-15"),
    ("N45", "enrichmentOf without the isRenderModel guard (the getter is called on any object)", "T-15"),
    ("N46", "enrichmentOf without the try/catch around the getter", "T-15"),
    # appended from design 43 rev 2, OD-33 (a), step 3a (renderer-core/headless-enriched; killer T-16 of step 3a)
    ("N47", "createEnrichedHeadlessRenderer ignores enrichmentOf (never seeds initialEnrichedState)", "T-16"),
    ("N48", "createEnrichedHeadlessRenderer seeds initialEnrichedState even when an explicit initial is given", "T-16"),
    # appended from design 45 rev 4 section 11.1 (renderer-core step 4b; inline killers T-18..T-21 of its section 8)
    ("N49", "initialEnrichedState: the step-2 seed (the group term hiddenByGroup not used)", "GI08,GI09,GI15,T-18,T-21"),
    ("N50", "initialEnrichedState: hull groups skipped (their members not seeded)", "GI08,GI14,T-18"),
    ("N51", "initialEnrichedState: a group's own declaration only (no ancestor through parent)", "GI09,GI15,T-18"),
    ("N52", "initialEnrichedState: the group and its parent only (chain bound 2)", "GI09,GI16,T-18"),
    ("N53", "initialEnrichedState: a node hidden only if every containing group is hidden by declaration", "GI09,GI14,T-18"),
    ("N54", "initialEnrichedState: own-hidden nodes first, then group-hidden (not merged in scene order)", "GI15"),
    ("N55", "initialEnrichedState: a node both own- and group-hidden listed twice", "GI10,T-18"),
    ("N56", "initialEnrichedState: viewport fitted over the own-hidden seed only", "GI08,GI15,T-21"),
    ("N57", "initialEnrichedState: group chain bound 64 instead of 65", "GI16,T-19"),
    ("N58", "initialEnrichedState: edges incident to group-hidden nodes listed in hidden.edges", "GI08,GI09,T-21"),
    ("N59", "initialEnrichedState: a group's visibility collapsed treated as hidden", "GI02,GI15,T-18"),
    ("N60", "initialEnrichedState: own-hidden nodes dropped (group-hidden only)", "GI02,GI15,T-18,T-21"),
    ("N61", "initialEnrichedState: member indexes not guarded (isIndex removed in the member loop)", "T-20"),
    ("N62", "initialEnrichedState: parent guard reduced to p === undefined (a numeric string parent is followed)", "T-20"),
]


# ------------------------------------------------------------------------------------------------------------
# igr.py cross-check (fixtures/oracles-igr/tools/igr.py, an independent IGR/1 reference)
# ------------------------------------------------------------------------------------------------------------
def igr_ref():
    sys.path.insert(0, os.path.normpath(os.path.join(CORPUS, "../oracles-igr/tools")))
    import igr
    return igr


def strip_parts(r):
    """(projection bytes, l' bytes) of an accepted row (design 41 section 6.2)."""
    s, l = read_input(r["scene"]), read_input(r["layout"])
    _, _, p = R.verify_enriched(s)
    lo = json.loads(l.decode("utf-8"))
    lo["scene_sha256"] = R.sha(p)
    return p, R.cj(lo)


def replace_hashes(core_bytes, scene_sha, layout_sha):
    o = json.loads(core_bytes.decode("utf-8"))
    o["scene_sha256"], o["layout_sha256"] = scene_sha, layout_sha
    return R.cj(o)


def scene_group_hidden(sc):
    """Model indexes of the nodes hidden by a group, derived a second way for the igr.py cross-check: over the
    scene's own groups (by id and parent id, not em.groups) with an explicit ancestor list (design 44 section 8.3)."""
    byid = {g["id"]: g for g in sc.get("groups", [])}
    hidden_ids = set()
    for g in byid.values():
        cur, chain = g, [g["id"]]
        while "parent" in cur:
            cur = byid[cur["parent"]]
            chain.append(cur["id"])
        if any(byid[x].get("visibility") == "hidden" for x in chain):
            hidden_ids.add(g["id"])
    keys = {R.rkey(m) for gid in hidden_ids for m in byid[gid]["members"]}
    return {i for i, n in enumerate(sc["nodes"]) if R.rkey(n["ref"]) in keys}


def check_foreign45():
    """design 45 sections 8 and 9.4: every new foreign input equals its .sha256 sidecar (64 hex + LF)."""
    for rel in FOREIGN45:
        side = rd(rel[:-len(".json")] + ".sha256")
        check(side == (R.sha(rd(rel)) + "\n").encode(), f"{rel}: differs from its .sha256 sidecar")


def reproduce45():
    """design 45 section 9.7 steps 1-2: WE-1..WE-4 byte for byte, the other new files by size and hash, the
    retired GI03 value, and the R8x refusal; R7, LR7, R8, LR8 were asserted by make_authored."""
    SZ2 = {"width": 900, "height": 600}

    def st(scene, layout):
        em = R.build(read_input(scene), read_input(layout), {})
        return em, R.initial_enriched_state_4b(em, SZ2)
    for gid, scene, layout, txt, n, h in (("GI08", RS("R3"), RL("R3"), P45.GI08_STATE, P45.GI08_LEN, P45.GI08_SHA),
                                          ("GI15", RS("R7"), RL("R7"), P45.GI15_STATE, P45.GI15_LEN, P45.GI15_SHA),
                                          ("GI16", RS("R8"), RL("R8"), P45.GI16_STATE, P45.GI16_LEN, P45.GI16_SHA),
                                          ("GI09", LS("HG"), LL("LHG"), P45.GI09_STATE, P45.GI09_LEN, P45.GI09_SHA)):
        b = R.state_bytes(st(scene, layout)[1])
        check(b == txt.encode() and len(b) == n and R.sha(b) == h, f"design 45 section 10 {gid}: {len(b)} {R.sha(b)}")
    em = R.build(AUTHORED[RS("R3")], AUTHORED[RL("R3")], {})
    old = R.state_bytes(R.initial_enriched_state(em, SZ2))
    check((len(old), R.sha(old)) == (P45.GI03_LEN, P45.GI03_SHA), "design 45 WE-1: retired GI03 value")
    for rel, scene, layout in (("states/GI10.state.json", LS("HGO"), LL("LHGO")), ("states/GI11.state.json", LS("VC"), LL("LVC")),
                               ("states/GI12.state.json", LS("DUH"), LL("LDUH")), ("states/GI13.state.json", LS("W"), LL("LW")),
                               ("states/GI14.state.json", VS("H1"), VL("LH1")), ("a11y/GA03.a11y.json", RS("R3"), RL("R3"))):
        em, s1 = st(scene, layout)
        b = R.a11y_bytes(em, s1) if rel.startswith("a11y/") else R.state_bytes(s1)
        n, h, ids = P45.XCHECK[rel]
        check((len(b), R.sha(b)) == (n, h), f"design 45 section 10 cross-check {rel}: {len(b)} {R.sha(b)}")
        if ids is not None:
            check([x["id"] for x in s1["hidden"]["nodes"]] == ids, f"design 45 section 10 cross-check {rel}: node list")
        if rel == "states/GI13.state.json":
            check(b == R.state_bytes(R.initial_enriched_state(em, SZ2)), "GI13 equals the step-2 seed")
        if rel == "states/GI14.state.json":
            vp = s1["viewport"]
            check((vp["center_x"], vp["center_y"], vp["zoom"]) == P45.GI14_VIEWPORT, "GI14 viewport")
    try:
        R.verify_enriched(R.cj(chain_scene(66)))
        check(False, "R8x (66 nested groups) accepted")
    except R.Err as e:
        check(e.tag == "IGS:INVALID_SCENE/GROUP_DEPTH", f"R8x: {e.tag}")


def main():
    out = CORPUS
    if "--out" in sys.argv:
        out = os.path.abspath(sys.argv[sys.argv.index("--out") + 1])

    # -------- step 1: reproduce section 10 first --------
    e1, ef01 = rd(E("E1")), rd(EL("EF01"))
    check(len(e1) == P.E1_LEN and R.sha(e1) == P.E1_SHA, "E1 input")
    check(len(ef01) == P.EF01_LEN and R.sha(ef01) == P.EF01_SHA, "EF01 input")
    em = R.build(e1, ef01, {})
    mb, cb = R.enriched_model_bytes(em), R.model_bytes(em)
    check(mb == P.GE01_MODEL.encode() and len(mb) == P.GE01_MODEL_LEN and R.sha(mb) == P.GE01_MODEL_SHA, "10.1 GE01 model")
    check(cb == P.A1_M01.replace("2f37ccf2d351dc8e6b742b5b4d7fe87fc182226a2ba2cf02ffbf832af66b23db", P.EF01_SHA)
          .replace("e8a4357a01a4f47f46a18b8f1c22c15a9f8c26cb06ed6b31588cd5c11407a1dc", P.E1_SHA).encode(), "10.1 GE01 core = A.1 with E1 hashes")
    check(len(cb) == P.GE01_CORE_LEN and R.sha(cb) == P.GE01_CORE_SHA, "10.1 GE01 core size/hash")
    m01 = rd(M("M01"))
    check(m01 == P.A1_M01.encode() and len(m01) == P.M01_LEN and R.sha(m01) == P.M01_SHA, "A.1 = M01")
    check(replace_hashes(cb, "e8a4357a01a4f47f46a18b8f1c22c15a9f8c26cb06ed6b31588cd5c11407a1dc",
                         "2f37ccf2d351dc8e6b742b5b4d7fe87fc182226a2ba2cf02ffbf832af66b23db") == m01, "10.1 strip pin GE01 -> M01")
    st = R.state_bytes(R.initial_enriched_state(em, {"width": 900, "height": 600}))
    check(st == P.GI01_STATE.encode() and len(st) == P.GI01_LEN and R.sha(st) == P.GI01_SHA, "10.1 GI01 state")
    check(P.GI01_STATE.replace(P.EF01_SHA, "2f37ccf2d351dc8e6b742b5b4d7fe87fc182226a2ba2cf02ffbf832af66b23db")
          .replace(P.E1_SHA, "e8a4357a01a4f47f46a18b8f1c22c15a9f8c26cb06ed6b31588cd5c11407a1dc") == P.A2_S01, "10.1 GI01 = A.2 with E1 hashes")
    make_authored()
    r1, lr1 = AUTHORED[RS("R1")], AUTHORED[RL("R1")]
    check(r1 == P.R1_SCENE.encode() and len(r1) == P.R1_LEN and R.sha(r1) == P.R1_SHA, "10.2 R1 scene")
    check(len(lr1) == P.LR1_LEN and R.sha(lr1) == P.LR1_SHA, "10.2 LR1 layout")
    em = R.build(r1, lr1, {})
    mb, cb = R.enriched_model_bytes(em), R.model_bytes(em)
    check(mb == P.GE14_MODEL.encode() and len(mb) == P.GE14_MODEL_LEN and R.sha(mb) == P.GE14_MODEL_SHA, "10.2 GE14 model")
    check(len(cb) == P.GE14_CORE_LEN and R.sha(cb) == P.GE14_CORE_SHA, "10.2 GE14 core")
    sobj = R.initial_enriched_state(em, {"width": 900, "height": 600})
    st = R.state_bytes(sobj)
    check(st == P.GI02_STATE.encode() and len(st) == P.GI02_LEN and R.sha(st) == P.GI02_SHA, "10.2 GI02 state")
    ab = R.a11y_bytes(em, sobj)
    check(ab == P.GA01_A11Y.encode() and len(ab) == P.GA01_LEN and R.sha(ab) == P.GA01_SHA, "10.2 GA01 a11y")
    em = R.build(rd(O1), rd(IL("F01")), {})
    mb = R.enriched_model_bytes(em)
    check(mb == P.GC01_MODEL.encode() and len(mb) == P.GC01_LEN and R.sha(mb) == P.GC01_SHA, "10.3 GC01 model")
    check(R.model_bytes(em) == m01, "10.3 GC01 core = M01")
    if PROBLEMS:
        print("section 10 not reproduced; stopping")
        sys.exit(1)
    print("section 10 reproduced: E1 model/core/state, R1 scene/layout/model/core/state/a11y, GC01 model")
    check_foreign45()
    reproduce45()
    if PROBLEMS:
        print("design 45 sections 9.3 and 10 not reproduced; stopping")
        sys.exit(1)
    print("design 45 reproduced: R7, LR7, R8, LR8; WE-1 GI08, WE-2 GI15, WE-3 GI16, WE-4 GI09 byte for byte; "
          "GI10-GI14, GA03 by size and hash; retired GI03 value; R8x refused GROUP_DEPTH; 12 foreign inputs = sidecars")

    # label sums (design 41 section 3.7) and the GL pins
    def units(rel):
        sc = json.loads(read_input(rel).decode("utf-8"))
        return R.label_units(sc, True), R.label_units(sc, False)
    nE7, cE7 = units(E("E7"))
    nR4, cR4 = units(RS("R4"))
    nR3, cR3 = units(RS("R3"))
    nR2, cR2 = units(RS("R2"))
    check((cE7, nE7) == (10, 12), f"E7 label units core {cE7} total {nE7} (design: 10, 12)")
    check((cR4, nR4) == (241, 251), f"R4 label units core {cR4} total {nR4} (design: 241, 251)")
    check((cR3, nR3) == (77, 109), f"R3 label units core {cR3} total {nR3} (design: 77, 109)")
    check((cR2, nR2) == (241, 241), f"R2 label units core {cR2} total {nR2} (design: 241, 241)")
    r2 = json.loads(AUTHORED[RS("R2")].decode("utf-8"))
    tok = R.role_token_units(r2)
    em2 = R.build(AUTHORED[RS("R2")], AUTHORED[RL("R2")], {})
    tok_model = sum(R.u16(h[k]) for h in em2.nodeHints for k in ("role", "ring", "a11y_role") if k in h) + \
        sum(R.u16(h["role"]) for h in em2.edgeHints) + sum(R.u16(g["role"]) for g in em2.groups)
    check(tok == 633, f"R2 role-token units in the scene {tok} (design: 633)")
    check(tok_model == 605, f"R2 role-token units in the model {tok_model} (design: 605)")
    print(f"label units: E7 {cE7}+{nE7 - cE7}, R4 {cR4}+{nR4 - cR4}, R3 {cR3}+{nR3 - cR3}, R2 {cR2} (tokens {tok} scene, {tok_model} model)")

    # -------- rows --------
    define_rows((nE7, nR4, nR3, nR2))
    files = {}                                   # rel path -> bytes written by this generator
    files.update(AUTHORED)
    for r in ROWS:
        res = compute(r)
        if res[0] == "err":
            r["error"] = res[1]
            check(res[1] == r["claim"], f"{r['id']}: rule-derived error {res[1]} differs from the design's {r['claim']}")
            continue
        r["error"] = "-"
        check(r["claim"] == "", f"{r['id']}: accepted, design claims {r['claim']}")
        v = res[1]
        if r["op"] == "build":
            pairs = [(r["expected"], v["model"]), (r["core"], v["core"])]
        elif r["op"] == "initial":
            pairs = [(r["expected"], v["state"])]
        else:
            pairs = [(r["expected"], v["a11y"])]
        for rel, data in pairs:
            if rel.startswith("../"):
                check(rd(rel) == data, f"{r['id']}: {rel} differs from the computed bytes")
            elif rel in files:
                check(files[rel] == data, f"{r['id']}: {rel} differs from the bytes another row wrote")
            else:
                check(not r["reuse"], f"{r['id']}: reuses {rel}, not written by its source row")
                files[rel] = data
    check(len(ROWS) == 80, f"{len(ROWS)} rows")
    # design 45 section 9.7 step 3: rows whose bytes both seeds must give alike; the retired row differs (RT-01 check)
    for r in ROWS:
        if r["op"] not in ("initial", "a11y") or r["error"] != "-":
            continue
        em = R.build(read_input(r["scene"]), read_input(r["layout"]), r["inp"])
        a = R.initial_enriched_state(em, r["inp"]["size"])
        ba = R.state_bytes(a) if r["op"] == "initial" else R.a11y_bytes(em, a)
        b = R.initial_enriched_state_4b(em, r["inp"]["size"])
        bb = R.state_bytes(b) if r["op"] == "initial" else R.a11y_bytes(em, b)
        if r["id"] in ("GI01", "GI02", "GI04", "GI05", "GI07", "GA01", "GA02", "GI13"):
            check(ba == bb, f"{r['id']}: the step-2 and step-4b seeds differ")
        elif r["id"] in RETIRED_IDS:
            check(ba != bb, f"{r['id']}: retired with check 'differs', but the step-4b seed gives its stored bytes")
            succ = next(x for x in ROWS if x["id"] == dict((t[0], t[2]) for t in RETIRED)[r["id"]])
            check(all(succ[k] == r[k] for k in ("op", "scene", "layout", "input")), f"{r['id']}: successor inputs differ")
            check(files[succ["expected"]] == bb, f"{r['id']}: the step-4b seed of its inputs is not its successor's file")
        else:
            check(ba != bb, f"{r['id']}: new row whose bytes the step-2 seed already gives")

    # -------- strip law, projection law, strip pins, igr.py cross-checks --------
    igr = igr_ref()
    pins = {"GE01": ("M01", "F01"), "GE02": ("M02", "F02"), "GE04": ("M06", "F04"), "GE05": ("M03", "F07"),
            "GE06": ("M04", "F08"), "GE07": ("M05", "F09"), "GE08": ("M08", "F13"), "GE09": ("M09", "X05"),
            "GE12": ("M07", "X01")}
    pin_report = []
    hint_node = ["a11y_role", "a11y_text", "badge", "display_label", "emphasis", "interaction", "lod_min", "ring", "role", "visibility"]
    hint_edge = ["a11y_text", "display_label", "emphasis", "interaction", "lod_min", "role", "visibility"]
    n_strip = n_igr_state = n_igr_a11y = 0
    for r in ROWS:
        if r["error"] != "-" or r["op"] == "core-build":
            continue
        s, l = read_input(r["scene"]), read_input(r["layout"])
        em = R.build(s, l, r["inp"])
        core = R.model_bytes(em)
        p, lp = strip_parts(r)
        # strip law: own reference and igr.py
        own = R.model_bytes(R.build(p, lp, {}, enriched=False))
        stripped = replace_hashes(core, R.sha(p), R.sha(lp))
        check(stripped == own, f"{r['id']}: strip law (own reference)")
        im = igr.build_model(p, lp)
        check(igr.model_bytes(im) == stripped, f"{r['id']}: core differs from igr.py's model of the projection")
        n_strip += 1
        # projection law
        mo = json.loads(R.enriched_model_bytes(em).decode("utf-8"))
        for n in mo["nodes"]:
            for k in hint_node:
                n.pop(k, None)
        for e in mo["edges"]:
            for k in hint_edge:
                e.pop(k, None)
        mo.pop("extensions", None)
        mo.pop("groups", None)
        mo["igr_model"] = "igr-model/1"
        check(R.cj(mo) == core, f"{r['id']}: projection law")
        if r["id"] in pins:
            mname, fname = pins[r["id"]]
            frozen = rd(IL(fname))
            check(lp == frozen, f"{r['id']}: l' differs from frozen {fname}")
            ok = replace_hashes(core, R.sha(p), R.sha(frozen)) == rd(M(mname))
            check(ok, f"{r['id']}: strip pin against {mname}")
            pin_report.append(f"{r['id']} -> {mname}: {'equal' if ok else 'DIFFERENT'}")
        # igr.py: state and accessibility on igr.py's model of the projection, rebound to the enriched hashes
        if r["op"] in ("initial", "a11y"):
            im.scene_sha256, im.layout_sha256 = em.core["scene_sha256"], em.core["layout_sha256"]
            w, h = r["inp"]["size"]["width"], r["inp"]["size"]["height"]
            st0 = igr.initial_state(im, w, h)
            hn = {i for i, hh in enumerate(em.nodeHints) if hh["visibility"] == "hidden"}
            if r["id"] not in RETIRED_IDS:          # design 45: plus the nodes hidden by a group
                hn |= scene_group_hidden(json.loads(read_input(r["scene"]).decode("utf-8")))
            he = {j for j, hh in enumerate(em.edgeHints) if hh["visibility"] == "hidden"}
            vp = igr.fit_vp(im, hn, w, h, igr.default_padding(w, h), st0["viewport"])
            hid = {("n", i) for i in hn} | {("e", j) for j in he}
            st = igr.mk_state(im, set(), hid, None, vp)
            mine = (R.initial_enriched_state if r["id"] in RETIRED_IDS else R.initial_enriched_state_4b)(em, r["inp"]["size"])
            check(igr.serialize_state(im, st) == R.state_bytes(mine), f"{r['id']}: state differs from igr.py")
            n_igr_state += 1
            if r["op"] == "a11y":
                ia = igr.cjb({"accessible": igr.build_accessible(im, st), "announcements": [], "summary": igr.graph_summary(im)})
                check(ia == R.a11y_bytes(em, mine), f"{r['id']}: a11y differs from igr.py")
                n_igr_a11y += 1
    # GC core files: igr.py cross-check of the referenced M files
    for r in ROWS:
        if r["id"] in ("GC01", "GC02", "GC03", "GC04"):
            im = igr.build_model(read_input(r["scene"]), read_input(r["layout"]))
            check(igr.model_bytes(im) == rd(r["core"]), f"{r['id']}: igr.py model differs from {r['core']}")

    # -------- section 10.4 cross-check values --------
    def ab(b, t):
        n, p1, s1 = t
        hh = R.sha(b)
        return len(b) == n and hh.startswith(p1) and hh.endswith(s1)
    for gid, (tm, tc, ts) in P.MODEL_XCHECK.items():
        check(ab(files[f"models/{gid}.model.json"], tm), f"10.4 {gid} model")
        check(ab(files[f"models/{gid}.core.json"], tc), f"10.4 {gid} core")
        r = next(x for x in ROWS if x["id"] == gid)
        em = R.build(read_input(r["scene"]), read_input(r["layout"]), {})
        sb = R.state_bytes(R.initial_enriched_state(em, {"width": 900, "height": 600}))
        check(ab(sb, ts), f"10.4 {gid} state 900x600")
    check(files["states/GI03.state.json"] == R.state_bytes(R.initial_enriched_state(
        R.build(AUTHORED[RS("R3")], AUTHORED[RL("R3")], {}), {"width": 900, "height": 600})), "GI03 = GE16 state")

    if PROBLEMS:
        print(len(PROBLEMS), "problem(s); nothing written")
        sys.exit(1)

    # -------- write --------
    for rel, data in sorted(files.items()):
        wr(out, rel, data)
        if rel.startswith("scenes/") or rel.startswith("layouts/"):
            wr(out, rel[:-len(".json")] + ".sha256", (R.sha(data) + "\n").encode())
    hdr = "id\tgroup\top\tscene\tlayout\tinput\texpected\tcore\terror\tnote\n"
    lines = [hdr] + ["\t".join([r["id"], r["group"], r["op"], r["scene"], r["layout"], r["input"], r["expected"],
                                r["core"], r["error"], r["note"] or "-"]) + "\n" for r in ROWS]
    wr(out, "EXPECT.tsv", "".join(lines).encode("utf-8"))
    wr(out, "MUTANTS.tsv", ("mutant\trule\tkillers\n" + "".join(f"{a}\t{b}\t{c}\n" for a, b, c in MUTANTS)).encode("utf-8"))
    wr(out, "RETIRED.tsv", ("id\terratum\tsuccessor\tcheck\treason\n" + "".join("\t".join(t) + "\n" for t in RETIRED)).encode("utf-8"))
    wr(out, "ERRATA.tsv", ("id\tfile\tsubject\tcorrection\treason\n" + "".join("\t".join(t) + "\n" for t in ERRATA)).encode("utf-8"))
    # README.md = tools/README.in with the data digest (AMBIGUITIES A-01)
    gen = []
    for d, _, names in os.walk(out):
        rel_d = os.path.relpath(d, out).replace(os.sep, "/")
        if rel_d.split("/")[0] in ("scenes", "layouts", "models", "states", "a11y"):
            gen += [f"{rel_d}/{n}" for n in names]
    gen += ["EXPECT.tsv", "MUTANTS.tsv", "RETIRED.tsv", "ERRATA.tsv"]
    gen.sort(key=lambda x: x.encode("utf-8"))
    lines = "".join("%s *%s\n" % (R.sha(open(os.path.join(out, g), "rb").read()), g) for g in gen).encode("utf-8")
    with open(os.path.join(HERE, "README.in"), "rb") as f:
        readme = f.read().decode("utf-8")
    readme = readme.replace("@DATA_DIGEST@", R.sha(lines)).replace("@DATA_FILES@", str(len(gen)))
    wr(out, "README.md", readme.encode("utf-8"))
    counts = {}
    for r in ROWS:
        counts[r["group"]] = counts.get(r["group"], 0) + 1
    oc = {}
    for r in ROWS:
        k = (r["group"], r["op"], "ok" if r["error"] == "-" else "error")
        oc[k] = oc.get(k, 0) + 1
    want = {("GE", "build", "ok"): 20, ("GC", "build", "ok"): 4, ("GC", "build", "error"): 2,
            ("GC", "core-build", "error"): 2, ("GB", "build", "error"): 13, ("GO", "build", "error"): 8,
            ("GL", "build", "ok"): 5, ("GL", "build", "error"): 7, ("GI", "initial", "ok"): 15,
            ("GI", "initial", "error"): 1, ("GA", "a11y", "ok"): 3}
    if oc != want:
        print("per-(group, op, outcome) counts differ from README:", oc)
        sys.exit(1)
    print("data digest", R.sha(lines), len(gen), "files")
    print("rows:", " ".join(f"{g} {n}" for g, n in counts.items()), "total", len(ROWS))
    print(f"strip law: {n_strip} rows; igr.py states {n_igr_state}, a11y {n_igr_a11y}")
    for line in pin_report:
        print("strip pin", line)


if __name__ == "__main__":
    main()
