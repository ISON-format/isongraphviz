#!/usr/bin/env python3
"""Sensitivity check of the corpus (an oracle-author courtesy, not the renderer-core mutation harness of design 41
section 9.1): for every mutant of MUTANTS.tsv whose change can be expressed in the Python reference (tools/igr2.py,
flag igr2.MUT), apply it and recompute every corpus row listed as its killer; each listed row killer must change
its outcome (bytes or error).  T-ids are inline tests of the implementation and are not checked here.

Usage (from the corpus directory):   python tools/mutants_check.py        exit 0 iff every modelled killer kills.
"""
import os, sys

sys.dont_write_bytecode = True
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import igr2 as R                                        # noqa: E402
import make_corpus as MC                                # noqa: E402

# mutants whose change lives outside what the Python reference models (inline-test killers only)
NOT_MODELLED = {"N19", "N25", "N36", "N37", "N44", "N45", "N46", "N47", "N48"}
# killer claims of design 41 section 9 that MUTANTS.tsv does not carry (AMBIGUITIES), re-checked for the record
DESIGN_ONLY = {"N33": ["GI03"]}


def main():
    MC.make_authored()
    units = []
    for rel in (MC.E("E7"), MC.RS("R4"), MC.RS("R3"), MC.RS("R2")):
        import json
        units.append(R.label_units(json.loads(MC.read_input(rel).decode("utf-8")), True))
    MC.define_rows(tuple(units))
    rows = {r["id"]: r for r in MC.ROWS}
    base = {i: MC.outcome(r, MC.compute(r)) for i, r in rows.items()}
    lines = open(os.path.join(MC.CORPUS, "MUTANTS.tsv"), encoding="utf-8").read().split("\n")[1:]
    bad = 0
    for ln in lines:
        if not ln:
            continue
        mid, rule, killers = ln.split("\t")
        ks = [k for k in killers.split(",") if not k.startswith("T-")]
        extra = DESIGN_ONLY.get(mid, [])
        if mid in NOT_MODELLED:
            print(f"{mid}: not modelled (inline-test killers {killers})")
            continue
        R.MUT.clear()
        R.MUT.add(mid)
        res = []
        for k in ks + extra:
            try:
                o = MC.outcome(rows[k], MC.compute(rows[k]))
            except Exception as e:          # a crash of the mutated reference counts as a change
                o = ("crash", repr(e))
            killed = o != base[k]
            res.append(f"{k}{'' if k in ks else '(design only)'}={'killed' if killed else 'SURVIVES'}")
            if not killed and k in ks:
                bad += 1
        R.MUT.clear()
        print(f"{mid}: " + ", ".join(res))
    print("all listed row killers kill" if bad == 0 else f"{bad} listed row killer(s) do not kill")
    sys.exit(1 if bad else 0)


if __name__ == "__main__":
    main()
