#!/usr/bin/env python3
"""igr-svg-igdm/1 reference (design 43 rev 2, OD-31..OD-41 approved) - CPython 3.12 standard library only.

Independence (43 section 17.1, OD-41 (a)): the igr-svg/1 base primitives (number text, escaping, ids,
edge geometry, accessible text, state validation, the igr-svg/1 reader) come from
fixtures/oracles-svg/tools/svg.py, LP/1 from fixtures/oracles-lp/tools/lp.py (loaded by svg.py) and the
igr-model/2 derivation from fixtures/oracles-igr-igdm/tools/igr2.py, all imported read-only with bytecode
writing disabled.  Everything design 43 adds (sections 5-7, 11, 14) is written here from the text of 43:
the selector, the option `igdm`, the 15 theme lines, the class tokens, the hint ring, the badge, the
display texts, the extended budget walk, the LP/1 input, the hull walk and polygon (exact integers), the
document writer of igr-svg-igdm/1, the strict reader readSvgIgdm, the manifest additions and a small
renderer simulation (OD-33 (a) default state).  No TypeScript was read or run.

MUT holds mutant ids J01..J62 of 43 section 18.1 (only the ones a Python model can express); it is empty in
generation and used only by tools/mutants_check.py.
"""
import hashlib
import importlib.util
import json
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
CORPUS = os.path.dirname(HERE)
FIXTURES = os.path.dirname(CORPUS)


def _load(name, path):
    wb = sys.dont_write_bytecode
    sys.dont_write_bytecode = True
    spec = importlib.util.spec_from_file_location(name, path)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    sys.dont_write_bytecode = wb
    return mod


SVG = _load("igr_svg1_reference_svg", os.path.join(FIXTURES, "oracles-svg", "tools", "svg.py"))
IGR2 = _load("igr_model2_reference_igr2", os.path.join(FIXTURES, "oracles-igr-igdm", "tools", "igr2.py"))
sys.dont_write_bytecode = True
LP = SVG.LP
S = SVG.S
fmt = SVG.fmt
len16 = SVG.len16
IgrError = SVG.IgrError

MUT = set()


def M(k):
    return k in MUT


# ------------------------------------------------------------------------------------------------------------
# 43 section 4, 5.4, 5.5, 5.6
# ------------------------------------------------------------------------------------------------------------
SVG_IGDM_FORMAT = "igr-svg-igdm/1"

CSSIGDM = [
    ".igr-hull{fill:currentColor;stroke:currentColor;stroke-width:56;stroke-linejoin:round;stroke-linecap:round;opacity:.08;pointer-events:none}",
    ".igr-ring-hint{fill:none;stroke:currentColor;stroke-width:2}",
    ".igr-role-active .igr-shape,.igr-role-active .igr-line,.igr-ringrole-active{stroke:#0b63c5;stroke-width:3}",
    ".igr-role-inactive .igr-shape,.igr-role-inactive .igr-line,.igr-ringrole-inactive{stroke:#7a7975;stroke-width:3;stroke-dasharray:1 3}",
    ".igr-role-selected .igr-shape,.igr-role-selected .igr-line,.igr-ringrole-selected{stroke:#4a3aa7;stroke-width:3;stroke-dasharray:8 3}",
    ".igr-role-warning .igr-shape,.igr-role-warning .igr-line,.igr-ringrole-warning{stroke:#b86e00;stroke-width:3;stroke-dasharray:5 2 1 2}",
    ".igr-role-negative .igr-shape,.igr-role-negative .igr-line,.igr-ringrole-negative{stroke:#d62b2b;stroke-width:3;stroke-dasharray:3 3}",
    ".igr-role-positive .igr-shape,.igr-role-positive .igr-line,.igr-ringrole-positive{stroke:#138a4f;stroke-width:3;stroke-dasharray:6 2 2 2 2 2}",
    ".igr-role-info .igr-shape,.igr-role-info .igr-line,.igr-ringrole-info{stroke:#1f7fa8;stroke-width:3;stroke-dasharray:1 1}",
    ".igr-role-emphasis-high .igr-shape,.igr-role-emphasis-high .igr-line,.igr-ringrole-emphasis-high{stroke:currentColor;stroke-width:4;stroke-dasharray:12 3}",
    ".igr-role-emphasis-low .igr-shape,.igr-role-emphasis-low .igr-line,.igr-ringrole-emphasis-low{stroke:currentColor;stroke-width:1;stroke-dasharray:2 4}",
    ".igr-emph-low .igr-shape,.igr-emph-low .igr-line,.igr-emph-low .igr-label,.igr-emph-low .igr-elabel,.igr-emph-low .igr-badge,.igr-emph-low .igr-ring-hint{opacity:.55}",
    ".igr-emph-medium .igr-label,.igr-emph-medium .igr-elabel{font-weight:bold}",
    ".igr-emph-high .igr-label,.igr-emph-high .igr-elabel{font-weight:bold;text-decoration:underline}",
    ".igr-badge{font-size:10px;font-weight:bold;fill:currentColor;unicode-bidi:isolate;pointer-events:none}",
]
assert len(CSSIGDM) == 15
assert sum(len(l.encode("utf-8")) + 1 for l in CSSIGDM) == 1857          # 43 section 5.4 last sentence

ROLE10 = ("neutral", "active", "inactive", "selected", "warning", "negative", "positive", "info",
          "emphasis-high", "emphasis-low")
ROLE9 = ROLE10[1:]
EMPH = ("low", "medium", "high")
RING_HINT = 22
BADGE_DX, BADGE_DY = 18, -18
HULL_LAYER_OPEN = '<g class="igr-hulls" aria-hidden="true">'
GROUP_DESCENT = 64                     # levels below the hull group (43 section 6.3)


def _isint(v):
    return isinstance(v, int) and not isinstance(v, bool)


