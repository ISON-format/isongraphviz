#!/usr/bin/env python3
"""Generator of fixtures/oracles-svg-igdm/ (design 43 rev 2, section 17; DRAFT, OD-38).

    python -I -B tools/make_corpus.py --out DIR

writes every corpus file (everything except tools/) into DIR; with no --out it writes into the corpus
directory itself.  Inputs are read from the sibling corpora by relative path (43 section 17.4).  The
generator asserts the authored bytes and hashes of 43 section 17.3, reproduces the worked examples of 17.7
from the rules (tools/printed.py compares them with the text of 43), runs the self-checks of 43 section 17.6
and 30 section 15.9, and prints the comparison with the cross-check table of 43 section 17.8.
"""
import hashlib
import importlib.util
import json
import os
import sys
import xml.etree.ElementTree as ET

sys.dont_write_bytecode = True
HERE = os.path.dirname(os.path.abspath(__file__))
CORPUS = os.path.dirname(HERE)
FIXTURES = os.path.dirname(CORPUS)


def _load(name, path):
    spec = importlib.util.spec_from_file_location(name, path)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


G = _load("igdm_svg_reference", os.path.join(HERE, "igdm_svg.py"))
SVG, IGR2 = G.SVG, G.IGR2
S = SVG.S


def rd(rel):
    """Read a path relative to the corpus directory (the cell spelling of EXPECT.tsv)."""
    with open(os.path.normpath(os.path.join(CORPUS, rel)), "rb") as fh:
        return fh.read()


def sha(b):
    return hashlib.sha256(b).hexdigest()


def cjson(v):
    """compact JSON with sorted keys (the `input` cell)."""
    return json.dumps(v, sort_keys=True, separators=(",", ":"), ensure_ascii=False)


def ojson(v):
    """ordinary JSON: sorted keys, ASCII escapes, indent=1, one trailing LF (30 section 15.3)."""
    return (json.dumps(v, sort_keys=True, ensure_ascii=True, indent=1) + "\n").encode("utf-8")


# ------------------------------------------------------------------------------------------------------------
# paths (43 section 17.2: the allowed prefixes only)
# ------------------------------------------------------------------------------------------------------------
def E(n): return f"../oracles-igl-igdm/scenes/{n}.scene.json"
def EL(n): return f"../oracles-igl-igdm/layouts/{n}.layout.json"
def R(n): return f"../oracles-igr-igdm/scenes/{n}.scene.json"
def RL(n): return f"../oracles-igr-igdm/layouts/{n}.layout.json"
def RS(n): return f"../oracles-igr-igdm/states/{n}.state.json"
def F(n): return f"../oracles-igl/layouts/{n}.layout.json"
def VS(n): return f"../oracles-svg/svg/{n}.svg"
def VST(n): return f"../oracles-svg/states/{n}.state.json"


O1 = "../oracles/o1-basic.scene.json"
O4 = "../oracles/o4-undirected.scene.json"
MIX = "../oracles-igl/scenes/mixed20.scene.json"
KEY = "../oracles-igl/scenes/keybound.scene.json"
PARITY5 = "../oracles-igl/scenes/parity5.scene.json"
def AS(n): return f"scenes/{n}.scene.json"
def AL(n): return f"layouts/{n}.layout.json"
def ST(n): return f"states/{n}.state.json"
def SV(n): return f"svg/{n}.svg"


SIZE = {"height": 600, "width": 900}
ON = {"igdm": True}

# ------------------------------------------------------------------------------------------------------------
# authored scenes and layouts (43 section 17.3)
# ------------------------------------------------------------------------------------------------------------
R0 = [{"igdm_payload_sha256": "0" * 64, "kind": "IGDC/1",
       "payload_sha256": "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"}]


def enrich(base, node_hints=None, edge_hints=None, groups=None):
    sc = json.loads(base.decode("utf-8"))
    sc["extensions"] = ["igs-igdm/1"]
    sc["enrichments"] = R0
    for n in sc["nodes"]:
        n.update((node_hints or {}).get(n["ref"]["id"], {}))
    for j, e in enumerate(sc["edges"]):
        e.update((edge_hints or {}).get(j, {}))
    if groups:
        sc["groups"] = sorted(groups, key=lambda g: g["id"].encode("utf-8"))
    return SVG.cjb(sc)


def rehash(layout, scene_bytes):
    lo = json.loads(layout.decode("utf-8"))
    old = lo["scene_sha256"].encode()
    assert layout.count(old) == 1
    out = layout.replace(old, sha(scene_bytes).encode())
    assert len(out) == len(layout)
    return out


def fixed(scene_bytes, pos):
    sc = json.loads(scene_bytes.decode("utf-8"))
    nodes = []
    for n in sc["nodes"]:
        x, y = pos[n["ref"]["id"]]
        nodes.append({"ref": n["ref"], "x": x * 1000, "y": y * 1000})
    return SVG.cjb({"address_scheme": "igs-addr/1", "igl": "IGL/1", "nodes": nodes,
                    "policy": {"algorithm": "igl-fixed/1", "config": {}, "family": "FIXED"}, "scale": 1000,
                    "scene_sha256": sha(scene_bytes)})


def authored():
    acme = {"id": "s:acme", "type": "company"}
    alice = {"id": "s:alice", "type": "person"}
    bob = {"id": "s:bob", "type": "person"}
    carol = {"id": "s:carol", "type": "person"}
    p1 = {"id": "s:p1", "type": "project"}
    H1 = enrich(rd(PARITY5), groups=[
        {"id": "g1", "intent": "hull", "members": [acme, alice, bob, carol, p1]},
        {"id": "g2", "intent": "hull", "members": [p1]},
        {"id": "g3", "intent": "hull", "members": []},
        {"id": "g3c", "intent": "hierarchy", "members": [alice, p1], "parent": "g3"},
        {"id": "g4", "intent": "hull", "members": [bob], "visibility": "hidden"},
        {"id": "g5", "intent": "collapse", "members": [carol], "collapsed": True},
        {"id": "g6", "intent": "hull", "members": [acme, alice, bob]}])
    A1 = enrich(rd(O1),
                node_hints={"i:1": {"display_label": 'a<b&"c\'>d', "badge": '"&<>'},
                            "s:ann": {"display_label": "a" * 25, "badge": "\U0001F600" * 13 + "\uffff"}},
                edge_hints={0: {"display_label": "one\ntwo\ufffez", "emphasis": "medium", "role": "negative"}})
    B1 = enrich(rd(O1), node_hints={"i:1": {"badge": "77"}, "s:ann": {"badge": "9"}})
    sc = {"H1": H1, "A1": A1, "B1": B1}
    lo = {
        "LH1": fixed(H1, {"s:acme": (100, 100), "s:alice": (400, 100), "s:bob": (250, 100), "s:carol": (250, 400), "s:p1": (250, 200)}),
        "LH1b": fixed(H1, {k: (450, 300) for k in ("s:acme", "s:alice", "s:bob", "s:carol", "s:p1")}),
        "LA1": rehash(rd(F("F01")), A1),
        "LA1f": fixed(A1, {"i:1": (100, 100), "s:ann": (230, 100)}),
        "LB1": rehash(rd(F("F01")), B1),
        "LB1f": fixed(B1, {"i:1": (100, 100), "s:ann": (130, 70)}),
    }
    return sc, lo


# 43 section 17.3, last column (cross-check values, asserted)
AUTHORED_PINS = {
    "H1": (2142, "1e7576cd", "12fb"), "LH1": (527, "0ec11082", "3ddd"), "LH1b": (527, "2ad67023", "5a03"),
    "A1": (963, "f24d6e9f", "018a"), "LA1": (398, "19ddc986", "d725"), "LA1f": (336, "283277db", "06a7"),
    "B1": (764, "e0c79774", "9aae"), "LB1": (398, "f6326386", "cc3f"), "LB1f": (335, "95f54327", "393c"),
}

