#!/usr/bin/env python3
"""Mutant self-check (design 11.4): runs every row of EXPECT.tsv through igdmlib with one mutant switched on and records which rows
fail. A row fails when status, code, step or reason differ, when field differs on a row with field_claimed = yes, or when any
expected file differs. Also runs the unmutated model first: every row must pass. Rewrites MUTANTS.tsv.

python tools/mutants.py
"""
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import igdmlib as L  # noqa: E402
import runner  # noqa: E402

ROOT = runner.ROOT
MUTANTS = [
    ("M01", "integers read into number", "5.2 P6"), ("M02", "ison-ts quoting rule (-?\\d+(\\.\\d+)? only)", "5.3 W5"),
    ("M03", "float row-sort key String(number)", "5.3 W4"), ("M04", "default TextDecoder (BOM stripped)", "5.1"),
    ("M05", "no CR check", "5.1"), ("M06", "summary detected after re-emission (wrong step)", "5.2 P5, 5.5"),
    ("M07", "repeated column not refused", "5.5"), ("M08", "typed declaration type not lower-cased", "5.2 P4"),
    ("M09", "no 4,300-digit limit", "5.2 P6"), ("M10", "JavaScript \\s in the identifier rule", "5.6"),
    ("M11", "UTF-16 order in semantic comparisons", "5.6, 6.9"), ("M12", "twins not checked across members", "5.6"),
    ("M13", "undirected endpoint check off", "5.6"), ("M14", "float repr exponent threshold at 1e-6 (JavaScript's)", "5.3 W5"),
    ("M15", "predicate F without underscores or Unicode digits", "5.3"), ("M16", "R5 after R0 (unpinned bytes parsed)", "5.8"),
    ("M17", "R3 checks the hint document in one direction only", "5.8"), ("M18", "rejection receipt policy-fit", "5.8 R4"),
    ("M19", "admission status changes a scene byte", "7, Law 2"), ("M20", "extensions/enrichments emitted with no hint document", "6.12"),
    ("M21", "a V1a field touched by the build (label replaced by display_label)", "6.12"), ("M22", "rank as a JSON number", "6.5, 6.7"),
    ("M23", "verified label without authorization", "7, Law 4"), ("M24", "B1 skipped", "8"), ("M25", "unresolved member accepted", "8 B3"),
    ("M26", "collapse exclusivity unchecked", "8 B4"), ("M27", "group members unsorted / file-ordered", "6.9"),
    ("M28", "x- token mapped into a closed role", "6.7, 6.10"), ("M29", "IGDC null mapped to an explicit default (selectable: true)", "6.2, OD-10"),
    ("M30", "not_carried omitted", "7 (b), 6.8"), ("M31", "predicate F using \\p{Nd} (engine Unicode)", "5.0, 5.3"),
    ("M32", "C1 checks as global phases", "5.5"), ("M33", "C3 groups in file order", "5.7"), ("M34", "lone surrogate accepted by parseId", "5.6"),
    ("M35", "admission fields serialized into the record", "7 (b), OD-11"), ("M36", "pins taken from the per-input data", "3.1"),
    ("M37", "hint document parsed before step A under authorized-only", "8"), ("M38", "x- key accepted in EnrichmentRecord", "6.6, 6.11"),
    ("M39", "extensions: [] reported as UNSUPPORTED_EXTENSION", "6.11"), ("M40", "pin names compared with JavaScript \\S", "5.8 R5"),
    ("M41", "verificationLabel accepts an unbranded look-alike object", "7 (a)"), ("M42", "JSON.stringify of an EnrichmentReceipt/TrustedAdmission succeeds", "5.8, 7"),
    ("M43", "structuredClone yields an object a branded API accepts", "5.8, 7"), ("M44", "hint bytes hashed (step A) before the byte budget", "8 step H"),
    ("M45", "build-time pin names taken from the pin file", "11.1"),
    ("D01", "oracle-added: predicate F maps U+001C-U+001F to a space, as the 5.3 text says (CPython float() does not)", "5.3, AMBIGUITIES A-01"),
    ("D02", "oracle-added: field line stripped of PYSPACE before T1 (ison-py tokenizes the raw line)", "5.2 P4, AMBIGUITIES A-02"),
    ("D03", "oracle-added (rev 4, F-02): W3 writes each declaration's own type for a repeated column", "5.3 W3 rev 4"),
    ("D04", "oracle-added (F-03): vocabulary membership by JavaScript object lookup (Object.prototype names are members)", "5.5, 5.8"),
    ("D05", "oracle-added (F-01): depth of x- values not checked (deep nesting reaches recursive canonicalization)", "6.11 step 1/4, AMBIGUITIES A-27"),
    ("D06", "oracle-added (rev 5): step 1a skips the objects the step-4 projection removes (interaction, groups, layout_intent)", "6.11 step 1a"),
    ("D07", "oracle-added (rev 5): step 1a runs after steps 2 and 3", "6.11 step 1a"),
    ("D08", "oracle-added (rev 5): step 1a also checks x- values inside EnrichmentRecord", "6.11 step 1a, step 2"),
    ("D09", "oracle-added (rev 5): no domain check on x- values (null, negative, fractional accepted)", "6.11 step 1a"),
]
SUFFIX = {"scene.json": "scene", "record.json": "record", "receipt.json": "receipt", "core.json": "core", "model.json": "model",
          "value.json": "value", "label.txt": "label"}


