#!/usr/bin/env python3
"""Self-check of MUTANTS.tsv on this oracle (not on the TypeScript): each mutant of design 44 section 17.1 is emulated by a
switch of tools/lodigdm.py (or of the evaluator in tools/make_corpus.py), and every one of its killers that is a row of this
corpus is re-evaluated; the mutant is killed iff every such killer's outcome (bytes or verdict) differs from the stored one.
Killers outside the corpus (T-01, T-03, oracles-lod:X02) are listed as not checkable here.

    python -I -B tools/mutants_check.py [CORPUS_DIR]
"""
import importlib.util
import os
import sys

sys.dont_write_bytecode = True
HERE = os.path.dirname(os.path.abspath(__file__))


def _load(name, path):
    spec = importlib.util.spec_from_file_location(name, path)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


MC = _load("make_corpus", os.path.join(HERE, "make_corpus.py"))
G = MC.G

SWITCH = {
    "L01": ("E", "view_core"), "L02": ("E", "coreview_enriched"), "L03": ("E", "suggest_core"), "L04": ("E", "coresuggest_enriched"),
    "L05": ("E", "map_core"), "L06": ("E", "coremap_enriched"), "L07": ("M", "direct_only"), "L08": ("M", "same_intent"),
    "L09": ("M", "hull_eligible"), "L10": ("M", "one_leaf"), "L11": ("M", "agg_needs_flag"), "L12": ("M", "no_vis_collapsed"),
    "L13": ("M", "hidden_blocks"), "L14": ("M", "no_assemble"), "L15": ("M", "skip_overlap"), "L16": ("M", "label"),
    "L17": ("M", "proj_hash"), "L18": ("M", "first_visit"), "L19": ("M", "ge"), "L20": ("M", "cascade"), "L21": ("M", "edge_endpoint"),
    "L22": ("M", "filter_hidden"), "L23": ("M", "level_range"), "L24": ("M", "level_late"), "L25": ("M", "args_late"),
    "L26": ("M", "count_hulls"), "L27": ("M", "member_ge"), "L28": ("M", "work_seeded"), "L29": ("M", "no_catalog_work"),
    "L30": ("M", "init_core"), "L31": ("E", "catalog_core"), "L32": None, "L33": ("M", "no_state_bytes"), "L34": ("M", "hull_children"),
    "L35": ("M", "ca_any"), "L36": ("M", "no_args_check"), "L37": ("M", "false_overrides"), "L38": ("M", "hier_hull"),
    "L39": ("M", "hier_skip_agg"), "L40": ("M", "per_link"), "L41": ("M", "hidden_direct_only"), "L42": ("M", "hidden_skip_hull"),
    "L43": ("M", "member_visible_overrides"), "L44": ("M", "visible_unhides"), "L45": ("M", "own_hidden_listed"),
    "L46": ("M", "hidden_leafset"), "L47": ("M", "hidden_self_only"), "L48": ("M", "hidden_verify_first"), "L49": ("M", "g2_every"),
    "L50": ("M", "ignore_level"), "L51": ("M", "ignore_declared"), "L52": ("M", "no_g1"), "L53": ("M", "own_hidden_dropped"),
}


def main(argv):
    corpus = os.path.abspath(argv[0]) if argv else MC.CORPUS
    MC.CORPUS = corpus
    rows = {}
    with open(os.path.join(corpus, "EXPECT.tsv"), encoding="utf-8") as fh:
        hdr = fh.readline().rstrip("\n").split("\t")
        for ln in fh:
            c = dict(zip(hdr, ln.rstrip("\n").split("\t")))
            rows[c["id"]] = c
    stored = {}

    def outcome(r):
        res = MC.evaluate(r)
        return ("err", res[1]) if res[0] == "err" else ("ok", G.sha(res[2]))

    gen_done = set()

    def ensure_inputs(rid):
        if rid.startswith("LL") and rid not in gen_done:
            MC.generate(rid)
            gen_done.add(rid)

    def base(rid):
        if rid not in stored:
            ensure_inputs(rid)
            r = rows[rid]
            if r["error"] != "-":
                stored[rid] = ("err", r["error"])
            else:
                stored[rid] = ("ok", G.sha(MC.rd(r["expected"]))) if not r["expected"].startswith("generated/") else outcome(r)
        return stored[rid]

    killed, failed, partial = 0, [], []
    with open(os.path.join(corpus, "MUTANTS.tsv"), encoding="utf-8") as fh:
        fh.readline()
        muts = [ln.rstrip("\n").split("\t") for ln in fh if ln.strip()]
    for mid, rule, killers in muts:
        ks = killers.split(",")
        here = [k for k in ks if k in rows]
        elsewhere = [k for k in ks if k not in rows]
        sw = SWITCH[mid]
        if sw is None or not here:
            print("%s  not checkable here (killers %s)" % (mid, killers))
            partial.append(mid)
            continue
        for k in here:
            base(k)
        where, key = sw
        target = MC.EMUT if where == "E" else G.MUT
        target[key] = True
        MC.MUT_SIGNED = key == "level_range"
        try:
            res = {k: outcome(rows[k]) for k in here}
        finally:
            target.clear()
            MC.MUT_SIGNED = False
        survivors = [k for k in here if res[k] == stored[k]]
        if survivors:
            failed.append(mid)
            print("%s  SURVIVES on %s" % (mid, ",".join(survivors)))
        else:
            killed += 1
            print("%s  killed by %s%s" % (mid, ",".join(here), ("  (not checkable here: %s)" % ",".join(elsewhere)) if elsewhere else ""))
    print("%d of %d mutants killed by every corpus killer; %d not checkable here; %d survive" % (killed, len(muts), len(partial), len(failed)))
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