# 43 section 17.8 (scratch-prototype cross-check values: compared and reported, never copied)
CROSS = {
    "SE01": (5267, "4dd06314", "f9ef", ("full", True, 12)), "SE02": (4011, "5a98aa59", "2c21", ("full", True, 3)),
    "SE03": (6629, "23473a82", "b7ec", ("full", True, 29)), "SE04": (34133, "5bab1fc1", "f415", ("full", True, 108)),
    "SE05": (32783, "2bd8346c", "8a57", ("full", True, 108)), "SE06": (5160, "330bb24d", "76fe", ("full", True, 9)),
    "SE07": (3806, "3f63f013", "431a", ("full", True, 0)), "SE08": (5343, "0c014fae", "2057", ("full", True, 4)),
    "SE09": (8124, "f1bd6e8a", "2681", ("full", True, 45)), "SE10": (32871, "bc807a78", "fead", ("full", True, 134)),
    "SE11": (3778, "da3d13d1", "f5df", ("full", True, 0)), "SE12": (4262, "1dc32e3d", "4242", ("full", True, 2)),
    "SE13": (5154, "78c67fc0", "2a49", ("full", True, 7)), "SE14": (51974, "8e2a58e2", "5cb0", ("elided", True, 115)),
    "SE15": (24445, "0e3e9535", "20ec", ("full", True, 8)), "SE16": (7644, "9add2a14", "ca9e", ("full", True, 9)),
    "SE17": (5398, "4a127fae", "a013", ("elided", True, 73)), "SE18": (5251, "e374c8f0", "83d1", ("full", True, 12)),
    "SP01": (3193, "6f61efa3", "6d3a", ("full", True, 9)), "SP02": (3419, "cd71f5bb", "8773", ("full", True, 4)),
    "SP03": (1996, "54580218", "24c0", ("full", True, 1)), "SS01": (5515, "ad55021a", "37ec", ("full", True, 12)),
    "SS02": (34304, "19b9490f", "4212", ("full", True, 108)), "SS03": (5386, "1df5c6db", "6e02", ("full", True, 15)),
    "SS04": (7149, "9c6cbcea", "373f", ("full", True, 35)), "SS05": (6611, "733926c4", "6663", ("full", True, 27)),
    "SS06": (4285, "04751758", "f524", ("full", True, 4)), "SS07": (34310, "e853c32f", "319b", ("full", True, 108)),
    "SS08": (4160, "dc9aecc1", "2f00", ("full", True, 3)), "SH01": (8135, "18710b58", "0ee3", ("full", True, 45)),
    "SH02": (8125, "b1af91c1", "b979", ("full", True, 45)), "SH03": (8189, "148be8c3", "6cdb", ("full", True, 45)),
    "SL01": (5251, "e374c8f0", "83d1", ("full", True, 12)), "SL02": (5176, "08844137", "2c65", ("elided", True, 7)),
    "SL03": (5101, "60b24299", "529e", ("elided", True, 6)), "SL04": (5023, "d28d166f", "903a", ("elided", True, 3)),
    "SL05": (4948, "1349a205", "2b4a", ("elided", True, 1)), "SL06": (4873, "46927119", "22cf", ("elided", True, 0)),
    "SL07": (4873, "46927119", "22cf", ("none", False, 0)), "SL08": (5176, "08844137", "2c65", ("full", False, 7)),
    "SL09": (5210, "9565e475", "55aa", ("full", True, 12)), "SL10": (5331, "b31d40a8", "8745", ("elided", True, 73)),
    "SO06": (5267, "ecb1f8da", "5911", ("full", True, 12)), "SO07": (5306, "38efe8de", "d8af", ("full", True, 12)),
    "SO08": (2424, "37284b45", "e608", ("full", True, 12)), "SU04": (5449, "bc6069cd", "39aa", ("full", True, 15)),
}

# printed worked examples (43 section 17.7), asserted
WORKED = {"SE01": (5267, "4dd06314f71b48de1f887b254673a55ffc5c2ecc1d08ae880ce24df98e63f9ef"),
          "SP01": (3193, "6f61efa3e0485bf250bb76cff76382692fe3c1d2e29df3e1db4379b9f2c76d3a"),
          "SE02": (4011, "5a98aa592bac6b767f00e62b68fac9411f5fce012b3942ac612d356f799c2c21"),
          "SH01": (8135, "18710b587ed26325dbb73d807d36f41ad889c5d82e3946b2d6390d97d4a60ee3")}


# ------------------------------------------------------------------------------------------------------------
# rows (43 section 17.5)
# ------------------------------------------------------------------------------------------------------------
def doc(rid, fam, tier, scene, layout, state="initial-enriched", options=None, expected=None, error="", note="",
        build=None, fid=True):
    inp = {"size": SIZE, "state": state}
    if options is not None:
        inp["options"] = options
    if build is not None:
        inp["build"] = build
    return {"id": rid, "group": fam, "tier": tier, "scene": scene, "layout": layout, "input": inp,
            "expected": expected if expected is not None else ("" if error else SV(rid)), "error": error,
            "note": note, "kind": "doc", "fid": fid and not error}


