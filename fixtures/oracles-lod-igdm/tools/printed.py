#!/usr/bin/env python3
"""Compares the corpus with the values design 44 rev 4 prints (its section 16.7 worked examples and the section 16.8
cross-check table, including the authored-input sizes and hashes under it).  Never used to produce a byte.

    python -I -B tools/printed.py [CORPUS_DIR]

The fenced blocks of 16.7 are extracted mechanically (WE-1 scene, WE-2 catalog, WE-3 state, WE-4 level filter, the C16 core
scene of 16.3) and compared byte for byte; every cell of the 16.8 table is parsed (byte count and SHA-256, abbreviated hashes
by prefix and suffix, error verdicts, "= <row>" references) and compared with EXPECT.tsv, the expected files and
generated/GENERATED.tsv.  Exit status 1 if anything differs.
"""
import hashlib
import importlib.util
import os
import re
import sys

sys.dont_write_bytecode = True
HERE = os.path.dirname(os.path.abspath(__file__))
CORPUS = os.path.dirname(HERE)
DOC = os.path.normpath(os.path.join(CORPUS, "..", "..", "docs", "isongraph-visualize-blueprint", "44-LOD-IGDM-DESIGN.md"))
ELL = "\u2026"


def sha(b):
    return hashlib.sha256(b).hexdigest()


def block_after(text, marker):
    i = text.index(marker)
    a = text.index("```text\n", i) + len("```text\n")
    b = text.index("\n```", a)
    return text[a:b].encode("utf-8")


def expand(idspec):
    out = []
    for part in re.split(r",\s*| / ", idspec.strip()):
        part = part.strip()
        m = re.fullmatch(r"([A-Z]+)(\d+)-([A-Z]+)?(\d+)", part)
        if m:
            p, a, b = m.group(1), int(m.group(2)), int(m.group(4))
            w = len(m.group(2))
            out += ["%s%0*d" % (p, w, i) for i in range(a, b + 1)]
        elif re.fullmatch(r"[A-Z]+\d+", part):
            out.append(part)
    return out


