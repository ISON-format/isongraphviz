#!/usr/bin/env python3
"""Evaluates one call file with this author's model (igdmlib). Shared by make_oracles.py (expected outputs) and mutants.py.

Outcome = dict(status, code, step, reason, field, files={suffix: bytes}).
"""
from __future__ import annotations

import json
import os

import igdmlib as L

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def rd(rel: str) -> bytes:
    with open(os.path.join(ROOT, rel), "rb") as f:
        return f.read()


_CORE = None


def core_table():
    global _CORE
    if _CORE is None:
        _CORE = {}
        lines = rd("core/CORE.tsv").decode("utf-8").splitlines()
        for ln in lines[1:]:
            src, verdict, code, reason, art, ssha, scene = ln.split("\t")
            _CORE[src] = (verdict, code, reason, art, ssha, scene)
    return _CORE


def core_for(src: str) -> dict:
    t = core_table()
    if src not in t:
        raise KeyError(f"{src} not in core/CORE.tsv: run node tools/v1a.mjs <dist> compile")
    verdict, code, reason, art, ssha, scene = t[src]
    data = rd(src)
    assert L.sha(data) == art
    if verdict == "ok":
        sb = rd(scene)
        assert L.sha(sb) == ssha
        return {"ok": True, "scene": json.loads(sb.decode("utf-8")), "scene_bytes": sb, "artifact_sha256": art, "source": data}
    return {"ok": False, "error": (code, None if reason == "-" else reason), "source": data}


def tsv(v) -> str:
    """EXPECT.tsv cell: '-' for none; backslash, controls, C1, U+2028/9, lone surrogates and tab-like separators escaped."""
    if v is None or v == "":
        return "-"
    out = []
    for ch in str(v):
        o = ord(ch)
        if ch == "\\":
            out.append("\\\\")
        elif o < 0x20 or 0x7F <= o <= 0x9F or o in (0x2028, 0x2029) or 0xD800 <= o <= 0xDFFF:
            out.append("\\u%04x" % o)
        else:
            out.append(ch)
    return "".join(out)


def outcome(status, code=None, step=None, reason=None, field=None, files=None):
    return {"status": status, "code": code, "step": step, "reason": reason, "field": field, "files": files or {}}


def err(e: L.IgdmError):
    return outcome("reject", e.code, e.step, e.reason, e.field)


def _lit(s: str):
    """Ext's address literal kinds (design 5.6)."""
    kind, _, rest = s.partition(":")
    if kind == "int":
        return int(rest)
    if kind == "str":
        return rest
    if kind == "bool":
        return rest == "true"
    if kind == "float":
        return float(rest)
    if kind == "null":
        return None
    if kind == "surrogate":
        return chr(int(rest, 16))
    if kind == "tagged":
        return rest
    if kind == "tagged-lone":
        return "s:" + chr(int(rest, 16))
    if kind == "tagged-digits":                      # "tagged-digits:i:<n>" -> "i:" followed by n nines (long ids)
        p, n = rest.rsplit(":", 1)
        return p + ":" + "9" * int(n)
    raise ValueError(s)


def model_json(t) -> bytes:
    def cell(v):
        if v is None:
            return {"t": "null"}
        if v is True or v is False:
            return {"t": "bool", "v": v}
        if isinstance(v, int):
            return {"t": "int", "v": str(v)}
        if isinstance(v, L.FloatCell):
            return {"t": "float", "text": v.text, "v": repr(v.v)}
        if isinstance(v, str):
            return {"t": "str", "v": v}
        raise TypeError(v)
    rowj = lambda r: {k: cell(v) for k, v in r.items()}
    m = {"meta": rowj(t[("meta", "igdc")][0]), "layout": rowj(t[("meta", "layout")][0]),
         "nodes": [rowj(r) for r in t[("table", "nodes")]], "edges": [rowj(r) for r in t[("table", "edges")]],
         "groups": [rowj(r) for r in t[("table", "groups")]], "members": [rowj(r) for r in t[("table", "members")]]}
    return L.canon_bytes(m)


def host_consumer(h: dict) -> L.Consumer:
    p = h["pins"]
    if "file" in p:
        pins = L.pins_from_sha256sums(rd(p["file"]), p["names"])
    else:
        pins = L.DeliveryPins(p["digests"])
    policy = L.policy_from_ison(rd(h["policy"]))
    return L.Consumer(pins, policy, h["presentation"], h.get("limits"))


