#!/usr/bin/env python3
"""Generator of fixtures/oracles-igdm (V1b, design 39 rev 2, section 11.3). Deterministic.

python tools/make_oracles.py        rewrites inputs/, calls/, expected/, EXPECT.tsv (needs ext/86c463f/ and core/CORE.tsv)

Every expected byte of groups S, A, C, V and every B-step error comes from igdmlib (this author's model of the design).
Group H and M verdicts come from Ext's reference at the pin (OD-9) via extref; the generator also runs igdmlib on every H row
and records any disagreement in reports/H-DISAGREE.tsv (there must be none except the rows the design pins itself).
"""
from __future__ import annotations

import json
import os
import shutil
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import igdmlib as L  # noqa: E402
import runner  # noqa: E402
import extref as X  # noqa: E402
import ison_parser  # noqa: E402

ROOT = runner.ROOT
EXT = "ext/86c463f/vectors"
IGDC = f"{EXT}/igdc1"
IGAR = f"{EXT}/igar1"
T2B = f"{IGDC}/targets/2b0bd5b0e74e8e92.ison"
TA4 = f"{IGDC}/targets/a4f312b4a1433485.ison"
TCE = f"{IGDC}/targets/ce14adf732145aab.ison"
T4D = f"{IGDC}/targets/4d7c3927c9bdabb9.ison"
FULL = f"{IGDC}/hints/ok--node-hints-full-row.igdc.ison"
ACCEPT = f"{IGAR}/policies/accept.policy.ison"
RCPT = f"{IGAR}/receipts/ok--with-igdc.igar.ison"
ADM = {"receipt": RCPT, "binding": f"{IGAR}/inputs/ok--with-igdc.igx.ison", "payload": f"{IGAR}/inputs/ok--with-igdc.igdm.ison"}

ROWS: list[dict] = []
APPENDED = [False]          # rows added after the 9a5a5bc corpus are written after every earlier row
DISAGREE: list[str] = []


def w(rel: str, data: bytes):
    p = os.path.join(ROOT, rel)
    os.makedirs(os.path.dirname(p), exist_ok=True)
    with open(p, "wb") as f:
        f.write(data)
    return rel


def wtext(rel, text: str):
    return w(rel, text.encode("utf-8", "surrogatepass"))


def jdump(o) -> bytes:
    return (json.dumps(o, sort_keys=True, ensure_ascii=False, indent=1) + "\n").encode("utf-8")


def add(rid, group, call, expected=None, claim_field=False, note="", source="model"):
    """Records a row. expected: an outcome dict; default = this author's model. source: model | ext | design."""
    w(f"calls/{rid}.json", jdump(call))
    mine = runner.evaluate(call)
    exp = expected if expected is not None else mine
    files = []
    for suf, data in sorted(exp["files"].items()):
        ext = {"scene": "scene.json", "record": "record.json", "receipt": "receipt.json", "core": "core.json",
               "model": "model.json", "value": "value.json", "label": "label.txt"}[suf]
        files.append(w(f"expected/{rid}.{ext}", data))
    if expected is not None:
        key = lambda o: (o["status"], o["code"], o["step"], o["reason"])
        if key(mine) != key(expected) or (claim_field and mine["field"] != expected["field"]) or mine["files"] != expected["files"]:
            DISAGREE.append(f"{rid}\tmodel={key(mine)}:{mine['field']}\texpected={key(expected)}:{expected['field']}\t{note}")
    ROWS.append({"id": rid, "group": group, "op": call["op"], "call": f"calls/{rid}.json", "status": exp["status"],
                 "code": exp["code"], "step": exp["step"], "reason": exp["reason"], "field": exp["field"],
                 "field_claimed": "yes" if claim_field else "no", "expected": ",".join(files) or None, "source": source, "note": note,
                 "appended": APPENDED[0]})


def ext_outcome(v):
    if v[0] == "ok":
        return runner.outcome("ok")
    if v[0] == "reject":
        return runner.outcome("reject", v[1], v[2], None, v[3])
    return runner.outcome("crash", v[1])


# ------------------------------------------------------------------------------------------------ document helpers
def blocks_of(text):
    return L.parse(text)


def blk(blocks, kind, name):
    return next(b for b in blocks if b.kind == kind and b.name == name)


def emit(blocks):
    return L.emit(blocks)


def base_igdc():
    return rd_text(FULL)


def rd_text(rel):
    return runner.rd(rel).decode("utf-8")


def author_igdc(base_rel, edit):
    """S inputs: written with ison-py's canonical writer (design 11.3) and required to pass Ext C0-C3."""
    doc = ison_parser.loads(rd_text(base_rel))
    by = {(b.kind, b.name): b for b in doc.blocks}
    edit(by)
    return ison_parser.dumps_canonical(doc)


def row_of(by, key, **match):
    return next(r for r in by[key].rows if all(r.get(k) == v for k, v in match.items()))


# ------------------------------------------------------------------------------------------------ group M
def group_m():
    man = ison_parser.loads(rd_text(f"{IGDC}/manifest.ison"))
    rows = [dict(r) for b in man.blocks if b.name == "vectors" for r in b.rows]
    ok = sorted([r for r in rows if r["op"] == "consume" and r["expect"] == "ok"], key=lambda r: r["id"])
    n = 0
    for r in ok:
        n += 1
        hp = f"{IGDC}/{r['hints']}"
        doc = X.model(runner.rd(hp))
        by = {(b.kind, b.name): [dict(x) for x in b.rows] for b in doc.blocks}

        def cell(v):
            if v is None:
                return {"t": "null"}
            if isinstance(v, bool):
                return {"t": "bool", "v": v}
            if isinstance(v, int):
                return {"t": "int", "v": str(v)}
            if isinstance(v, float):
                return {"t": "float", "text": repr(v), "v": repr(v)}
            if isinstance(v, str):
                return {"t": "str", "v": v}
            raise TypeError(v)
        rowj = lambda x: {k: cell(v) for k, v in x.items()}
        m = {"meta": rowj(by[("meta", "igdc")][0]), "layout": rowj(by[("meta", "layout")][0]),
             "nodes": [rowj(x) for x in by[("table", "nodes")]], "edges": [rowj(x) for x in by[("table", "edges")]],
             "groups": [rowj(x) for x in by[("table", "groups")]], "members": [rowj(x) for x in by[("table", "members")]]}
        exp = runner.outcome("ok", files={"model": L.canon_bytes(m)})
        add(f"M{n:02d}", "M", {"op": "model", "hints": hp}, expected=exp, source="ison-py", note=r["id"])


# ------------------------------------------------------------------------------------------------ group H
HN = [0]


def h(group_tag, op, data, *, call_extra=None, ext=None, note="", claim_field=False, suffix="igdc.ison", design=None):
    HN[0] += 1
    rid = f"H{HN[0]:03d}"
    key = {"read-hints": "hints", "read-receipt": "receipt", "read-policy": "policy", "read-pins": "pins", "build-pins": "pins"}[op]
    path = w(f"inputs/h/{rid}.{suffix}", data if isinstance(data, bytes) else data.encode("utf-8", "surrogatepass"))
    call = {"op": op, key: path}
    call.update(call_extra or {})
    lim = call.get("limits")
    raw = runner.rd(path)
    if ext is None:
        if op == "read-hints":
            ext = X.hints(raw, lim)
        elif op == "read-receipt":
            ext = X.receipt(raw, lim)
        elif op == "read-policy":
            ext = X.policy(raw, lim)
        elif op == "read-pins":
            ext = X.pins(raw, call["names"], lim)
        elif op == "build-pins":
            ext = X.pins(raw, call["shipped"], lim)
    exp = ext_outcome(ext)
    src = "ext"
    if design is not None:                       # rows whose verdict the design pins itself (5.6 long i: ids)
        note = (note + "; " if note else "") + f"Ext gives {ext}; design 5.6 pins this verdict"
        exp, src = design, "design"
    add(rid, "H", call, expected=exp, claim_field=claim_field, note=f"[{group_tag}] {note}", source=src)
    return rid


def construct_rows(schema, base_text, op, suffix, shapes):
    """Each C0/C1/R0/R1 reject construct placed in every block of the schema (Appendix C)."""
    for k, n, cols, single in shapes:
        where = f"{k}.{n}"
        for cons in ("repeated-column", "summary-row", "typed-column", "computed-column", "reference-cell", "missing-column",
                     "extra-column", "missing-block", "duplicate-block") + (("meta-extra-row",) if single else ()):
            bl = blocks_of(base_text)
            b = blk(bl, k, n)
            if cons == "repeated-column":
                b.fields.insert(1, (b.fields[0][0], None))
            elif cons == "summary-row":
                b.summary = "x"
            elif cons == "typed-column":
                b.fields[0] = (b.fields[0][0], "string")
            elif cons == "computed-column":
                b.fields[0] = (b.fields[0][0], "computed")
            elif cons == "reference-cell":
                if not b.rows:
                    b.rows.append({fn: None for fn, _ in b.fields})
                b.rows[0][b.fields[0][0]] = L.Ref("x", "1")
            elif cons == "missing-column":
                fn = b.fields.pop(0)[0]
                for r in b.rows:
                    r.pop(fn)
            elif cons == "extra-column":
                b.fields.append(("zz_extra", None))
                for r in b.rows:
                    r["zz_extra"] = None
            elif cons == "missing-block":
                bl.remove(b)
            elif cons == "duplicate-block":
                b2 = L.Block(k, n)
                b2.fields, b2.rows = list(b.fields), [dict(r) for r in b.rows]
                bl.append(b2)
            elif cons == "meta-extra-row":
                b.rows.append(dict(b.rows[0]))
            try:
                text = emit(bl)
            except L.SyntaxErr:
                continue
            h("C0C1R0R1-constructs", op, text, note=f"{schema} {cons} in {where}", suffix=suffix)


