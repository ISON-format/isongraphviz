#!/usr/bin/env python3
"""Cross-checks this author's minimal IGS/1 verifier (igdmlib.verify_core_scene) against the frozen V1a dist.

python tools/crosscheck_v1a.py <scene-core dist/index.js>
For every verify-scene row: the input itself (V1a must answer UNSUPPORTED_EXTENSION for an igs-igdm/1 scene, or exactly the row's
expectation for a delegated row), and the step-4 projection (dist verdict must equal igdmlib's). Writes nothing in the corpus.
"""
import json
import os
import subprocess
import sys
import tempfile

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import igdmlib as L  # noqa: E402
import runner  # noqa: E402

ROOT = runner.ROOT


def _pure_nest(v):
    d = 0
    while isinstance(v, list) and len(v) <= 1:
        d += 1
        if not v:
            return d
        v = v[0]
    return None


def canon_deep(obj):
    """canon_bytes, with x- values made only of nested empty arrays (rows V67-V75) written by text to stay off the C stack."""
    subst = {}
    stack = [obj]
    while stack:
        x = stack.pop()
        if isinstance(x, dict):
            for k in list(x):
                d = _pure_nest(x[k]) if k.startswith("x-") else None
                if d is not None and d > 100:
                    tok = f"__DEEP{len(subst)}__"
                    subst[tok], x[k] = d, tok
                else:
                    stack.append(x[k])
        elif isinstance(x, list):
            stack.extend(x)
    b = L.canon_bytes(obj)
    for tok, d in subst.items():
        b = b.replace(f'"{tok}"'.encode(), b"[" * d + b"]" * d)
    return b


def main(dist):
    rows = [ln.split("\t") for ln in open(os.path.join(ROOT, "EXPECT.tsv"), encoding="utf-8").read().split("\n")[1:-1]]
    tmp = tempfile.mkdtemp()
    jobs = []
    for r in rows:
        if r[2] != "verify-scene":
            continue
        call = json.loads(runner.rd(r[3]))
        data = runner.rd(call["scene"])
        try:
            s = json.loads(data)
        except RecursionError:
            s = L._json_iter(data.decode("utf-8"))
        except ValueError:
            s = None
        r = r + [not (isinstance(s, dict) and s.get("extensions") == ["igs-igdm/1"])]
        jobs.append((r[0], "input", os.path.join(ROOT, call["scene"]), r))
        if s is None:
            continue
        if not isinstance(s, dict) or s.get("extensions") != ["igs-igdm/1"]:
            continue
        proj = {k: v for k, v in s.items() if k not in ("extensions", "enrichments", "groups", "layout_intent")}
        try:
            proj["nodes"] = [{k: v for k, v in n.items() if k not in L.RESERVED_OBJ} for n in s["nodes"]]
            proj["edges"] = [{k: v for k, v in e.items() if k not in L.RESERVED_OBJ} for e in s["edges"]]
            pb = canon_deep(proj)
        except (L.IgsError, KeyError, TypeError):
            continue
        p = os.path.join(tmp, f"{r[0]}.proj.json")
        open(p, "wb").write(pb)
        jobs.append((r[0], "projection", p, r))
    out = subprocess.run(["node", os.path.join(ROOT, "tools", "v1a.mjs"), dist, "verify", *[j[2] for j in jobs]],
                         check=True, capture_output=True, text=True).stdout.splitlines()
    bad = 0
    for (rid, kind, path, r), line in zip(jobs, out):
        dist_v = line.split("\t")[1]
        if kind == "projection":
            try:
                L.verify_core_scene(open(path, "rb").read())
                mine = "ok"
            except L.IgsError as e:
                mine = f"{e.code}/{e.reason or '-'}"
            if mine != dist_v:
                bad += 1
                print("MISMATCH projection", rid, "dist", dist_v, "model", mine)
        else:
            delegated = r[-1]
            exp = "ok" if r[4] == "ok" else f"{r[5]}/{r[7] if r[7] != '-' else '-'}"
            if delegated and dist_v != exp:
                bad += 1
                print("MISMATCH delegated", rid, "dist", dist_v, "expected", exp)
            if not delegated and r[4] == "ok" and dist_v != "UNSUPPORTED_EXTENSION/-" and dist_v != "ok":
                print("note", rid, dist_v)
    print(len(jobs), "dist verdicts compared;", bad, "mismatches")
    return bad


if __name__ == "__main__":
    sys.exit(1 if main(sys.argv[1]) else 0)