def run_consume(call):
    cons = host_consumer(call["host"])
    core = core_for(call["source"])
    inp = call["input"]
    hint_input = None
    if inp is not None:
        hint_input = {"hints": rd(inp["hints"]), "admission": None}
        if inp.get("admission"):
            a = inp["admission"]
            hint_input["admission"] = {"receipt": rd(a["receipt"]), "binding": rd(a["binding"]), "payload": rd(a["payload"])}
        if "pins" in inp:
            hint_input["pins"] = inp["pins"]
    if "M20" in L.MUT and hint_input is None and core["ok"]:
        s = dict(core["scene"])
        s["extensions"] = ["igs-igdm/1"]
        return {"status": "enriched", "core": core, "sceneBytes": L.canon_bytes(s)}
    return cons.consume(core, hint_input), core


def consume_outcome(call):
    try:
        res = run_consume(call)
    except L.IgsError as e:
        return outcome("throws", e.code, "S0", e.reason)
    if isinstance(res, dict):                     # M20 shortcut
        return outcome("enriched", files={"scene": res["sceneBytes"]})
    r, core = res
    if r["status"] == "absent":
        return outcome("absent", files={"core": r["core"]["scene_bytes"]})
    if r["status"] == "refused":
        e = r["error"]
        return outcome("refused", e.code, e.step, e.reason, e.field)
    f = r["receipt"].facts()
    facts = {"admission": f["admission"], "presented_as": f["presented_as"], "label": L.verification_label(r["receipt"])}
    if "admission_failure" in f:
        facts["admission_failure"] = {"code": f["admission_failure"]["code"], "step": f["admission_failure"]["step"]}
    return outcome("enriched", files={"scene": r["sceneBytes"], "record": r["recordBytes"], "receipt": L.canon_bytes(facts)})


def evaluate(call: dict) -> dict:
    op = call["op"]
    lim = call.get("limits")
    try:
        if op == "model":
            t = L.read_hint_set(rd(call["hints"]))
            return outcome("ok", files={"model": model_json(t)})
        if op == "read-hints":
            L.read_hint_set(rd(call["hints"]), lim)
            return outcome("ok")
        if op == "read-receipt":
            L.inspect_receipt(rd(call["receipt"]), lim)
            return outcome("ok")
        if op == "read-policy":
            L.policy_from_ison(rd(call["policy"]), lim)
            return outcome("ok")
        if op == "read-pins":
            L.pins_from_sha256sums(rd(call["pins"]), call["names"], lim)
            return outcome("ok")
        if op == "build-pins":
            L.build_time_pins(rd(call["pins"]), call["shipped"], lim)
            return outcome("ok")
        if op == "address":
            v = _lit(call["literal"])
            r = L.parse_id(v) if call["fn"] == "parseId" else L.tag_id(v)
            return outcome("ok", files={"value": L.canon_bytes({"kind": r[0], "value": str(r[1])} if call["fn"] == "parseId" else {"tag": r})})
        if op == "qualify-policy":
            L.qualify_policy(L.inspect_receipt(rd(call["receipt"])), L.policy_from_ison(rd(call["policy"])))
            return outcome("ok")
        if op == "consume":
            return consume_outcome(call)
        if op == "verify-scene":
            r = L.verify_enriched_scene(rd(call["scene"]))
            if r.get("core_only"):
                return outcome("ok")
            return outcome("ok", files={"core": r["coreSceneBytes"]})
        if op == "api":
            return api_outcome(call)
    except L.IgdmError as e:
        return err(e)
    except L.IgsError as e:
        return outcome("reject", e.code, None, e.reason)
    except L.ApiTypeError:
        return outcome("throws", "TypeError")
    raise ValueError(op)


def api_outcome(call):
    base = call["consume"]
    r, _core = run_consume(base)
    assert r["status"] == "enriched"
    case = call["case"]
    try:
        if case == "label-lookalike":
            lab = L.verification_label(json.loads(rd(call["object"]).decode("utf-8")))
        elif case == "label-clone":
            lab = L.verification_label(L.structured_clone(r["receipt"]))
        elif case == "stringify-consumption":
            L.json_stringify({"status": r["status"], "receipt": r["receipt"], "sceneSha256": r["sceneSha256"]})
            return outcome("ok")
        elif case == "stringify-admission":
            ev = r["receipt"].facts().get("evidence")
            assert ev is not None
            ev.to_json()
            return outcome("ok")
        else:
            raise ValueError(case)
    except L.ApiTypeError:
        return outcome("throws", "TypeError")
    return outcome("ok", files={"label": lab.encode()})
