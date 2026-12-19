#!/usr/bin/env python3
"""Vendors the Ext vectors of design 11.1 into ext/86c463f/ (verbatim copy, then PROVENANCE.md and VENDOR.sha256).

python tools/vendor_ext.py <isongraph-ext clone at 86c463f>
The clone is only read (git rev-parse / git describe for the pins); nothing in it is modified.
"""
import hashlib
import os
import shutil
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DEST = os.path.join(ROOT, "ext", "86c463f")
COMMIT = "86c463f80e4fe223c81bd6a9eadf6a8b7cfec860"
PINS = {  # design 11.1 table
    "vectors/igdc1": ("ba1ac814fb5500a4857b520d7bcdd97d688b7ab3", "bf92f4838443301896bd51714500a0ba90fc2e44253a367ca42707e83a29fed4"),
    "vectors/igar1": ("16238674c498302b8925f14430175b0cd69770bc", "ea408cb2fd2c29056a45ce7b7a20ba849ed186ff2ff75a8ec95b5170055a4d59"),
    "vectors/igs-addr": ("68a9751da3251a988780a3ddbaba6215d0607ab2", "469a9cb4c4a7c81e2d9d08ae58a0b44166eafe6c4a8be85186804e5dd0ee5e73"),
}
IGDM1_TREE = "ef46768c234fef34d19e9ea050dbc60e3adf49ad"
LICENSE_SHA = "1f64d3ac0020110d5db3f228d97de760c265213a04a4d7a9cdc259c1759aab28"


def git(clone, *a):
    return subprocess.run(["git", "-C", clone, *a], check=True, capture_output=True, text=True).stdout.strip()


def sha(p):
    return hashlib.sha256(open(p, "rb").read()).hexdigest()


def main(clone):
    assert git(clone, "rev-parse", "HEAD") == COMMIT, "clone is not at the pinned commit"
    describe = git(clone, "describe", "--tags")
    assert git(clone, "rev-parse", "HEAD:vectors/igdm1") == IGDM1_TREE
    if os.path.exists(DEST):
        shutil.rmtree(DEST)
    counts = {}
    for d, (tree, sums) in PINS.items():
        assert git(clone, "rev-parse", f"HEAD:{d}") == tree, d
        tracked = git(clone, "ls-tree", "-r", "--name-only", "HEAD", d).splitlines()
        for rel in tracked:
            src = os.path.join(clone, rel)
            dst = os.path.join(DEST, rel)
            os.makedirs(os.path.dirname(dst), exist_ok=True)
            shutil.copyfile(src, dst)
            assert git(clone, "hash-object", rel) == git(clone, "rev-parse", f"HEAD:{rel}"), f"working copy differs from the commit: {rel}"
        assert sha(os.path.join(DEST, d, "SHA256SUMS")) == sums, d
        counts[d] = len(tracked)
        # each Ext SHA256SUMS verifies over the copied files
        for line in open(os.path.join(DEST, d, "SHA256SUMS"), encoding="utf-8").read().splitlines():
            h, name = line[:64], line[64:].lstrip(" *")
            assert sha(os.path.join(DEST, d, name)) == h, (d, name)
    shutil.copyfile(os.path.join(clone, "LICENSE"), os.path.join(DEST, "LICENSE"))
    assert sha(os.path.join(DEST, "LICENSE")) == LICENSE_SHA
    files = []
    for root, _dirs, names in os.walk(DEST):
        for n in names:
            rel = os.path.relpath(os.path.join(root, n), DEST).replace(os.sep, "/")
            if rel not in ("VENDOR.sha256", "PROVENANCE.md"):
                files.append(rel)
    files.sort(key=lambda r: r.encode("utf-8"))
    with open(os.path.join(DEST, "VENDOR.sha256"), "wb") as f:
        f.write("".join(f"{sha(os.path.join(DEST, r))} *{r}\n" for r in files).encode("utf-8"))
    total = sum(counts.values())
    prov = f"""# Vendored Ext vectors (V1b, design 39 section 11.1)

- Source: https://github.com/ISON-format/isongraph-ext (public, MIT; LICENSE copied alongside)
- Revision: commit {COMMIT} (`git describe`: `{describe}`); no `v0.5.0` tag exists at vendoring time (OD-6)
- Content pins (git trees at that commit): vectors/igdc1 = {PINS['vectors/igdc1'][0]}; vectors/igar1 = {PINS['vectors/igar1'][0]}; vectors/igs-addr = {PINS['vectors/igs-addr'][0]}; vectors/igdm1 = {IGDM1_TREE} (identical to the v0.4.1 copy in packages/scene-core/test/fixtures/ext/v0.4.1; not copied again)
- Ext SHA256SUMS digests (each verified over the copied files): vectors/igdc1 {PINS['vectors/igdc1'][1]}; vectors/igar1 {PINS['vectors/igar1'][1]}; vectors/igs-addr {PINS['vectors/igs-addr'][1]}
- Copied: {total} files (vectors/igdc1 {counts['vectors/igdc1']}, vectors/igar1 {counts['vectors/igar1']}, vectors/igs-addr {counts['vectors/igs-addr']}, each count including that set's SHA256SUMS), plus LICENSE (sha256 {LICENSE_SHA}); sha256 of every copied file in VENDOR.sha256
- Reference interpreter for parity: CPython 3.12 (unicodedata 15.0.0), ison-py 1.2.0 (OD-14)
- Use: offline fixtures only. No Ext package, import or runtime dependency. Not modified.
- Location: design 11.1 names packages/igdm-core/test/fixtures/ext/86c463f/; the oracle author may write only under fixtures/oracles-igdm/, so this copy lives here and the implementation copies it byte for byte (VENDOR.sha256 proves equality).
"""
    with open(os.path.join(DEST, "PROVENANCE.md"), "wb") as f:
        f.write(prov.encode("utf-8"))
    print(total, "files vendored", counts)


if __name__ == "__main__":
    main(sys.argv[1])
