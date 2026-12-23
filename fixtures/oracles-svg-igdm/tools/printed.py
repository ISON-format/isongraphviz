#!/usr/bin/env python3
"""Compares the printed worked examples of design 43 rev 2 section 17.7 (and the byte counts and hashes of
section 17.3) with the generated corpus files, byte for byte.

    python -I -B tools/printed.py [CORPUS_DIR]

The fenced blocks are extracted mechanically from the design text: WE-1 and WE-2 are whole documents (the
fenced block plus the final LF that a fence does not show), WE-3 is the hull layer (lines 41-46 of SH01),
WE-4 is the B1 scene and the LB1f layout (IGS-CJ/1 / IGL-CJ/1 bytes, no trailing LF).
"""
import hashlib
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
CORPUS = os.path.dirname(HERE)
DOC = os.path.normpath(os.path.join(CORPUS, "..", "..", "docs", "isongraph-visualize-blueprint", "43-SVG-IGDM-DESIGN.md"))


def block_after(text, marker):
    i = text.index(marker)
    a = text.index("```text\n", i) + len("```text\n")
    b = text.index("\n```", a)
    return text[a:b]


def main(argv):
    corpus = os.path.abspath(argv[0]) if argv else CORPUS
    doc = open(DOC, encoding="utf-8").read()
    rd = lambda p: open(os.path.join(corpus, *p.split("/")), "rb").read()
    bad = 0

    def check(name, got, want):
        nonlocal bad
        ok = got == want
        bad += not ok
        print(f"{'OK  ' if ok else 'DIFF'} {name}: {len(want)} bytes printed, {len(got)} generated,"
              f" sha256 {hashlib.sha256(got).hexdigest()}")

    check("WE-1 = svg/SE01.svg", rd("svg/SE01.svg"), (block_after(doc, "**WE-1 = SE01") + "\n").encode("utf-8"))
    check("WE-2 = svg/SE02.svg", rd("svg/SE02.svg"), (block_after(doc, "**WE-2 = SE02") + "\n").encode("utf-8"))
    we3 = block_after(doc, "**WE-3 = SH01").split("\n")
    sh01 = rd("svg/SH01.svg").decode("utf-8").split("\n")
    check("WE-3 = lines 41-46 of svg/SH01.svg", "\n".join(sh01[40:46]).encode("utf-8"), "\n".join(we3).encode("utf-8"))
    we4 = block_after(doc, "**WE-4 = SE18").split("\n")
    check("WE-4 scene = scenes/B1.scene.json", rd("scenes/B1.scene.json"), we4[0].encode("utf-8"))
    check("WE-4 layout = layouts/LB1f.layout.json", rd("layouts/LB1f.layout.json"), we4[1].encode("utf-8"))
    # printed sizes and full hashes in the prose of 17.7
    for rid, marker in (("SE01", "**WE-1 = SE01"), ("SE02", "**WE-2 = SE02"), ("SH01", "**WE-3 = SH01")):
        seg = doc[doc.index(marker):]
        seg = seg[:seg.index("```")] if rid != "SH01" else seg[seg.index("Whole document"):seg.index("With `hidden.nodes`")]
        m = re.search(r"([0-9],[0-9]{3}) bytes.*?SHA-256 `([0-9a-f]{64})`", seg, re.S)
        n, h = int(m.group(1).replace(",", "")), m.group(2)
        b = rd(f"svg/{rid}.svg")
        ok = (len(b), hashlib.sha256(b).hexdigest()) == (n, h)
        bad += not ok
        print(f"{'OK  ' if ok else 'DIFF'} {rid} size and hash printed in 17.7: {n} {h}")
    seg = doc[doc.index("Its projection (SP01"):]
    m = re.search(r"([0-9],[0-9]{3}) bytes, `([0-9a-f]{64})`", seg)
    b = rd("svg/SP01.svg")
    ok = (len(b), hashlib.sha256(b).hexdigest()) == (int(m.group(1).replace(",", "")), m.group(2))
    bad += not ok
    print(f"{'OK  ' if ok else 'DIFF'} SP01 size and hash printed in 17.7: {m.group(1)} {m.group(2)}")
    # 17.3 table
    sec = doc[doc.index("### 17.3 Authored scenes and layouts"):doc.index("### 17.4")]
    for m in re.finditer(r"^\| `(\w+)` \|.*\| ([0-9,]+), `([0-9a-f]{8})…([0-9a-f]{4})` \|$", sec, re.M):
        name, n, h0, h1 = m.group(1), int(m.group(2).replace(",", "")), m.group(3), m.group(4)
        path = f"scenes/{name}.scene.json" if name in ("H1", "A1", "B1") else f"layouts/{name}.layout.json"
        b = rd(path)
        h = hashlib.sha256(b).hexdigest()
        ok = len(b) == n and h.startswith(h0) and h.endswith(h1)
        bad += not ok
        print(f"{'OK  ' if ok else 'DIFF'} 17.3 {name}: printed {n} {h0}...{h1}, generated {len(b)} {h}")
    print("all printed values reproduced" if not bad else f"{bad} difference(s)")
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
