#!/usr/bin/env python3
"""Mutant-killer check of MUTANTS.tsv (design 43 rev 2 section 18.1) against the Python reference.

    python -I -B tools/mutants_check.py

For every mutant J01-J62 that the reference can express (igdm_svg.MUT), every killer of MUTANTS.tsv that is a
row of this corpus (or `oracles-svg:U06`) must change its outcome when the mutant is switched on: a document
row's bytes, error or fidelity (and, for tier both, the subject's svg() bytes or probe().fidelity), a reader
row's verdict or readout, a subject row's script results.  Killers that are inline tests (T-nn) are not
modelled here and are reported as such; so are J54, J55, J61, J62, whose only killers are inline tests.
Writes nothing.
"""
import importlib.util
import os
import sys

sys.dont_write_bytecode = True
HERE = os.path.dirname(os.path.abspath(__file__))
CORPUS = os.path.dirname(HERE)


def _load(name, path):
    spec = importlib.util.spec_from_file_location(name, path)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


MC = _load("make_corpus_for_mutants", os.path.join(HERE, "make_corpus.py"))
G = MC.G
NOT_MODELLED = {"J54", "J55", "J61", "J62"}


def outcome(rid, rows, ctx):
    if rid == "oracles-svg:U06":
        return [MC.SVG.cjb(G.svg_manifest(h)) == MC.rd(f"../oracles-svg/json/U06.{h}.manifest.json") for h in ("headless", "dom")]
    r = rows[rid]
    if r["group"] in ("SU",):
        return MC.eval_su(r, ctx)
    if r["group"] == "SR":
        return MC.eval_sr(r, ctx)
    res = MC.eval_doc(r, ctx)
    return (res["core"], res.get("subject"))


def main():
    ctx, rows_l, _results, _cross, rep = MC.build_all()
    if rep:
        print("baseline is not clean:", *rep, sep="\n  ")
        return 1
    rows = {r["id"]: r for r in rows_l}
    with open(os.path.join(HERE, "mutants.in"), encoding="utf-8") as fh:
        table = [l.split("\t") for l in fh.read().split("\n") if l and not l.startswith("#")]
    failed = 0
    for jid, rule, killers in table:
        ks = killers.split(",")
        corpus_k = [k for k in ks if not k.startswith("T-")]
        inline_k = [k for k in ks if k.startswith("T-")]
        if jid in NOT_MODELLED:
            print(f"{jid}: not modelled in Python (killers {killers} are inline tests)")
            continue
        base = {k: outcome(k, rows, ctx) for k in corpus_k}
        G.MUT.clear()
        G.MUT.add(jid)
        try:
            got = {}
            for k in corpus_k:
                try:
                    got[k] = outcome(k, rows, ctx)
                except Exception as e:                       # a crash of the mutated reference also changes the outcome
                    got[k] = ("exception", type(e).__name__, str(e))
        finally:
            G.MUT.clear()
        alive = [k for k in corpus_k if got[k] == base[k]]
        if alive:
            failed += 1
        extra = f"; inline killers not modelled: {','.join(inline_k)}" if inline_k else ""
        print(f"{jid}: {'KILLED' if not alive else 'SURVIVES ' + ','.join(alive)} by {','.join(corpus_k)}{extra}")
    print("all modelled mutants killed by all their corpus killers" if not failed else f"{failed} mutant(s) survive a listed killer")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