def group_h():
    base = base_igdc()
    rcpt = rd_text(RCPT)
    pol = rd_text(ACCEPT)
    construct_rows("igdc", base, "read-hints", "igdc.ison", L.IGDC_SHAPES)
    construct_rows("receipt", rcpt, "read-receipt", "igar.ison", L.RECEIPT_SHAPES)
    construct_rows("policy", pol, "read-policy", "policy.ison", L.POLICY_SHAPES)
    bl = blocks_of(base)
    bl.append(L.Block("table", "zz"))
    bl[-1].fields = [("x", None)]
    h("constructs", "read-hints", emit(bl), note="igdc unexpected block")

    def nodes_edit(fn, note, tag="hazard", **kw):
        bl = blocks_of(base)
        fn(bl)
        try:
            text = emit(bl)
        except L.SyntaxErr:
            return None
        return h(tag, "read-hints", text, note=note, **kw)

    def node1(bl):
        return next(r for r in blk(bl, "table", "nodes").rows if r["node_id"] == "i:1")

    def node2(bl):
        return next(r for r in blk(bl, "table", "nodes").rows if r["node_id"] == "s:s1")

    # booleans: tokens versus bare booleans in every boolean column
    for col in ("selectable", "focusable", "expandable", "drilldown", "layout_anchor"):
        for bare in (True, False):
            nodes_edit(lambda bl, c=col, v=bare: node1(bl).__setitem__(c, v), f"nodes.{col} bare {str(bare).lower()}", "booleans")
    for col in ("selectable", "focusable"):
        nodes_edit(lambda bl, c=col: blk(bl, "table", "edges").rows[0].__setitem__(c, True), f"edges.{col} bare true", "booleans")
    nodes_edit(lambda bl: blk(bl, "table", "groups").rows[0].__setitem__("collapsed", False), "groups.collapsed bare false", "booleans")
    for col in ("target_directed", "target_multigraph"):
        nodes_edit(lambda bl, c=col: blk(bl, "meta", "igdc").rows[0].__setitem__(c, c == "target_directed"), f"meta.igdc.{col} bare", "booleans")
    for col in ("require_admission", "require_full_resolution"):
        b = blocks_of(pol)
        blk(b, "meta", "policy").rows[0][col] = True
        h("booleans", "read-policy", emit(b), note=f"policy {col} bare true", suffix="policy.ison")
    nodes_edit(lambda bl: node1(bl).__setitem__("selectable", "TRUE"), "nodes.selectable token TRUE", "booleans")

    # quoted versus bare spellings of the quoting list and post-15.0 digits, in free-text columns
    vals = ["1e3", "+5", "inf", "nan", "Infinity", ".5", "5.", "1_0", "1E5", "\u0661", "\uff11", "\U00010d40", "\U0001ccf0",
            "\U0001e5f1", "1\U00010d40", "1_000", "-0", "007", "0x10", "Reference(u:7)",
            "9\x1c", "9\x1f", "\x1c9", "9\x85", "9\xa0", "9\u2028", "\u30009", "9\x0b"]

    def spelled(setter, v, note, cols=("label",)):
        bl = blocks_of(base)
        setter(bl, v)
        canonical = emit(bl)
        h("quoting", "read-hints", canonical, note=f"{note} {v!a} canonical spelling")
        q = L.emit_value(v)
        alt = canonical.replace(q, v[1:-1] if False else (v if q.startswith('"') else '"' + v + '"'), 1)
        if alt != canonical:
            h("quoting", "read-hints", alt, note=f"{note} {v!a} other spelling ({'bare' if q.startswith(chr(34)) else 'quoted'})")
    for v in vals:
        spelled(lambda bl, x: node1(bl).__setitem__("label", x), v, "nodes.label")
    for v in ("+5", "\u0661", "\U00010d40", "1_0"):
        spelled(lambda bl, x: node2(bl).__setitem__("badge", x), v, "nodes.badge")
        spelled(lambda bl, x: node1(bl).__setitem__("a11y_text", x), v, "nodes.a11y_text")
        spelled(lambda bl, x: blk(bl, "table", "groups").rows[0].__setitem__("label", x), v, "groups.label")

    # magnitude, lod_min, INT64 columns: raw tokens substituted into the canonical text
    def raw(old, new, note, tag="numbers", **kw):
        assert old in base
        return h(tag, "read-hints", base.replace(old, new, 1), note=note, **kw)
    mag_line = 'null null "Order 1 (active)" null null high "true" null "Order #1" "true" 0 0 0.8 i:1'
    for tok in ("0", "1", "1.0", "0.0", "0.5", "0.0001", "0.00001", "0.10", "1.5", "-0.0", "-0", "1e-05", "9.999999999999999e-05",
                "0.00009999999999999999", "1000000000000000.0", "10000000000000000.0", '"0.8"', "true"):
        raw(mag_line, mag_line.replace(" 0.8 ", f" {tok} "), f"nodes.magnitude token {tok}")
    lod_line = '"Order #1" "true" 0 0 0.8 i:1'
    for tok in ("1024", "1025", "-0", "-1", '"5"', "1" + "0" * 4299, "1" + "0" * 4300, "1.0"):
        raw(lod_line, lod_line.replace('"true" 0 0 0.8', f'"true" 0 {tok} 0.8'), f"nodes.lod_min token {tok[:12]}{'...' if len(tok) > 12 else ''} ({len(tok)} chars)")
    rank_line = '"Order #1" "true" 0 0 0.8 i:1 order null null active null "true" document null 3 changed'
    for v in (2 ** 53 - 1, 2 ** 53, 2 ** 53 + 1, 2 ** 63 - 1, 2 ** 63, -1):
        raw(rank_line, rank_line.replace('"true" 0 0 0.8', f'"true" {v} 0 0.8'), f"nodes.layout_rank {v}")
        raw(rank_line, rank_line.replace("document null 3 changed", f"document null {v} changed"), f"nodes.temporal_order {v}")

    # tagged ids (C2) and address columns that are not strings (C1)
    for tid in ("i:\u0663", "i:\uff11", "i:+5", "i:-0", "s:", "I:1", "s1", "x:1", "i:9223372036854775807", "i:-9223372036854775808",
                "i:9223372036854775808", "i:" + "1" * 25, "i:" + "1" * 4300, "s:\u00e9", "s:e\u0301", "i:1 ", "i:1.0"):
        nodes_edit(lambda bl, t=tid: node2(bl).__setitem__("node_id", t), f"nodes.node_id {tid[:28]!a} ({len(tid)} chars)", "ids")
    nodes_edit(lambda bl: node2(bl).__setitem__("node_id", "i:" + "1" * 4301), "nodes.node_id i: + 4301 digits", "ids",
               design=runner.outcome("reject", "INVALID_ADDRESS", "C2", None, "table.nodes.order:i:" + "1" * 4301 + ".node_id"))
    nodes_edit(lambda bl: node2(bl).__setitem__("node_id", 7), "nodes.node_id bare integer 7", "ids")
    nodes_edit(lambda bl: blk(bl, "table", "edges").rows[0].__setitem__("ordinal", 0), "edges.ordinal bare integer 0", "ids")
    nodes_edit(lambda bl: (node1(bl).__setitem__("node_id", "s:\u00e9"), node2(bl).__setitem__("node_id", "s:e\u0301")),
               "NFC and NFD ids are two nodes", "ids")

    # identifiers: Python isspace versus JavaScript \s (Q4, M10)
    for ch in ("\x1c", "\x1d", "\x1e", "\x1f", "\x85", "\ufeff", "\xa0", "\u2028", "\u3000", "|", ":"):
        nodes_edit(lambda bl, c=ch: node2(bl).__setitem__("node_type", f"or{c}der"), f"nodes.node_type with U+{ord(ch):04X}", "identifiers")
        nodes_edit(lambda bl, c=ch: blk(bl, "table", "edges").rows[0].__setitem__("relation", f"kn{c}ows"), f"edges.relation with U+{ord(ch):04X}", "identifiers")

    # badge length and Cc
    for v, note in (("\U0001F600" * 16, "16 astral scalars"), ("\U0001F600" * 17, "17 astral scalars"), ("a" * 16, "16 ASCII"),
                    ("a" * 17, "17 ASCII"), ("a\x85b", "U+0085"), ("a\x7fb", "U+007F"), ("a\x9fb", "U+009F"), ("a\xa0b", "U+00A0"), ("", "empty")):
        nodes_edit(lambda bl, x=v: node2(bl).__setitem__("badge", x), f"nodes.badge {note}", "badge")

    # undirected semantic-order traps (M11, M13)
    for s_, t_, note in (("s:\uff5e", "s:\U0001F600", "s:U+FF5E before s:U+1F600 (UTF-8)"), ("s:\U0001F600", "s:\uff5e", "s:U+1F600 before s:U+FF5E"),
                         ("i:2", "i:10", "i:2 before i:10"), ("i:10", "i:2", "i:10 before i:2"), ("i:-1", "i:0", "i:-1 before i:0"),
                         ("i:1", "i:1", "self-loop"), ("s:1", "i:2", "string before int")):
        def ed(bl, a=s_, b=t_):
            blk(bl, "meta", "igdc").rows[0]["target_directed"] = "false"
            e = blk(bl, "table", "edges").rows[0]
            e["source_id"], e["target_id"] = a, b
        nodes_edit(ed, f"undirected edge {note}", "order")

    # A.5 / A.6 hazards
    raws = [('"Order #1"', "~", "label ~ (null)"), ('"Order #1"', '"a\\qb"', "unknown escape"), ('"Order #1"', '"x.y"', "quoted header look-alike"),
            ('"Order #1"', "x.y", "bare header look-alike token"), ('"Order #1"', '""', "empty label"), ('"Order #1"', "Order\u2028x", "U+2028 inside a token"),
            ('"Order #1"', "\"Order #1\" #c", "inline comment"), ('"Order #1"', "x#c", "# inside a token"), ('"Order #1"', ":u:7", "reference cell"),
            ('"Order #1"', "::x", "reference with empty type"), ('"Order #1"', ":x:", "reference with empty id"), ('"Order #1"', ":", "lone colon"),
            ('"Order #1"', "TRUE", "TRUE"), ('"Order #1"', "x\\y", "bare backslash"), ('"Order #1"', '"ab\\', "backslash at end of line"),
            ('"Order #1"', '"ab', "unterminated quote"), ('"Order #1"', '"x"y', "quoted then text")]
    for old, new, note in raws:
        raw(old, new, note, "hazard")
    nl = base.index("table.nodes")
    last_line_end = len(base)
    hz = [("trailing newline", base + "\n"), ("two trailing newlines", base + "\n\n"), ("CRLF", base.replace("\n", "\r\n")),
          ("CR at end", base + "\r"), ("BOM", "\ufeff" + base), ("tab delimiter", base[:nl] + base[nl:].replace(" null ", "\tnull ", 1)),
          ("trailing space on a row", base + " "), ("trailing NBSP", base + "\xa0"), ("trailing U+001F", base + "\x1f"),
          ("trailing U+0085", base + "\x85"), ("trailing U+FEFF", base + "\ufeff"), ("leading U+001C on a row", base.replace("\nwarning null", "\n\x1cwarning null", 1)),
          ("comment line between rows", base.replace("\nwarning null", "\n# c\nwarning null", 1)),
          ("blank line between rows", base.replace("collapsed\nnull null", "collapsed\n\nnull null", 1)),
          ("comment line between blocks", base.replace("\n\nmeta.layout", "\n\n# c\nmeta.layout", 1)),
          ("extra blank line between blocks", base.replace("\n\nmeta.layout", "\n\n\nmeta.layout", 1)),
          ("quoted field name", base.replace("\ndirection family family_x stability", '\n"direction" family family_x stability', 1)),
          ("field a:INT", base.replace("family_x stability", "family_x stability:INT", 1)),
          ("field a:int", base.replace("family_x stability", "family_x stability:int", 1)),
          ("field a:", base.replace("family_x stability", "family_x stability:", 1)),
          ("field a:\u03a3", base.replace("family_x stability", "family_x stability:\u03a3", 1)),
          ("field a:\u0130", base.replace("family_x stability", "family_x stability:\u0130", 1)),
          ("field line a b #c", base.replace("family_x stability\nLR layered null stable", "family_x stability #c\nLR layered null stable", 1)),
          ("dotted field name", base.replace("family_x stability\nLR", "family_x stability.x\nLR", 1)),
          ("---x summary start", base.replace("\nregion s:s1 order", "\nregion s:s1 order\n---x\nsum", 1)),
          ("rows after a summary", base.replace("cluster i:1 order\n", "cluster i:1 order\n---\nsum\n", 1)),
          ("CR inside a summary line (re-emission alone would pass it)", base.replace("\nregion s:s1 order", "\nregion s:s1 order\n---\ns\rm", 1)),
          ("CR inside a field name", base.replace("family_x stability", "family_x stab\rility", 1)),
          ("trailing NBSP on a field line", base.replace("family_x stability\n", "family_x stability\xa0\n", 1)),
          ("trailing U+001F on a field line", base.replace("family_x stability\n", "family_x stability\x1f\n", 1)),
          ("leading U+001C on a field line", base.replace("\ndirection family", "\n\x1cdirection family", 1)),
          ("leading spaces on a field line", base.replace("\ndirection family", "\n  direction family", 1)),
          ("invalid UTF-8", None), ("unsorted blocks", None), ("unsorted rows", None), ("unsorted fields", base.replace("direction family family_x", "family direction family_x", 1))]
    for note, text in hz:
        if note == "invalid UTF-8":
            h("hazard", "read-hints", base.encode("utf-8").replace(b"Cluster", b"Clu\xffster"), note=note)
            continue
        if note == "unsorted blocks":
            parts = base.split("\n\n")
            parts[0], parts[1] = parts[1], parts[0]
            text = "\n\n".join(parts)
        if note == "unsorted rows":
            parts = base.split("\n")
            i = parts.index(next(p for p in parts if p.startswith("cluster i:1")))
            parts[i], parts[i + 1] = parts[i + 1], parts[i]
            text = "\n".join(parts)
        h("hazard", "read-hints", text, note=note)

    # row-order hazards built from the model, then the opposite order by hand
    def two_rows(setter, note):
        bl = blocks_of(base)
        nodes = blk(bl, "table", "nodes")
        r1 = {k: None for k in nodes.rows[0]}
        r1.update(node_type="order")
        r2 = dict(r1)
        setter(r1, r2)
        nodes.rows = [r1, r2]
        blk(bl, "table", "groups").rows = []
        blk(bl, "table", "members").rows = []
        canonical = emit(bl)
        h("row-order", "read-hints", canonical, note=f"{note}: canonical order")
        lines = canonical.split("\n")
        i = lines.index(next(ln for ln in lines if ln.startswith("a11y_role ")))
        lines[i + 1], lines[i + 2] = lines[i + 2], lines[i + 1]
        h("row-order", "read-hints", "\n".join(lines), note=f"{note}: other order")
    two_rows(lambda a, b: (a.update(label="\uff5e", node_id="i:1"), b.update(label="\U0001F600", node_id="i:2")), "labels U+FF5E / U+1F600 (UTF-8 vs UTF-16)")
    two_rows(lambda a, b: (a.update(lod_min=10, node_id="i:1"), b.update(lod_min=9, node_id="i:2")), "lod_min 10 / 9 (text order)")
    two_rows(lambda a, b: (a.update(magnitude=L.FloatCell(1.0, "1.0"), node_id="i:1"), b.update(magnitude=1, node_id="i:2")),
             "magnitude 1.0 / 1 tie (float row-sort key)")
    two_rows(lambda a, b: (a.update(label=L.Ref("u", "7"), node_id="i:1"), b.update(label="Q", node_id="i:2")), "reference cell keyed by repr")
    two_rows(lambda a, b: (a.update(label=None, node_id="i:1"), b.update(label="z", node_id="i:2")), "null sorts last")

    # multi-fault rows: section 5.5 per-block order
    def mf(edit, note, lim=None, claim=True):
        bl = blocks_of(base)
        edit(bl)
        h("multi-fault", "read-hints", emit(bl), note=note, call_extra={"limits": lim} if lim else None, claim_field=claim)
    mf(lambda bl: bl.remove(blk(bl, "table", "members")), "table.members missing and table.nodes over row budget 1", {"maxRowsPerTable": 1})
    mf(lambda bl: setattr(blk(bl, "table", "edges"), "summary", "x"), "summary in table.edges and table.nodes over row budget 1", {"maxRowsPerTable": 1})
    mf(lambda bl: setattr(blk(bl, "table", "edges"), "summary", "x"), "summary in table.edges, default budget")
    mf(lambda bl: (bl.remove(blk(bl, "table", "members")), setattr(blk(bl, "table", "nodes"), "summary", "x")), "table.members missing and summary in table.nodes")

    def unexpected_and_missing(bl):
        bl.remove(blk(bl, "meta", "igdc"))
        z = L.Block("table", "zz")
        z.fields = [("x", None)]
        bl.append(z)
    mf(unexpected_and_missing, "unexpected block and missing block")
    mf(lambda bl: (blk(bl, "meta", "igdc").rows[0].__setitem__("address_scheme", "x"), node1(bl).__setitem__("emphasis", "loud")),
       "C1 field rules: meta before rows")
    mf(lambda bl: (node1(bl).__setitem__("emphasis", "loud"), blk(bl, "table", "edges").rows[0].__setitem__("emphasis", "loud")),
       "C1 field rules: nodes before edges")
    mf(lambda bl: (node1(bl).__setitem__("lod_min", 2000), blk(bl, "table", "edges").rows[0].__setitem__("lod_min", 2000), blk(bl, "table", "nodes").rows.__setitem__(0, blk(bl, "table", "nodes").rows[0])),
       "C1: row-key check of a later row versus cell of an earlier row", claim=False)

    def twin_then_edge(bl):
        n = blk(bl, "table", "nodes")
        n.rows[1]["node_id"] = "i:7"
        n.rows[0]["node_id"] = "s:7"
        blk(bl, "table", "edges").rows[0]["source_id"] = "i:007"
    mf(twin_then_edge, "C2 interleave: node twin before a later edge INVALID_ADDRESS")

    def twin_member(bl):
        n = blk(bl, "table", "nodes")
        n.rows[1]["node_id"] = "i:7"
        blk(bl, "table", "members").rows.append({"group_id": "region", "node_id": "s:7", "node_type": "order"})
    mf(twin_member, "C2 twin across a node row (i:7) and a membership (s:7)")

    def twin_edge(bl):
        blk(bl, "table", "edges").rows[0]["target_id"] = "s:1"
    mf(twin_edge, "C2 twin within one edge row (i:1 -> s:1)")
    mf(lambda bl: (blk(bl, "table", "edges").rows[0].__setitem__("source_id", "i:007"), blk(bl, "table", "members").rows[0].__setitem__("node_id", "i:007")),
       "C2: edges before members")

    def c3_order(bl):
        g = blk(bl, "table", "groups")
        g.rows = [dict(g.rows[0], group_id="b", parent_group_id="nope1", a11y_text="A"),
                  dict(g.rows[0], group_id="a", parent_group_id="nope2", a11y_text="B")]
        blk(bl, "table", "members").rows = [dict(blk(bl, "table", "members").rows[0], group_id="a")]
    mf(c3_order, "C3: file order b, a, both with unknown parents -> reported at a (UTF-8 group order)")

    def c3_cycle(bl):
        g = blk(bl, "table", "groups")
        g.rows = [dict(g.rows[0], group_id="z", parent_group_id="m", a11y_text="A"), dict(g.rows[0], group_id="m", parent_group_id="z", a11y_text="B"),
                  dict(g.rows[0], group_id="a", parent_group_id="z", a11y_text="C")]
        blk(bl, "table", "members").rows = [dict(blk(bl, "table", "members").rows[0], group_id="a")]
    mf(c3_cycle, "C3: cycle m<->z reached from a, reported at the smallest id of the cycle")

    def c3_member_then_cycle(bl):
        g = blk(bl, "table", "groups")
        g.rows = [dict(g.rows[0], group_id="m", parent_group_id="z", a11y_text="A"), dict(g.rows[0], group_id="z", parent_group_id="m", a11y_text="B")]
        blk(bl, "table", "members").rows = [dict(blk(bl, "table", "members").rows[0], group_id="q")]
    mf(c3_member_then_cycle, "C3: unknown member group reported before a cycle")
    mf(lambda bl: None, "C3 depth: chain depth 1 at max_group_depth 0", {"maxGroupDepth": 0})
    mf(lambda bl: None, "C3 depth: chain depth 1 at max_group_depth 1", {"maxGroupDepth": 1})

    # receipt R1 order across the nine blocks
    def rmf(edit, note, lim=None):
        bl = blocks_of(rcpt)
        edit(bl)
        h("multi-fault", "read-receipt", emit(bl), note=note, call_extra={"limits": lim} if lim else None, claim_field=True, suffix="igar.ison")
    two_reasons = lambda bl: setattr(blk(bl, "table", "reasons"), "rows", [{"reason": "a"}, {"reason": "b"}])
    rmf(lambda bl: (two_reasons(bl), setattr(blk(bl, "table", "unrecognized"), "summary", "x")), "table.reasons over budget 1, summary in table.unrecognized", {"maxRowsPerTable": 1})
    rmf(lambda bl: (two_reasons(bl), setattr(blk(bl, "meta", "admission"), "summary", "x")), "table.reasons over budget 1, summary in meta.admission", {"maxRowsPerTable": 1})
    rmf(lambda bl: (setattr(blk(bl, "meta", "admission"), "summary", "x"), setattr(blk(bl, "meta", "subject"), "summary", "x")), "summaries in meta.admission and meta.subject")
    rmf(lambda bl: (setattr(blk(bl, "meta", "consumption"), "summary", "x"), setattr(blk(bl, "meta", "failure"), "summary", "x")), "summaries in meta.consumption and meta.failure")
    rmf(lambda bl: (blk(bl, "meta", "verifier").rows[0].__setitem__("verifier", "other"), blk(bl, "meta", "igar").rows[0].__setitem__("receipt_spec", "IGAR/2")), "R1 field order: receipt_spec before verifier")
    rmf(lambda bl: (blk(bl, "meta", "verifier").rows[0].__setitem__("core_commit", "x"), blk(bl, "meta", "subject").rows[0].__setitem__("binding_sha256", "x")), "R1 field order: subject before verifier")
    rmf(lambda bl: blk(bl, "meta", "result").rows[0].__setitem__("verification", "rejected"), "R2: status table")
    rmf(lambda bl: blk(bl, "meta", "subject").rows[0].__setitem__("igdc_sha256", None), "R2: consumption derived without igdc digest")
    # policy file order
    pmf = lambda edit, note: (lambda bl: (edit(bl), h("multi-fault", "read-policy", emit(bl), note=note, claim_field=True, suffix="policy.ison")))(blocks_of(pol))
    pmf(lambda bl: (blk(bl, "table", "core_commits").rows.append({"core_commit": "X"}), blk(bl, "table", "profiles").rows.append({"profile_sha256": ""})),
        "policy: core_commits checked before profiles")
    pmf(lambda bl: (blk(bl, "table", "core_commits").rows.append({"core_commit": "abc"}), blk(bl, "table", "profiles").rows.append({"profile_sha256": ""})),
        "policy: non-empty strings of profiles before 40-hex commits")
    pmf(lambda bl: (blk(bl, "table", "verifiers").rows.append({"verifier": "", "verifier_version": "v"}), blk(bl, "table", "core_commits").rows.append({"core_commit": "abc"})),
        "policy: commit hex before verifiers")
    pmf(lambda bl: blk(bl, "table", "verifiers").rows.append(dict(blk(bl, "table", "verifiers").rows[0])), "policy: duplicate verifier row")
    pmf(lambda bl: blk(bl, "table", "runtime").rows.extend([{"runtime_ison_graph": "1.4.1", "runtime_ison_py": "1.2.0"}] * 2), "policy: duplicate runtime row")

    # pin files (R5) and build-time pins (11.1, N-04)
    A, B = "a" * 64, "b" * 64
    good = f"{A}  receipts/a.igar.ison\n{B}  receipts/b.igar.ison\n"
    nm = ["receipts/a.igar.ison"]
    pin_cases = [("base", good, nm), ("requested name missing", good, ["receipts/c.igar.ison"]),
                 ("name starts with U+001F", f"{A}  \x1fa\n", ["\x1fa"]), ("name starts with U+FEFF", f"{A}  \ufeffa\n", ["\ufeffa"]),
                 ("name starts with U+00A0", f"{A}  \xa0a\n", ["\xa0a"]), ("name starts with U+0085", f"{A}  \x85a\n", ["\x85a"]),
                 ("U+001F inside a name", f"{A}  a\x1fb\n", ["a\x1fb"]), ("U+2028 inside a name", f"{A}  a\u2028b\n", ["a\u2028b"]),
                 ("U+000B inside a name", f"{A}  a\x0bb\n", ["a\x0bb"]), ("U+001C inside a name", f"{A}  a\x1cb\n", ["a\x1cb"]),
                 ("duplicated unrequested name", good + f"{A}  receipts/b.igar.ison\n", nm), ("two final newlines", good + "\n", nm),
                 ("binary marker *", f"{A} *receipts/a.igar.ison\n", nm), ("CRLF lines", good.replace("\n", "\r\n"), nm),
                 ("uppercase hex", good.replace(A, A.upper()), nm), ("one space", good.replace("  receipts/a", " receipts/a"), nm),
                 ("tab separator", good.replace("  receipts/a", "\treceipts/a"), nm), ("no final newline", good[:-1], nm),
                 ("empty file, nothing requested", "", []), ("empty file, one requested", "", nm), ("BOM", "\ufeff" + good, nm),
                 ("space inside a name", f"{A}  a b\n", ["a b"]), ("trailing space in name", f"{A}  a \n", ["a "])]
    for note, text, names in pin_cases:
        h("pins", "read-pins", text, call_extra={"names": names}, note=note, suffix="sha256")
    h("pins", "read-pins", good.encode("utf-8") + b"\xff", call_extra={"names": nm}, note="invalid UTF-8", suffix="sha256")
    h("pins", "read-pins", good, call_extra={"names": nm, "limits": {"maxPayloadBytes": 64}}, note="over the byte budget", suffix="sha256")
    for note, shipped in (("shipped receipts all pinned", ["receipts/a.igar.ison"]), ("a shipped receipt has no pin", ["receipts/a.igar.ison", "receipts/c.igar.ison"]),
                          ("pins for unshipped receipts ignored", [])):
        h("build-pins", "build-pins", good, call_extra={"shipped": shipped}, note=note, suffix="sha256")

    group_h_rev4(base, rcpt, pol)