def rows_table():
    rows = []
    se = [
        ("SE01", E("E1"), EL("EF01"), "initial-enriched", "WE-1: x-vip role degrades, display label One, badge 7, emphasis high, edge role active, hull g1"),
        ("SE02", R("R1"), RL("LR1"), RS("GI02"), "WE-2: declared-hidden i:1 and self-loop seeded hidden; role warning, emphasis low, ring info; empty hull layer"),
        ("SE03", R("R3"), RL("LR3"), RS("GI03"), "badge +5, display Carol and knows, emphasis none/medium/high, hidden hull h not drawn, collapsed bob drawn"),
        ("SE04", R("R2"), RL("LR2"), "initial-enriched", "every role and ring token, x- degradation, hull gx, aggregate gy not drawn"),
        ("SE05", R("R4"), RL("LR4"), "initial-enriched", "hull z; collapse, aggregate, hierarchy groups and group texts not drawn"),
        ("SE06", R("R5"), RL("LR5"), "initial-enriched", "x- keys ignored; one-point hull"),
        ("SE07", R("R6"), RL("LR6"), RS("GI04"), "all hidden: empty groups"),
        ("SE08", E("E2"), EL("EF02"), "initial-enriched", "undirected, self-loop role active"),
        ("SE09", E("E3"), EL("EF03"), "initial-enriched", "only collapsed, lod_min, interaction: no token"),
        ("SE10", E("E4"), EL("EF04"), "initial-enriched", "20 display labels, hull all, x-test"),
        ("SE11", E("E5"), EL("EF07"), "initial-enriched", "no node, R0 only"),
        ("SE12", E("E6"), EL("EF08"), "initial-enriched", "badge 1, ring warning"),
        ("SE13", E("E7"), EL("EF09"), "initial-enriched", "U+1F600 display label"),
        ("SE14", E("E8"), EL("EF11"), "initial-enriched", "a11y_text only; elided core labels"),
        ("SE15", E("E10"), EL("EX06"), "initial-enriched", "display long over a 5,000-character id: full (kills J35)"),
        ("SE16", E("S12x"), EL("EX05"), "initial-enriched", "no hint; FIXED"),
        ("SE17", AS("A1"), AL("LA1"), "initial-enriched", "escaping, truncation, U+FFFD, long badge, edge role and emphasis; elided 73"),
        ("SE18", AS("B1"), AL("LB1"), "initial-enriched", "badges"),
    ]
    for rid, s, l, st, note in se:
        rows.append(doc(rid, "SE", "both", s, l, st, ON, note=note))
    sc = [
        ("SC01", O1, F("F01"), "initial", ON, VS("G01"), None, "O1+F01 through the enriched builder"),
        ("SC02", O4, F("F02"), "initial", ON, VS("G02"), None, "O4+F02"),
        ("SC03", MIX, F("F04"), "initial", ON, VS("G05"), None, "mixed20+F04"),
        ("SC04", O1, F("F01"), VST("Y03"), ON, VS("Y03"), None, "state Y03"),
        ("SC05", O1, F("F01"), VST("Y07"), ON, VS("Y07"), None, "state Y07"),
        ("SC06", O1, F("F01"), "initial", {"igdm": True, "style": False}, VS("O01"), None, "style false"),
        ("SC07", O1, F("F01"), "initial", {"igdm": True, "labels": False}, VS("O02"), None, "labels false (tier core)"),
        ("SC08", O1, F("F01"), "initial", ON, VS("G01"), "core", "buildRenderModel"),
        ("SC09", MIX, F("F04"), VST("Y17"), ON, VS("Y17"), "core", "buildRenderModel, state Y17"),
        ("SC10", KEY, F("F13"), "initial", ON, VS("G07"), None, "keybound+F13"),
    ]
    for rid, s, l, st, opt, exp, build, note in sc:
        rows.append(doc(rid, "SC", "core" if rid == "SC07" else "both", s, l, st, opt, exp, build=build,
                        note="containment: " + note))
    rows.append(doc("SP01", "SP", "both", E("E1"), EL("EF01"), RS("GI01"), {}, note="the igr-svg/1 document under the enriched identity"))
    rows.append(doc("SP02", "SP", "both", R("R1"), RL("LR1"), "initial", {}, note="explicit unseeded state: declared-hidden i:1 and both edges drawn"))
    rows.append(doc("SP03", "SP", "both", R("R1"), RL("LR1"), RS("GI02"), {}, note="the seeded projection"))
    rows.append(doc("SP04", "SP", "both", E("E1"), EL("EF01"), RS("GI01"), {"igdm": False}, SV("SP01"), note="igdm false equals SP01"))
    ss = [
        ("SS01", E("E1"), EL("EF01"), "selection i:1 and the edge, focus s:ann"),
        ("SS02", R("R2"), RL("LR2"), "node 1 (i:4) selected and focused"),
        ("SS03", R("R1"), RL("LR1"), "viewport of GI02, nothing hidden: declared-hidden elements drawn with their hints"),
        ("SS04", AS("H1"), AL("LH1"), "H-base, hidden p1"),
        ("SS05", AS("H1"), AL("LH1"), "H-base, hidden carol"),
        ("SS06", E("E1"), EL("EF01"), "viewport of GI01, hidden s:ann: one-point hull, edge cascades"),
        ("SS07", R("R2"), RL("LR2"), "edge 4 (i:7 to i:17, role warning) selected and focused"),
        ("SS08", R("R1"), RL("LR1"), "GI02 plus i:2 selected and focused"),
    ]
    for rid, s, l, note in ss:
        rows.append(doc(rid, "SS", "both", s, l, ST(rid), ON, note=note))
    rows.append(doc("SH01", "SH", "both", AS("H1"), AL("LH1"), ST("SH01"), ON, note="WE-3: hull geometry at H-base"))
    rows.append(doc("SH02", "SH", "both", AS("H1"), AL("LH1b"), ST("SH02"), ON, note="every hull one point"))
    rows.append(doc("SH03", "SH", "both", AS("H1"), AL("LH1"), ST("SH03"), ON, note="H-base with centre (900000, 600000): negative coordinates"))
    for rid, opt, note in [("SL01", {"igdm": True, "maxDrawnLabelUnits": 12}, "budget 12 (= SE18's file)"),
                           ("SL02", {"igdm": True, "maxDrawnLabelUnits": 11}, "budget 11: KNOWS omitted"),
                           ("SL03", {"igdm": True, "maxDrawnLabelUnits": 6}, "budget 6: 9 and KNOWS omitted"),
                           ("SL04", {"igdm": True, "maxDrawnLabelUnits": 3}, "budget 3: 1 and 77"),
                           ("SL05", {"igdm": True, "maxDrawnLabelUnits": 2}, "budget 2: 1 only, the walk stops at 77"),
                           ("SL06", {"igdm": True, "maxDrawnLabelUnits": 0}, "budget 0: nothing"),
                           ("SL07", {"igdm": True, "labels": False}, "labels false: no text of any class"),
                           ("SL08", {"igdm": True, "edgeLabels": False}, "edgeLabels false: badges kept")]:
        rows.append(doc(rid, "SL", "core", AS("B1"), AL("LB1"), "initial-enriched", opt,
                        SV("SE18") if rid == "SL01" else None, note=note))
    rows.append(doc("SL09", "SL", "both", AS("B1"), AL("LB1f"), ST("SL09"), ON, note="badges are not placed and not obstacles"))
    rows.append(doc("SL10", "SL", "both", AS("A1"), AL("LA1f"), ST("SL10"), ON, note="LP/1 uses the display text's length"))
    so = [
        ("SO01", {"igdm": "yes"}, "INVALID_INPUT/SCHEMA", None, "igdm not a boolean"),
        ("SO02", {"igdm": None}, "INVALID_INPUT/SCHEMA", None, "igdm null"),
        ("SO03", {"igdm": 1, "maxSvgBytes": -1}, "INVALID_INPUT/SCHEMA", None, "igdm before maxSvgBytes"),
        ("SO04", {"idPrefix": "1a", "igdm": "x"}, "INVALID_INPUT/INVALID_VALUE", None, "idPrefix first"),
        ("SO05", {"igdm": False}, "", SV("SP01"), "igdm false equals SP01"),
        ("SO06", {"idPrefix": "g-1", "igdm": True}, "", None, "idPrefix g-1"),
        ("SO07", {"igdm": True, "xmlDeclaration": True}, "", None, "XML declaration"),
        ("SO08", {"igdm": True, "style": False}, "", None, "no style element; hull layer present"),
        ("SO09", None, "", SV("SE01"), "maxSvgBytes = the byte length of SE01"),
        ("SO10", None, "RESOURCE_LIMIT/BYTES_LIMIT", None, "maxSvgBytes = the byte length of SE01 minus 1"),
    ]
    for rid, opt, err, exp, note in so:
        rows.append(doc(rid, "SO", "core", E("E1"), EL("EF01"), "initial-enriched", opt, exp, err, note=note))
    return rows


