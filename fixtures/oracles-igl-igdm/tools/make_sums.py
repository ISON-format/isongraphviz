#!/usr/bin/env python3
"""Rewrites SHA256SUMS over every file of the corpus except tools/ and SHA256SUMS itself
('<sha256> *<relative path>', paths sorted by UTF-8 bytes), as fixtures/oracles-igl/tools/make_sums.py does.

Usage (from the repository root): python fixtures/oracles-igl-igdm/tools/make_sums.py [--out DIR]"""
import hashlib, os, sys

sys.dont_write_bytecode = True
OUT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def main():
    out = OUT
    args = sys.argv[1:]
    if args[:1] == ["--out"] and len(args) == 2:
        out = os.path.abspath(args[1])
    elif args:
        sys.exit("usage: make_sums.py [--out DIR]")
    files = []
    for root, dirs, names in os.walk(out):
        if os.path.relpath(root, out) == ".":
            dirs[:] = [d for d in dirs if d != "tools"]
        dirs[:] = [d for d in dirs if d != "__pycache__"]
        for n in names:
            rel = os.path.relpath(os.path.join(root, n), out).replace(os.sep, "/")
            if rel != "SHA256SUMS":
                files.append(rel)
    files.sort(key=lambda r: r.encode("utf-8"))

    def digest(rel):
        with open(os.path.join(out, rel), "rb") as f:
            return hashlib.sha256(f.read()).hexdigest()
    lines = "".join("%s *%s\n" % (digest(r), r) for r in files)
    with open(os.path.join(out, "SHA256SUMS"), "wb") as f:
        f.write(lines.encode("utf-8"))
    print(len(files), "files")


if __name__ == "__main__":
    main()