def group_h_rev4(base, rcpt, pol):
    """Appended after the 9a5a5bc corpus (design rev 4, implementation audit F-02, F-03). New ids only."""
    APPENDED[0] = True
    # F-02 / W3: repeated column declarations with different types, and the same-typed control
    variants = [("a a:T", lambda c: f"{c} {c}:int"), ("a:T a", lambda c: f"{c}:int {c}"), ("a:T a:U", lambda c: f"{c}:int {c}:string"),
                ("a:T a:T (control)", lambda c: f"{c}:int {c}:int")]
    docs = [("igdc", "read-hints", "igdc.ison", base, "direction family family_x stability\nLR layered null stable", "stability", "stable"),
            ("receipt", "read-receipt", "igar.ison", rcpt, "receipt_spec\nIGAR/1", "receipt_spec", "IGAR/1"),
            ("policy", "read-policy", "policy.ison", pol, "policy_spec require_admission require_full_resolution\nIGAR-POLICY/1 \"true\" \"true\"",
             "require_full_resolution", '"true"')]
    for schema, op, suf, text, old, col, cell in docs:
        assert old in text, schema
        head, row = old.split("\n")
        for vname, fn in variants:
            new = head[: len(head) - len(col)] + fn(col) + "\n" + row + " " + cell
            h("W3-repeated-typed", op, text.replace(old, new, 1), note=f"{schema}: repeated column {vname} on {col}", suffix=suf, claim_field=True)
    # F-03: Object.prototype names as values of every vocabulary column
    names = ["constructor", "toString", "__proto__", "hasOwnProperty", "valueOf"]
    for i, nm in enumerate(names):
        bl = blocks_of(rcpt)
        blk(bl, "meta", "admission").rows[0]["code"] = nm
        h("prototype-names", "read-receipt", emit(bl), note=f"receipt meta.admission.code {nm}", suffix="igar.ison", claim_field=True)
    rvocab = [("meta", "admission", "step"), ("meta", "admission", "receipt_posture"), ("meta", "verifier", "semantic_verification"),
              ("meta", "verifier", "object_resolution"), ("meta", "result", "binding_schema"), ("meta", "result", "payload_schema"),
              ("meta", "result", "verification"), ("meta", "result", "admission"), ("meta", "result", "consumption"), ("meta", "failure", "check")]
    for i, (k, n, c) in enumerate(rvocab):
        nm = names[i % len(names)]
        bl = blocks_of(rcpt)
        blk(bl, k, n).rows[0][c] = nm
        h("prototype-names", "read-receipt", emit(bl), note=f"receipt {k}.{n}.{c} {nm}", suffix="igar.ison", claim_field=True)
    for i, c in enumerate(("require_admission", "require_full_resolution")):
        bl = blocks_of(pol)
        blk(bl, "meta", "policy").rows[0][c] = names[i]
        h("prototype-names", "read-policy", emit(bl), note=f"policy meta.policy.{c} {names[i]}", suffix="policy.ison", claim_field=True)
    hv = [("meta", "igdc", None, "target_serialization_profile"), ("meta", "igdc", None, "target_directed"), ("meta", "igdc", None, "target_multigraph"),
          ("meta", "layout", None, "family"), ("meta", "layout", None, "direction"), ("meta", "layout", None, "stability"),
          ("table", "nodes", "i:1", "role"), ("table", "nodes", "i:1", "shape_role"), ("table", "nodes", "i:1", "emphasis"),
          ("table", "nodes", "s:s1", "ring"), ("table", "nodes", "i:1", "visibility"), ("table", "nodes", "i:1", "temporal_state"),
          ("table", "nodes", "s:s1", "a11y_role"), ("table", "nodes", "i:1", "selectable"), ("table", "nodes", "i:1", "focusable"),
          ("table", "nodes", "i:1", "expandable"), ("table", "nodes", "i:1", "drilldown"), ("table", "nodes", "i:1", "layout_anchor"),
          ("table", "edges", 0, "role"), ("table", "edges", 0, "pattern_role"), ("table", "edges", 0, "emphasis"),
          ("table", "edges", 0, "direction_display"), ("table", "edges", 0, "visibility"), ("table", "edges", 0, "temporal_state"),
          ("table", "edges", 0, "selectable"), ("table", "edges", 0, "focusable"),
          ("table", "groups", 0, "intent"), ("table", "groups", 0, "role"), ("table", "groups", 0, "visibility"), ("table", "groups", 0, "collapsed")]
    for i, (k, n, which, c) in enumerate(hv):
        nm = names[i % len(names)]
        bl = blocks_of(base)
        b = blk(bl, k, n)
        if which is None or isinstance(which, int):
            row = b.rows[which or 0]
        else:
            row = next(r for r in b.rows if r["node_id"] == which)
        row[c] = nm
        if c in ("role", "family", "shape_role", "pattern_role", "ring", "a11y_role") and (c + "_x") in row:
            row[c + "_x"] = None
        h("prototype-names", "read-hints", emit(bl), note=f"hints {k}.{n}.{c} {nm}", claim_field=True)


