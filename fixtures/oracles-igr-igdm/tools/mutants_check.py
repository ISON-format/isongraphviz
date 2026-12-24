#!/usr/bin/env python3
"""Sensitivity check of the corpus (an oracle-author courtesy, not the renderer-core mutation harness of design 41
section 9.1): for every mutant of MUTANTS.tsv whose change can be expressed in the Python reference (tools/igr2.py,
flag igr2.MUT), apply it and recompute every corpus row listed as its killer; each listed row killer must change
its outcome (bytes or error).  T-ids are inline tests of the implementation and are not checked here.

Design 45 rev 4 section 9.7 step 5 (renderer-core step 4b): the killer lists of MUTANTS.tsv are first corrected
by ERRATA.tsv (`killers: remove <ids>`, `killers: add <ids>`, and `retired`, which takes the subject out of the
check; its MUTANTS.tsv line stays as it is); the design-only claim on GI03 is dropped (GI03 is retired, RT-01;
ER-05 makes GI08 a listed N33 killer); N57, N61, N62 are not modelled (the reference has no chain bound and reads
no forged index).  The initialEnrichedState mutants N31-N34 and N49-N56, N58-N60 apply to the step-4b function
initial_enriched_state_4b, which make_corpus.compute uses for every initial and a11y row not in RETIRED.tsv.

Usage (from the corpus directory):   python tools/mutants_check.py        exit 0 iff every modelled killer kills.
"""
import os, sys

sys.dont_write_bytecode = True
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import igr2 as R                                        # noqa: E402
import make_corpus as MC                                # noqa: E402

# mutants whose change lives outside what the Python reference models (inline-test killers only)
NOT_MODELLED = {"N19", "N25", "N36", "N37", "N44", "N45", "N46", "N47", "N48", "N57", "N61", "N62"}


def errata():
    """ERRATA.tsv corrections to MUTANTS.tsv: mutant -> list of (correction, ids)."""
    path = os.path.join(MC.CORPUS, "ERRATA.tsv")
    out = {}
    if not os.path.exists(path):
        return out
    lines = open(path, encoding="utf-8").read().split("\n")
    assert lines[0] == "id\tfile\tsubject\tcorrection\treason", "ERRATA.tsv header"
    for ln in lines[1:]:
        if not ln:
            continue
        eid, f, subject, corr, _reason = ln.split("\t")
        if f != "MUTANTS.tsv":
            continue
        if corr == "retired":
            out.setdefault(subject, []).append(("retired", []))
            continue
        kind, _, ids = corr.partition(" ")
        assert kind == "killers:", f"{eid}: unknown correction {corr!r}"
        op, _, ids = ids.partition(" ")
        assert op in ("remove", "add"), f"{eid}: unknown correction {corr!r}"
        out.setdefault(subject, []).append((op, [x for x in ids.split(",") if x]))
    return out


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
    corr = errata()
    listed = {ln.split("\t")[0] for ln in lines if ln}
    assert set(corr) <= listed, f"ERRATA.tsv names mutants MUTANTS.tsv does not list: {sorted(set(corr) - listed)}"
    bad = checked = 0
    for ln in lines:
        if not ln:
            continue
        mid, rule, killers = ln.split("\t")
        kl = killers.split(",")
        retired = False
        for op, ids in corr.get(mid, []):
            if op == "retired":
                retired = True
            elif op == "remove":
                assert all(x in kl for x in ids), f"{mid}: ERRATA removes a killer that is not listed"
                kl = [x for x in kl if x not in ids]
            else:
                assert not any(x in kl for x in ids), f"{mid}: ERRATA adds a killer that is already listed"
                kl = kl + ids
        if retired:
            print(f"{mid}: retired by ERRATA.tsv (not checked)")
            continue
        killers = ",".join(kl)
        ks = [k for k in kl if not k.startswith("T-")]
        assert all(k in rows for k in ks), f"{mid}: a killer is not a row"
        assert not any(k in MC.RETIRED_IDS for k in ks), f"{mid}: a retired row is still a listed killer"
        if mid in NOT_MODELLED:
            print(f"{mid}: not modelled (killers {killers})")
            continue
        R.MUT.clear()
        R.MUT.add(mid)
        res = []
        checked += 1
        for k in ks:
            try:
                o = MC.outcome(rows[k], MC.compute(rows[k]))
            except Exception as e:          # a crash of the mutated reference counts as a change
                o = ("crash", repr(e))
            killed = o != base[k]
            res.append(f"{k}={'killed' if killed else 'SURVIVES'}")
            if not killed:
                bad += 1
        R.MUT.clear()
        print(f"{mid}: " + ", ".join(res))
    print(f"{checked} modelled mutants checked; " + ("all listed row killers kill" if bad == 0 else f"{bad} listed row killer(s) do not kill"))
    sys.exit(1 if bad else 0)


if __name__ == "__main__":
    main()