def su_rows():
    on = {"svg": {"igdm": True}}
    init = {"op": "initialize", "size": SIZE}
    R1s, LR1s = R("R1"), RL("LR1")
    return [
        {"id": "SU01", "scene": "", "layout": "", "expected": "json/SU01.headless.manifest.json",
         "input": {"call": "svgManifest", "host": "headless", "options": on, "expected": "json/SU01.headless.manifest.json",
                   "also": [{"call": "svgManifest", "host": "dom", "options": on, "expected": "json/SU01.dom.manifest.json"}]},
         "note": "x-igdm.* declared only under igdm (IGR-CJ/1)"},
        {"id": "SU02", "scene": "", "layout": "", "expected": "json/SU01.headless.manifest.json",
         "input": {"subject_options": on, "steps": [{"op": "manifest", "expected": "json/SU01.headless.manifest.json"},
                                                    {"op": "chk-cap", "expect": "pass"}]},
         "note": "the renderer's manifest equals svgManifest; CHK-CAP holds"},
        {"id": "SU03", "scene": R1s, "layout": LR1s, "expected": SV("SE02"),
         "input": {"subject_options": on, "steps": [init, {"op": "loadScene", "scene": R1s, "layout": LR1s},
                                                    {"op": "svg", "expect_svg": SV("SE02")},
                                                    {"op": "getState", "expect_state": RS("GI02")}]},
         "note": "OD-33 (a): loadScene without initial seeds initialEnrichedState"},
        {"id": "SU04", "scene": R1s, "layout": LR1s, "expected": SV("SU04"),
         "input": {"subject_options": on, "steps": [init, {"op": "loadScene", "scene": R1s, "layout": LR1s, "initial": "initial"},
                                                    {"op": "svg", "expect_svg": SV("SU04")}]},
         "note": "an explicit initial = initialState(em.model, size) is used unchanged"},
        {"id": "SU05", "scene": R1s, "layout": LR1s, "expected": SV("SP03"),
         "input": {"subject_options": {}, "steps": [init, {"op": "loadScene", "scene": R1s, "layout": LR1s},
                                                    {"op": "svg", "expect_svg": SV("SP03")},
                                                    {"op": "getState", "expect_state": RS("GI02")}]},
         "note": "default renderer seeds too (OD-33 (a)), draws no hint"},
        {"id": "SU06", "scene": AS("A1"), "layout": AL("LA1"), "expected": "",
         "input": {"subject_options": on, "steps": [init, {"op": "loadScene", "scene": AS("A1"), "layout": AL("LA1")},
                                                    {"op": "probe", "expect_fidelity": {"degradations": ["LABELS_ELIDED"], "edge_labels": True, "labels": "elided", "motion": "none"}}],
                   "also": [{"subject_options": {"capacity": {"maxDrawnLabelUnits": 10}, "svg": {"igdm": True}},
                             "steps": [init, {"op": "loadScene", "scene": AS("B1"), "layout": AL("LB1")},
                                       {"op": "probe", "expect_fidelity": {"degradations": ["LABELS_ELIDED"], "edge_labels": True, "labels": "elided", "motion": "none"}}]}]},
         "note": "probe label pass with display texts and badges (B1 at capacity 10: 7 units, KNOWS omitted)"},
        {"id": "SU07", "scene": R1s, "layout": LR1s, "expected": R1s,
         "input": {"subject_options": on, "steps": [init, {"op": "loadScene", "scene": R1s, "layout": LR1s},
                                                    {"op": "export", "arg": "scene", "expect_media_type": "application/octet-stream", "expect_bytes": R1s}]},
         "note": "export scene gives the enriched scene bytes"},
        {"id": "SU08", "scene": O1, "layout": F("F01"), "expected": VS("G01"),
         "input": {"subject_options": on, "steps": [init, {"op": "loadScene", "scene": O1, "layout": F("F01"), "build": "core"},
                                                    {"op": "svg", "expect_svg": VS("G01")}]},
         "note": "igdm renderer with buildRenderModel(O1, F01)"},
        {"id": "SU09", "scene": "", "layout": "", "expected": "",
         "input": {"kit": "igr1-corpus", "subject_options": on, "expect_level": 2, "expect_verdict_not": "fail"},
         "note": "IGR/1 corpus run with createSvgSubject (closure, no file, slow suite)"},
    ]


# SR rows: the single-fault files (43 section 17.5 SR04-SR13) and the reader rule each violates
BAD = {
    "SR04": ("SE01", "hull-grammar", "a hull path with an id attribute"),
    "SR05": ("SE01", "W13-role", "a class token igr-role-x-vip"),
    "SR06": ("SE02", "W13-order", "igr-emph-low before igr-role-warning"),
    "SR07": ("SE02", "W14-centre", "a hint ring whose cx differs from the shape's"),
    "SR08": ("SE01", "W15-order", "a badge line before the label line"),
    "SR09": ("SE01", "W16", "the style body with the 19 core lines only"),
    "SR10": ("SE01", "W12-curve", "a hull d with a C command"),
    "SR11": ("SE01", "W11-aria", "the hull layer without aria-hidden"),
    "SR12": ("SE01", "W11-one", "two hull layers"),
    "SR13": ("SE01", "W11-place", "the hull layer after the node group"),
}


def make_bad(rid, src):
    L = src.split("\n")[:-1]
    if rid == "SR04":
        k = next(i for i, l in enumerate(L) if l.startswith('<path class="igr-hull"'))
        L[k] = L[k].replace('<path class="igr-hull" d=', '<path class="igr-hull" id="h1" d=')
    elif rid == "SR05":
        k = next(i for i, l in enumerate(L) if ' class="igr-node igr-k0"' in l)
        L[k] = L[k].replace(' class="igr-node igr-k0"', ' class="igr-node igr-k0 igr-role-x-vip"')
    elif rid == "SR06":
        k = next(i for i, l in enumerate(L) if "igr-role-warning igr-emph-low" in l)
        L[k] = L[k].replace("igr-role-warning igr-emph-low", "igr-emph-low igr-role-warning")
    elif rid == "SR07":
        k = next(i for i, l in enumerate(L) if l.startswith('<circle class="igr-ring-hint'))
        L[k] = L[k].replace('cx="450"', 'cx="451"')
        assert 'cx="451"' in L[k]
    elif rid == "SR08":
        k = next(i for i, l in enumerate(L) if l.startswith('<text class="igr-badge"'))
        assert L[k - 1].startswith('<text class="igr-label"')
        L[k - 1], L[k] = L[k], L[k - 1]
    elif rid == "SR09":
        a = L.index("<style>")
        del L[a + 20:a + 35]
        assert L[a + 20] == "</style>"
    elif rid == "SR10":
        k = next(i for i, l in enumerate(L) if l.startswith('<path class="igr-hull"'))
        L[k] = L[k].replace("L 867.928 406.4", "C 32.072 193.6 867.928 406.4 867.928 406.4")
        assert " C " in L[k]
    elif rid == "SR11":
        k = L.index(G.HULL_LAYER_OPEN)
        L[k] = '<g class="igr-hulls">'
    elif rid == "SR12":
        k = L.index(G.HULL_LAYER_OPEN)
        e = L.index("</g>", k)
        L[k:k] = L[k:e + 1]
    elif rid == "SR13":
        k = L.index(G.HULL_LAYER_OPEN)
        e = L.index("</g>", k)
        layer = L[k:e + 1]
        del L[k:e + 1]
        n = L.index('<g class="igr-nodes">')
        ne = L.index('<g class="igr-edges">') - 1
        assert L[ne] == "</g>"
        L[ne + 1:ne + 1] = layer
    out = "\n".join(L) + "\n"
    assert out != src
    return out


# ------------------------------------------------------------------------------------------------------------
# states
# ------------------------------------------------------------------------------------------------------------
def H_BASE(B, centre=(450000, 300000), hid_nodes=()):
    return SVG.mk_state(B.m, SVG.vp(centre[0], centre[1], 1000, 900, 600), hid_nodes=hid_nodes)


def node_idx(B, ident):
    return next(n["index"] for n in B.m.nodes if n["ref"]["id"] == ident)


def authored_state(rid, B):
    m = B.m
    if rid in ("SS01", "SS06"):
        gi = json.loads(rd(RS("GI01")))
        if rid == "SS01":
            return SVG.mk_state(m, gi["viewport"], sel_nodes=[node_idx(B, "i:1")], sel_edges=[0], focus=("n", node_idx(B, "s:ann")))
        return SVG.mk_state(m, gi["viewport"], hid_nodes=[node_idx(B, "s:ann")])
    if rid in ("SS02", "SS07"):
        vp = IGR2.initial_enriched_state(B.em, SIZE)["viewport"]
        assert SVG.cjb(IGR2.initial_enriched_state(B.em, SIZE)) == SVG.cjb(SVG.initial_state(m, 900, 600))
        if rid == "SS02":
            assert m.nodes[1]["ref"] == {"id": "i:4", "type": "company"}
            return SVG.mk_state(m, vp, sel_nodes=[1], focus=("n", 1))
        e = m.edges[4]
        assert (m.nodes[e["src"]]["ref"]["id"], m.nodes[e["tgt"]]["ref"]["id"]) == ("i:7", "i:17")
        return SVG.mk_state(m, vp, sel_edges=[4], focus=("e", 4))
    if rid in ("SS03", "SS08"):
        gi = json.loads(rd(RS("GI02")))
        if rid == "SS03":
            return SVG.mk_state(m, gi["viewport"])
        i2 = node_idx(B, "i:2")
        return SVG.mk_state(m, gi["viewport"], hid_nodes=[node_idx(B, "i:1")], hid_edges=[1], sel_nodes=[i2], focus=("n", i2))
    if rid == "SS04":
        return H_BASE(B, hid_nodes=[node_idx(B, "s:p1")])
    if rid == "SS05":
        return H_BASE(B, hid_nodes=[node_idx(B, "s:carol")])
    if rid in ("SH01", "SH02", "SL09", "SL10"):
        return H_BASE(B)
    if rid == "SH03":
        return H_BASE(B, centre=(900000, 600000))
    raise KeyError(rid)