def address_rows():
    """Address API rows (design 5.6; M34). Verdict from Ext's parse_id / tag_id."""
    APPENDED[0] = False
    n = 0
    for fn, lit in (("parseId", "tagged:i:7"), ("parseId", "tagged:s:"), ("parseId", "tagged-lone:d800"), ("parseId", "tagged-lone:dfff"),
                    ("parseId", "tagged:i:-0"), ("parseId", "tagged:i:+5"), ("parseId", "tagged:i:\u0663"), ("parseId", "tagged:I:7"),
                    ("parseId", "tagged-digits:i:25"), ("parseId", "tagged-digits:i:4300"), ("parseId", "tagged-digits:i:4301"),
                    ("tagId", "int:9223372036854775807"), ("tagId", "int:9223372036854775808"), ("tagId", "str:7"), ("tagId", "bool:true"),
                    ("tagId", "float:7.0"), ("tagId", "null:"), ("tagId", "surrogate:d800"), ("tagId", "str:")):
        n += 1
        rid = f"H-ADDR{n:02d}"
        v = runner._lit(lit)
        ext = X.address("parse" if fn == "parseId" else "tag", v)
        if ext[0] == "ok":
            r = L.parse_id(v) if fn == "parseId" else L.tag_id(v)
            files = {"value": L.canon_bytes({"kind": r[0], "value": str(r[1])} if fn == "parseId" else {"tag": r})}
            exp = runner.outcome("ok", files=files)
            src = "ext"
        elif ext[0] == "crash":
            exp, src = runner.outcome("reject", "INVALID_ADDRESS", "C2"), "design"
        else:
            exp, src = runner.outcome("reject", ext[1], ext[2]), "ext"
        add(rid, "H", {"op": "address", "fn": fn, "literal": lit}, expected=exp, source=src,
            note="[address] " + (f"Ext gives {ext}; design 5.6 pins INVALID_ADDRESS C2" if ext[0] == "crash" else lit[:40]))