# ------------------------------------------------------------------------------------------------------------
# the input: a built model (igr-model/1 base drawn by svg.Model, hints from igr2)
# ------------------------------------------------------------------------------------------------------------
class Built:
    """`m` = the igr-model/1 model (svg.Model of the exact scene and layout bytes); `em` = igr2's
    EnrichedRenderModel or None (buildRenderModel)."""

    def __init__(self, scene_bytes, layout_bytes, build="enriched"):
        self.scene_bytes = scene_bytes
        self.layout_bytes = layout_bytes
        self.build = build
        if build == "enriched":
            self.em = IGR2.build(scene_bytes, layout_bytes, {}, enriched=True)
            core = self.em.core
        else:
            e = IGR2.build(scene_bytes, layout_bytes, {}, enriched=False)
            self.em = None
            core = e.core
        self.core = core
        self.m = SVG.Model(scene_bytes, layout_bytes)
        m = self.m
        # the two independent derivations must agree on everything the writer reads
        assert m.scene_sha == core["scene_sha256"] and m.layout_sha == core["layout_sha256"]
        assert m.artifact == core["artifact_sha256"] and m.directed == core["directed"]
        assert m.categories == core["categories"]
        assert len(m.nodes) == len(core["nodes"]) and len(m.edges) == len(core["edges"])
        for a, b in zip(m.nodes, core["nodes"]):
            assert (a["ref"], a["category"], a["label"], a["x"], a["y"]) == (b["ref"], b["category"], b["label"], b["x"], b["y"])
        for a, b in zip(m.edges, core["edges"]):
            assert (a["ref"], a["label"], a["src"], a["tgt"]) == (b["ref"], b["label"], b["src"], b["tgt"])


def hints_of(B, igdm):
    """43 section 3.1: the hints to draw, defined iff igdm and the model is an enriched model with extensions."""
    if not igdm and not M("J02"):
        return None
    em = B.em
    if em is None:
        return None
    if em.extensions is None and not M("J01"):
        return None
    return em


# ------------------------------------------------------------------------------------------------------------
# defensive reading of hint records (43 section 7.6)
# ------------------------------------------------------------------------------------------------------------
def _rec(lst, i):
    if not isinstance(lst, list) or not (0 <= i < len(lst)):
        return None
    r = lst[i]
    return r if isinstance(r, dict) else None


def _str_or_none(r, k):
    if r is None:
        return None
    v = r.get(k)
    return v if isinstance(v, str) else None


def _raw_scene(B):
    if not hasattr(B, "_raw"):
        B._raw = json.loads(B.scene_bytes.decode("utf-8"))
    return B._raw


def role_token(B, H, kind, i):
    if H is None:
        return None
    if M("J17"):                                      # hints from the scene bytes: the raw token reaches class
        raw = _raw_scene(B)["nodes" if kind == "n" else "edges"][i]
        v = raw.get("role")
        if v is None or v == "neutral":
            return None
        return v
    r = _rec(H.nodeHints if kind == "n" else H.edgeHints, i)
    v = _str_or_none(r, "role")
    if M("J16") and v == "neutral":
        return "neutral"
    return v if v in ROLE9 else None


def emph_token(H, kind, i):
    if H is None:
        return None
    if kind == "e" and M("J45"):
        return None
    r = _rec(H.nodeHints if kind == "n" else H.edgeHints, i)
    v = _str_or_none(r, "emphasis")
    if M("J18") and v == "none":
        return "none"
    return v if v in EMPH else None


def ring_token(B, H, i):
    if H is None:
        return None
    if M("J17"):
        v = _raw_scene(B)["nodes"][i].get("ring")
        return v if isinstance(v, str) else None
    v = _str_or_none(_rec(H.nodeHints, i), "ring")
    if v not in ROLE10:
        return None
    if M("J23") and v == "neutral":
        return None
    return v


def display_label(H, kind, i):
    if H is None:
        return None
    if kind == "n" and M("J30"):
        return None
    if kind == "e" and M("J32"):
        return None
    return _str_or_none(_rec(H.nodeHints if kind == "n" else H.edgeHints, i), "display_label")


def badge_of(H, i):
    if H is None:
        return None
    return _str_or_none(_rec(H.nodeHints, i), "badge")


# ------------------------------------------------------------------------------------------------------------
# options (30 section 2.1 + 43 section 15)
# ------------------------------------------------------------------------------------------------------------
OPTION_KEYS = ("edgeLabels", "idPrefix", "igdm", "labels", "maxDrawnLabelUnits", "maxSvgBytes", "style",
               "xmlDeclaration")


def validate_options(options):
    base = SVG.validate_options(None)
    base["igdm"] = False
    if options is None:
        return base
    if not isinstance(options, dict):
        raise IgrError("INVALID_INPUT", "SCHEMA")
    for k in options:
        if k not in OPTION_KEYS:
            raise IgrError("INVALID_INPUT", "SCHEMA", f"unknown key {k}")
    order = list(OPTION_KEYS)
    if M("J41"):                                       # igdm validated after maxSvgBytes
        order.remove("igdm")
        order.insert(order.index("maxSvgBytes") + 1, "igdm")
    for k in order:
        if k not in options:
            continue
        v = options[k]
        if k == "igdm":
            if M("J40"):
                base["igdm"] = bool(v)
                continue
            if not isinstance(v, bool):
                raise IgrError("INVALID_INPUT", "SCHEMA")
            base["igdm"] = v
        else:
            base[k] = SVG.validate_options({k: v})[k]
    return base


# ------------------------------------------------------------------------------------------------------------
# texts and the budget walk (43 sections 7.1-7.4)
# ------------------------------------------------------------------------------------------------------------
def _flat(s):
    return SVG.xs(s.replace("\t", " ").replace("\n", " ").replace("\r", " "))


def node_source(B, H, i):
    d = display_label(H, "n", i)
    return d if d is not None else B.m.nodes[i]["label"]


def edge_source(B, H, j):
    d = display_label(H, "e", j)
    return d if d is not None else B.m.edges[j]["label"]