# ------------------------------------------------------------------------------------------------------------
# evaluation (also used by tools/mutants_check.py)
# ------------------------------------------------------------------------------------------------------------
class Ctx:
    def __init__(self):
        self.scenes, self.layouts = authored()
        self.cache = {}
        self.files = {}          # path relative to the corpus -> bytes (generated)
        self.states = {}

    def bytes_of(self, rel):
        if rel in self.files:
            return self.files[rel]
        if rel.startswith("scenes/"):
            return self.scenes[rel[len("scenes/"):-len(".scene.json")]]
        if rel.startswith("layouts/"):
            return self.layouts[rel[len("layouts/"):-len(".layout.json")]]
        return rd(rel)

    def built(self, scene, layout, build="enriched"):
        key = (scene, layout, build)
        if key not in self.cache:
            self.cache[key] = G.Built(self.bytes_of(scene), self.bytes_of(layout), build)
        return self.cache[key]

    def state_for(self, row, B):
        st = row["input"]["state"]
        if st == "initial":
            s = SVG.initial_state(B.m, 900, 600)
            assert s == IGR2.initial_state(B.core, 900, 600)
            return s
        if st == "initial-enriched":
            assert B.em is not None
            return IGR2.initial_enriched_state(B.em, SIZE)
        if st.startswith("states/"):
            return json.loads(self.bytes_of(st).decode("utf-8"))
        raw = rd(st)
        s = json.loads(raw.decode("utf-8"))
        SVG.validate_state(B.m, s, raw)
        return s


def row_options(row, ctx):
    rid = row["id"]
    if rid in ("SO09", "SO10") and "options" not in row["input"]:
        n = len(ctx.bytes_of(SV("SE01")))
        row["input"]["options"] = {"igdm": True, "maxSvgBytes": n if rid == "SO09" else n - 1}
    return row["input"].get("options")


def eval_doc(row, ctx, subject=True):
    """Outcome of a document row: core (bytes or error, fidelity) and, for tier both, the subject's."""
    B = ctx.built(row["scene"], row["layout"], row["input"].get("build", "enriched"))
    st = ctx.state_for(row, B)
    opts = row_options(row, ctx)
    info = {}
    try:
        r = G.render_svg_detailed(B, st, opts, info)
        core = ("ok", r["svg"].encode("utf-8"), (r["fidelity"]["labels"], r["fidelity"]["edge_labels"], r["label_units"]))
    except SVG.IgrError as e:
        core = ("error", e.tag(), None)
    out = {"core": core, "B": B, "state": st, "info": info}
    if subject and row["tier"] == "both":
        rr = G.Renderer({"svg": dict(opts or {})})
        rr.initialize(SIZE)
        rr.load_scene(B, st)
        out["subject"] = (rr.svg().encode("utf-8"), rr.probe_fidelity())
    return out


def eval_su(row, ctx):
    def run_case(case):
        res = []
        if "call" in case:
            man = G.svg_manifest(case["host"], case["options"])
            return [SVG.cjb(man)]
        r = G.Renderer(case.get("subject_options") or {})
        for stp in case["steps"]:
            op = stp["op"]
            if op == "initialize":
                r.initialize(stp["size"])
            elif op == "loadScene":
                B = ctx.built(stp["scene"], stp["layout"], stp.get("build", "enriched"))
                ini = None
                if stp.get("initial") == "initial":
                    ini = SVG.initial_state(B.m, 900, 600)
                r.load_scene(B, ini)
            elif op == "svg":
                res.append(r.svg().encode("utf-8"))
            elif op == "getState":
                res.append(r.get_state_bytes())
            elif op == "probe":
                res.append(cjson(r.probe_fidelity()))
            elif op == "export":
                ex = r.export_scene()
                res.append((ex["media_type"], ex["bytes"]))
            elif op == "manifest":
                res.append(SVG.cjb(r.manifest))
            elif op == "chk-cap":
                subj = G.svg_manifest("headless", case.get("subject_options"))
                res.append("pass" if SVG.cjb(subj) == SVG.cjb(r.manifest) else "fail")
        return res
    inp = row["input"]
    if "kit" in inp:
        return None
    out = [run_case(inp)]
    for c in inp.get("also", []):
        out.append(run_case(c))
    return out


def expected_su(row, ctx):
    """What the SU scripts say (from their expectation fields)."""
    def exp_case(case):
        if "call" in case:
            return [ctx.bytes_of(case["expected"])]
        res = []
        for stp in case["steps"]:
            op = stp["op"]
            if op == "svg":
                res.append(ctx.bytes_of(stp["expect_svg"]))
            elif op == "getState":
                res.append(ctx.bytes_of(stp["expect_state"]))
            elif op == "probe":
                res.append(cjson(stp["expect_fidelity"]))
            elif op == "export":
                res.append((stp["expect_media_type"], ctx.bytes_of(stp["expect_bytes"])))
            elif op == "manifest":
                res.append(ctx.bytes_of(stp["expected"]))
            elif op == "chk-cap":
                res.append(stp["expect"])
        return res
    inp = row["input"]
    if "kit" in inp:
        return None
    return [exp_case(inp)] + [exp_case(c) for c in inp.get("also", [])]


def eval_sr(row, ctx):
    inp = row["input"]
    if inp.get("documents"):
        out = []
        for rid in inp["documents"]:
            path = ctx.doc_rows[rid]["expected"]
            try:
                ro = G.read_svg_igdm(ctx.bytes_of(path).decode("utf-8"))
                out.append(("ok", sha(SVG.cjb(G.readout_projection(ro)))))
            except SVG.IgrError as e:
                out.append(("error", e.tag()))
        return out
    text = ctx.bytes_of(inp["svg"]).decode("utf-8")
    try:
        if inp["reader"] == "readSvg":
            G.read_svg_base(text)
        else:
            G.read_svg_igdm(text)
        return ("ok",)
    except SVG.IgrError as e:
        return ("error", e.tag())