def main(argv):
    corpus = os.path.abspath(argv[0]) if argv else CORPUS
    doc = open(DOC, encoding="utf-8").read()
    rd = lambda p: open(os.path.join(corpus, *p.split("/")), "rb").read()
    rows = {}
    for ln in rd("EXPECT.tsv").decode("utf-8").split("\n")[1:]:
        if ln:
            c = ln.split("\t")
            rows[c[0]] = dict(zip(["id", "group", "op", "scene", "layout", "state", "input", "expected", "error", "note"], c))
    gen = {}
    for ln in rd("generated/GENERATED.tsv").decode("utf-8").split("\n")[1:]:
        if ln:
            c = ln.split("\t")
            gen.setdefault(c[0], []).append((c[1], int(c[3]), c[4]))
    agree, bad = [], []

    def note(ok, what):
        (agree if ok else bad).append(what)
        if not ok:
            print("DIFF", what)

    # ---- 16.7 worked examples, byte for byte
    we = [("WE-1 scene W", "**WE-1", "scenes/W.scene.json"), ("WE-2 catalog LW01", "**WE-2", "expected/LW01.catalog.json"),
          ("WE-3 state SW", "**WE-3", "states/SW.state.json"), ("WE-4 level LW04", "**WE-4", "expected/LW04.level.json")]
    for name, marker, path in we:
        got = rd(path)
        want = block_after(doc, marker)
        note(got == want, "%s: printed %d bytes, generated %d %s" % (name, len(want), len(got), sha(got)))
    G = None
    spec = importlib.util.spec_from_file_location("lodigdm", os.path.join(HERE, "lodigdm.py"))
    G = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(G)
    c16 = block_after(doc, "`C16`'s core scene")
    proj = G.verify_enriched(rd("scenes/C16.scene.json"))["projection"]
    note(proj == c16, "C16 core scene (the projection of scenes/C16): printed %d bytes, generated %d" % (len(c16), len(proj)))
    w = rd("scenes/W.scene.json")
    note(G.verify_enriched(w)["projection"] == open(os.path.join(corpus, "..", "oracles-lod", "scenes", "w.scene.json"), "rb").read()
         if os.path.exists(os.path.join(corpus, "..", "oracles-lod")) else
         G.verify_enriched(w)["projection"] == open(os.path.join(CORPUS, "..", "oracles-lod", "scenes", "w.scene.json"), "rb").read(),
         "WE-1: the projection of W is the section 14 scene byte for byte")
    m = re.search(r"`LW` = .*?\((\d[\d,]*) bytes, `layout_sha256` `([0-9a-f]{64})`\)", doc)
    lw = rd("layouts/LW.layout.json")
    note((len(lw), sha(lw)) == (int(m.group(1).replace(",", "")), m.group(2)), "WE-1 LW %d %s" % (len(lw), sha(lw)))
    tr = {}
    G.derive_view("enriched", w, lw, rd("states/SW.state.json"), None, tr)
    m = re.search(r"`W` = ([\d,]+) by 29", doc)
    note(tr["W"] == int(m.group(1).replace(",", "")), "WE-3 W = %d" % tr["W"])
    m = re.search(r"`W_igdm` = 168\. Bytes", doc)
    sc = G.verify_enriched(w)
    wi = G.w_igdm(sc, list(range(len(sc["enr"]["groups"]))))
    note(m is not None and wi == 168, "WE-2 W_igdm = %d" % wi)
    cand = [i for i, g in enumerate(sc["enr"]["groups"]) if g["intent"] != "hull" and G.declared(g)]
    note(G.w_igdm(sc, cand) == 144 and "= **144**" in doc, "WE-3 W_igdm(candidates) = %d" % G.w_igdm(sc, cand))
    m = re.search(r"gives 1,403 bytes, `([0-9a-f]{64})`", doc)
    P = sc["projection"]
    lp = lw.replace(sha(w).encode(), sha(P).encode())
    st = rd("states/SW.state.json").replace(sha(w).encode(), sha(P).encode()).replace(sha(lw).encode(), sha(lp).encode())
    vb = G.derive_view("core", P, lp, st)[1]
    note(sha(vb) == m.group(1) and len(vb) == 1403, "WE-3 projection view %d %s" % (len(vb), sha(vb)))
    m = re.search(r"gives `SWa` \((\d+) bytes, `([0-9a-f]{64})`\)", doc)
    swa = rd("states/SWa.state.json")
    note((len(swa), sha(swa)) == (int(m.group(1)), m.group(2)), "WE-3 SWa %d %s" % (len(swa), sha(swa)))

    # ---- 16.8 table
    sec = doc[doc.index("### 16.8"):doc.index("## 17.")]
    table, para = sec.split("Authored inputs (bytes, SHA-256):")
    for ln in table.split("\n"):
        if not ln.startswith("| L"):
            continue
        cells = [c.strip() for c in ln.strip().strip("|").split("|")]
        for k in range(0, len(cells) - 1, 2):
            idspec, val = cells[k], cells[k + 1]
            if not idspec:
                continue
            ids = expand(idspec)
            if idspec.startswith("LC"):
                for rid in ids:
                    r = rows[rid]
                    note(r["expected"].startswith("../oracles-lod/") or r["error"] != "-", "%s restated by path (%s)" % (rid, r["expected"]))
                continue
            refs = re.findall(r"L[A-Z]\d\d", val) if val.startswith("=") else []
            if refs:
                for rid, ref in zip(ids, refs if len(refs) == len(ids) else refs * len(ids)):
                    a, b = rd(rows[rid]["expected"]), rd(rows[ref]["expected"])
                    note(a == b, "%s = %s (%d bytes)" % (rid, ref, len(a)))
                continue
            errs = re.findall(r"`((?:IGS:|LAYOUT:)?[A-Z_]+/[A-Z_]*)`", val)
            claims = re.findall(r"([\d,]+) `([0-9a-f]{6,})(?:" + ELL + r"([0-9a-f]+))?`", val)
            if ids[0].startswith("LL"):
                rid = ids[0]
                g = gen[rid]
                roles = [x for x in g]
                # the claims are, in order: scene, [layout], [expected]
                exp_roles = ["scene"] + (["layout"] if any(x[0] == "layout" for x in g) else []) + (["expected"] if any(x[0] == "expected" for x in g) else [])
                for (n, h, suf), role in zip(claims, exp_roles):
                    gg = [x for x in roles if x[0] == role][0]
                    n = int(n.replace(",", ""))
                    ok = gg[1] == n and (gg[2] == h if not suf else gg[2].startswith(h) and gg[2].endswith(suf))
                    note(ok, "%s %s: design %d %s%s, generated %d %s" % (rid, role, n, h[:8], (ELL + suf) if suf else "", gg[1], gg[2]))
                for e in errs:
                    note(rows[rid]["error"] == e, "%s verdict: design %s, generated %s" % (rid, e, rows[rid]["error"]))
                continue
            if errs and not claims:
                for rid in ids:
                    note(rows[rid]["error"] == errs[0], "%s verdict: design %s, generated %s" % (rid, errs[0], rows[rid]["error"]))
                continue
            for rid in ids:
                n, h, suf = claims[0]
                n = int(n.replace(",", ""))
                r = rows[rid]
                if r["expected"] == "-":
                    note(False, "%s: design %d %s, generated error %s" % (rid, n, h[:8], r["error"]))
                    continue
                b = rd(r["expected"])
                note(len(b) == n and sha(b) == h, "%s: design %d %s, generated %d %s" % (rid, n, h[:8], len(b), sha(b)))

    # ---- authored inputs paragraph
    para = para.split("\n\n")[0]
    files = {}
    for p in os.listdir(os.path.join(corpus, "scenes")):
        if p.endswith(".json"):
            files[("scene", p.split(".")[0])] = rd("scenes/" + p)
    for p in os.listdir(os.path.join(corpus, "layouts")):
        if p.endswith(".json"):
            files[("layout", p.split(".")[0][1:])] = rd("layouts/" + p)
    states = {p.split(".")[0]: rd("states/" + p) for p in os.listdir(os.path.join(corpus, "states")) if p.endswith(".json")}
    cur, role, size, stname = None, "scene", None, None
    tok = re.compile(r"`([A-Za-z0-9]+)`|\b(core|layout|state)\b|(\d[\d,]*)|`([0-9a-f]{6,})" + ELL + r"([0-9a-f]+)`")
    for m in tok.finditer(para):
        name, kw, num, pre, suf = m.groups()
        if name:
            if name in states:
                role, stname = "state", name
            else:
                cur, role, stname = name, "scene", None
            size = None
        elif kw:
            role, size = kw, None
        elif num:
            size = int(num.replace(",", ""))
        elif pre:
            if role == "state":
                b = states[stname]
                what = "state %s" % stname
            elif role == "core":
                b = G.verify_enriched(files[("scene", cur)])["projection"]
                what = "%s core" % cur
            else:
                b = files[(role, cur)]
                what = "%s %s" % (cur, role)
            ok = sha(b).startswith(pre) and sha(b).endswith(suf) and (size is None or size == len(b))
            note(ok, "authored %s: design %s %s%s%s, generated %d %s" % (what, size, pre, ELL, suf, len(b), sha(b)))
            size = None
            if role in ("layout", "core"):
                role = "scene"
    print("%d values agree, %d differ" % (len(agree), len(bad)))
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