def badge_text(s):
    if M("J29"):
        return SVG.dl(s)
    if M("J46"):
        return s
    return SVG.xs(s)


def label_pass(B, vn, ve, o, H):
    """Returns (ntext, btext, etext, fidelity, units).  ntext/etext: {index: drawn text or None};
    btext: {node index: drawn badge text or None}."""
    m = B.m
    lbl = o["labels"]
    elabel = lbl and o["edgeLabels"]
    seq = []
    badges_after = []
    if lbl or M("J42"):
        for n in m.nodes:
            i = n["index"]
            if not vn[i]:
                continue
            if lbl:
                seq.append(("n", i, node_source(B, H, i)))
            b = badge_of(H, i)
            if b is not None and not (M("J43") and not o["edgeLabels"]):
                if M("J28"):
                    badges_after.append(("b", i, b))
                else:
                    seq.append(("b", i, b))
        seq += badges_after
        if elabel:
            for e in m.edges:
                if ve[e["index"]]:
                    seq.append(("e", e["index"], edge_source(B, H, e["index"])))
    ntext, btext, etext = {}, {}, {}
    total = 0
    truncated = omitted = stopped = False
    budget = o["maxDrawnLabelUnits"]
    store = {"n": ntext, "b": btext, "e": etext}
    for k, i, s in seq:
        if k == "b":
            t = badge_text(s)
        else:
            t = SVG.dl(s)
            if M("J35"):
                core = m.nodes[i]["label"] if k == "n" else m.edges[i]["label"]
                if SVG.dl(core) != _flat(core):
                    truncated = True
            elif t != _flat(s):
                truncated = True
            if t == "":
                store[k][i] = None
                continue
        ln = len16(t)
        if k == "b" and M("J27"):
            store[k][i] = t
            continue
        if stopped:
            store[k][i] = None
            omitted = True
            continue
        if total + ln > budget:
            store[k][i] = None
            omitted = True
            stopped = True
            continue
        total += ln
        store[k][i] = t
    fid = {"labels": "none" if not lbl else ("elided" if (truncated or omitted) else "full"),
           "edge_labels": bool(elabel)}
    return ntext, btext, etext, fid, (total if lbl else 0)


def placement(B, vn, X, Y, plan, ntext, btext, etext):
    """LP/1 (43 section 7.5): one call; nodes = every visible node; labels = drawn node labels (display texts)
    then drawn edge labels; badges are neither labels nor obstacles."""
    m = B.m
    nl = []
    for i in range(len(m.nodes)):
        if ntext.get(i) is not None:
            u = len16(SVG.dl(m.nodes[i]["label"])) if M("J34") else len16(ntext[i])
            if u == 0:
                u = len16(ntext[i])
            nl.append(("n", i, "node", u, X[i], Y[i] + 24 * S))
        if M("J25") and btext.get(i) is not None:
            nl.append(("b", i, "node", len16(btext[i]), X[i] + BADGE_DX * S, Y[i] + BADGE_DY * S))
    el = []
    for j in range(len(m.edges)):
        if etext.get(j) is not None:
            u = len16(SVG.dl(m.edges[j]["label"])) if M("J34") else len16(etext[j])
            if u == 0:
                u = len16(etext[j])
            el.append(("e", j, "edge", u, plan[j][1][0], plan[j][1][1] - 4 * S))
    nodes = [(X[i], Y[i]) for i in range(len(m.nodes)) if vn[i]]
    if M("J26"):
        nodes += [(X[i] + BADGE_DX * S, Y[i] + BADGE_DY * S) for i in range(len(m.nodes)) if btext.get(i) is not None]
    seq = nl + el
    res = LP.place_labels(nodes, [(kind, u, x, y) for (_t, _i, kind, u, x, y) in seq])
    off = {"n": {}, "b": {}, "e": {}}
    for (t, i, *_r), d in zip(seq, res):
        off[t][i] = d
    return off


# ------------------------------------------------------------------------------------------------------------
# hulls (43 section 6.3)
# ------------------------------------------------------------------------------------------------------------
def _cross(o, a, b):
    return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])


def _pop(c):
    return c < 0 if M("J11") else c <= 0


def convex_hull(pts):
    """pts: distinct points sorted by (X, Y).  Andrew's monotone chain, exact."""
    if len(pts) == 1:
        return [pts[0]]
    lower = []
    for p in pts:
        while len(lower) >= 2 and _pop(_cross(lower[-2], lower[-1], p)):
            lower.pop()
        lower.append(p)
    upper = []
    for p in reversed(pts):
        while len(upper) >= 2 and _pop(_cross(upper[-2], upper[-1], p)):
            upper.pop()
        upper.append(p)
    if M("J12"):
        return upper[:-1] + lower[:-1]
    return lower[:-1] + upper[:-1]


def hull_d(Hh):
    k = len(Hh)
    pt = lambda p: f"{fmt(p[0])} {fmt(p[1])}"
    if k == 1:
        return f"M {pt(Hh[0])}" if M("J13") else f"M {pt(Hh[0])} L {pt(Hh[0])}"
    if k == 2:
        return f"M {pt(Hh[0])} L {pt(Hh[1])}"
    return "M " + pt(Hh[0]) + "".join(" L " + pt(p) for p in Hh[1:]) + ("" if M("J14") else " z")


def hull_members(groups, N):
    """For every drawn-hull candidate, in group order: (group index, sorted member node indexes)."""
    G = len(groups) if isinstance(groups, list) else 0
    children = [[] for _ in range(G)]
    for k in range(G):
        g = groups[k]
        if not isinstance(g, dict):
            continue
        p = g.get("parent")
        if _isint(p) and 0 <= p < G and p != k:
            children[p].append(k)
    gmark = [0] * G
    nmark = [0] * N
    gen = 0
    out = []
    for k in range(G):
        g = groups[k]
        if not isinstance(g, dict):
            continue
        if g.get("intent") != "hull" and not M("J07"):
            continue
        if g.get("visibility") == "hidden" and not M("J08"):
            continue
        gen += 1
        found = []
        gmark[k] = gen
        stack = [(k, 0)]
        while stack:
            q, depth = stack.pop()
            ms = groups[q].get("members")
            if isinstance(ms, list):
                for v in ms:
                    if _isint(v) and 0 <= v < N and nmark[v] != gen:
                        nmark[v] = gen
                        found.append(v)
            if M("J09"):
                break
            if depth < GROUP_DESCENT:
                for c in children[q]:
                    if gmark[c] != gen:
                        gmark[c] = gen
                        stack.append((c, depth + 1))
        found.sort()
        out.append((k, found))
    return out