# ------------------------------------------------------------------------------------------------ groups S, A
def host(presentation="allow-unverified", pins=None, limits=None, policy=ACCEPT):
    hst = {"pins": {"digests": pins or []}, "policy": policy, "presentation": presentation}
    if limits:
        hst["limits"] = limits
    return hst


def consume_call(source, hints, presentation="allow-unverified", adm=None, pins=None, limits=None, policy=ACCEPT, extra=None):
    inp = None if hints is None else {"hints": hints, "admission": adm}
    if extra:
        inp.update(extra)
    return {"op": "consume", "source": source, "profile": "ison-v1", "host": host(presentation, pins, limits, policy), "input": inp}


SN = [0]


def s(note, call, group="S", claim_field=False):
    SN[0] += 1
    rid = f"{group}{SN[0]:02d}"
    add(rid, group, call, note=note, claim_field=claim_field)
    return rid


def authored(name, base, edit, must_pass=True):
    text = author_igdc(base, edit)
    rel = wtext(f"inputs/s/{name}.igdc.ison", text)
    v = X.hints(runner.rd(rel))
    if must_pass:
        assert v == ("ok",), (name, v)
    return rel


def group_s():
    man = ison_parser.loads(rd_text(f"{IGDC}/manifest.ison"))
    rows = sorted([dict(r) for b in man.blocks if b.name == "vectors" for r in b.rows if r["op"] == "consume" and r["expect"] == "ok"],
                  key=lambda r: r["id"])
    for r in rows:
        s(f"consume ok {r['id']}", consume_call(f"{IGDC}/{r['target']}", f"{IGDC}/{r['hints']}"))
    # B0
    s("B0 isonl-v1 claim", consume_call(T2B, authored("b0-isonl", FULL, lambda by: row_of(by, ("meta", "igdc")).__setitem__("target_serialization_profile", "isonl-v1"))))
    s("B0 multigraph claim", consume_call(T2B, authored("b0-multigraph", FULL, lambda by: row_of(by, ("meta", "igdc")).__setitem__("target_multigraph", "true"))))
    s("B0 both claims: profile first", consume_call(T2B, authored("b0-both", FULL, lambda by: row_of(by, ("meta", "igdc")).update(
        target_multigraph="true", target_serialization_profile="isonl-v1"))))
    # B1
    s("B1 hint document for another graph", consume_call(TA4, FULL))
    # B2
    s("B2 directed target, hints claim undirected", consume_call(T2B, authored("b2-undirected-claim", FULL,
                                                                          lambda by: row_of(by, ("meta", "igdc")).__setitem__("target_directed", "false"))))
    s("B2 undirected target, hints claim directed", consume_call(T4D, authored("b2-directed-claim", f"{IGDC}/hints/ok--undirected-canonical-endpoints.igdc.ison",
                                                                          lambda by: row_of(by, ("meta", "igdc")).__setitem__("target_directed", "true"))))
    # B3

    def add_node(by, nid, typ="order"):
        r = dict(by[("table", "nodes")].rows[0])
        r.update({k: None for k in r if k not in ("node_type", "node_id")})
        r.update(node_type=typ, node_id=nid, role="info")
        by[("table", "nodes")].rows.append(r)
    s("B3 node row names no scene node", consume_call(T2B, authored("b3-node", FULL, lambda by: add_node(by, "i:3"))), claim_field=True)
    s("B3 node s:2 where the scene has i:2 (typed equality)", consume_call(T2B, authored("b3-typed", FULL, lambda by: add_node(by, "s:2"))), claim_field=True)
    s("B3 node type differs", consume_call(T2B, authored("b3-type", FULL, lambda by: add_node(by, "i:2", "Order"))), claim_field=True)
    s("B3 two unresolved nodes: i:9 reported before i:10 (semantic, not file order)",
      consume_call(T2B, authored("b3-order", FULL, lambda by: (add_node(by, "i:10"), add_node(by, "i:9")))), claim_field=True)

    def add_edge(by, src, tgt, rel="knows"):
        r = dict(by[("table", "edges")].rows[0])
        r.update({k: None for k in r if k not in ("source_type", "target_type", "relation", "ordinal")})
        r.update(source_id=src, target_id=tgt, relation=rel, role="info")
        by[("table", "edges")].rows.append(r)
    s("B3 edge row names no scene edge", consume_call(T2B, authored("b3-edge", FULL, lambda by: add_edge(by, "i:1", "i:2"))), claim_field=True)
    s("B3 edge reversed", consume_call(T2B, authored("b3-edge-rev", FULL, lambda by: add_edge(by, "s:s1", "i:1"))), claim_field=True)
    s("B3 node and edge unresolved: nodes first", consume_call(T2B, authored("b3-node-edge", FULL, lambda by: (add_edge(by, "i:1", "i:2"), add_node(by, "i:3")))),
      claim_field=True)

    def add_member(by, gid, nid):
        by[("table", "members")].rows.append({"group_id": gid, "node_id": nid, "node_type": "order"})
    s("B3 member names no scene node", consume_call(T2B, authored("b3-member", FULL, lambda by: add_member(by, "region", "i:9"))), claim_field=True)
    s("B3 edge and member unresolved: edges first", consume_call(T2B, authored("b3-edge-member", FULL, lambda by: (add_member(by, "region", "i:9"), add_edge(by, "i:1", "i:2")))),
      claim_field=True)

    # B4
    def group(by, gid, intent, parent=None, **kw):
        r = {k: None for k in by[("table", "groups")].fields}
        r.update(group_id=gid, intent=intent, parent_group_id=parent, **kw)
        by[("table", "groups")].rows.append(r)
    s("B4 collapse exclusivity", consume_call(T2B, authored("b4-collapse", FULL, lambda by: (group(by, "c2", "collapse"), add_member(by, "c2", "i:1")))))
    s("B4 collapse plus aggregate", consume_call(T2B, authored("b4-aggregate", FULL, lambda by: (group(by, "agg", "aggregate"), add_member(by, "agg", "i:1")))))
    s("B4 hierarchy groups not a chain", consume_call(T2B, authored("b4-hier", FULL, lambda by: (group(by, "h1", "hierarchy"), group(by, "h2", "hierarchy"),
                                                                                                add_member(by, "h1", "s:s1"), add_member(by, "h2", "s:s1")))))
    s("B4 hierarchy chain (nested) is valid", consume_call(T2B, authored("b4-hier-ok", FULL, lambda by: (group(by, "h1", "hierarchy"), group(by, "h2", "hierarchy", "h1"),
                                                                                                    add_member(by, "h1", "s:s1"), add_member(by, "h2", "s:s1")))))
    s("B4 unreachable group (no members, no child with members)", consume_call(T2B, authored("b4-unreachable", FULL, lambda by: group(by, "lonely", "hull"))))
    s("B4 collapse exclusivity and unreachable group: membership rule first",
      consume_call(T2B, authored("b4-two", FULL, lambda by: (group(by, "c2", "collapse"), add_member(by, "c2", "i:1"), group(by, "lonely", "hull")))))
    s("B4 membership reported at the later key", consume_call(T2B, authored("b4-later", FULL, lambda by: (group(by, "a0", "collapse"), add_member(by, "a0", "i:1")))),
      claim_field=True)
    # member order trap (M27)
    trap = authored("members-order-trap", f"{IGDC}/hints/ok--int-id-ordering-trap.igdc.ison",
                    lambda by: (group(by, "g", "hull"), add_member_t(by, "g", "i:10"), add_member_t(by, "g", "i:2"), add_member_t(by, "g", "i:-1")))
    s("members in node order, not file order (i:-1, i:2, i:10)", consume_call(TCE, trap))
    # first-failure pairs
    s("B1 and B3: B1 first", consume_call(TA4, authored("pair-b1-b3", FULL, lambda by: add_node(by, "i:3"))))
    bad_c2 = authored("pair-c2-b1", FULL, lambda by: row_of(by, ("table", "nodes"), node_id="s:s1").__setitem__("node_id", "i:007"), must_pass=False)
    s("C2 and B1: C2 first", consume_call(TA4, bad_c2))
    noncanon = wtext("inputs/s/noncanonical.igdc.ison", base_igdc() + "\n")
    s("A failure and C0 failure under authorized-only: A first", consume_call(T2B, noncanon, "authorized-only", ADM, pins=["0" * 64]))
    s("C0 failure under allow-unverified with a failing receipt: C0", consume_call(T2B, noncanon, "allow-unverified", ADM, pins=["0" * 64]))
    # section 8 policy table for a foreign hint document
    pin = [L.sha(runner.rd(RCPT))]
    s("foreign hints, allow-unverified, admission fails (other graph)", consume_call(TA4, FULL, "allow-unverified", ADM, pins=pin))
    s("foreign hints, allow-unverified, no admission data", consume_call(TA4, FULL, "allow-unverified"))
    s("foreign hints, authorized-only, no admission data", consume_call(TA4, FULL, "authorized-only"))
    s("foreign hints, authorized-only, other graph's pinned receipt", consume_call(TA4, FULL, "authorized-only", ADM, pins=pin))
    s("foreign hints, authorized-only, other graph's unpinned receipt", consume_call(TA4, FULL, "authorized-only", ADM, pins=["0" * 64]))
    # step H: oversize hint document
    lim = {"maxPayloadBytes": 1000}
    s("oversize hints, allow-unverified, no admission", consume_call(T2B, FULL, "allow-unverified", limits=lim))
    s("oversize hints, allow-unverified, admission data", consume_call(T2B, FULL, "allow-unverified", ADM, pins=pin, limits=lim))
    s("oversize hints, authorized-only, no admission", consume_call(T2B, FULL, "authorized-only", limits=lim))
    s("oversize hints, authorized-only, admission data (unpinned)", consume_call(T2B, FULL, "authorized-only", ADM, pins=["0" * 64], limits=lim))
    s("oversize hints, authorized-only, admission data (pinned)", consume_call(T2B, FULL, "authorized-only", ADM, pins=pin, limits=lim))
    s("hints exactly at the byte budget pass step H", consume_call(T2B, FULL, limits={"maxPayloadBytes": len(runner.rd(FULL))}))
    s("S0 before H: V1a-rejected source with oversize hints", consume_call(f"{IGDC}/targets/9facbb42cea37a78.ison", FULL, limits=lim))
    s("S0 before A0: V1a-rejected source under authorized-only", consume_call(f"{IGDC}/targets/aa979cb95d4555fc.ison", FULL, "authorized-only"))
    s("C1 row budget from host limits", consume_call(T2B, FULL, limits={"maxRowsPerTable": 1}))
    s("C3 depth from host limits", consume_call(T2B, FULL, limits={"maxGroupDepth": 0}))


