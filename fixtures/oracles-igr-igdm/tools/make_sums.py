#!/usr/bin/env python3
"""Writes SHA256SUMS over every file of the corpus except tools/ and SHA256SUMS itself
('<sha256> *<relative path>', paths in UTF-8 byte order) - the practice of fixtures/oracles-igl.

Usage (from the corpus directory):   python tools/make_sums.py [--dir DIR] [--check]
--check verifies the existing SHA256SUMS instead of writing it (exit 1 on any difference or missing/extra file).
"""
import hashlib, os, sys

sys.dont_write_bytecode = True


def listing(root):
    files = []
    for d, dirs, names in os.walk(root):
        if os.path.relpath(d, root) == ".":
            dirs[:] = [x for x in dirs if x != "tools"]
        for n in names:
            rel = os.path.relpath(os.path.join(d, n), root).replace(os.sep, "/")
            if rel != "SHA256SUMS":
                files.append(rel)
    files.sort(key=lambda r: r.encode("utf-8"))
    out = []
    for r in files:
        with open(os.path.join(root, r), "rb") as f:
            out.append("%s *%s\n" % (hashlib.sha256(f.read()).hexdigest(), r))
    return "".join(out).encode("utf-8"), len(files)


def main():
    root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    if "--dir" in sys.argv:
        root = os.path.abspath(sys.argv[sys.argv.index("--dir") + 1])
    data, n = listing(root)
    path = os.path.join(root, "SHA256SUMS")
    if "--check" in sys.argv:
        with open(path, "rb") as f:
            ok = f.read() == data
        print(f"{n} files: {'OK' if ok else 'MISMATCH'}")
        sys.exit(0 if ok else 1)
    with open(path, "wb") as f:
        f.write(data)
    print(n, "files; SHA256SUMS", hashlib.sha256(data).hexdigest())


if __name__ == "__main__":
    main()