def hull_lines(B, H, vn, X, Y):
    m = B.m
    res = []
    for k, mem in hull_members(H.groups, len(m.nodes)):
        if M("J15"):
            pts = [(m.nodes[i]["x"], m.nodes[i]["y"]) for i in mem if vn[i]]
        elif M("J10"):
            pts = [(X[i], Y[i]) for i in mem]
        else:
            pts = [(X[i], Y[i]) for i in mem if vn[i]]
        pts = sorted(set(pts))
        if not pts:
            continue
        res.append((k, hull_d(convex_hull(pts))))
    return res


# ------------------------------------------------------------------------------------------------------------
# the document writer (30 sections 5-8 for the base, 43 section 5.1 (E1)-(E9) for the additions)
# ------------------------------------------------------------------------------------------------------------
def doc_lines(B, state, o, H, info=None):
    m = B.m
    P = o["idPrefix"]
    vn, ve = SVG.effective_visibility(m, state)
    X, Y = SVG.screen_positions(m, state)
    plan = SVG.edge_plan(m, state, vn, ve, X, Y)
    ntext, btext, etext, fid, units = label_pass(B, vn, ve, o, H)
    off = placement(B, vn, X, Y, plan, ntext, btext, etext)
    v = state["viewport"]
    W, Hh = v["width"], v["height"]
    f = SVG._focus_of(m, state)
    sel_n = {m.lookup_node(r) for r in state["selection"]["nodes"]}
    sel_e = {m.lookup_edge(r) for r in state["selection"]["edges"]}
    nodes_vis = [i for i in range(len(m.nodes)) if vn[i]]
    edges_vis = [i for i in range(len(m.edges)) if ve[i]]
    if f is not None:
        tab = f
    elif nodes_vis:
        tab = ("n", nodes_vis[0])
    elif edges_vis:
        tab = ("e", edges_vis[0])
    else:
        tab = None
    enriched = H is not None
    fmt_id = SVG_IGDM_FORMAT if (enriched and not M("J03")) else SVG.SVG_FORMAT
    hulls = hull_lines(B, H, vn, X, Y) if enriched else []
    if info is not None:
        info.update(fidelity=fid, label_units=units, hulls=hulls, ntext=ntext, btext=btext, etext=etext,
                    vn=vn, ve=ve, X=X, Y=Y)
    if o["xmlDeclaration"]:
        yield '<?xml version="1.0" encoding="UTF-8"?>\n'
    yield (f'<svg xmlns="http://www.w3.org/2000/svg" class="igr-svg" width="{W}" height="{Hh}" viewBox="0 0 {W} {Hh}"'
           f' role="graphics-document" aria-roledescription="graph" aria-labelledby="{P}-title" aria-describedby="{P}-desc"'
           f' data-igr-svg="{fmt_id}" data-igr-artifact="{m.artifact}" data-igr-scene="{m.scene_sha}" data-igr-layout="{m.layout_sha}">\n')
    yield f'<title id="{P}-title">{SVG.TEXT(SVG.summary_text(m))}</title>\n'
    yield f'<desc id="{P}-desc">{SVG.TEXT(SVG.status_text(m, state))}</desc>\n'
    if o["style"]:
        yield "<style>\n"
        for ln in SVG.CSS:
            yield ln + "\n"
        if enriched and not M("J04"):
            for ln in CSSIGDM:
                yield ln + "\n"
        yield "</style>\n"
    elif enriched and M("J59"):
        yield "<style>\n"
        for ln in CSSIGDM:
            yield ln + "\n"
        yield "</style>\n"
    if m.directed:
        yield (f'<defs><marker id="{P}-arrow" viewBox="0 0 10 10" refX="10" refY="5" markerWidth="10" markerHeight="10"'
               f' markerUnits="userSpaceOnUse" orient="auto"><path class="igr-arrow" d="M 0 0 L 10 5 L 0 10 z"/></marker></defs>\n')

    def gen_hulls():
        if not enriched:
            return
        if M("J05") and not hulls:
            return
        yield ('<g class="igr-hulls">\n' if M("J44") else HULL_LAYER_OPEN + "\n")
        for _k, d in hulls:
            yield f'<path class="igr-hull" d="{d}"/>\n'
        yield "</g>\n"

    def gen_nodes():
        yield '<g class="igr-nodes">\n'
        for i in nodes_vis:
            n = m.nodes[i]
            sel = i in sel_n
            foc = f == ("n", i)
            cls = "igr-node " + SVG._cat_class(m, n["category"], vn)
            rt = role_token(B, H, "n", i)
            et = emph_token(H, "n", i)
            hint = ""
            if M("J19"):
                hint += (f" igr-emph-{et}" if et else "") + (f" igr-role-{rt}" if rt else "")
            else:
                hint += (f" igr-role-{rt}" if rt else "") + (f" igr-emph-{et}" if et else "")
            live = (" igr-selected" if sel else "") + (" igr-focused" if foc else "")
            cls += (live + hint) if M("J20") else (hint + live)
            tb = "0" if tab == ("n", i) else "-1"
            nm = SVG.node_name(m, i)
            if M("J31") and display_label(H, "n", i) is not None:
                nm = f"{n['category']} {display_label(H, 'n', i)}"
            nid = SVG.element_dom_id(P, {"node": n["ref"]})
            yield (f'<g id="{nid}" class="{cls}" role="graphics-symbol"'
                   f' aria-roledescription="node" aria-label="{SVG.ATTR(nm)}" tabindex="{tb}">\n')
            yield f"<title>{SVG.TEXT(nm)}</title>\n"
            cx, cy = fmt(X[i]), fmt(Y[i])
            ring = ring_token(B, H, i)
            rr = 21 if M("J22") else RING_HINT
            hint_ring = (f'<circle class="igr-ring-hint igr-ringrole-{ring}" cx="{cx}" cy="{cy}" r="{rr}"/>\n'
                         if ring is not None else None)
            if hint_ring and not M("J21"):
                yield hint_ring
            if sel:
                yield f'<circle class="igr-ring-sel" cx="{cx}" cy="{cy}" r="14"/>\n'
            if foc:
                yield f'<circle class="igr-ring-foc" cx="{cx}" cy="{cy}" r="18"/>\n'
            if hint_ring and M("J21"):
                yield hint_ring
            yield f'<circle class="igr-shape" cx="{cx}" cy="{cy}" r="10"/>\n'
            badge_line = None
            bt = btext.get(i)
            if bt is not None:
                bdx, bdy = off["b"].get(i, (0, 0)) if M("J25") else (0, 0)
                by = Y[i] + (-BADGE_DY if M("J24") else BADGE_DY) * S
                btxt = SVG.xs(bt) if M("J47") else SVG.TEXT(bt)
                if M("J46"):
                    btxt = "".join({"&": "&amp;", "<": "&lt;", ">": "&gt;"}.get(c, c) for c in bt)
                if M("J47"):
                    btxt = bt
                badge_line = (f'<text class="igr-badge" x="{fmt(X[i] + BADGE_DX * S + bdx * S)}" y="{fmt(by + bdy * S)}"'
                              f' text-anchor="start">{btxt}</text>\n')
            if badge_line and M("J60"):
                yield badge_line
            t = ntext.get(i)
            if t is not None:
                dx, dy = off["n"][i]
                yield (f'<text class="igr-label" x="{fmt(X[i] + dx * S)}" y="{fmt(Y[i] + 24 * S + dy * S)}"'
                       f' text-anchor="middle">{SVG.TEXT(t)}</text>\n')
            if badge_line and not M("J60"):
                yield badge_line
            yield "</g>\n"
        yield "</g>\n"

    def gen_edges():
        yield '<g class="igr-edges">\n'
        for j in edges_vis:
            e = m.edges[j]
            sel = j in sel_e
            foc = f == ("e", j)
            cls = "igr-edge"
            rt = role_token(B, H, "e", j)
            et = emph_token(H, "e", j)
            if M("J19"):
                hint = (f" igr-emph-{et}" if et else "") + (f" igr-role-{rt}" if rt else "")
            else:
                hint = (f" igr-role-{rt}" if rt else "") + (f" igr-emph-{et}" if et else "")
            live = (" igr-selected" if sel else "") + (" igr-focused" if foc else "")
            cls += (live + hint) if M("J20") else (hint + live)
            tb = "0" if tab == ("e", j) else "-1"
            d, anchor, _c = plan[j]
            nm = SVG.edge_name(m, j)
            ds = SVG.edge_desc(m, j)
            if M("J33") and H is not None:
                ds = f"{node_source(B, H, e['src'])} {edge_source(B, H, j)} {node_source(B, H, e['tgt'])}"
            eid = SVG.element_dom_id(P, {"edge": e["ref"]})
            yield (f'<g id="{eid}" class="{cls}" role="graphics-symbol"'
                   f' aria-roledescription="edge" aria-label="{SVG.ATTR(nm)}" tabindex="{tb}">\n')
            yield f"<title>{SVG.TEXT(nm)}</title>\n"
            yield f"<desc>{SVG.TEXT(ds)}</desc>\n"
            if sel:
                yield f'<path class="igr-halo-sel" d="{d}"/>\n'
            if foc:
                yield f'<path class="igr-halo-foc" d="{d}"/>\n'
            mk = f' marker-end="url(#{P}-arrow)"' if m.directed else ""
            yield f'<path class="igr-line" d="{d}"{mk}/>\n'
            yield f'<path class="igr-pick" d="{d}"/>\n'
            t = etext.get(j)
            if t is not None:
                dx, dy = off["e"][j]
                yield (f'<text class="igr-elabel" x="{fmt(anchor[0] + dx * S)}" y="{fmt(anchor[1] - 4 * S + dy * S)}"'
                       f' text-anchor="middle">{SVG.TEXT(t)}</text>\n')
            yield "</g>\n"
        yield "</g>\n"

    if M("J06"):
        yield from gen_nodes()
        yield from gen_hulls()
    else:
        yield from gen_hulls()
        yield from gen_nodes()
    yield from gen_edges()
    yield "</svg>\n"