# ------------------------------------------------------------------------------------------------------------
# readout agreement (SR01) and the self-checks
# ------------------------------------------------------------------------------------------------------------
def agrees(ro, row, res):
    B, st, info = res["B"], res["state"], res["info"]
    m = B.m
    H = G.hints_of(B, True)
    vn, ve = SVG.effective_visibility(m, st)
    nodes = [i for i in range(len(m.nodes)) if vn[i]]
    edges = [j for j in range(len(m.edges)) if ve[j]]
    if [n["address"] for n in ro["nodes"]] != [m.nodes[i]["ref"] for i in nodes]:
        return False
    if [e["address"] for e in ro["edges"]] != [m.edges[j]["ref"] for j in edges]:
        return False
    sel_n = {m.lookup_node(r) for r in st["selection"]["nodes"]}
    sel_e = {m.lookup_edge(r) for r in st["selection"]["edges"]}
    f = SVG._focus_of(m, st)
    X, Y = info["X"], info["Y"]
    for n, i in zip(ro["nodes"], nodes):
        want = {"name": SVG.xs(SVG.node_name(m, i)), "selected": i in sel_n, "focused": f == ("n", i),
                "category_class": SVG._cat_class(m, m.nodes[i]["category"]), "cx": SVG.fmt(X[i]), "cy": SVG.fmt(Y[i])}
        if any(n[k] != v for k, v in want.items()):
            return False
        if n.get("role") != G.role_token(B, H, "n", i) or n.get("emphasis") != G.emph_token(H, "n", i):
            return False
        if n.get("ring") != G.ring_token(B, H, i):
            return False
        if n.get("badge") != info["btext"].get(i):
            return False
        if (n["label"] or None) != (info["ntext"].get(i) and SVG.xs(info["ntext"][i])):
            return False
    for e, j in zip(ro["edges"], edges):
        if e["name"] != SVG.xs(SVG.edge_name(m, j)) or e["description"] != SVG.xs(SVG.edge_desc(m, j)):
            return False
        if e["selected"] != (j in sel_e) or e["focused"] != (f == ("e", j)) or e["marker"] != m.directed:
            return False
        if e.get("role") != G.role_token(B, H, "e", j) or e.get("emphasis") != G.emph_token(H, "e", j):
            return False
    if [h["d"] for h in ro["hulls"]] != [d for _k, d in info["hulls"]]:
        return False
    return True


def is_enriched(text):
    root = next(l for l in text.split("\n") if l.startswith("<svg "))
    return ' data-igr-svg="igr-svg-igdm/1" ' in root


def self_check_doc(row, res, problems):
    """43 section 17.6 step 8 and 30 section 15.9 on one expected document."""
    kind, b, _fid = res["core"]
    text = b.decode("utf-8")
    B, st = res["B"], res["state"]
    root = ET.fromstring(text.split("\n", 1)[1] if text.startswith("<?xml") else text)
    if root.tag != "{http://www.w3.org/2000/svg}svg":
        problems.append(f"{row['id']}: root namespace")
    if not text.endswith("\n") or text.endswith("\n\n") or "" in text.split("\n")[:-1]:
        problems.append(f"{row['id']}: line discipline")
    vn, ve = SVG.effective_visibility(B.m, st)
    if text.count('class="igr-node ') != vn.count(True):
        problems.append(f"{row['id']}: node count")
    opts = dict(row["input"].get("options") or {})
    enriched = is_enriched(text)
    plain_opts = {k: v for k, v in opts.items() if k != "igdm"}
    plain = SVG.render_svg(B.m, st, plain_opts)
    # T-04 (a): with igdm absent the output equals renderSvg of 30
    if G.render_svg(B, st, plain_opts) != plain:
        problems.append(f"{row['id']}: igdm-absent document differs from svg.py (T-04 a)")
    SVG.read_svg(plain)
    if enriched:
        ro = G.read_svg_igdm(text)
        for h in ro["hulls"]:
            if not (G._HD_2.match(h["d"]) or G._HD_Z.match(h["d"])):
                problems.append(f"{row['id']}: hull d W12")
        # T-04 (b): strip map, label lines removed from both
        a = G.without_label_lines(G.strip_map(text))
        p = G.without_label_lines(plain.split("\n")[:-1])
        if a != p:
            problems.append(f"{row['id']}: strip law (T-04 b)")
        # aria-labels equal those of the igdm-absent document (T-16)
        import re as _re
        al = _re.findall(r'aria-label="([^"]*)"', text)
        if al != _re.findall(r'aria-label="([^"]*)"', plain):
            problems.append(f"{row['id']}: aria-labels (T-16)")
        # T-04 (b) second clause: label texts of elements without display_label equal, when the budget allows
        H = G.hints_of(B, True)
        # (43 says "when maxDrawnLabelUnits is at least the enriched document's label_units"; that reading fails
        # on SL02, AMBIGUITIES A-05: applied here only when the enriched document omits no would-be text)
        o_all = G.validate_options(dict(opts, maxDrawnLabelUnits=1 << 31))
        vn_, ve_ = SVG.effective_visibility(B.m, st)
        nothing_omitted = G.label_pass(B, vn_, ve_, o_all, H)[4] == res["info"]["label_units"]
        po = SVG.validate_options(plain_opts)
        pa = SVG.validate_options(dict(plain_opts, maxDrawnLabelUnits=1 << 31))
        nothing_omitted = nothing_omitted and SVG.label_plan(B.m, vn_, ve_, po)[3] == SVG.label_plan(B.m, vn_, ve_, pa)[3]
        if nothing_omitted and opts.get("labels", True):
            rp = SVG.read_svg(plain)
            for n, pn in zip(ro["nodes"], rp["nodes"]):
                i = B.m.lookup_node(n["address"])
                if G.display_label(H, "n", i) is None and n["label"] != pn["label"]:
                    problems.append(f"{row['id']}: label of node {i} differs (T-04 b)")
            for e, pe in zip(ro["edges"], rp["edges"]):
                j = B.m.lookup_edge(e["address"])
                if G.display_label(H, "e", j) is None and e["label"] != pe["label"]:
                    problems.append(f"{row['id']}: label of edge {j} differs (T-04 b)")
        # no hull point is the centre of an effectively hidden node (SD01's property, checked here too)
        X, Y = res["info"]["X"], res["info"]["Y"]
        shown = {(SVG.fmt(X[i]), SVG.fmt(Y[i])) for i in range(len(B.m.nodes)) if vn[i]}
        for h in ro["hulls"]:
            nums = h["d"].replace("M ", "").replace(" z", "").replace("L ", "").split(" ")
            for k in range(0, len(nums), 2):
                if (nums[k], nums[k + 1]) not in shown:
                    problems.append(f"{row['id']}: hull point not a visible centre")
    else:
        SVG.read_svg(text)
    # every id decodes; aria-label equals <title>; numbers match NUM
    rdr = G.read_svg_igdm(text) if enriched else SVG.read_svg(text)
    for el in rdr["nodes"] + rdr["edges"]:
        if el["address"] is None or el["title"] != el["name"]:
            problems.append(f"{row['id']}: id/title")


# ------------------------------------------------------------------------------------------------------------
# main
# ------------------------------------------------------------------------------------------------------------
HEADER = ["id", "group", "tier", "scene", "layout", "input", "expected", "error", "note"]