def add_member_t(by, gid, nid):
    by[("table", "members")].rows.append({"group_id": gid, "node_id": nid, "node_type": "t"})


def group_a():
    pin = [L.sha(runner.rd(RCPT))]
    other = ["0" * 64]

    def a(note, call, claim=False):
        return s(note, call, "A", claim)
    SN[0] = 0
    a("pinned, bound, policy-fit -> authorized, verified (scene = Appendix B)", consume_call(T2B, FULL, "allow-unverified", ADM, pins=pin))
    a("pins:other -> not_authorized R5", consume_call(T2B, FULL, "allow-unverified", ADM, pins=other))
    a("pins:empty -> not_authorized R5", consume_call(T2B, FULL, "allow-unverified", ADM, pins=[]))
    a("subject: binding differs -> R3", consume_call(T2B, FULL, "allow-unverified", dict(ADM, binding=f"{IGAR}/inputs/other.igx.ison"), pins=pin))
    a("policy: profile not accepted -> R4", consume_call(T2B, FULL, "allow-unverified", ADM, pins=pin, policy=f"{IGAR}/policies/profile-other.policy.ison"))
    a("policy: verifier not accepted -> R4", consume_call(T2B, FULL, "allow-unverified", ADM, pins=pin, policy=f"{IGAR}/policies/verifier-other.policy.ison"))
    a("no admission data -> not_supplied", consume_call(T2B, FULL, "allow-unverified"))
    rej = {"receipt": f"{IGAR}/receipts/ok--rejected-target-mismatch.igar.ison", "binding": f"{IGAR}/inputs/ok--rejected-target-mismatch.igx.ison",
           "payload": f"{IGAR}/inputs/ok--rejected-target-mismatch.igdm.ison"}
    a("pinned rejection receipt -> R3 (names no hint document)", consume_call(T2B, FULL, "allow-unverified", rej, pins=[L.sha(runner.rd(rej["receipt"]))]))
    noigdc = {"receipt": f"{IGAR}/receipts/ok--verified-admitted.igar.ison", "binding": f"{IGAR}/inputs/ok--verified-admitted.igx.ison",
              "payload": f"{IGAR}/inputs/ok--verified-admitted.igdm.ison"}
    a("pinned receipt that names no hint document -> R3", consume_call(T2B, FULL, "allow-unverified", noigdc, pins=[L.sha(runner.rd(noigdc["receipt"]))]))
    garbage = dict(ADM, receipt=f"{IGAR}/receipts/garbage.igar.ison")
    a("unpinned garbage receipt -> R5 (never parsed)", consume_call(T2B, FULL, "allow-unverified", garbage, pins=pin))
    a("pinned garbage receipt -> R0", consume_call(T2B, FULL, "allow-unverified", garbage, pins=[L.sha(runner.rd(garbage["receipt"]))]))
    a("subject: payload differs -> R3", consume_call(T2B, FULL, "allow-unverified", dict(ADM, payload=f"{IGAR}/inputs/other.igdm.ison"), pins=pin))
    a("authorized-only, pinned and fit -> verified", consume_call(T2B, FULL, "authorized-only", ADM, pins=pin))
    a("authorized-only, pins:other -> refused R5", consume_call(T2B, FULL, "authorized-only", ADM, pins=other))
    a("authorized-only, profile not accepted -> refused R4", consume_call(T2B, FULL, "authorized-only", ADM, pins=pin, policy=f"{IGAR}/policies/profile-other.policy.ison"))
    a("authorized-only, receipt names no hint document -> refused R3", consume_call(T2B, FULL, "authorized-only", noigdc, pins=[L.sha(runner.rd(noigdc["receipt"]))]))
    a("authorized-only, no admission data -> A0", consume_call(T2B, FULL, "authorized-only"))
    a("authorized-only, pinned rejection receipt -> refused R3", consume_call(T2B, FULL, "authorized-only", rej, pins=[L.sha(runner.rd(rej["receipt"]))]))
    a("pins smuggled in the per-input data are ignored (host pins empty) -> refused R5",
      consume_call(T2B, FULL, "authorized-only", ADM, pins=[], extra={"pins": pin}))
    pinfile = wtext("inputs/a/igdm-receipts.sha256", f"{pin[0]}  receipts/ok--with-igdc.igar.ison\n{'0' * 64}  receipts/unshipped.igar.ison\n")
    c = consume_call(T2B, FULL, "authorized-only", ADM)
    c["host"]["pins"] = {"file": pinfile, "names": ["receipts/ok--with-igdc.igar.ison"]}
    a("host pins from igdm-receipts.sha256 (fromSha256Sums) -> verified", c)
    base = consume_call(T2B, FULL, "allow-unverified", ADM, pins=pin)
    look = wtext("inputs/a/lookalike-receipt.json", json.dumps({"admission": "authorized", "extension": "igs-igdm/1", "payload_sha256": L.sha(runner.rd(FULL)),
                                                                "presented_as": "verified", "scene_sha256": "dc9e5a30c4fa8d5c71a18ac0515b8c811b5c37f1bfb9a9ed86f67a987c36f357"}, sort_keys=True))
    for note, case in (("verificationLabel on a look-alike object literal -> TypeError", "label-lookalike"),
                       ("structuredClone of an EnrichmentReceipt, then verificationLabel -> TypeError", "label-clone"),
                       ("JSON.stringify of an IgdmConsumption -> TypeError", "stringify-consumption"),
                       ("JSON.stringify of the TrustedAdmission evidence -> TypeError", "stringify-admission")):
        call = {"op": "api", "case": case, "consume": base}
        if case == "label-lookalike":
            call["object"] = look
        a(note, call)
    rec = wtext("inputs/a/received-record.json", json.dumps({"record_spec": "igs-igdm-record/1", "admission": "authorized", "presented_as": "verified"}, sort_keys=True))
    a("a received record with forged admission content is not accepted by verificationLabel -> TypeError",
      {"op": "api", "case": "label-lookalike", "consume": base, "object": rec})
    for note, r_, p_ in (("qualifyPolicy: rejection receipt under the permissive policy -> R4 verification", "ok--rejected-target-mismatch", "permissive"),
                         ("qualifyPolicy: verified receipt under the permissive policy -> ok", "ok--verified-admitted", "permissive"),
                         ("qualifyPolicy: limited resolution under accept -> R4", "ok--verified-limited-resolution", "accept")):
        a(note, {"op": "qualify-policy", "receipt": f"{IGAR}/receipts/{r_}.igar.ison", "policy": f"{IGAR}/policies/{p_}.policy.ison"})