def write_svg(B, state, options, sink, info=None):
    """renderSvg / writeSvg order of 30 section 2.1 with 43 section 15: model, options, state, then lines."""
    if not callable(sink):
        raise IgrError("INVALID_INPUT", "SCHEMA")
    if not isinstance(B, Built):
        raise IgrError("INVALID_INPUT", "NOT_A_RENDER_MODEL")
    o = validate_options(options)
    SVG.validate_state(B.m, state)
    H = hints_of(B, o["igdm"])
    inf = {} if info is None else info
    limit = o["maxSvgBytes"]
    total = 0
    for ln in doc_lines(B, state, o, H, inf):
        n = len(ln.encode("utf-8"))
        if total + n > limit:
            raise IgrError("RESOURCE_LIMIT", "BYTES_LIMIT")
        sink(ln)
        total += n
    return {"fidelity": inf["fidelity"], "label_units": inf["label_units"], "bytes": total}


def render_svg_detailed(B, state, options=None, info=None):
    buf = []
    r = dict(write_svg(B, state, options, buf.append, info))
    r["svg"] = "".join(buf)
    return r


def render_svg(B, state, options=None):
    return render_svg_detailed(B, state, options)["svg"]


# ------------------------------------------------------------------------------------------------------------
# manifest (43 section 11) and a renderer simulation (30 section 12, 43 sections 3.4, 13)
# ------------------------------------------------------------------------------------------------------------
IGDM_CAPS = ("x-igdm.badge", "x-igdm.hull", "x-igdm.label", "x-igdm.ring", "x-igdm.role")