def build_all(report=None):
    ctx = Ctx()
    rep = report if report is not None else []
    files = ctx.files
    # authored scenes and layouts
    for name, b in list(ctx.scenes.items()) + list(ctx.layouts.items()):
        n, h0, h1 = AUTHORED_PINS[name]
        h = sha(b)
        if not (len(b) == n and h.startswith(h0) and h.endswith(h1)):
            rep.append(f"AUTHORED {name}: {len(b)} {h} versus 43 section 17.3 {n} {h0}...{h1}")
    for name, b in ctx.scenes.items():
        files[AS(name)] = b
        files[f"scenes/{name}.scene.sha256"] = (sha(b) + "\n").encode()
    for name, b in ctx.layouts.items():
        files[AL(name)] = b
        files[f"layouts/{name}.layout.sha256"] = (sha(b) + "\n").encode()
    # every authored pair binds and verifies with the independent igr-model/2 reference
    for s_, l_ in (("H1", "LH1"), ("H1", "LH1b"), ("A1", "LA1"), ("A1", "LA1f"), ("B1", "LB1"), ("B1", "LB1f")):
        IGR2.build(ctx.scenes[s_], ctx.layouts[l_], {}, enriched=True)
    for name, src in (("LA1", "F01"), ("LB1", "F01")):
        a, b0 = ctx.layouts[name], rd(F(src))
        diff = [k for k in range(len(a)) if a[k] != b0[k]]
        assert diff and max(diff) - min(diff) < 64
    rows = rows_table()
    ctx.doc_rows = {r["id"]: r for r in rows}
    # authored state files
    for r in rows:
        if r["input"]["state"].startswith("states/"):
            B = ctx.built(r["scene"], r["layout"])
            st = authored_state(r["id"], B)
            raw = SVG.serialize_state(B.m, st)
            SVG.validate_state(B.m, json.loads(raw.decode()), raw)
            files[r["input"]["state"]] = raw
    # 43 section 17.6 step 4: the reused GI states are initialEnrichedState of their scenes at 900x600
    for s_, l_, gi in ((E("E1"), EL("EF01"), "GI01"), (R("R1"), RL("LR1"), "GI02"), (R("R3"), RL("LR3"), "GI03"),
                       (R("R6"), RL("LR6"), "GI04")):
        B = ctx.built(s_, l_)
        if SVG.cjb(IGR2.initial_enriched_state(B.em, SIZE)) != rd(RS(gi)):
            rep.append(f"STATE {gi} is not initialEnrichedState of {s_}")
    # documents, in dependency order (SO09/SO10 need SE01)
    results = {}
    for r in rows:
        res = eval_doc(r, ctx)
        results[r["id"]] = res
        kind, b, fid = res["core"]
        if r["error"]:
            if kind != "error" or b != r["error"]:
                rep.append(f"ROW {r['id']}: expected error {r['error']}, got {kind} {b if kind == 'error' else ''}")
            continue
        if kind != "ok":
            raise SystemExit(f"{r['id']}: unexpected error {b}")
        exp = r["expected"]
        if exp == SV(r["id"]):
            files[exp] = b
        else:
            want = ctx.bytes_of(exp)
            if want != b:
                rep.append(f"ROW {r['id']}: document differs from {exp}")
        if r["fid"]:
            r["input"]["expect_fidelity"] = {"edge_labels": fid[1], "label_units": fid[2], "labels": fid[0]}
        if r["tier"] == "both":
            sb, pf = res["subject"]
            if sb != b:
                rep.append(f"ROW {r['id']}: subject svg() differs from the core document")
            if (pf["labels"], pf["edge_labels"]) != (fid[0], fid[1]):
                rep.append(f"ROW {r['id']}: subject probe fidelity {pf} differs from {fid}")
        if r["id"] in WORKED:
            n, h = WORKED[r["id"]]
            if (len(b), sha(b)) != (n, h):
                rep.append(f"WORKED {r['id']}: {len(b)} {sha(b)} versus 43 section 17.7 {n} {h}")
    # cross-check table 17.8
    cross = []
    for rid, (n, h0, h1, f) in CROSS.items():
        if rid == "SU04":
            continue
        r = ctx.doc_rows[rid]
        kind, b, fid = results[rid]["core"]
        h = sha(b)
        ok = len(b) == n and h.startswith(h0) and h.endswith(h1) and tuple(fid) == f
        cross.append((rid, ok, len(b), h, fid, n, h0, h1, f))
    # specific claims of the worked examples
    _claims(ctx, results, rep)
    # SU rows
    for r in su_rows():
        r.update(group="SU", tier="subject", error="", kind="su")
        rows.append(r)
    su = [r for r in rows if r["group"] == "SU"]
    # SU04's document is generated here
    B = ctx.built(R("R1"), RL("LR1"))
    rr = G.Renderer({"svg": {"igdm": True}})
    rr.initialize(SIZE)
    rr.load_scene(B, SVG.initial_state(B.m, 900, 600))
    files[SV("SU04")] = rr.svg().encode("utf-8")
    info = {}
    rsd = G.render_svg_detailed(B, SVG.initial_state(B.m, 900, 600), {"igdm": True}, info)
    su04 = files[SV("SU04")]
    n, h0, h1, f = CROSS["SU04"]
    cross.append(("SU04", len(su04) == n and sha(su04).startswith(h0) and sha(su04).endswith(h1)
                  and (rsd["fidelity"]["labels"], rsd["fidelity"]["edge_labels"], rsd["label_units"]) == f,
                  len(su04), sha(su04), (rsd["fidelity"]["labels"], rsd["fidelity"]["edge_labels"], rsd["label_units"]), n, h0, h1, f))
    for c in ("headless", "dom"):
        files[f"json/SU01.{c}.manifest.json"] = SVG.cjb(G.svg_manifest(c, {"svg": {"igdm": True}}))
        if SVG.cjb(G.svg_manifest(c)) != rd(f"../oracles-svg/json/U06.{c}.manifest.json"):
            rep.append(f"MANIFEST {c}: the igdm-off manifest differs from oracles-svg U06")
    for r in su:
        got, want = eval_su(r, ctx), expected_su(r, ctx)
        if got != want:
            rep.append(f"ROW {r['id']}: subject script outcome differs from its expectations")
    # SR rows
    enriched_docs = [r["id"] for r in rows if r.get("kind") == "doc" and not r["error"] and r["group"] in ("SE", "SS", "SH", "SL", "SO")
                     and is_enriched(ctx.bytes_of(r["expected"]).decode("utf-8"))]
    sr = [{"id": "SR01", "scene": "", "layout": "", "expected": "json/SR01.readouts.json",
           "input": {"documents": enriched_docs, "reader": "readSvgIgdm"}, "error": "",
           "note": "readSvgIgdm accepts every enriched expected document; readout agrees with the row's model and state"},
          {"id": "SR02", "scene": "", "layout": "", "expected": "", "input": {"reader": "readSvg", "svg": SV("SE01")},
           "error": "INVALID_INPUT/SCHEMA", "note": "readSvg rejects igr-svg-igdm/1"},
          {"id": "SR03", "scene": "", "layout": "", "expected": "", "input": {"reader": "readSvgIgdm", "svg": VS("G01")},
           "error": "INVALID_INPUT/SCHEMA", "note": "readSvgIgdm rejects igr-svg/1 (W17)"}]
    for rid, (src, rule, note) in BAD.items():
        bad = make_bad(rid, ctx.bytes_of(SV(src)).decode("utf-8"))
        files[f"bad/{rid}.svg"] = bad.encode("utf-8")
        try:
            G.read_svg_igdm(bad)
            rep.append(f"BAD {rid}: accepted by the strict reader")
        except SVG.IgrError as e:
            if e.tag() != "INVALID_INPUT/SCHEMA":
                rep.append(f"BAD {rid}: {e.tag()}")
        try:
            G.read_svg_igdm(bad, dis={rule})
        except SVG.IgrError as e:
            rep.append(f"BAD {rid}: not single-fault: with {rule} disabled the reader still says {e}")
        sr.append({"id": rid, "scene": "", "layout": "", "expected": "", "input": {"reader": "readSvgIgdm", "svg": f"bad/{rid}.svg"},
                   "error": "INVALID_INPUT/SCHEMA", "note": f"from {src}: {note} ({rule})"})
    readouts = []
    for rid in enriched_docs:
        r = ctx.doc_rows[rid]
        text = ctx.bytes_of(r["expected"]).decode("utf-8")
        ro = G.read_svg_igdm(text)
        ag = agrees(ro, r, results[rid])
        if not ag:
            rep.append(f"SR01 {rid}: readout disagrees with the model")
        readouts.append({"agrees_with_model": ag, "edges": len(ro["edges"]), "hulls": len(ro["hulls"]), "nodes": len(ro["nodes"]),
                         "readout_sha256": sha(SVG.cjb(G.readout_projection(ro))), "row": rid})
    files["json/SR01.readouts.json"] = ojson(readouts)
    for r in sr:
        r.update(group="SR", tier="core", kind="sr")
        rows.append(r)
    for r in sr[1:]:
        if eval_sr(r, ctx) != ("error", "INVALID_INPUT/SCHEMA"):
            rep.append(f"ROW {r['id']}: not refused")
    for i, note in ((1, "random enriched models: readSvgIgdm accepts, T-04 (b), (c) hold, no hull point is a hidden node's centre"),
                    (2, "hostile display_label and badge strings: accepted, every text decodes to dl/xs of its source"),
                    (3, "random core models with igdm true equal igdm absent")):
        rows.append({"id": f"SD0{i}", "group": "SD", "tier": "subject", "scene": "", "layout": "", "input": None,
                     "expected": "", "error": "", "note": "runtime differential, no files: " + note, "kind": "sd"})
    # self-checks on every generated expected document
    problems = []
    for r in rows:
        if r.get("kind") == "doc" and not r["error"]:
            self_check_doc(r, results[r["id"]], problems)
    rep += ["SELFCHECK " + p for p in problems]
    return ctx, rows, results, cross, rep