# ------------------------------------------------------------------------------------------------ group C
def group_c():
    SN[0] = 0
    exp_tsv = rd_text("../oracles/fixtures/EXPECT.tsv").splitlines()[1:]
    for o in ("o1-basic", "o4-undirected"):
        src = f"../oracles/{o}.source.ison"
        call = consume_call(src, None)
        exp = runner.outcome("absent", files={"core": runner.rd(f"../oracles/{o}.scene.json")})
        add(f"C{len([r for r in ROWS if r['group'] == 'C']) + 1:02d}", "C", call, expected=exp, note=f"frozen oracle {o}: bytes equal the frozen scene", source="frozen")
    add(f"C{len([r for r in ROWS if r['group'] == 'C']) + 1:02d}", "C", consume_call("../oracles/o2-ids-ordering.source.ison", None),
        expected=runner.outcome("throws", "INEXACT_NODE_ID", "S0", "OUT_OF_SAFE_RANGE"), note="frozen oracle o2 (IGS/1 12: Core TS adapter rejects)", source="frozen")
    for ln in exp_tsv:
        f, verdict, code, reason = ln.split("\t")
        src = f"../oracles/fixtures/{f}"
        call = consume_call(src, None)
        rid = f"C{len([r for r in ROWS if r['group'] == 'C']) + 1:02d}"
        if verdict == "accept":
            core = runner.core_for(src)
            add(rid, "C", call, expected=runner.outcome("absent", files={"core": core["scene_bytes"]}), note=f"fixture {f} accept (bytes from the V1a compile)", source="frozen")
        else:
            add(rid, "C", call, expected=runner.outcome("throws", code, "S0", None if reason == "-" else reason), note=f"fixture {f}", source="frozen")
    for f in sorted(os.listdir(os.path.join(ROOT, IGDC, "targets"))):
        rid = f"C{len([r for r in ROWS if r['group'] == 'C']) + 1:02d}"
        add(rid, "C", consume_call(f"{IGDC}/targets/{f}", None), note=f"IGDC target {f} with no hint document")
    # strip law over every enriched scene of S and A
    for r in [r for r in ROWS if r["group"] in ("S", "A") and r["status"] == "enriched"]:
        scene = f"expected/{r['id']}.scene.json"
        rid = f"C{len([x for x in ROWS if x['group'] == 'C']) + 1:02d}"
        call = json.loads(runner.rd(r["call"]))
        core = runner.core_for(call["source"])
        exp = runner.outcome("ok", files={"core": core["scene_bytes"]})
        add(rid, "C", {"op": "verify-scene", "scene": scene}, expected=exp, note=f"strip law: verifyEnrichedScene({r['id']}) projection equals the V1a scene")