def load_rows():
    lines = open(os.path.join(ROOT, "EXPECT.tsv"), encoding="utf-8").read().split("\n")[:-1]
    cols = lines[0].split("\t")
    rows = []
    for ln in lines[1:]:
        r = dict(zip(cols, ln.split("\t")))
        r = {k: (None if v == "-" else v) for k, v in r.items()}
        files = {}
        for p in (r["expected"] or "").split(","):
            if p:
                files[SUFFIX[p.split(".", 1)[1]]] = runner.rd(p)
        r["files"] = files
        r["call_obj"] = json.loads(runner.rd(r["call"]))
        rows.append(r)
    return rows


def fails(r, out):
    if tuple(runner.tsv(out[k]) for k in ("status", "code", "step", "reason")) != tuple(r[k] or "-" for k in ("status", "code", "step", "reason")):
        return True
    if r["field_claimed"] == "yes" and runner.tsv(out["field"]) != (r["field"] or "-"):
        return True
    return out["files"] != r["files"]


def run_all(rows):
    bad = []
    for r in rows:
        try:
            out = runner.evaluate(r["call_obj"])
        except Exception as e:  # noqa: BLE001  (a crash under a mutant is a kill)
            out = {"status": "crash:" + type(e).__name__, "code": None, "step": None, "reason": None, "field": None, "files": {}}
        if fails(r, out):
            bad.append(r["id"])
    return bad


def main():
    rows = load_rows()
    L.MUT.clear()
    base = run_all(rows)
    print("unmutated failures:", len(base), base[:10])
    if base:
        return 1
    out = ["mutant\trule\tdesign\tkilled_by_rows\texample_rows"]
    survivors = []
    for mid, rule, sec in MUTANTS:
        L.MUT.clear()
        L.MUT.add(mid)
        killed = run_all(rows)
        L.MUT.clear()
        if not killed:
            survivors.append(mid)
        out.append(f"{mid}\t{rule}\t{sec}\t{len(killed)}\t{','.join(killed[:12])}")
        print(mid, len(killed), killed[:6])
    with open(os.path.join(ROOT, "MUTANTS.tsv"), "wb") as f:
        f.write(("\n".join(out) + "\n").encode("utf-8"))
    print("killed", len(MUTANTS) - len(survivors), "of", len(MUTANTS), "survivors", survivors)
    return 0


if __name__ == "__main__":
    sys.exit(main())
