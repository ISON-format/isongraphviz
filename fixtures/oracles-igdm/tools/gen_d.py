#!/usr/bin/env python3
"""Group D (design 11.3): seeded differential tier, not part of the frozen expected files.

python tools/gen_d.py <seed> [count]     prints one line per disagreement and a summary; writes nothing
Each case mutates one of the three base documents (hint document, receipt, policy file) with edits drawn from a hazard alphabet
(post-Unicode-15.0 digits included), then compares Ext's reader (reference CPython) with this author's port on (code, step).
"""
import os
import random
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import igdmlib as L  # noqa: E402
import runner  # noqa: E402
import extref as X  # noqa: E402

ALPHA = ["0", "1", "9", "_", ".", "e", "E", "+", "-", "i", "n", "f", "a", "t", "y", " ", "\t", '"', "\\", ":", "#", "|", "~",
         "\u0663", "\uff11", "\xa0", "\x1c", "\x1f", "\x85", "\ufeff", "\u2028", "\U00010d40", "\U0001ccf0", "\U0001F600", "\uff5e",
         "\u03a3", "\r", "\n", "---", "null", "true", "false", "i:", "s:", "x-"]
BASES = [("hints", "ext/86c463f/vectors/igdc1/hints/ok--node-hints-full-row.igdc.ison"),
         ("receipt", "ext/86c463f/vectors/igar1/receipts/ok--with-igdc.igar.ison"),
         ("policy", "ext/86c463f/vectors/igar1/policies/accept.policy.ison")]


def mutate(rng, text):
    for _ in range(rng.randint(1, 3)):
        k = rng.randrange(5)
        if k == 0:                                  # replace a token
            toks = [i for i, c in enumerate(text) if c == " "]
            if toks:
                i = rng.choice(toks) + 1
                j = text.find(" ", i)
                j = len(text) if j < 0 else min(j, text.find("\n", i) if text.find("\n", i) >= 0 else len(text))
                text = text[:i] + "".join(rng.choice(ALPHA) for _ in range(rng.randint(1, 4))) + text[j:]
        elif k == 1:                                # insert characters
            i = rng.randrange(len(text) + 1)
            text = text[:i] + rng.choice(ALPHA) + text[i:]
        elif k == 2:                                # delete a character
            i = rng.randrange(len(text))
            text = text[:i] + text[i + 1:]
        elif k == 3:                                # swap two lines
            lines = text.split("\n")
            a, b = rng.randrange(len(lines)), rng.randrange(len(lines))
            lines[a], lines[b] = lines[b], lines[a]
            text = "\n".join(lines)
        else:                                       # quote or unquote a token
            text = text.replace(' "', " ", 1) if rng.random() < 0.5 else text.replace(" ", ' "', 1).replace(" ", '" ', 1)
    return text


def mine(kind, data):
    try:
        {"hints": L.read_hint_set, "receipt": L.inspect_receipt, "policy": L.policy_from_ison}[kind](data)
        return ("ok",)
    except L.IgdmError as e:
        return ("reject", e.code, e.step)


def main(seed, count):
    rng = random.Random(seed)
    bases = [(k, runner.rd(p).decode("utf-8")) for k, p in BASES]
    bad = crash = 0
    for n in range(count):
        kind, text = rng.choice(bases)
        doc = mutate(rng, text)
        data = doc.encode("utf-8", "surrogatepass")
        ext = {"hints": X.hints, "receipt": X.receipt, "policy": X.policy}[kind](data)
        m = mine(kind, data)
        if ext[0] == "crash":
            crash += 1
            print(f"seed {seed} case {n} {kind}: Ext crash {ext[1]}; port {m}")
            continue
        if ext[:3] != m[:3]:
            bad += 1
            print(f"seed {seed} case {n} {kind}: Ext {ext[:3]} port {m}  doc={doc!a:.300}")
    print(f"seed {seed}: {count} cases, {bad} disagreements, {crash} Ext crashes")
    return bad


if __name__ == "__main__":
    sys.exit(1 if main(int(sys.argv[1]), int(sys.argv[2]) if len(sys.argv) > 2 else 2000) else 0)