def _claims(ctx, results, rep):
    """Statements of 43 section 17.7 that are not whole documents (WE-3, WE-4)."""
    def lines(rid):
        return results[rid]["core"][1].decode("utf-8").split("\n")
    L = lines("SH01")
    a = L.index(G.HULL_LAYER_OPEN)
    want = [G.HULL_LAYER_OPEN, '<path class="igr-hull" d="M 100 100 L 400 100 L 250 400 z"/>',
            '<path class="igr-hull" d="M 250 200 L 250 200"/>', '<path class="igr-hull" d="M 250 200 L 400 100"/>',
            '<path class="igr-hull" d="M 100 100 L 400 100"/>', "</g>"]
    if L[a:a + 6] != want or a + 1 != 41 or len(L) - 1 != 104:
        rep.append(f"WE-3: hull layer at lines {a + 1}-{a + 6} of {len(L) - 1}")
    if not any('<text class="igr-elabel"' in l and 'y="82"' in l and ">WORKS_AT<" in l for l in L):
        rep.append("WE-3: WORKS_AT not at y=82")
    hl = lambda rid: [l for l in lines(rid) if l.startswith('<path class="igr-hull"')]
    s4 = hl("SS04")
    if '<path class="igr-hull" d="M 250 200 L 250 200"/>' in s4 or '<path class="igr-hull" d="M 400 100 L 400 100"/>' not in s4:
        rep.append(f"WE-3: SS04 hulls {s4}")
    if '<path class="igr-hull" d="M 100 100 L 400 100 L 250 200 z"/>' not in hl("SS05"):
        rep.append(f"WE-3: SS05 hulls {hl('SS05')}")
    want_fid = {"SL01": ("full", True, 12), "SL02": ("elided", True, 7), "SL03": ("elided", True, 6),
                "SL04": ("elided", True, 3), "SL05": ("elided", True, 1), "SL06": ("elided", True, 0),
                "SL07": ("none", False, 0), "SL08": ("full", False, 7)}
    for rid, f in want_fid.items():
        if tuple(results[rid]["core"][2]) != f:
            rep.append(f"WE-4: {rid} fidelity {results[rid]['core'][2]} versus {f}")
    if results["SL06"]["core"][1] != results["SL07"]["core"][1]:
        rep.append("WE-4: SL07 bytes differ from SL06")
    if results["SL01"]["core"][1] != results["SE18"]["core"][1]:
        rep.append("WE-4: SL01 differs from SE18")
    L9 = lines("SL09")
    for frag in ('<text class="igr-badge" x="118" y="82" text-anchor="start">77</text>',
                 '<text class="igr-label" x="130" y="94" text-anchor="middle">ann</text>',
                 '<text class="igr-badge" x="148" y="52" text-anchor="start">9</text>',
                 '<text class="igr-elabel" x="82" y="81" text-anchor="middle">KNOWS</text>'):
        if frag not in L9:
            rep.append(f"WE-4: SL09 lacks {frag}")
    # budget 10 (SU06) equals budget 11
    B = ctx.built(AS("B1"), AL("LB1"))
    st = IGR2.initial_enriched_state(B.em, SIZE)
    r10 = G.render_svg_detailed(B, st, {"igdm": True, "maxDrawnLabelUnits": 10})
    if r10["svg"].encode() != results["SL02"]["core"][1]:
        rep.append("WE-4: budget 10 differs from budget 11")
    # WE-1 details
    L1 = lines("SE01")
    if '<text class="igr-badge" x="50.072" y="175.6" text-anchor="start">7</text>' not in L1 or len(L1) - 1 != 66:
        rep.append("WE-1: badge line or line count")
    if len(lines("SE02")) - 1 != 52:
        rep.append("WE-2: line count")


def tsv_cell(v):
    if v is None:
        return ""
    s = v if isinstance(v, str) else cjson(v)
    assert "\t" not in s and "\n" not in s and "\r" not in s
    return s


def write_corpus(out, ctx, rows):
    files = dict(ctx.files)
    lines = ["\t".join(HEADER)]
    for r in rows:
        lines.append("\t".join(tsv_cell(r.get(k)) for k in HEADER))
    files["EXPECT.tsv"] = ("\n".join(lines) + "\n").encode("utf-8")
    files["MUTANTS.tsv"] = mutants_tsv()
    counts = {}
    for r in rows:
        counts[r["group"]] = counts.get(r["group"], 0) + 1
    files["README.md"] = readme(counts, len(rows), files)
    with open(os.path.join(HERE, "AMBIGUITIES.in"), "rb") as fh:
        files["AMBIGUITIES.md"] = fh.read()
    sums = []
    for p in sorted(files, key=lambda s: s.encode("utf-8")):
        sums.append(f"{sha(files[p])} *{p}")
    files["SHA256SUMS"] = ("\n".join(sums) + "\n").encode("utf-8")
    for p, b in files.items():
        dst = os.path.join(out, *p.split("/"))
        os.makedirs(os.path.dirname(dst), exist_ok=True)
        with open(dst, "wb") as fh:
            fh.write(b)
    return files


def mutants_tsv():
    with open(os.path.join(HERE, "mutants.in"), "r", encoding="utf-8") as fh:
        body = fh.read()
    lines = ["mutant\trule\tkillers"]
    for ln in body.split("\n"):
        if not ln.strip() or ln.startswith("#"):
            continue
        jid, rule, killers = ln.split("\t")
        lines.append(f"{jid}\t{rule}\t{killers}")
    assert len(lines) == 63
    return ("\n".join(lines) + "\n").encode("utf-8")


def readme(counts, total, files):
    with open(os.path.join(HERE, "README.in"), "r", encoding="utf-8") as fh:
        t = fh.read()
    order = ["SE", "SC", "SP", "SS", "SH", "SL", "SO", "SU", "SR", "SD"]
    t = t.replace("@COUNTS@", ", ".join(f"{g} {counts.get(g, 0)}" for g in order) + f" = **{total}**")
    dirs = {}
    for p in files:
        d = p.split("/")[0] if "/" in p else "."
        dirs[d] = dirs.get(d, 0) + 1
    t = t.replace("@FILES@", ", ".join(f"`{d}/` {dirs[d]}" for d in sorted(dirs) if d != "."))
    return t.encode("utf-8")


def main(argv):
    out = CORPUS
    if "--out" in argv:
        out = os.path.abspath(argv[argv.index("--out") + 1])
    ctx, rows, results, cross, rep = build_all()
    assert len(rows) == 88, len(rows)
    files = write_corpus(out, ctx, rows)
    print(f"wrote {len(files)} files, {len(rows)} rows into {out if out != CORPUS else 'the corpus directory'}")
    bad = [c for c in cross if not c[1]]
    print(f"43 section 17.8 cross-check: {len(cross) - len(bad)} of {len(cross)} rows agree")
    for c in bad:
        rid, _ok, n, h, fid, n0, h0, h1, f = c
        print(f"  MISMATCH {rid}: generated {n} {h[:8]}...{h[-4:]} {tuple(fid)}; 43 says {n0} {h0}...{h1} {f}")
    for line in rep:
        print("  " + line)
    return 0 if not rep else 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
