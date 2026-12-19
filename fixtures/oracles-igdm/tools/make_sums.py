#!/usr/bin/env python3
"""Rewrites SHA256SUMS over every file of the corpus (tools/ included, __pycache__ and SHA256SUMS itself excluded),
'<sha256> *<relative path>', paths in UTF-8 byte order. Verify with `sha256sum -c SHA256SUMS` from this directory."""
import hashlib
import os

OUT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def main():
    files = []
    for root, dirs, names in os.walk(OUT):
        dirs[:] = [d for d in dirs if d != "__pycache__"]
        for n in names:
            rel = os.path.relpath(os.path.join(root, n), OUT).replace(os.sep, "/")
            if rel != "SHA256SUMS":
                files.append(rel)
    files.sort(key=lambda r: r.encode("utf-8"))
    lines = "".join("%s *%s\n" % (hashlib.sha256(open(os.path.join(OUT, r), "rb").read()).hexdigest(), r) for r in files)
    with open(os.path.join(OUT, "SHA256SUMS"), "wb") as f:
        f.write(lines.encode("utf-8"))
    print(len(files), "files; corpus digest sha256(SHA256SUMS) =", hashlib.sha256(lines.encode("utf-8")).hexdigest())


if __name__ == "__main__":
    main()