# ------------------------------------------------------------------------------------------------ group V
def group_v():
    appb = json.loads(runner.rd("expected/A01.scene.json"))
    core2b = runner.core_for(T2B)["scene"]
    n = [0]

    def v(note, scene_or_bytes, raw=False, canonical=True):
        n[0] += 1
        rid = f"V{n[0]:02d}"
        if raw:
            data = scene_or_bytes
        elif canonical:                            # canonical ordering (design 6.9) so that only the intended fault remains
            try:
                data = L.canon_bytes(L._canonical_enriched(scene_or_bytes))
            except (L.IgdmError, KeyError, TypeError, AttributeError):
                data = L.canon_bytes(scene_or_bytes)
        else:
            data = json.dumps(scene_or_bytes, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
        p = w(f"inputs/v/{rid}.scene.json", data)
        add(rid, "V", {"op": "verify-scene", "scene": p}, note=note)

    def m(fn):
        s_ = json.loads(json.dumps(appb))
        fn(s_)
        return s_

    def node(s_, nid):
        return next(x for x in s_["nodes"] if x["ref"]["id"] == nid)
    v("Appendix B scene verifies; projection = V1a scene", appb)
    v("extensions not an array (delegated to verifyScene)", m(lambda s_: s_.__setitem__("extensions", "igs-igdm/1")))
    v("extensions [] with enrichment fields (delegated)", m(lambda s_: s_.__setitem__("extensions", [])))
    v("V1a scene with extensions [] (delegated) -> NON_CANONICAL", dict(core2b, extensions=[]))
    v("V1a scene, no extensions (delegated) -> valid", core2b)
    v("extensions [igs-igdm/2]", m(lambda s_: s_.__setitem__("extensions", ["igs-igdm/2"])))
    v("two extensions", m(lambda s_: s_.__setitem__("extensions", ["igs-igdm/1", "igs-x/1"])))
    v("enrichment fields without extensions (delegated)", m(lambda s_: s_.pop("extensions")))
    v("badge on an edge", m(lambda s_: s_["edges"][0].__setitem__("badge", "3")))
    v("ring on an edge", m(lambda s_: s_["edges"][0].__setitem__("ring", "info")))
    v("a11y_role on an edge", m(lambda s_: s_["edges"][0].__setitem__("a11y_role", "info")))
    v("extra key in EnrichmentRecord", m(lambda s_: s_["enrichments"][0].__setitem__("route", "B")))
    v("x- key in EnrichmentRecord", m(lambda s_: s_["enrichments"][0].__setitem__("x-admitted", True)))
    v("two enrichment records", m(lambda s_: s_["enrichments"].append(dict(s_["enrichments"][0], payload_sha256="f" * 64))))
    v("enrichments missing", m(lambda s_: s_.pop("enrichments")))
    v("enrichments []", m(lambda s_: s_.__setitem__("enrichments", [])))
    v("enrichment kind IGDM/1", m(lambda s_: s_["enrichments"][0].__setitem__("kind", "IGDM/1")))
    v("enrichment payload_sha256 upper-case hex", m(lambda s_: s_["enrichments"][0].__setitem__("payload_sha256", s_["enrichments"][0]["payload_sha256"].upper())))
    v("rank as a JSON number", m(lambda s_: s_["layout_intent"]["nodes"][0].__setitem__("rank", 0)))
    v("rank \"007\"", m(lambda s_: s_["layout_intent"]["nodes"][0].__setitem__("rank", "007")))
    v("rank 2^63", m(lambda s_: s_["layout_intent"]["nodes"][0].__setitem__("rank", str(2 ** 63))))
    v("rank 2^63-1 is valid", m(lambda s_: s_["layout_intent"]["nodes"][0].__setitem__("rank", str(2 ** 63 - 1))))
    v("lod_min 1025", m(lambda s_: node(s_, "i:1").__setitem__("lod_min", 1025)))
    v("lod_min 1024 is valid", m(lambda s_: node(s_, "i:1").__setitem__("lod_min", 1024)))
    v("role outside ROLE and not x-", m(lambda s_: node(s_, "i:1").__setitem__("role", "bogus")))
    v("role x- token is valid", m(lambda s_: node(s_, "i:1").__setitem__("role", "x-betterify-risk")))
    v("interaction member not boolean", m(lambda s_: node(s_, "i:1")["interaction"].__setitem__("selectable", "true")))
    v("interaction key expandable on an edge", m(lambda s_: s_["edges"][0].__setitem__("interaction", {"expandable": True})))
    v("emphasis outside vocabulary", m(lambda s_: node(s_, "i:1").__setitem__("emphasis", "loud")))
    v("badge 17 scalar values", m(lambda s_: node(s_, "s:s1").__setitem__("badge", "a" * 17)))
    v("badge 16 astral scalars is valid", m(lambda s_: node(s_, "s:s1").__setitem__("badge", "\U0001F600" * 16)))
    v("display_label empty", m(lambda s_: node(s_, "i:1").__setitem__("display_label", "")))
    v("group intent outside vocabulary", m(lambda s_: s_["groups"][0].__setitem__("intent", "blob")))
    v("group collapsed not boolean", m(lambda s_: s_["groups"][0].__setitem__("collapsed", "true")))
    v("layout direction without family", m(lambda s_: s_["layout_intent"].pop("family")))
    v("layout family x- token is valid", m(lambda s_: s_["layout_intent"].__setitem__("family", "x-orbit")))
    v("member id i:007", m(lambda s_: s_["groups"][1]["members"][0].__setitem__("id", "i:007")))
    v("member type with a space", m(lambda s_: s_["groups"][1]["members"][0].__setitem__("type", "or der")))
    v("x- key in a group is valid", m(lambda s_: s_["groups"][0].__setitem__("x-note", "kept")))
    v("x- key in a layout entry is valid", m(lambda s_: s_["layout_intent"]["nodes"][0].__setitem__("x-note", "kept")))
    v("unsorted members", m(lambda s_: s_["groups"][1]["members"].reverse()), canonical=False)
    v("unsorted groups", m(lambda s_: s_["groups"].reverse()), canonical=False)
    v("interaction {}", m(lambda s_: node(s_, "i:2").__setitem__("interaction", {})), canonical=False)
    v("groups []", m(lambda s_: s_.__setitem__("groups", [])), canonical=False)
    v("layout_intent {}", m(lambda s_: s_.__setitem__("layout_intent", {})), canonical=False)
    v("layout_intent.nodes []", m(lambda s_: s_["layout_intent"].__setitem__("nodes", [])), canonical=False)
    v("layout entry with only ref", m(lambda s_: s_["layout_intent"]["nodes"].append({"ref": {"id": "i:2", "type": "order"}})), canonical=False)
    v("unsorted layout entries", m(lambda s_: s_["layout_intent"]["nodes"].insert(0, {"anchor": False, "ref": {"id": "s:s1", "type": "order"}})), canonical=False)
    v("insignificant whitespace", json.dumps(appb, sort_keys=True, ensure_ascii=False, indent=1).encode("utf-8"), raw=True)
    v("trailing newline", L.canon_bytes(appb) + b"\n", raw=True)

    def chain(k):
        def f(s_):
            gs = [{"id": f"g{i:03d}", "intent": "hull", "members": []} for i in range(k)]
            for i in range(1, k):
                gs[i]["parent"] = f"g{i - 1:03d}"
            gs[-1]["members"] = [{"id": "i:2", "type": "order"}]
            s_["groups"] = gs
        return f
    v("group chain of 65 (depth 64) is valid", m(chain(65)))
    v("group chain of 66 (depth 65)", m(chain(66)))
    v("duplicate group id", m(lambda s_: s_["groups"].append(dict(s_["groups"][1]))))
    v("unknown parent group", m(lambda s_: s_["groups"][0].__setitem__("parent", "nope")))
    v("group cycle", m(lambda s_: s_["groups"][1].__setitem__("parent", "cluster")))
    v("dangling member", m(lambda s_: s_["groups"][1]["members"].append({"id": "i:9", "type": "order"})))
    v("dangling layout node", m(lambda s_: s_["layout_intent"]["nodes"].append({"anchor": True, "ref": {"id": "i:9", "type": "order"}})))
    v("duplicate member", m(lambda s_: s_["groups"][1]["members"].insert(0, {"id": "i:1", "type": "order"})))
    v("duplicate layout node", m(lambda s_: s_["layout_intent"]["nodes"].append({"anchor": False, "ref": {"id": "i:1", "type": "order"}})))
    v("collapse exclusivity", m(lambda s_: s_["groups"].append({"id": "c2", "intent": "collapse", "members": [{"id": "i:1", "type": "order"}]})))
    v("hierarchy chain violated", m(lambda s_: s_["groups"].extend([{"id": "h1", "intent": "hierarchy", "members": [{"id": "i:2", "type": "order"}]},
                                                                     {"id": "h2", "intent": "hierarchy", "members": [{"id": "i:2", "type": "order"}]}])))
    v("unreachable group", m(lambda s_: s_["groups"].append({"id": "lonely", "intent": "hull", "members": []})))
    v("empty group with a child that has members is reachable", m(lambda s_: s_["groups"].extend([{"id": "outer", "intent": "hull", "members": []},
                                                                                                  {"id": "z", "intent": "hull", "members": [{"id": "i:2", "type": "order"}], "parent": "outer"}])))
    v("projection: node label replaced by its display label", m(lambda s_: node(s_, "i:1").__setitem__("label", "Order #1")))
    v("projection: category differs from type", m(lambda s_: node(s_, "i:2").__setitem__("category", "other")))
    v("scene_sha256 key in the scene", m(lambda s_: s_.__setitem__("scene_sha256", "0" * 64)))
    group_v_rev4(v)


def group_v_rev4(v):
    """Appended after the 9a5a5bc corpus (implementation audit F-01): deep x- values on an S-scene (S15 = Appendix B)."""
    APPENDED[0] = True
    base = json.loads(runner.rd("expected/S15.scene.json"))
    for where in ("graph", "node", "edge"):
        for depth in (64, 65, 5000):
            s_ = json.loads(json.dumps(base))
            target = {"graph": s_["graph"], "node": s_["nodes"][1], "edge": s_["edges"][0]}[where]
            target["x-deep"] = "__DEEP__"
            data = L.canon_bytes(s_).replace(b'"__DEEP__"', b"[" * depth + b"]" * depth)
            v(f"x- value with {depth} nested arrays on {where} ({'valid' if depth <= 64 else 'TOO_DEEP'})", data, raw=True)
    group_v_rev5(v, base)


def group_v_rev5(v, base):
    """Appended after 64a7158 (design rev 5, 6.11 step 1a): x- values in the objects the projection removes, domain, order."""
    def place(where, value_tok, extra=None):
        s_ = json.loads(json.dumps(base))
        tgt = {"interaction": lambda: next(n for n in s_["nodes"] if n["ref"]["id"] == "i:1")["interaction"],
               "group": lambda: s_["groups"][1], "member": lambda: s_["groups"][1]["members"][0],
               "layout_intent": lambda: s_["layout_intent"], "layout entry": lambda: s_["layout_intent"]["nodes"][0],
               "node": lambda: next(n for n in s_["nodes"] if n["ref"]["id"] == "i:1"),
               "enrichment": lambda: s_["enrichments"][0]}[where]()
        tgt["x-deep"] = value_tok
        if extra:
            extra(s_)
        return s_

    def deep_bytes(s_, depth, canonical_order=True):
        data = L.canon_bytes(L._canonical_enriched(s_) if canonical_order else s_)
        return data.replace(b'"__DEEP__"', b"[" * depth + b"]" * depth)
    for where in ("interaction", "group", "member", "layout_intent", "layout entry"):
        for depth in (64, 65):
            v(f"x- value with {depth} nested arrays inside {where} ({'valid' if depth <= 64 else 'TOO_DEEP at step 1a'})",
              deep_bytes(place(where, "__DEEP__"), depth), raw=True)
    for tok, note in ((None, "null -> INVALID_VALUE"), (-1, "-1 -> INVALID_NUMBER"), (1.5, "1.5 -> INVALID_NUMBER")):
        s_ = place("group", "__VAL__")
        data = L.canon_bytes(L._canonical_enriched(s_)).replace(b'"__VAL__"', json.dumps(tok).encode())
        v(f"x- value {note} inside a group", data, raw=True)
    s_ = place("node", "__DEEP__", lambda s2: next(n for n in s2["nodes"] if n["ref"]["id"] == "i:1").__setitem__("foo", "bar"))
    v("deep x- value (65) and an unknown field in the same node -> TOO_DEEP (step 1a before step 2)", deep_bytes(s_, 65), raw=True)
    s_ = place("group", "__DEEP__")
    s_ = L._canonical_enriched(s_)
    s_["groups"][1]["members"].reverse()
    v("deep x- value (65) in a group and unsorted members -> TOO_DEEP (step 1a before step 3)", deep_bytes(s_, 65, canonical_order=False), raw=True)
    for depth in (65, 5000):
        v(f"x- value with {depth} nested arrays inside EnrichmentRecord -> INVALID_ENRICHMENT (step 1a skips it)",
          deep_bytes(place("enrichment", "__DEEP__"), depth), raw=True)


# ------------------------------------------------------------------------------------------------ write
def write_expect():
    cols = ["id", "group", "op", "call", "status", "code", "step", "reason", "field", "field_claimed", "expected", "source", "note"]
    out = ["\t".join(cols)]
    for r in sorted(ROWS, key=lambda r: r["appended"]):           # stable: original order, then the appended rows
        out.append("\t".join(runner.tsv(r[c]) for c in cols))
    w("EXPECT.tsv", ("\n".join(out) + "\n").encode("utf-8"))
    w("reports/H-DISAGREE.tsv", ("id\tmodel\texpected\tnote\n" + "".join(runner.tsv(d).replace("\\u0009", "\t") + "\n" for d in DISAGREE)).encode("utf-8"))


def main():
    for d in ("inputs", "calls", "expected", "reports"):
        shutil.rmtree(os.path.join(ROOT, d), ignore_errors=True)
    group_m()
    group_h()
    address_rows()
    SN[0] = 0
    group_s()
    group_a()
    group_c()
    group_v()
    write_expect()
    from collections import Counter
    print(len(ROWS), "rows", dict(Counter(r["group"] for r in ROWS)), "disagreements", len(DISAGREE))


if __name__ == "__main__":
    main()