def svg_manifest(host, options=None):
    options = dict(options or {})
    sv = dict(options.get("svg") or {})
    validate_options(sv)
    igdm = sv.pop("igdm", False) is True
    if M("J58"):
        igdm = False
    o2 = dict(options)
    o2["svg"] = sv
    man = SVG.svg_manifest(host, o2)
    if (igdm and not M("J36")) or M("J37"):
        for c in IGDM_CAPS:
            man["capabilities"][c] = {"status": "supported"}
    return man


class Renderer:
    """createSvgRenderer / createDomSvgRenderer composed on createEnrichedHeadlessRenderer (OD-33 (a)).
    Synchronous simulation: every asynchronous call settles immediately."""

    def __init__(self, options=None, host="headless"):
        self.options = options or {}
        self.manifest = svg_manifest(host, self.options)
        cap = self.manifest["capacity"]
        sv = dict(self.options.get("svg") or {})
        if M("J58"):
            sv.pop("igdm", None)
        if "maxDrawnLabelUnits" not in sv:
            sv["maxDrawnLabelUnits"] = cap["maxDrawnLabelUnits"]
        self.svg_opts = sv
        self.size = None
        self.B = None
        self.state = None

    def initialize(self, size):
        self.size = (size["width"], size["height"])

    def load_scene(self, B, initial=None):
        if initial is not None and not M("J39"):
            SVG.validate_state(B.m, initial)
            st = initial
        elif B.em is not None and not M("J38"):
            st = IGR2.initial_enriched_state(B.em, {"width": self.size[0], "height": self.size[1]})
        else:
            st = SVG.initial_state(B.m, self.size[0], self.size[1])
        SVG.validate_state(B.m, st)
        self.B, self.state = B, st

    def get_state_bytes(self):
        return SVG.cjb(self.state)

    def svg(self):
        return render_svg(self.B, self.state, self.svg_opts)

    def probe_fidelity(self):
        o = validate_options(self.svg_opts)
        o["maxSvgBytes"] = 2 ** 40
        H = hints_of(self.B, o["igdm"])
        if M("J56") or M("J57"):
            H = _ProbeView(H, drop_badges=M("J56"), drop_display=M("J57")) if H is not None else None
        vn, ve = SVG.effective_visibility(self.B.m, self.state)
        _n, _b, _e, fid, _u = label_pass(self.B, vn, ve, o, H)
        degr = []
        if fid["labels"] == "elided":
            degr.append("LABELS_ELIDED")
        if not fid["edge_labels"]:
            degr.append("EDGE_LABELS_OMITTED")
        return {"degradations": sorted(degr), "edge_labels": fid["edge_labels"], "labels": fid["labels"], "motion": "none"}

    def export_scene(self):
        return {"format": "scene", "media_type": "application/octet-stream", "bytes": self.B.scene_bytes}


class _ProbeView:
    """The hints seen by a (mutated) probe label pass."""

    def __init__(self, H, drop_badges, drop_display):
        drop = (["badge"] if drop_badges else []) + (["display_label"] if drop_display else [])
        self.nodeHints = [{k: v for k, v in h.items() if k not in drop} for h in H.nodeHints]
        self.edgeHints = [{k: v for k, v in h.items() if k not in drop} for h in H.edgeHints]
        self.groups = H.groups
        self.extensions = H.extensions


# ------------------------------------------------------------------------------------------------------------
# readSvgIgdm (43 section 14): W11-W17 checked here; W1-W10 by the igr-svg/1 reader on the strip-mapped text
# ------------------------------------------------------------------------------------------------------------
_NUM = SVG._NUM
_ROOT_FMT = ' data-igr-svg="igr-svg-igdm/1" data-igr-artifact="'
_HULL_PT = _NUM + " " + _NUM
_HD_2 = re.compile("^M " + _HULL_PT + " L " + _HULL_PT + "$")
_HD_Z = re.compile("^M " + _HULL_PT + "(?: L " + _HULL_PT + "){2,} z$")
_HD_CURVE = re.compile("^M " + _HULL_PT + "(?: [LC] " + _HULL_PT + "(?: " + _HULL_PT + ")*)+(?: z)?$")
_HULL_LINE = re.compile(r'^<path class="igr-hull" d="([^"]*)"/>$')
_HULL_LINE_ANY = re.compile(r'^<path class="igr-hull"(?: [a-z-]+="[^"]*")*? d="([^"]*)"(?: [a-z-]+="[^"]*")*/>$')
_NODE_OPEN = re.compile(r'^(<g id="[^"]*" class=")(igr-node [^"]*)(" role="graphics-symbol" aria-roledescription="node" .*)$')
_EDGE_OPEN = re.compile(r'^(<g id="[^"]*" class=")(igr-edge[^"]*)(" role="graphics-symbol" aria-roledescription="edge" .*)$')
_RING = re.compile(r'^<circle class="igr-ring-hint igr-ringrole-([a-z-]+)" cx="([^"]*)" cy="([^"]*)" r="22"/>$')
_BADGE = re.compile(r'^<text class="igr-badge" x="([^"]*)" y="([^"]*)" text-anchor="start">(.*)</text>$')
_SHAPE = re.compile(r'^<circle class="igr-shape" cx="([^"]*)" cy="([^"]*)" r="10"/>$')


def _sch(why):
    return IgrError("INVALID_INPUT", "SCHEMA", why)


