#!/usr/bin/env python3
"""Self-check: this author's port (igdmlib) and Ext's reference against every vendored Ext row that reads a hint document, receipt
or policy file, or composes R3/R4/R5 (IGDC verify and consume-ok hint files; IGAR inspect, policyfile, issue-as-inspect, subject,
policy, authorize). Verdicts must equal the manifest; fields must equal Ext's. python tools/selfcheck_ext.py"""
import sys, os
T = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, T)
import igdmlib as L, extref as X, ison_parser
E = os.path.join(os.path.dirname(T), "ext", "86c463f", "vectors")
def rows(p):
    d = ison_parser.loads(open(p, encoding="utf-8").read())
    return [dict(r) for b in d.blocks if b.name == "vectors" for r in b.rows]
def lim(detail):
    out = {}
    if detail:
        for part in str(detail).split(";"):
            part = part.strip()
            if part.startswith("limits:"):
                k, v = part[7:].split("=")
                out[{"max_payload_bytes":"maxPayloadBytes","max_rows_per_table":"maxRowsPerTable","max_group_depth":"maxGroupDepth"}[k]] = int(v)
    return out
def mine(fn):
    try:
        fn(); return ("ok",)
    except L.IgdmError as e:
        return ("reject", e.code, e.step, e.field)
bad = 0; n = 0; fd = 0
for r in rows(E + "/igdc1/manifest.ison"):
    if r["op"] == "verify" or (r["op"] == "consume" and r["expect"] == "ok"):
        data = open(E + "/igdc1/" + r["hints"], "rb").read()
        lm = lim(r["detail"])
        a = mine(lambda: L.read_hint_set(data, lm)); b = X.hints(data, lm)
        exp = ("ok",) if r["expect"] == "ok" else ("reject", r["code"], r["step"])
        n += 1
        if a[:3] != exp or b[:3] != exp: bad += 1; print("IGDC", r["id"], a, b, exp)
        elif a != b: fd += 1; print("  field", r["id"], a[3], b[3])
for r in rows(E + "/igar1/manifest.ison"):
    op = r["op"]; lm = lim(r["detail"])
    exp = ("ok",) if r["expect"] == "ok" else ("reject", r["code"], r["step"])
    rd = lambda k: open(E + "/igar1/" + r[k], "rb").read()
    if op == "inspect":
        data = rd("receipt"); a = mine(lambda: L.inspect_receipt(data, lm)); b = X.receipt(data, lm)
    elif op == "policyfile":
        data = rd("policy"); a = mine(lambda: L.policy_from_ison(data, lm)); b = X.policy(data, lm)
    elif op == "issue":
        data = rd("receipt"); a = mine(lambda: L.inspect_receipt(data, lm)); b = X.receipt(data, lm); exp = ("ok",)
    elif op in ("authorize", "subject", "policy"):
        b = None
        def go():
            det = str(r["detail"])
            if op == "policy":
                L.qualify_policy(L.inspect_receipt(rd("receipt")), L.policy_from_ison(rd("policy"))); return
            igdc = rd("igdc") if r["igdc"] else None
            if op == "subject":
                L.check_subject(L.inspect_receipt(rd("receipt")), rd("target"), rd("binding"), rd("payload"), igdc); return
            rb = rd("receipt")
            pins = L.DeliveryPins([L.sha(rb)] if "pins:receipt" in det else ["0"*64] if "pins:other" in det else [])
            L.authorize_hints(rb, pins, rd("target"), rd("binding"), rd("payload"), igdc, L.policy_from_ison(rd("policy")), lm)
        a = mine(go)
    else:
        continue
    n += 1
    if a[:3] != exp or (b is not None and b[:3] != exp): bad += 1; print("IGAR", r["id"], a, b, exp)
    elif b is not None and a != b: fd += 1; print("  field", r["id"], a[3], b[3])
print("rows", n, "verdict mismatches", bad, "field diffs", fd)