def _hint_tokens(rest, kind, dis):
    """rest = the class tokens after `igr-node CAT` / `igr-edge`.  W13: [role][emph][selected][focused]."""
    toks = rest.split(" ") if rest else []
    role = emph = None
    live = []
    stage = 0                                            # 0 role, 1 emph, 2 selected, 3 focused
    for t in toks:
        if t.startswith("igr-role-"):
            val = t[len("igr-role-"):]
            if val not in ROLE9 and "W13-role" not in dis:
                raise _sch("unknown role token (W13)")
            if stage > 0 and "W13-order" not in dis:
                raise _sch("role token out of order (W13)")
            if role is not None:
                raise _sch("two role tokens (W13)")
            role, stage = val, 1
        elif t.startswith("igr-emph-"):
            val = t[len("igr-emph-"):]
            if val not in EMPH:
                raise _sch("unknown emphasis token (W13)")
            if stage > 1 and "W13-order" not in dis:
                raise _sch("emphasis token out of order (W13)")
            if emph is not None:
                raise _sch("two emphasis tokens (W13)")
            emph, stage = val, 2
        else:
            live.append(t)
            stage = max(stage, 2)
    return role, emph, live


def read_svg_igdm(svg, limits=None, dis=frozenset()):
    """Strict reader of igr-svg-igdm/1.  Raises IgrError INVALID_INPUT/SCHEMA or RESOURCE_LIMIT/BYTES_LIMIT."""
    dis = set(dis)
    if M("J48"): dis.add("W13-role")
    if M("J49"): dis.add("W14-centre")
    if M("J50"): dis.add("W15-order")
    if M("J51"): dis.add("W16")
    if M("J52"): dis.add("W12-curve")
    if not isinstance(svg, str):
        raise _sch("not a string")
    lim = dict(SVG.DEFAULT_READ_LIMITS)
    if limits:
        lim.update({k: v for k, v in limits.items() if v is not None})
    if len(svg.encode("utf-8", "surrogatepass")) > lim["maxBytes"]:
        raise IgrError("RESOURCE_LIMIT", "BYTES_LIMIT")
    for ln in svg.split("\n"):
        if len16(ln) > lim["maxLineUnits"]:
            raise IgrError("RESOURCE_LIMIT", "BYTES_LIMIT")
    if "\r" in svg or not svg.endswith("\n"):
        raise _sch("line discipline")
    L = svg.split("\n")[:-1]
    out_lines = []
    pos = 0

    def cur():
        return L[pos] if pos < len(L) else None

    if cur() == '<?xml version="1.0" encoding="UTF-8"?>':
        out_lines.append(cur()); pos += 1
    root = cur()
    if root is None or root.count(_ROOT_FMT) != 1 or not root.startswith("<svg "):
        raise _sch("root is not igr-svg-igdm/1 (W17)")
    out_lines.append(root.replace(_ROOT_FMT, ' data-igr-svg="igr-svg/1" data-igr-artifact="')); pos += 1
    for _ in range(2):                                   # root title, root desc (checked by the base reader)
        if cur() is None:
            raise _sch("truncated")
        out_lines.append(cur()); pos += 1
    if cur() == "<style>":
        pos += 1
        body = []
        while cur() is not None and cur() != "</style>":
            body.append(cur()); pos += 1
        if cur() != "</style>":
            raise _sch("unterminated style")
        pos += 1
        if body == SVG.CSS + CSSIGDM:
            pass
        elif "W16" in dis and body == SVG.CSS:
            pass
        else:
            raise _sch("style body is not the 19 + 15 lines (W16)")
        out_lines += ["<style>"] + SVG.CSS + ["</style>"]
    if cur() is not None and cur().startswith("<defs>"):
        out_lines.append(cur()); pos += 1
    hulls = []
    layers = 0
    node_seen = False

    def read_hull_layer():
        nonlocal pos
        ln = cur()
        if ln != HULL_LAYER_OPEN:
            if "W11-aria" in dis and ln == '<g class="igr-hulls">':
                pass
            else:
                raise _sch("hull layer (W11)")
        pos += 1
        while cur() is not None and cur() != "</g>":
            ln = cur()
            mm = _HULL_LINE.match(ln)
            if not mm and "hull-grammar" in dis:
                mm = _HULL_LINE_ANY.match(ln)
            if not mm:
                raise _sch("hull line (W11)")
            d = mm.group(1)
            ok = bool(_HD_2.match(d) or _HD_Z.match(d))
            if not ok and "W12-curve" in dis:
                ok = bool(_HD_CURVE.match(d))
            if not ok:
                raise _sch("hull d (W12)")
            for num in re.findall(r"-?[0-9.]+", d):
                if num == "-0" or not SVG._NUM_RE.match(num):
                    raise _sch("hull number (W12)")
            hulls.append({"d": d})
            pos += 1
        if cur() != "</g>":
            raise _sch("unterminated hull layer (W11)")
        pos += 1

    # W11: exactly one hull layer, immediately before the node group
    if "W11-place" in dis and cur() == '<g class="igr-nodes">':
        layers = 0
    else:
        read_hull_layer()
        layers = 1
    while cur() is not None and cur().startswith('<g class="igr-hulls"'):
        if "W11-one" not in dis:
            raise _sch("second hull layer (W11)")
        read_hull_layer()
        layers += 1
    if cur() != '<g class="igr-nodes">':
        raise _sch("node group must follow the hull layer (W11)")
    out_lines.append(cur()); pos += 1
    node_hints = []
    edge_hints = []
    # nodes
    while cur() is not None and cur() != "</g>":
        mm = _NODE_OPEN.match(cur())
        if not mm:
            if "W11-place" in dis and cur().startswith('<g class="igr-hulls"'):
                read_hull_layer(); continue
            raise _sch("node group line")
        cls = mm.group(2)
        parts = cls.split(" ", 2)
        if len(parts) < 2:
            raise _sch("node class")
        role, emph, live = _hint_tokens(parts[2] if len(parts) == 3 else "", "n", dis)
        out_lines.append(mm.group(1) + " ".join(parts[:2] + live) + mm.group(3)); pos += 1
        if cur() is None or not cur().startswith("<title>"):
            raise _sch("node title")
        out_lines.append(cur()); pos += 1
        ring = None
        rc = _RING.match(cur() or "")
        if rc:
            if rc.group(1) not in ROLE10:
                raise _sch("ring token (W14)")
            ring = (rc.group(1), rc.group(2), rc.group(3))
            pos += 1
        badge = None
        shape = None
        body = []
        while cur() is not None and cur() != "</g>":
            ln = cur()
            if _RING.match(ln):
                raise _sch("hint ring after another child (W14)")
            bm = _BADGE.match(ln)
            if bm:
                if badge is not None:
                    raise _sch("two badges (W15)")
                badge = bm
                pos += 1
                if cur() != "</g>" and "W15-order" not in dis:
                    raise _sch("badge is not the last child (W15)")
                if shape is None:
                    raise _sch("badge before the shape (W15)")
                continue
            sm = _SHAPE.match(ln)
            if sm:
                shape = (sm.group(1), sm.group(2))
            body.append(ln); pos += 1
        if cur() != "</g>":
            raise _sch("node end")
        out_lines += body
        out_lines.append(cur()); pos += 1
        if ring is not None and "W14-centre" not in dis:
            if shape is None or (ring[1], ring[2]) != shape:
                raise _sch("hint ring centre differs from the shape (W14)")
        h = {}
        if role is not None: h["role"] = role
        if emph is not None: h["emphasis"] = emph
        if ring is not None: h["ring"] = ring[0]
        if badge is not None:
            bx, by, bt = badge.groups()
            if not (SVG._NUM_RE.match(bx) and SVG._NUM_RE.match(by)) or not SVG._TEXTV.match(bt):
                raise _sch("badge (W15)")
            h["badge"] = SVG._decode(bt)
            h["badge_x"], h["badge_y"] = bx, by
        node_hints.append(h)
    if cur() != "</g>":
        raise _sch("unterminated node group")
    out_lines.append(cur()); pos += 1
    if cur() != '<g class="igr-edges">':
        if cur() is not None and cur().startswith('<g class="igr-hulls"') and "W11-place" in dis:
            read_hull_layer()
        else:
            raise _sch("edge group")
    out_lines.append(cur()); pos += 1
    inside = False
    while cur() is not None and (inside or cur() != "</g>"):
        if cur() == "</g>":
            inside = False
            out_lines.append(cur()); pos += 1
            continue
        mm = _EDGE_OPEN.match(cur())
        if mm:
            if inside:
                raise _sch("edge inside an edge")
            inside = True
            cls = mm.group(2)
            role, emph, live = _hint_tokens(cls[len("igr-edge "):] if cls.startswith("igr-edge ") else "", "e", dis)
            if cls != "igr-edge" and not cls.startswith("igr-edge "):
                raise _sch("edge class")
            out_lines.append(mm.group(1) + " ".join(["igr-edge"] + live) + mm.group(3))
            h = {}
            if role is not None: h["role"] = role
            if emph is not None: h["emphasis"] = emph
            edge_hints.append(h)
        else:
            out_lines.append(cur())
        pos += 1
    while cur() is not None:
        out_lines.append(cur()); pos += 1
    stripped = "\n".join(out_lines) + "\n"
    ro = SVG.read_svg(stripped)
    if len(ro["nodes"]) != len(node_hints) or len(ro["edges"]) != len(edge_hints):
        raise _sch("element count")
    for n, h in zip(ro["nodes"], node_hints):
        n.update(h)
    for e, h in zip(ro["edges"], edge_hints):
        e.update(h)
    ro["hulls"] = hulls
    ro["format"] = SVG_IGDM_FORMAT
    return ro


def read_svg_base(svg):
    """readSvg of igr-svg/1 (svg.py); mutant J53 makes it accept an igr-svg-igdm/1 document."""
    if M("J53") and isinstance(svg, str) and _ROOT_FMT in svg.split("\n", 1)[0]:
        return read_svg_igdm(svg)
    return SVG.read_svg(svg)


def readout_projection(ro):
    base = SVG.readout_projection(ro)
    for bn, n in zip(base["nodes"], ro["nodes"]):
        for k in ("role", "emphasis", "ring", "badge", "badge_x", "badge_y"):
            if k in n:
                bn[k] = n[k]
    for be, e in zip(base["edges"], ro["edges"]):
        for k in ("role", "emphasis"):
            if k in e:
                be[k] = e[k]
    base["hulls"] = [{"d": h["d"]} for h in ro["hulls"]]
    return base


# ------------------------------------------------------------------------------------------------------------
# the strip map S of 43 T-04 (b)
# ------------------------------------------------------------------------------------------------------------
_TOKEN_RE = re.compile(r" igr-(?:role|emph)-[a-z-]+")


def strip_map(svg):
    lines = svg.split("\n")[:-1]
    out = []
    in_hulls = False
    for ln in lines:
        if in_hulls:
            if ln == "</g>":
                in_hulls = False
            continue
        if ln == HULL_LAYER_OPEN:
            in_hulls = True
            continue
        if ln in CSSIGDM:
            continue
        if ln.startswith("<svg "):
            ln = ln.replace(' data-igr-svg="igr-svg-igdm/1"', ' data-igr-svg="igr-svg/1"')
        if ln.startswith('<g id="'):
            head, sep, tail = ln.partition('" role="graphics-symbol"')
            ln = _TOKEN_RE.sub("", head) + sep + tail
        if ln.startswith('<circle class="igr-ring-hint') or ln.startswith('<text class="igr-badge"'):
            continue
        out.append(ln)
    return out


def without_label_lines(lines):
    return [l for l in lines if not (l.startswith('<text class="igr-label"') or l.startswith('<text class="igr-elabel"'))]


def sha256_hex(b):
    return hashlib.sha256(b).hexdigest()
