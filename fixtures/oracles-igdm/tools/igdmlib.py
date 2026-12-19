#!/usr/bin/env python3
"""Independent oracle model of V1b `igs-igdm/1` (design 39-V1B-IGS-IGDM-DESIGN.md rev 2), written from the design text.

Standard library only. Nothing here imports ison-py or Ext: the reader, writer, IGDC/IGAR checks, binding, scene build and
`verifyEnrichedScene` are this author's reading of sections 5-8. Mutants (section 11.4) are switched on through MUT.
"""
from __future__ import annotations

import hashlib
import json
import re
import sys
import unicodedata

assert sys.version_info[:2] == (3, 12), "reference interpreter is CPython 3.12 (design 5.0, OD-14)"
assert unicodedata.unidata_version == "15.0.0"

MUT: set[str] = set()          # active mutant ids, e.g. {"M01"}

# ---------------------------------------------------------------------------------------------------------------- 5.0 tables
PYSPACE = frozenset(cp for cp in range(0x110000) if chr(cp).isspace())
DECIMAL = {cp: unicodedata.decimal(chr(cp)) for cp in range(0x110000) if chr(cp).isdecimal()}
LOWERS = frozenset(cp for cp in range(0x110000) if chr(cp).lower() != chr(cp))
assert (len(PYSPACE), len(DECIMAL), len(LOWERS)) == (29, 680, 1433)
# JavaScript (Node 24, Unicode 17) facts stated by the design, used only by mutants M10, M31, M40
JS_SPACE = frozenset([9, 10, 11, 12, 13, 32, 0xA0, 0x1680, *range(0x2000, 0x200B), 0x2028, 0x2029, 0x202F, 0x205F, 0x3000, 0xFEFF])
JS_ND_EXTRA = {}
for lo, hi in [(0x10D40, 0x10D49), (0x116D0, 0x116E3), (0x11BF0, 0x11BF9), (0x11DE0, 0x11DE9), (0x16130, 0x16139),
               (0x16D70, 0x16D79), (0x1CCF0, 0x1CCF9), (0x1E5F1, 0x1E5FA)]:
    for cp in range(lo, hi + 1):
        JS_ND_EXTRA[cp] = (cp - lo) % 10
assert len(JS_ND_EXTRA) == 90


def isspace_cp(cp: int) -> bool:
    return cp in PYSPACE


def pystrip(s: str) -> str:
    i, j = 0, len(s)
    while i < j and ord(s[i]) in PYSPACE:
        i += 1
    while j > i and ord(s[j - 1]) in PYSPACE:
        j -= 1
    return s[i:j]


def pyrstrip(s: str) -> str:
    j = len(s)
    while j > 0 and ord(s[j - 1]) in PYSPACE:
        j -= 1
    return s[:j]


def pysplit_ws(s: str) -> list[str]:
    out, cur = [], ""
    for ch in s:
        if ord(ch) in PYSPACE:
            if cur:
                out.append(cur)
            cur = ""
        else:
            cur += ch
    if cur:
        out.append(cur)
    return out


def pylower(s: str) -> str:
    return "".join(ch.lower() if ord(ch) in LOWERS else ch for ch in s)


# ---------------------------------------------------------------------------------------------------------------- errors
class ReaderError(Exception):
    def __init__(self, stage, kind, field, detail=""):
        super().__init__(f"{stage} {kind} {field} {detail}")
        self.stage, self.kind, self.field = stage, kind, field


class IgdmError(Exception):
    def __init__(self, code, step, reason=None, field=None):
        super().__init__(f"{code} {step} {reason} {field}")
        self.code, self.step, self.reason, self.field = code, step, reason, field


class IgsError(Exception):
    def __init__(self, code, reason=None, path=None):
        super().__init__(f"{code} {reason}")
        self.code, self.reason, self.path = code, reason, path


class ApiTypeError(Exception):
    """Models a JavaScript TypeError thrown by the API."""


class SyntaxErr(Exception):
    pass


# ---------------------------------------------------------------------------------------------------------------- 5.2 parse
class Ref:
    __slots__ = ("type", "id")

    def __init__(self, t, i):
        self.type, self.id = t, i

    def key_text(self):
        return f"Reference({self.type}:{self.id})" if self.type else f"Reference({self.id})"

    def emit(self):
        return f":{self.type}:{self.id}" if self.type else f":{self.id}"

    def __eq__(self, o):
        return isinstance(o, Ref) and (self.type, self.id) == (o.type, o.id)

    def __hash__(self):
        return hash((self.type, self.id))


class FloatCell:
    """A float with its token text kept (design 9 IsonCell)."""
    __slots__ = ("v", "text")

    def __init__(self, v, text):
        self.v, self.text = v, text


class Block:
    def __init__(self, kind, name):
        self.kind, self.name = kind, name
        self.fields: list[tuple[str, str | None]] = []   # (name, type or None)
        self.rows: list[dict] = []
        self.summary = None


_INT_RE = re.compile(r"-?[0-9]+")
_FLOAT_RE = re.compile(r"-?[0-9]+\.[0-9]+")
_HDR_PART = re.compile(r"[a-zA-Z_][a-zA-Z0-9_-]*")


def _header_lookalike(s: str) -> bool:
    if "." not in s:
        return False
    if len(pysplit_ws(s)) != 1:
        return False
    parts = s.split(".")
    return len(parts) == 2 and all(_HDR_PART.fullmatch(p) for p in parts)


def _tokenize(line: str):
    """T1: split on space and tab only; returns [(quoted, text)]."""
    toks, i, n = [], 0, len(line)
    while i < n:
        c = line[i]
        if c in " \t":
            i += 1
            continue
        if c == '"':
            i += 1
            buf = []
            while True:
                if i >= n:
                    raise SyntaxErr("unterminated quote")
                c = line[i]
                if c == "\\":
                    if i + 1 >= n:
                        raise SyntaxErr("backslash at end of line")
                    e = line[i + 1]
                    buf.append({'"': '"', "\\": "\\", "n": "\n", "t": "\t", "r": "\r", "|": "|"}.get(e, e))
                    i += 2
                    continue
                if c == '"':
                    i += 1
                    break
                buf.append(c)
                i += 1
            toks.append((True, "".join(buf)))
            continue
        j = i
        while j < n and line[j] not in " \t" and line[j] != '"':
            j += 1
        if j < n and line[j] == '"':        # a quote inside an unquoted token belongs to it
            while j < n and line[j] not in " \t":
                j += 1
        toks.append((False, line[i:j]))
        i = j
    return toks


def _value(quoted: bool, t: str):
    if quoted:
        return t
    if t == "true":
        return True
    if t == "false":
        return False
    if t in ("null", "~"):
        return None
    if _INT_RE.fullmatch(t):
        if "M09" in MUT:
            old = sys.get_int_max_str_digits()
            sys.set_int_max_str_digits(0)
            try:
                v = int(t)
            finally:
                sys.set_int_max_str_digits(old)
        else:
            try:
                v = int(t)                     # CPython's own 4,300-digit limit (P6)
            except ValueError as e:
                raise SyntaxErr(str(e))
        if "M01" in MUT:                       # integers read into a binary64 number
            f = float(v)
            return int(f) if abs(f) != float("inf") else FloatCell(f, repr(f))
        return v
    if _FLOAT_RE.fullmatch(t):
        return FloatCell(float(t), t)
    if t.startswith(":") and len(t) > 1:
        rest = t[1:]
        if ":" in rest:
            ty, i = rest.split(":", 1)
            return Ref(ty, i)
        return Ref("", rest)
    return t


def _set_nested(row: dict, name: str, v):
    if "." not in name:
        row[name] = v
        return
    parts = name.split(".")
    cur = row
    for p in parts[:-1]:
        if p not in cur or not isinstance(cur[p], dict):
            if p in cur and not isinstance(cur[p], dict):
                raise SyntaxErr("nested path conflict")
            cur[p] = {}
        cur = cur[p]
    cur[parts[-1]] = v


def parse(text: str) -> list[Block]:
    lines = text.split("\n")
    blocks, i, n = [], 0, len(lines)
    while i < n:
        s = pystrip(lines[i])
        if s == "" or s.startswith("#"):
            i += 1
            continue
        if "." not in s:
            raise SyntaxErr("invalid block header")
        kind, name = s.split(".", 1)
        b = Block(kind, name)
        i += 1
        while i < n and (pystrip(lines[i]) == "" or pystrip(lines[i]).startswith("#")):
            i += 1
        if i >= n:
            raise SyntaxErr("missing field definitions")
        for quoted, tok in _tokenize(pystrip(lines[i]) if "D02" in MUT else lines[i]):   # A-02: T1 on the unstripped line
            if ":" in tok and not quoted:
                fname, ftype = tok.split(":", 1)
                ftype = ftype if "M08" in MUT else pylower(ftype)
                b.fields.append((fname, ftype))
            else:
                b.fields.append((tok, None))
        i += 1
        while i < n:
            raw = lines[i]
            s = pystrip(raw)
            if s == "" or _header_lookalike(s):
                break
            if s.startswith("#"):
                i += 1
                continue
            if s.startswith("---") and "M06" not in MUT:
                i += 1
                while i < n:
                    s2 = pystrip(lines[i])
                    if s2 == "":
                        break
                    if s2.startswith("#"):
                        i += 1
                        continue
                    b.summary = s2
                    i += 1
                    break
                continue
            if s.startswith("---") and "M06" in MUT:      # mutant: '---' line ignored, summary line parsed as a row
                i += 1
                continue
            toks = _tokenize(raw)
            for k, (q, t) in enumerate(toks):
                if not q and t.startswith("#"):
                    toks = toks[:k]
                    break
            if len(toks) > len(b.fields):
                raise SyntaxErr("too many values")
            row: dict = {}
            for k, (fname, _ft) in enumerate(b.fields):
                v = _value(*toks[k]) if k < len(toks) else None
                _set_nested(row, fname, v)
            b.rows.append(row)
            i += 1
        blocks.append(b)
    return blocks


# ---------------------------------------------------------------------------------------------------------------- 5.3 writer
_F_RE_UNDERSCORE = r"[0-9](?:_?[0-9])*"
_F_RE = re.compile(r" *[+-]?(?:(?:[iI][nN][fF](?:[iI][nN][iI][tT][yY])?|[nN][aA][nN])|(?:D(?:\.(?:D)?)?|\.D)(?:[eE][+-]?D)?) *"
                   .replace("D", _F_RE_UNDERSCORE))
_F_RE_NOUS = re.compile(r" *[+-]?(?:(?:[iI][nN][fF](?:[iI][nN][iI][tT][yY])?|[nN][aA][nN])|(?:D(?:\.(?:D)?)?|\.D)(?:[eE][+-]?D)?) *"
                        .replace("D", "[0-9]+"))
_TS_NUM = re.compile(r"-?[0-9]+(\.[0-9]+)?")


def predicate_f(s: str) -> bool:
    """Python float(s) succeeds (CPython 3.12), computed from the pinned tables (design 5.3)."""
    if "M02" in MUT:
        return bool(_TS_NUM.fullmatch(s))
    out = []
    for ch in s:
        cp = ord(ch)
        if cp in PYSPACE and (not 0x1C <= cp <= 0x1F or "D01" in MUT):   # A-01: CPython float() does not strip U+001C-U+001F
            out.append(" ")
        elif cp in DECIMAL and "M15" not in MUT:
            out.append(str(DECIMAL[cp]))
        elif "M31" in MUT and cp in JS_ND_EXTRA:
            out.append(str(JS_ND_EXTRA[cp]))
        elif cp < 128:
            out.append(ch)
        else:
            return False
    t = "".join(out)
    return bool((_F_RE_NOUS if "M15" in MUT else _F_RE).fullmatch(t))


def float_text(v: float) -> str:
    if "M14" in MUT and v == v and v not in (float("inf"), float("-inf")) and v != 0:
        r = repr(v)
        if "e-0" in r:
            mant, ex = r.split("e")
            e = int(ex)
            if -7 <= e <= -5:                      # JavaScript keeps fixed notation down to 1e-6
                return format(v, f".{-e + len(mant.replace('.', '').lstrip('-')) - 1}f").rstrip("0").rstrip(".") or "0"
        return r
    return repr(v)


def _quote_needed(s: str) -> bool:
    if s == "" or any(c in s for c in ' \t"\n\r\\'):
        return True
    if s[0] in "#:":
        return True
    if s in ("true", "false", "null", "~"):
        return True
    if predicate_f(s):
        return True
    parts = s.split(".")
    if len(parts) == 2 and all(_HDR_PART.fullmatch(p) for p in parts):
        return True
    return False


def emit_value(v) -> str:
    if v is None:
        return "null"
    if v is True:
        return "true"
    if v is False:
        return "false"
    if isinstance(v, Ref):
        if v.id == "":
            raise SyntaxErr("reference id is empty")
        return v.emit()
    if isinstance(v, int):
        return str(v)
    if isinstance(v, FloatCell):
        return float_text(v.v)
    if isinstance(v, float):
        return float_text(v)
    if isinstance(v, dict):
        raise SyntaxErr("nested")
    s = v
    if _quote_needed(s):
        return '"' + s.replace("\\", "\\\\").replace('"', '\\"').replace("\n", "\\n").replace("\t", "\\t").replace("\r", "\\r") + '"'
    return s


def _sort_text(v) -> str:
    if v is True:
        return "true"
    if v is False:
        return "false"
    if isinstance(v, Ref):
        return v.key_text()
    if isinstance(v, int):
        return str(v)
    if isinstance(v, FloatCell):
        if "M03" in MUT:                          # String(number): 1.0 -> "1"
            return str(int(v.v)) if v.v == int(v.v) and abs(v.v) < 1e21 else float_text(v.v)
        return float_text(v.v)
    return v


def _validate_name(n: str, what: str):
    if n == "":
        raise SyntaxErr(f"{what} empty")
    for c in (" ", "\t", "\n"):
        if c in n:
            raise SyntaxErr(f"{what} contains whitespace")
    if what == "field":
        if n.startswith("#"):
            raise SyntaxErr("field starts with #")
        if "|" in n:
            raise SyntaxErr("field contains |")


def _get_nested(row, name):
    if "." not in name:
        return row.get(name)
    cur = row
    for p in name.split("."):
        if not isinstance(cur, dict) or p not in cur:
            return None
        cur = cur[p]
    return cur


def emit_block(b: Block) -> str:
    _validate_name(b.kind, "kind")
    _validate_name(b.name, "name")
    for fn, _ in b.fields:
        _validate_name(fn, "field")
    fields = sorted(b.fields, key=lambda f: (f[0] != "id", f[0]))
    first_type = {}
    for fn, ft in b.fields:
        first_type.setdefault(fn, ft)
    if "D03" in MUT:                                   # per-declaration type (the rev 2 reading of W3)
        head = " ".join(f"{fn}:{ft}" if ft else fn for fn, ft in fields)
    else:                                              # rev 4 W3: type of the FIRST declaration, for every occurrence
        head = " ".join(f"{fn}:{first_type[fn]}" if first_type[fn] else fn for fn, _ft in fields)
    names = [fn for fn, _ in fields]
    rows = []
    for r in b.rows:
        vals = [_get_nested(r, fn) for fn in names]
        rows.append(vals)

    def key(vals):
        return tuple((1, "") if v is None else (0, _sort_text(v)) for v in vals)
    rows.sort(key=key)
    lines = [f"{b.kind}.{b.name}", head]
    for vals in rows:
        lines.append(pyrstrip(" ".join(emit_value(v) for v in vals)))
    if b.summary is not None:
        lines += ["---", b.summary]
    return "\n".join(lines)


def emit(blocks: list[Block]) -> str:
    return "\n\n".join(emit_block(b) for b in sorted(blocks, key=lambda b: b.kind + "." + b.name))


# ---------------------------------------------------------------------------------------------------------------- 5.1, 5.4, 5.5 strict reader
def read_canonical(data: bytes, shapes, *, max_bytes: int, max_rows: int):
    """shapes: list of (kind, name, columns, single_row) in SHAPES order. Returns {(kind,name): [rows]}."""
    if len(data) > max_bytes:
        raise ReaderError("bytes", "limit", "size")
    try:
        text = data.decode("utf-8")
    except UnicodeDecodeError:
        raise ReaderError("bytes", "malformed", "document")
    if "M04" in MUT and text.startswith("\ufeff"):
        text = text[1:]
        data = text.encode("utf-8")
    if text.startswith("\ufeff"):
        raise ReaderError("bytes", "malformed", "canonical_form")
    if "\r" in text and "M05" not in MUT:
        raise ReaderError("bytes", "malformed", "canonical_form")
    try:
        doc = parse(text)
        again = emit(doc)
    except (SyntaxErr, RecursionError):
        raise ReaderError("bytes", "malformed", "document")
    if again != text:
        raise ReaderError("bytes", "malformed", "canonical_form")
    allowed = {(k, n): (cols, single) for k, n, cols, single in shapes}
    found = {}
    for b in doc:
        key = (b.kind, b.name)
        if key not in allowed:
            raise ReaderError("shape", "malformed", f"{b.kind}.{b.name}")
        if key in found:
            raise ReaderError("shape", "malformed", f"{b.kind}.{b.name}")
        found[key] = b
    out = {}
    if "M32" in MUT:                                       # mutant: global phases, every missing block first
        for k, n, cols, single in shapes:
            if (k, n) not in found:
                raise ReaderError("shape", "malformed", f"{k}.{n}")
    for k, n, cols, single in shapes:
        where = f"{k}.{n}"
        b = found.get((k, n))
        if b is None:
            raise ReaderError("shape", "malformed", where)
        declared = [fn for fn, _ in b.fields]
        if "M07" not in MUT:
            seen = set()
            for fn in declared:
                if fn in seen:
                    raise ReaderError("shape", "malformed", f"{where}.{fn}")
                seen.add(fn)
        if set(declared) != set(cols):
            raise ReaderError("shape", "malformed", where)
        if b.summary is not None:
            raise ReaderError("shape", "malformed", where)
        for fn, ft in b.fields:
            if ft is not None:
                raise ReaderError("shape", "malformed", f"{where}.{fn}")
        if len(b.rows) > max_rows:
            raise ReaderError("shape", "limit", "max_rows_per_table")
        if single and len(b.rows) != 1:
            raise ReaderError("shape", "malformed", where)
        for row in b.rows:
            if set(row) != set(cols):
                raise ReaderError("shape", "malformed", where)
            for col in sorted(row):
                v = row[col]
                if isinstance(v, (Ref, dict)):
                    raise ReaderError("shape", "malformed", f"{where}.{col}")
                if isinstance(v, FloatCell) and (v.v != v.v or v.v in (float("inf"), float("-inf"))):
                    raise ReaderError("shape", "malformed", f"{where}.{col}")
        out[(k, n)] = [dict(r) for r in b.rows]
    return text, out


def model_bytes(rows_by_block, shapes) -> str:
    """Second canonical check: re-emit from the typed model (design 5.4)."""
    blocks = []
    for k, n, cols, _s in shapes:
        b = Block(k, n)
        b.fields = [(c, None) for c in cols]
        b.rows = [dict(r) for r in rows_by_block[(k, n)]]
        blocks.append(b)
    return emit(blocks)


# ---------------------------------------------------------------------------------------------------------------- limits
DEFAULT_LIMITS = {"maxPayloadBytes": 67108864, "maxRowsPerTable": 1048576, "maxGroupDepth": 64}


def limits_of(over=None):
    L = dict(DEFAULT_LIMITS)
    for k, v in (over or {}).items():
        if k not in L or not isinstance(v, int) or v > DEFAULT_LIMITS[k] or v < 0:
            raise ApiTypeError(f"limit {k}")
        L[k] = v
    return L


# ---------------------------------------------------------------------------------------------------------------- IGDC/1 schema
X_RE = re.compile(r"x-[a-z0-9-]+")
HEX64 = re.compile(r"[0-9a-f]{64}")
HEX40 = re.compile(r"[0-9a-f]{40}")
KEY_TOKEN = re.compile(r"[A-Za-z0-9][A-Za-z0-9._-]{0,63}")
ROLE = {"neutral", "active", "inactive", "selected", "warning", "negative", "positive", "info", "emphasis-high", "emphasis-low"}
SHAPE_ROLE = {"circle", "square", "diamond", "hexagon", "triangle", "pill", "document", "person", "process"}
PATTERN_ROLE = {"solid", "dashed", "dotted", "double"}
EMPHASIS = {"none", "low", "medium", "high"}
VISIBILITY = {"visible", "collapsed", "hidden"}
DIRECTION_DISPLAY = {"forward", "backward", "both", "none"}
TEMPORAL_STATE = {"introduced", "changed", "removed", "steady"}
FAMILY = {"force", "layered", "radial", "grid", "geographic", "manual"}
DIRECTION = {"TB", "BT", "LR", "RL"}
STABILITY = {"stable", "free"}
INT63 = 2 ** 63 - 1

IGDC_COLS = {
    ("meta", "igdc"): "consumption_spec address_scheme igdm_payload_sha256 target_artifact_sha256 target_directed target_multigraph target_serialization_profile".split(),
    ("meta", "layout"): "family family_x direction stability".split(),
    ("table", "nodes"): ("node_type node_id magnitude role role_x shape_role shape_role_x emphasis badge ring ring_x label visibility lod_min "
                         "selectable focusable expandable drilldown temporal_state temporal_order layout_rank layout_anchor a11y_text a11y_role a11y_role_x").split(),
    ("table", "edges"): ("source_type source_id relation target_type target_id ordinal role role_x pattern_role pattern_role_x emphasis "
                         "direction_display label visibility lod_min selectable focusable temporal_state temporal_order a11y_text").split(),
    ("table", "groups"): "group_id intent parent_group_id label role role_x collapsed visibility lod_min a11y_text".split(),
    ("table", "members"): "group_id node_type node_id".split(),
}
IGDC_SHAPES = [(k, n, IGDC_COLS[(k, n)], k == "meta") for k, n in
               [("meta", "igdc"), ("meta", "layout"), ("table", "nodes"), ("table", "edges"), ("table", "groups"), ("table", "members")]]
NODE_HINT_ORDER = ("magnitude role shape_role emphasis badge ring label visibility lod_min selectable focusable expandable drilldown "
                   "temporal_state temporal_order layout_rank layout_anchor a11y_text a11y_role").split()
EDGE_HINT_ORDER = "role pattern_role emphasis direction_display label visibility lod_min selectable focusable temporal_state temporal_order a11y_text".split()
NODE_X = ("role", "shape_role", "ring", "a11y_role")
EDGE_X = ("role", "pattern_role")


def c1(field):
    return IgdmError("MALFORMED_CONSUMPTION", "C1", field=field)


def _is_int(v):
    return isinstance(v, int) and not isinstance(v, bool)


def _merge(row, xs, where):
    m = dict(row)
    for c in xs:
        a, x = row.get(c), row.get(c + "_x")
        if a is not None and x is not None:
            raise c1(f"{where}.{c}")
        if x is not None:
            if not (isinstance(x, str) and X_RE.fullmatch(x)):
                raise c1(f"{where}.{c}_x")
        if isinstance(a, str) and X_RE.fullmatch(a):
            raise c1(f"{where}.{c}")
        m[c] = a if a is not None else x
        m.pop(c + "_x", None)
    return m


JS_PROTO = frozenset(["constructor", "toString", "__proto__", "hasOwnProperty", "valueOf", "isPrototypeOf",
                      "propertyIsEnumerable", "toLocaleString", "__defineGetter__", "__lookupGetter__"])


def member(v, allowed) -> bool:
    """Set membership; mutant D04 models a JavaScript plain-object lookup (`v in obj`), where Object.prototype names are members."""
    return v in allowed or ("D04" in MUT and isinstance(v, str) and v in JS_PROTO)


def _vocab(v, allowed, xok, where):
    if v is None:
        return
    if not isinstance(v, str):
        raise c1(where)
    if member(v, allowed):
        return
    if xok and X_RE.fullmatch(v):
        return
    raise c1(where)


def _tok(v, where):
    if v is None:
        return
    if not member(v, ("true", "false")) or not isinstance(v, str):
        raise c1(where)


def _nonempty(v, where):
    if v is None:
        return
    if not isinstance(v, str) or v == "":
        raise c1(where)


def _int_range(v, lo, hi, where):
    if v is None:
        return
    if not _is_int(v) or not lo <= v <= hi:
        raise c1(where)


def _badge(v, where):
    if v is None:
        return
    if not isinstance(v, str) or not 1 <= len(v) <= 16 or any(ord(c) < 0x20 or 0x7F <= ord(c) <= 0x9F for c in v):
        raise c1(where)


def _magnitude(v, where):
    if v is None:
        return
    if _is_int(v):
        num, s = v, str(v)
    elif isinstance(v, FloatCell):
        num, s = v.v, str(v.v)
    else:
        raise c1(where)
    if not (0 <= num <= 1) or not re.fullmatch(r"-?[0-9]+(\.[0-9]+)?", s):
        raise c1(where)


def _hint_col(col, v, where):
    w = f"{where}.{col}"
    if col == "magnitude":
        _magnitude(v, w)
    elif col in ("role", "ring", "a11y_role"):
        _vocab(v, ROLE, True, w)
    elif col == "shape_role":
        _vocab(v, SHAPE_ROLE, True, w)
    elif col == "pattern_role":
        _vocab(v, PATTERN_ROLE, True, w)
    elif col == "emphasis":
        _vocab(v, EMPHASIS, False, w)
    elif col == "visibility":
        _vocab(v, VISIBILITY, False, w)
    elif col == "direction_display":
        _vocab(v, DIRECTION_DISPLAY, False, w)
    elif col == "temporal_state":
        _vocab(v, TEMPORAL_STATE, False, w)
    elif col in ("label", "a11y_text"):
        _nonempty(v, w)
    elif col == "badge":
        _badge(v, w)
    elif col == "lod_min":
        _int_range(v, 0, 1024, w)
    elif col in ("temporal_order", "layout_rank"):
        _int_range(v, 0, INT63, w)
    elif col in ("selectable", "focusable", "expandable", "drilldown", "layout_anchor", "collapsed"):
        _tok(v, w)
    else:
        raise AssertionError(col)


def _ekey(r):
    return f"{r['source_type']}:{r['source_id']}/{r['relation']}/{r['target_type']}:{r['target_id']}/{r['ordinal']}"


def check_fields(t):
    m = t[("meta", "igdc")][0]
    if m["consumption_spec"] != "IGDC/1":
        raise c1("meta.igdc.consumption_spec")
    if m["address_scheme"] != "igs-addr/1":
        raise c1("meta.igdc.address_scheme")
    for c in ("igdm_payload_sha256", "target_artifact_sha256"):
        if not (isinstance(m[c], str) and HEX64.fullmatch(m[c])):
            raise c1(f"meta.igdc.{c}")
    if not member(m["target_serialization_profile"], ("ison-v1", "isonl-v1")) or not isinstance(m["target_serialization_profile"], str):
        raise c1("meta.igdc.target_serialization_profile")
    for c in ("target_directed", "target_multigraph"):
        if not (isinstance(m[c], str) and m[c] in ("true", "false")):
            raise c1(f"meta.igdc.{c}")
    L = _merge(t[("meta", "layout")][0], ("family",), "meta.layout")
    _vocab(L["family"], FAMILY, True, "meta.layout.family")
    _vocab(L["direction"], DIRECTION, False, "meta.layout.direction")
    _vocab(L["stability"], STABILITY, False, "meta.layout.stability")
    if L["direction"] is not None and L["family"] is None:
        raise c1("meta.layout.direction")
    for r in t[("table", "nodes")]:
        where = f"table.nodes.{r['node_type']}:{r['node_id']}"
        for c in ("node_type", "node_id"):
            if not isinstance(r[c], str):
                raise c1(f"{where}.{c}")
        mr = _merge(r, NODE_X, where)
        for col in NODE_HINT_ORDER:
            _hint_col(col, mr[col], where)
    for r in t[("table", "edges")]:
        where = f"table.edges.{_ekey(r)}"
        for c in ("source_type", "source_id", "relation", "target_type", "target_id", "ordinal"):
            if not isinstance(r[c], str):
                raise c1(f"{where}.{c}")
        mr = _merge(r, EDGE_X, where)
        for col in EDGE_HINT_ORDER:
            _hint_col(col, mr[col], where)
    for r in t[("table", "groups")]:
        where = f"table.groups.{r['group_id']}"
        mr = _merge(r, ("role",), where)
        if not (isinstance(mr["group_id"], str) and KEY_TOKEN.fullmatch(mr["group_id"])):
            raise c1(f"{where}.group_id")
        p = mr["parent_group_id"]
        if p is not None and not (isinstance(p, str) and KEY_TOKEN.fullmatch(p)):
            raise c1(f"{where}.parent_group_id")
        if mr["intent"] is None or not member(mr["intent"], ("hull", "hierarchy", "collapse", "aggregate")) or not isinstance(mr["intent"], str):
            raise c1(f"{where}.intent")
        for col in ("label", "role", "collapsed", "visibility", "lod_min", "a11y_text"):
            _hint_col(col, mr[col], where)
    for r in t[("table", "members")]:
        where = f"table.members.{r['group_id']}/{r['node_type']}:{r['node_id']}"
        if not (isinstance(r["group_id"], str) and KEY_TOKEN.fullmatch(r["group_id"])):
            raise c1(f"{where}.group_id")
        for c in ("node_type", "node_id"):
            if not isinstance(r[c], str):
                raise c1(f"{where}.{c}")


# ---------------------------------------------------------------------------------------------------------------- 5.6 addresses
def well_formed(s: str) -> bool:
    return not any(0xD800 <= ord(c) <= 0xDFFF for c in s)


_I_RE = re.compile(r"0|-?[1-9][0-9]*")


def parse_id(tag):
    """Returns ('int', int) or ('str', str); raises IgdmError INVALID_ADDRESS C2."""
    bad = IgdmError("INVALID_ADDRESS", "C2")
    if not isinstance(tag, str):
        raise bad
    if not well_formed(tag) and "M34" not in MUT:
        raise bad
    if tag.startswith("i:"):
        body = tag[2:]
        if len(body) > 20 or not _I_RE.fullmatch(body):
            raise bad
        v = int(body)
        if not -2 ** 63 <= v <= INT63:
            raise bad
        return ("int", v)
    if tag.startswith("s:"):
        return ("str", tag[2:])
    raise bad


def tag_id(v):
    bad = IgdmError("INVALID_ADDRESS", "C2")
    if isinstance(v, bool) or v is None or isinstance(v, float):
        raise bad
    if isinstance(v, int):
        if not -2 ** 63 <= v <= INT63:
            raise bad
        return f"i:{v}"
    if isinstance(v, str):
        if not well_formed(v) and "M34" not in MUT:
            raise bad
        return f"s:{v}"
    raise bad


def is_identifier(s) -> bool:
    if not isinstance(s, str) or s == "":
        return False
    sp = JS_SPACE if "M10" in MUT else PYSPACE
    return not any(ord(c) in sp or c in ':|"\\' for c in s)


def u8(s: str) -> bytes:
    if "M11" in MUT:                         # UTF-16 code-unit order
        return s.encode("utf-16-be", "surrogatepass")
    return s.encode("utf-8", "surrogatepass")


def node_key(node_type: str, nid) -> tuple:
    kind, v = nid
    return (u8(node_type), 0, v, b"") if kind == "int" else (u8(node_type), 1, 0, u8(v))


def wire_node_key(ref: dict) -> tuple:
    return node_key(ref["type"], parse_id(ref["id"]))


def edge_key(e: dict) -> tuple:
    return (wire_node_key(e["src"]), u8(e["rel"]), wire_node_key(e["tgt"]), u8(e["ord"]))


def c2(code="INVALID_ADDRESS", field=None):
    return IgdmError(code, "C2", field=field)


class TwinGuard:
    def __init__(self):
        self.seen = set()

    def see(self, node_type, nid, field):
        kind, v = nid
        if kind == "int":
            me, twin = ("i", node_type, str(v)), ("s", node_type, str(v))
        else:
            me, twin = ("s", node_type, v), ("i", node_type, v)
        if twin in self.seen:
            raise c2("TWIN_IDS", field)
        self.seen.add(me)


def _pid(tag, field):
    try:
        return parse_id(tag)
    except IgdmError:
        raise c2(field=field)


def check_addresses(t):
    meta = t[("meta", "igdc")][0]
    directed = meta["target_directed"] == "true"
    multi = meta["target_multigraph"] == "true"
    tw = TwinGuard()
    seen = set()
    for r in t[("table", "nodes")]:
        f = f"table.nodes.{r['node_type']}:{r['node_id']}"
        nid = _pid(r["node_id"], f + ".node_id")
        if not is_identifier(r["node_type"]):
            raise c2(field=f + ".node_type")
        k = (r["node_type"], nid)
        if k in seen:
            raise c2(field=f + ".node_id")
        seen.add(k)
        tw.see(r["node_type"], nid, f + ".node_id")
    seen = set()
    for r in t[("table", "edges")]:
        f = f"table.edges.{_ekey(r)}"
        s = _pid(r["source_id"], f + ".source_id")
        g = _pid(r["target_id"], f + ".target_id")
        if not is_identifier(r["relation"]):
            raise c2(field=f + ".relation")
        if not re.fullmatch(r"0|[1-9][0-9]*", r["ordinal"]):
            raise c2(field=f + ".ordinal")
        if not multi and r["ordinal"] != "0":
            raise c2(field=f + ".ordinal")
        if not is_identifier(r["source_type"]):
            raise c2(field=f + ".source_type")
        if not is_identifier(r["target_type"]):
            raise c2(field=f + ".target_type")
        if not directed and "M13" not in MUT and node_key(r["source_type"], s) > node_key(r["target_type"], g):
            raise c2(field=f + ".source_id")
        k = (r["source_type"], s, r["relation"], r["target_type"], g, r["ordinal"])
        if k in seen:
            raise c2(field=f + ".relation")
        seen.add(k)
        tw.see(r["source_type"], s, f + ".source_id")
        tw.see(r["target_type"], g, f + ".target_id")
    gids = set()
    for r in t[("table", "groups")]:
        if r["group_id"] in gids:
            raise c2(field=f"table.groups.{r['group_id']}.group_id")
        gids.add(r["group_id"])
    seen = set()
    for r in t[("table", "members")]:
        f = f"table.members.{r['group_id']}/{r['node_type']}:{r['node_id']}"
        nid = _pid(r["node_id"], f + ".node_id")
        if not is_identifier(r["node_type"]):
            raise c2(field=f + ".node_type")
        k = (r["group_id"], r["node_type"], nid)
        if k in seen:
            raise c2(field=f + ".node_id")
        seen.add(k)
        if "M12" not in MUT:
            tw.see(r["node_type"], nid, f + ".node_id")


# ---------------------------------------------------------------------------------------------------------------- 5.7 references
def untagged(tag):
    k, v = parse_id(tag)
    return str(v)


def check_references(t, max_depth):
    groups = list(t[("table", "groups")])
    members = list(t[("table", "members")])
    if "M33" not in MUT:
        groups.sort(key=lambda g: u8(g["group_id"]))
        members.sort(key=lambda m: u8(f"{m['group_id']}/{m['node_type']}:{untagged(m['node_id'])}"))
    ids = {g["group_id"] for g in groups}
    parent = {g["group_id"]: g["parent_group_id"] for g in groups}
    for g in groups:
        if g["parent_group_id"] is not None and g["parent_group_id"] not in ids:
            raise IgdmError("UNRESOLVED_REFERENCE", "C3", field=f"table.groups.{g['group_id']}.parent_group_id")
    for m in members:
        if m["group_id"] not in ids:
            raise IgdmError("UNRESOLVED_REFERENCE", "C3", field=f"table.members.{m['group_id']}/{m['node_type']}:{untagged(m['node_id'])}.group_id")
    for g in groups:
        seen, cur = [], g["group_id"]
        while cur is not None:
            if cur in seen:
                cyc = seen[seen.index(cur):]
                raise IgdmError("GROUP_CYCLE", "C3", field=f"table.groups.{min(cyc, key=u8)}.parent_group_id")
            seen.append(cur)
            cur = parent[cur]
    for g in groups:
        d, cur = 0, parent[g["group_id"]]
        while cur is not None:
            d += 1
            cur = parent[cur]
        if d > max_depth:
            raise IgdmError("DATAMATICS_LIMIT_EXCEEDED", "C3", field="max_group_depth")


def _map_reader(e: ReaderError, ctx: str):
    """design 5.9 table"""
    if ctx == "igdc":
        if e.kind == "limit":
            return IgdmError("DATAMATICS_LIMIT_EXCEEDED", "C0" if e.field == "size" else "C1",
                             field="max_payload_bytes" if e.field == "size" else "max_rows_per_table")
        return IgdmError("MALFORMED_CONSUMPTION", "C0" if e.stage == "bytes" else "C1", field=e.field)
    if ctx == "receipt":
        if e.kind == "limit":
            return IgdmError("RECEIPT_LIMIT_EXCEEDED", "R0" if e.field == "size" else "R1",
                             field="max_payload_bytes" if e.field == "size" else e.field)
        return IgdmError("MALFORMED_RECEIPT", "R0" if e.stage == "bytes" else "R1", field=e.field)
    if ctx == "policy":
        return IgdmError("MALFORMED_POLICY", "R4", field=e.field)
    raise AssertionError(ctx)


def read_hint_set(data: bytes, limits=None):
    """readHintSet: C0-C3. Returns {(kind,name): rows}."""
    L = limits_of(limits)
    try:
        text, t = read_canonical(data, IGDC_SHAPES, max_bytes=L["maxPayloadBytes"], max_rows=L["maxRowsPerTable"])
    except ReaderError as e:
        raise _map_reader(e, "igdc")
    check_fields(t)
    if model_bytes(t, IGDC_SHAPES) != text:
        raise IgdmError("MALFORMED_CONSUMPTION", "C0", field="canonical_form")
    check_addresses(t)
    check_references(t, L["maxGroupDepth"])
    return t


# ---------------------------------------------------------------------------------------------------------------- 5.8 IGAR/1
RECEIPT_COLS = {
    ("meta", "igar"): ["receipt_spec"],
    ("meta", "subject"): ["target_artifact_sha256", "binding_sha256", "igdm_payload_sha256", "igdc_sha256"],
    ("meta", "verifier"): ["verifier", "verifier_version", "igx_spec", "igdm_spec", "igdc_spec", "profile_sha256", "core_commit",
                           "runtime_ison_graph", "runtime_ison_py", "semantic_verification", "object_resolution"],
    ("meta", "result"): ["binding_schema", "payload_schema", "verification", "admission", "consumption"],
    ("meta", "failure"): ["check", "code", "field"],
    ("meta", "admission"): ["code", "step", "receipt_posture"],
    ("meta", "consumption"): ["code", "step", "field"],
    ("table", "reasons"): ["reason"],
    ("table", "unrecognized"): ["entry"],
}
RECEIPT_SHAPES = [(k, n, RECEIPT_COLS[(k, n)], k == "meta") for k, n in
                  [("meta", "igar"), ("meta", "subject"), ("meta", "verifier"), ("meta", "result"), ("meta", "failure"),
                   ("meta", "admission"), ("meta", "consumption"), ("table", "reasons"), ("table", "unrecognized")]]
STATUS = {None: ("valid", "valid", "verified"), "V1": ("invalid", "not_evaluated", "not_evaluated"),
          "D1": ("valid", "invalid", "not_evaluated")}
for _c in ("V0", "V2", "V3", "V4", "V5", "D0"):
    STATUS[_c] = ("valid", "not_evaluated", "rejected")
for _c in ("D2", "D3", "D4"):
    STATUS[_c] = ("valid", "valid", "rejected")


def r1(field):
    return IgdmError("MALFORMED_RECEIPT", "R1", field=field)


def r2(field):
    return IgdmError("INCONSISTENT_RECEIPT", "R2", field=field)


class Receipt:
    def __init__(self, t, data):
        self.t, self.bytes = t, data
        g = lambda k, n: t[(k, n)][0]
        self.subject, self.verifier, self.result = g("meta", "subject"), g("meta", "verifier"), g("meta", "result")
        self.failure, self.admission, self.consumption = g("meta", "failure"), g("meta", "admission"), g("meta", "consumption")
        self.reasons, self.unrecognized = t[("table", "reasons")], t[("table", "unrecognized")]


def _s(v):
    return isinstance(v, str)


def inspect_receipt(data: bytes, limits=None) -> Receipt:
    L = limits_of(limits)
    try:
        text, t = read_canonical(data, RECEIPT_SHAPES, max_bytes=L["maxPayloadBytes"], max_rows=L["maxRowsPerTable"])
    except ReaderError as e:
        raise _map_reader(e, "receipt")
    R = Receipt(t, data)
    if t[("meta", "igar")][0]["receipt_spec"] != "IGAR/1":
        raise r1("meta.igar.receipt_spec")
    sub = R.subject
    for c in ("binding_sha256", "igdm_payload_sha256", "target_artifact_sha256"):
        if not (_s(sub[c]) and HEX64.fullmatch(sub[c])):
            raise r1(f"meta.subject.{c}")
    if sub["igdc_sha256"] is not None and not (_s(sub["igdc_sha256"]) and HEX64.fullmatch(sub["igdc_sha256"])):
        raise r1("meta.subject.igdc_sha256")
    v = R.verifier
    for c, lit in (("verifier", "isongraph-ext"), ("igx_spec", "IGX/1"), ("igdm_spec", "IGDM/1"), ("igdc_spec", "IGDC/1")):
        if v[c] != lit or not _s(v[c]):
            raise r1(f"meta.verifier.{c}")
    if not (_s(v["profile_sha256"]) and HEX64.fullmatch(v["profile_sha256"])):
        raise r1("meta.verifier.profile_sha256")
    for c in ("verifier_version", "runtime_ison_graph", "runtime_ison_py"):
        if not (_s(v[c]) and v[c] != ""):
            raise r1(f"meta.verifier.{c}")
    if v["core_commit"] is not None and not (_s(v["core_commit"]) and HEX40.fullmatch(v["core_commit"])):
        raise r1("meta.verifier.core_commit")
    if v["semantic_verification"] is not None and not member(v["semantic_verification"], ("full", "limited")):
        raise r1("meta.verifier")
    if v["object_resolution"] is not None and not member(v["object_resolution"], ("full", "skipped")):
        raise r1("meta.verifier")
    res = R.result
    for c, dom in (("binding_schema", ("valid", "invalid", "not_evaluated")), ("payload_schema", ("valid", "invalid", "not_evaluated")),
                   ("verification", ("verified", "rejected", "not_evaluated")), ("admission", ("admitted", "denied", "not_evaluated")),
                   ("consumption", ("derived", "failed", "absent"))):
        if not (_s(res[c]) and member(res[c], dom)):
            raise r1(f"meta.result.{c}")
    f = R.failure
    if f["check"] is not None and not member(f["check"], STATUS):
        raise r1("meta.failure.check")
    for blk, row, cols in (("failure", f, ("code", "field")), ("consumption", R.consumption, ("code", "step", "field")),
                           ("admission", R.admission, ("code",))):
        for c in cols:
            if row[c] is not None and not (_s(row[c]) and row[c] != ""):
                raise r1(f"meta.{blk}.{c}")
    a = R.admission
    if a["step"] is not None and not member(a["step"], ("A1", "A2")):
        raise r1("meta.admission")
    if a["receipt_posture"] is not None and not member(a["receipt_posture"], ("OK", "CORE_LOSSY", "CORE_BLOCKING_DIVERGENCE", "INADMISSIBLE")):
        raise r1("meta.admission")
    if a["code"] is not None and not member(a["code"], ("STALE_BINDING", "IDENTITY_CLAIM_INADMISSIBLE")):
        raise r1("meta.admission.code")
    for r in R.reasons:
        if not (_s(r["reason"]) and r["reason"] != ""):
            raise r1("table.reasons.reason")
    for r in R.unrecognized:
        if not (_s(r["entry"]) and r["entry"] != ""):
            raise r1("table.unrecognized.entry")
    if model_bytes(t, RECEIPT_SHAPES) != text:
        raise IgdmError("MALFORMED_RECEIPT", "R0", field="canonical_form")
    check_consistency(R)
    return R


def check_consistency(R: Receipt):
    f, res, v, a, c = R.failure, R.result, R.verifier, R.admission, R.consumption
    if (res["binding_schema"], res["payload_schema"], res["verification"]) != STATUS[f["check"]]:
        raise r2("meta.result")
    if (f["code"] is not None) != (f["check"] is not None) or (f["field"] is not None) != (f["check"] is not None):
        raise r2("meta.failure")
    if (v["core_commit"] is None) != (f["check"] == "V1"):
        raise r2("meta.verifier.core_commit")
    verified = res["verification"] == "verified"
    if (v["semantic_verification"] is not None) != verified or (v["object_resolution"] is not None) != verified:
        raise r2("meta.verifier")
    if not verified:
        if res["admission"] != "not_evaluated" or any(a[k] is not None for k in ("code", "step", "receipt_posture")) or R.reasons or R.unrecognized:
            raise r2("meta.admission")
    else:
        pair = (a["code"], a["step"])
        if pair not in ((None, None), ("STALE_BINDING", "A1"), ("IDENTITY_CLAIM_INADMISSIBLE", "A2")):
            raise r2("meta.admission")
        if (res["admission"] == "denied") != (a["code"] is not None) or res["admission"] == "not_evaluated":
            raise r2("meta.result.admission")
        if a["receipt_posture"] is None or ((a["receipt_posture"] == "INADMISSIBLE") != (res["admission"] == "denied")):
            raise r2("meta.admission.receipt_posture")
    cs = [c["code"], c["step"], c["field"]]
    if any(x is None for x in cs) and any(x is not None for x in cs):
        raise r2("meta.consumption")
    derived = R.subject["igdc_sha256"] is not None
    failed = c["code"] is not None
    if derived and failed:
        raise r2("meta.consumption")
    want = "derived" if derived else "failed" if failed else "absent"
    if res["consumption"] != want:
        raise r2("meta.result.consumption")
    if want != "absent" and not verified:
        raise r2("meta.result.consumption")
    if want == "derived" and v["object_resolution"] != "full":
        raise r2("meta.verifier.object_resolution")


def sha(b: bytes) -> str:
    return hashlib.sha256(b).hexdigest()


def check_subject(R: Receipt, target, binding, payload, igdc):
    for x in (target, binding, payload):
        if not isinstance(x, (bytes, bytearray)):
            raise ApiTypeError("subject input required")
    for name, data in (("target_artifact_sha256", target), ("binding_sha256", binding), ("igdm_payload_sha256", payload)):
        if sha(data) != R.subject[name]:
            raise IgdmError("RECEIPT_SUBJECT_MISMATCH", "R3", field=f"meta.subject.{name}")
    named = R.subject["igdc_sha256"]
    held = None if igdc is None else sha(igdc)
    if "M17" in MUT:
        if named is not None and named != held:
            raise IgdmError("RECEIPT_SUBJECT_MISMATCH", "R3", field="meta.subject.igdc_sha256")
        return
    if named != held:
        raise IgdmError("RECEIPT_SUBJECT_MISMATCH", "R3", field="meta.subject.igdc_sha256")


class TrustPolicy:
    def __init__(self, verifiers, core_commits, profiles, runtime=(), require_admission=True, require_full_resolution=True):
        for nm, v in (("verifiers", verifiers), ("core_commits", core_commits), ("profiles", profiles), ("runtime", runtime)):
            if isinstance(v, str):
                raise ApiTypeError(nm)
        self.verifiers = {}
        for a, b in verifiers:
            self.verifiers.setdefault(a, set()).add(b)
        self.core_commits, self.profiles = set(core_commits), set(profiles)
        self.runtime = {}
        for a, b in runtime:
            self.runtime.setdefault(a, set()).add(b)
        self.require_admission, self.require_full_resolution = require_admission, require_full_resolution


POLICY_COLS = {("meta", "policy"): ["policy_spec", "require_admission", "require_full_resolution"],
               ("table", "verifiers"): ["verifier", "verifier_version"], ("table", "core_commits"): ["core_commit"],
               ("table", "profiles"): ["profile_sha256"], ("table", "runtime"): ["runtime_ison_graph", "runtime_ison_py"]}
POLICY_SHAPES = [(k, n, POLICY_COLS[(k, n)], k == "meta") for k, n in
                 [("meta", "policy"), ("table", "verifiers"), ("table", "core_commits"), ("table", "profiles"), ("table", "runtime")]]


def policy_from_ison(data: bytes, limits=None) -> TrustPolicy:
    L = limits_of(limits)
    bad = lambda f: IgdmError("MALFORMED_POLICY", "R4", field=f)
    try:
        _text, t = read_canonical(data, POLICY_SHAPES, max_bytes=L["maxPayloadBytes"], max_rows=L["maxRowsPerTable"])
    except ReaderError as e:
        raise _map_reader(e, "policy")
    m = t[("meta", "policy")][0]
    if m["policy_spec"] != "IGAR-POLICY/1":
        raise bad("meta.policy.policy_spec")
    for c in ("require_admission", "require_full_resolution"):
        if not (_s(m[c]) and member(m[c], ("true", "false"))):
            raise bad(f"meta.policy.{c}")

    def strs(tbl, cols):
        seen, out = set(), []
        for r in t[("table", tbl)]:
            for c in cols:
                if not (_s(r[c]) and r[c] != ""):
                    raise bad(f"table.{tbl}")
            k = tuple(r[c] for c in cols)
            if k in seen:
                raise bad(f"table.{tbl}")
            seen.add(k)
            out.append(k)
        return out
    commits = strs("core_commits", ["core_commit"])
    profiles = strs("profiles", ["profile_sha256"])
    for (c,) in commits:
        if not HEX40.fullmatch(c):
            raise bad("table.core_commits")
    for (p,) in profiles:
        if not HEX64.fullmatch(p):
            raise bad("table.profiles")
    ver = strs("verifiers", ["verifier", "verifier_version"])
    rt = strs("runtime", ["runtime_ison_graph", "runtime_ison_py"])
    return TrustPolicy(ver, [c for (c,) in commits], [p for (p,) in profiles], rt,
                       m["require_admission"] == "true", m["require_full_resolution"] == "true")


def qualify_policy(R: Receipt, P: TrustPolicy):
    no = lambda f: IgdmError("RECEIPT_POLICY_UNSATISFIED", "R4", field=f)
    v = R.verifier
    if R.result["verification"] != "verified" and "M18" not in MUT:
        raise no("meta.result.verification")
    if v["verifier_version"] not in P.verifiers.get(v["verifier"], set()):
        raise no("meta.verifier.verifier")
    if v["profile_sha256"] not in P.profiles:
        raise no("meta.verifier.profile_sha256")
    if v["core_commit"] not in P.core_commits:
        raise no("meta.verifier.core_commit")
    if P.runtime and v["runtime_ison_py"] not in P.runtime.get(v["runtime_ison_graph"], set()):
        raise no("meta.verifier.runtime")
    if P.require_admission and R.result["admission"] != "admitted":
        raise no("meta.result.admission")
    if P.require_full_resolution and (v["semantic_verification"] != "full" or v["object_resolution"] != "full"):
        raise no("meta.verifier.resolution")


class DeliveryPins:
    def __init__(self, digests):
        for d in digests:
            if not (isinstance(d, str) and HEX64.fullmatch(d)):
                raise IgdmError("MALFORMED_PINS", "R5", field="pins")
        self.digests = frozenset(digests)


_SEPARATORS = "\r\x0b\x0c\x1c\x1d\x1e\x85\u2028\u2029"


def pins_from_sha256sums(data: bytes, names, limits=None) -> DeliveryPins:
    L = limits_of(limits)
    bad = lambda f: IgdmError("MALFORMED_PINS", "R5", field=f)
    if isinstance(names, str):
        raise ApiTypeError("names")
    names = list(names)
    if len(data) > L["maxPayloadBytes"]:
        raise IgdmError("RECEIPT_LIMIT_EXCEEDED", "R5", field="max_payload_bytes")
    try:
        text = data.decode("utf-8")
    except UnicodeDecodeError:
        raise bad("document")
    lines = re.split(r"\r?\n", text)
    if lines and lines[-1] == "":
        lines = lines[:-1]
    space = JS_SPACE if "M40" in MUT else PYSPACE
    by_name = {}
    for ln in lines:
        m = re.fullmatch(r"([0-9a-f]{64})  (.+)", ln, re.S)
        if not m or ord(m.group(2)[0]) in space or any(c in ln for c in _SEPARATORS):
            raise bad("line")
        if m.group(2) in by_name:
            raise bad(m.group(2))
        by_name[m.group(2)] = m.group(1)
    out = []
    for n in names:
        if n not in by_name:
            raise bad(n)
        out.append(by_name[n])
    return DeliveryPins(out)


def build_time_pins(pin_file: bytes, shipped_receipts, limits=None):
    """design 11.1: names are the *.igar.ison paths actually in the shipped artifact set (never read from the pin file)."""
    names = list(shipped_receipts)
    if "M45" in MUT:
        text = pin_file.decode("utf-8", "replace")
        names = [ln[66:] for ln in re.split(r"\r?\n", text) if len(ln) > 66]
    return pins_from_sha256sums(pin_file, names, limits)


_MINTED: set[int] = set()


class TrustedAdmission:
    def __init__(self, fields):
        self._f = dict(fields)
        _MINTED.add(id(self))

    def to_json(self):
        if "M42" in MUT:
            return dict(self._f)
        raise ApiTypeError("not serializable")


def authorize_hints(receipt: bytes, pins: DeliveryPins, target, binding, payload, igdc, policy: TrustPolicy, limits=None):
    L = limits_of(limits)
    for x in (receipt, target, binding, payload, igdc):
        if not isinstance(x, (bytes, bytearray)):
            raise ApiTypeError("argument required")
    if pins is None or policy is None:
        raise ApiTypeError("argument required")
    if len(receipt) > L["maxPayloadBytes"]:
        raise IgdmError("RECEIPT_LIMIT_EXCEEDED", "R0", field="max_payload_bytes")
    if "M16" in MUT:
        R = inspect_receipt(receipt, limits)
        if sha(receipt) not in pins.digests:
            raise IgdmError("RECEIPT_NOT_PINNED", "R5", field="receipt")
    else:
        if sha(receipt) not in pins.digests:
            raise IgdmError("RECEIPT_NOT_PINNED", "R5", field="receipt")
        R = inspect_receipt(receipt, limits)
    check_subject(R, target, binding, payload, igdc)
    qualify_policy(R, policy)
    v = R.verifier
    return TrustedAdmission({"receipt_sha256": sha(receipt), "target_artifact_sha256": R.subject["target_artifact_sha256"],
                             "binding_sha256": R.subject["binding_sha256"], "igdm_payload_sha256": R.subject["igdm_payload_sha256"],
                             "igdc_sha256": R.subject["igdc_sha256"], "profile_sha256": v["profile_sha256"], "verifier": v["verifier"],
                             "verifier_version": v["verifier_version"], "core_commit": v["core_commit"]})


# ---------------------------------------------------------------------------------------------------------------- IGS-CJ/1
def jstr(s: str) -> str:
    if not well_formed(s):
        raise IgsError("INVALID_SCENE", "SCHEMA")
    out = ['"']
    for ch in s:
        o = ord(ch)
        if ch == '"':
            out.append('\\"')
        elif ch == "\\":
            out.append("\\\\")
        elif o < 0x20:
            out.append({8: "\\b", 9: "\\t", 10: "\\n", 12: "\\f", 13: "\\r"}.get(o, "\\u%04x" % o))
        else:
            out.append(ch)
    out.append('"')
    return "".join(out)


def canon(v) -> str:
    if v is True:
        return "true"
    if v is False:
        return "false"
    if isinstance(v, int):
        if not 0 <= v <= 2 ** 53 - 1:
            raise IgsError("INVALID_SCENE", "SCHEMA")
        return str(v)
    if isinstance(v, str):
        return jstr(v)
    if isinstance(v, list):
        return "[" + ",".join(canon(x) for x in v) + "]"
    if isinstance(v, dict):
        ks = sorted(v, key=lambda k: k.encode("utf-16-be", "surrogatepass"))
        return "{" + ",".join(jstr(k) + ":" + canon(v[k]) for k in ks) + "}"
    raise IgsError("INVALID_SCENE", "SCHEMA")


def canon_bytes(v) -> bytes:
    return canon(v).encode("utf-8")


# ---------------------------------------------------------------------------------------------------------------- 6 build
TOK = {"true": True, "false": False}
NOT_CARRIED = {"nodes": ("magnitude", "shape_role", "temporal_state", "temporal_order"),
               "edges": ("pattern_role", "direction_display", "temporal_state", "temporal_order")}
RESERVED_OBJ = ("display_label", "role", "emphasis", "badge", "ring", "visibility", "lod_min", "interaction", "a11y_text", "a11y_role")


def _sib(r, c):
    return r[c] if r.get(c) is not None else r.get(c + "_x")


def _obj_hints(r, edge):
    o = {}
    if r["label"] is not None:
        o["display_label"] = r["label"]
    if _sib(r, "role") is not None:
        if "M28" in MUT and r.get("role") is None:
            o["role"] = "neutral"                       # mutant: x- token mapped into a closed role
        else:
            o["role"] = _sib(r, "role")
    if not edge:
        for c in ("ring", "a11y_role"):
            if _sib(r, c) is not None:
                o[c] = _sib(r, c)
        if r["badge"] is not None:
            o["badge"] = r["badge"]
    for c in ("emphasis", "visibility", "a11y_text"):
        if r[c] is not None:
            o[c] = r[c]
    if r["lod_min"] is not None:
        o["lod_min"] = r["lod_min"]
    inter = {}
    for c in (("selectable", "focusable") if edge else ("selectable", "focusable", "expandable", "drilldown")):
        if r[c] is not None:
            inter[c] = TOK[r[c]]
        elif "M29" in MUT and c == "selectable":
            inter[c] = True
    if inter:
        o["interaction"] = inter
    if "M21" in MUT and "display_label" in o:
        o["label"] = o["display_label"]
    return o


def hint_edge_wire(r):
    return {"ord": r["ordinal"], "rel": r["relation"], "src": {"id": r["source_id"], "type": r["source_type"]},
            "tgt": {"id": r["target_id"], "type": r["target_type"]}}


def build_scene(core_scene: dict, t, hint_bytes: bytes):
    scene = json.loads(json.dumps(core_scene))
    nodes = {canon(n["ref"]): n for n in scene["nodes"]}
    edges = {canon(e["ref"]): e for e in scene["edges"]}
    for r in t[("table", "nodes")]:
        nodes[canon({"id": r["node_id"], "type": r["node_type"]})].update(_obj_hints(r, False))
    for r in t[("table", "edges")]:
        edges[canon(hint_edge_wire(r))].update(_obj_hints(r, True))
    groups = []
    for g in t[("table", "groups")]:
        o = {"id": g["group_id"], "intent": g["intent"]}
        mem = [{"id": m["node_id"], "type": m["node_type"]} for m in t[("table", "members")] if m["group_id"] == g["group_id"]]
        if "M27" not in MUT:
            mem.sort(key=wire_node_key)
        o["members"] = mem
        if g["parent_group_id"] is not None:
            o["parent"] = g["parent_group_id"]
        if g["label"] is not None:
            o["display_label"] = g["label"]
        if _sib(g, "role") is not None:
            o["role"] = _sib(g, "role")
        if g["collapsed"] is not None:
            o["collapsed"] = TOK[g["collapsed"]]
        for c in ("visibility", "lod_min", "a11y_text"):
            if g[c] is not None:
                o[c] = g[c]
        groups.append(o)
    groups.sort(key=lambda o: u8(o["id"]))
    if groups:
        scene["groups"] = groups
    L = t[("meta", "layout")][0]
    li = {}
    if _sib(L, "family") is not None:
        li["family"] = _sib(L, "family")
    for c in ("direction", "stability"):
        if L[c] is not None:
            li[c] = L[c]
    ln = []
    for r in t[("table", "nodes")]:
        e = {"ref": {"id": r["node_id"], "type": r["node_type"]}}
        if r["layout_rank"] is not None:
            e["rank"] = r["layout_rank"] if "M22" in MUT and r["layout_rank"] <= 2 ** 53 - 1 else str(r["layout_rank"])
        if r["layout_anchor"] is not None:
            e["anchor"] = TOK[r["layout_anchor"]]
        if len(e) > 1:
            ln.append(e)
    ln.sort(key=lambda e: wire_node_key(e["ref"]))
    if ln:
        li["nodes"] = ln
    if li:
        scene["layout_intent"] = li
    scene["enrichments"] = [{"igdm_payload_sha256": t[("meta", "igdc")][0]["igdm_payload_sha256"], "kind": "IGDC/1",
                             "payload_sha256": sha(hint_bytes)}]
    scene["extensions"] = ["igs-igdm/1"]
    return scene


def not_carried(t):
    out = set()
    for tbl, cols in NOT_CARRIED.items():
        for r in t[("table", tbl)]:
            for c in cols:
                if r.get(c) is not None or r.get(c + "_x") is not None:
                    out.add(f"{tbl}.{c}")
    return sorted(out)


def build_record(scene_bytes, core_bytes, artifact_sha, hint_bytes, t, admission=None):
    rec = {"record_spec": "igs-igdm-record/1", "extension": "igs-igdm/1", "scene_sha256": sha(scene_bytes),
           "core_scene_sha256": sha(core_bytes), "artifact_sha256": artifact_sha, "payload_sha256": sha(hint_bytes),
           "igdm_payload_sha256": t[("meta", "igdc")][0]["igdm_payload_sha256"], "route": "B",
           "checks": ["C0", "C1", "C2", "C3", "B0", "B1", "B2", "B3", "B4"]}
    nc = not_carried(t)
    if nc and "M30" not in MUT:
        rec["not_carried"] = nc
    if "M35" in MUT and admission is not None:
        rec["admission"] = admission
    return canon_bytes(rec)


# ---------------------------------------------------------------------------------------------------------------- 8 binding B0-B4
def b_err(code, step, reason=None, field=None):
    return IgdmError(code, step, reason=reason, field=field)


def ancestors(gid, parent):
    out, cur = [], parent.get(gid)
    while cur is not None:
        out.append(cur)
        cur = parent.get(cur)
    return out


def relation_violation(groups, members, key_of):
    """Shared by B4 and verifyEnrichedScene step 5. groups: {id: (intent, parent)}, members: list of (gid, node_key, sortkey)."""
    parent = {g: p for g, (_i, p) in groups.items()}
    anc = {g: set(ancestors(g, parent)) for g in groups}
    excl, hier = {}, {}
    for gid, nk, _sk in sorted(members, key=lambda m: m[2]):
        intent = groups[gid][0]
        if intent in ("collapse", "aggregate") and "M26" not in MUT:
            if nk in excl:
                return ("COLLAPSE_EXCLUSIVITY", key_of(gid, nk))
            excl[nk] = gid
        if intent == "hierarchy":
            for other in hier.get(nk, []):
                if not (other in anc[gid] or gid in anc[other]):
                    return ("HIERARCHY_CHAIN", key_of(gid, nk))
            hier.setdefault(nk, []).append(gid)
    has = {gid for gid, _nk, _sk in members}
    reach = set(has)
    for g in has:
        reach |= anc[g]
    for g in sorted(groups, key=u8):
        if g not in reach:
            return ("UNREACHABLE_GROUP", g)
    return None


def bind(scene_core: dict, artifact_sha: str, t):
    m = t[("meta", "igdc")][0]
    if m["target_serialization_profile"] != "ison-v1":
        raise b_err("HINT_PROFILE_UNSUPPORTED", "B0", "SERIALIZATION_PROFILE", "meta.igdc.target_serialization_profile")
    if m["target_multigraph"] != "false":
        raise b_err("HINT_PROFILE_UNSUPPORTED", "B0", "MULTIGRAPH", "meta.igdc.target_multigraph")
    if m["target_artifact_sha256"] != artifact_sha and "M24" not in MUT:
        raise b_err("HINT_TARGET_MISMATCH", "B1", None, "meta.igdc.target_artifact_sha256")
    if (m["target_directed"] == "true") != scene_core["graph"]["directed"]:
        raise b_err("HINT_FACT_MISMATCH", "B2", "DIRECTED", "meta.igdc.target_directed")
    snodes = {canon(n["ref"]) for n in scene_core["nodes"]}
    sedges = {canon(e["ref"]) for e in scene_core["edges"]}
    nrows = sorted(t[("table", "nodes")], key=lambda r: node_key(r["node_type"], parse_id(r["node_id"])))
    for r in nrows:
        if canon({"id": r["node_id"], "type": r["node_type"]}) not in snodes:
            raise b_err("HINT_UNRESOLVED_ADDRESS", "B3", "NODE", f"table.nodes.{r['node_type']}:{r['node_id']}")
    erows = sorted(t[("table", "edges")], key=lambda r: edge_key(hint_edge_wire(r)))
    for r in erows:
        if canon(hint_edge_wire(r)) not in sedges:
            raise b_err("HINT_UNRESOLVED_ADDRESS", "B3", "EDGE",
                        f"table.edges.{_ekey(r)}")
    mkey = lambda r: u8(f"{r['group_id']}/{r['node_type']}:{r['node_id']}")
    for r in sorted(t[("table", "members")], key=mkey):
        if canon({"id": r["node_id"], "type": r["node_type"]}) not in snodes and "M25" not in MUT:
            raise b_err("HINT_UNRESOLVED_ADDRESS", "B3", "MEMBER", f"table.members.{r['group_id']}/{r['node_type']}:{r['node_id']}")
    groups = {g["group_id"]: (g["intent"], g["parent_group_id"]) for g in t[("table", "groups")]}
    mem = [(r["group_id"], (r["node_type"], r["node_id"]), mkey(r)) for r in t[("table", "members")]]
    v = relation_violation(groups, mem, lambda g, nk: f"table.members.{g}/{nk[0]}:{nk[1]}" if nk else g)
    if v:
        reason, where = v
        raise b_err("HINT_RELATION_VIOLATION", "B4", reason, where if reason != "UNREACHABLE_GROUP" else f"table.groups.{where}")


# ---------------------------------------------------------------------------------------------------------------- 7 receipt (in-process) and 8 consume
_BRAND: set[int] = set()


class EnrichmentReceipt:
    def __init__(self, fields):
        self._f = dict(fields)
        _BRAND.add(id(self))

    def to_json(self):
        if "M42" in MUT:
            return {k: v for k, v in self._f.items() if k != "evidence"}
        raise ApiTypeError("not serializable")

    def facts(self):
        return dict(self._f)


def verification_label(r) -> str:
    if isinstance(r, dict) and "M41" in MUT:
        return "verified" if r.get("presented_as") == "verified" else "unverified"
    if isinstance(r, dict) and r.get("__clone__") and "M43" in MUT:
        return "verified" if r.get("presented_as") == "verified" else "unverified"
    if not isinstance(r, EnrichmentReceipt) or id(r) not in _BRAND:
        raise ApiTypeError("not an EnrichmentReceipt minted here")
    if "M23" in MUT:
        return "verified" if r._f["admission"] != "not_supplied" else "unverified"
    return "verified" if r._f["admission"] == "authorized" else "unverified"


def structured_clone(r):
    """structuredClone/postMessage of a #private-field object: a plain object with no fields and no brand."""
    if "M43" in MUT and isinstance(r, EnrichmentReceipt):
        d = dict(r._f)
        d["__clone__"] = True
        return d
    return {}


def json_stringify(consumption: dict):
    out = {}
    for k, v in consumption.items():
        if isinstance(v, (EnrichmentReceipt, TrustedAdmission)):
            out[k] = v.to_json()
        elif isinstance(v, bytes):
            out[k] = v.decode("latin-1")
        else:
            out[k] = v
    return json.dumps(out, default=str)


class Consumer:
    def __init__(self, pins: DeliveryPins, policy: TrustPolicy, presentation: str, limits=None):
        if presentation not in ("authorized-only", "allow-unverified"):
            raise ApiTypeError("presentation")
        self.pins, self.policy, self.presentation, self.limits = pins, policy, presentation, limits_of(limits)

    def consume(self, core: dict, hint_input):
        """core: {'ok': bool, 'scene': dict, 'scene_bytes': bytes, 'artifact_sha256': str, 'source': bytes, 'error': (code, reason)}.
        hint_input: None or {'hints': bytes, 'admission': None|{receipt,binding,payload}, ...}. Returns a dict."""
        if not core["ok"]:
            raise IgsError(*core["error"])                     # S0 rethrown
        if hint_input is None:
            return {"status": "absent", "core": core}
        if "M20" in MUT:
            pass
        hints = hint_input["hints"]
        L = self.limits

        def refused(e):
            return {"status": "refused", "core": core, "error": e}
        adm = hint_input.get("admission")
        pins = self.pins
        if "M36" in MUT and "pins" in hint_input:
            pins = DeliveryPins(hint_input["pins"])
        admission, failure, evidence = "not_supplied", None, None
        steps = ["H", "A", "A0"] if "M44" not in MUT else ["A", "H", "A0"]
        if "M37" in MUT:
            try:
                t0 = read_hint_set(hints, self._lim())
            except IgdmError as e:
                return refused(e)
        for step in steps:
            if step == "H":
                if len(hints) > L["maxPayloadBytes"]:
                    return refused(IgdmError("DATAMATICS_LIMIT_EXCEEDED", "C0", field="max_payload_bytes"))
            elif step == "A" and adm is not None:
                try:
                    evidence = authorize_hints(adm["receipt"], pins, core["source"], adm["binding"], adm["payload"], hints,
                                               self.policy, self._lim())
                    admission = "authorized"
                except IgdmError as e:
                    if self.presentation == "authorized-only":
                        return refused(e)
                    admission, failure = "not_authorized", {"code": e.code, "step": e.step, "field": e.field}
            elif step == "A0":
                if self.presentation == "authorized-only" and adm is None:
                    return refused(IgdmError("HINTS_NOT_AUTHORIZED", "A0", reason="NO_RECEIPT"))
        try:
            t = read_hint_set(hints, self._lim())
            bind(core["scene"], core["artifact_sha256"], t)
        except IgdmError as e:
            return refused(e)
        scene = build_scene(core["scene"], t, hints)
        if "M19" in MUT and admission == "authorized":
            scene["enrichments"][0]["x-admitted"] = True
        sb = canon_bytes(scene)
        rec = build_record(sb, core["scene_bytes"], core["artifact_sha256"], hints, t, admission)
        facts = {"scene_sha256": sha(sb), "extension": "igs-igdm/1", "payload_sha256": sha(hints), "admission": admission,
                 "presented_as": "verified" if admission == "authorized" else "unverified"}
        if failure:
            facts["admission_failure"] = failure
        if evidence is not None:
            facts["evidence"] = evidence
        rcpt = EnrichmentReceipt(facts)
        return {"status": "enriched", "core": core, "scene": scene, "sceneBytes": sb, "sceneSha256": sha(sb), "receipt": rcpt,
                "recordBytes": rec}

    def _lim(self):
        return dict(self.limits)


# ---------------------------------------------------------------------------------------------------------------- IGS/1 5.8 (minimal V1a verifier) and 6.11
ID_RE = re.compile(r"i:(0|-?[1-9][0-9]*)|s:.*", re.S)
X_KEY = re.compile(r"x-[a-z0-9][a-z0-9._-]*")


def _scene_err(reason):
    return IgsError("INVALID_SCENE", reason)


def _check_ref(ref):
    if not isinstance(ref, dict) or set(k for k in ref if not X_KEY.fullmatch(k)) != {"id", "type"}:
        raise _scene_err("SCHEMA")
    if not isinstance(ref["id"], str) or not ID_RE.fullmatch(ref["id"]):
        raise _scene_err("INVALID_ID")
    if ref["id"].startswith("i:") and not -2 ** 63 <= int(ref["id"][2:]) <= INT63:
        raise _scene_err("INVALID_ID")
    if not isinstance(ref["type"], str) or not _js_identifier(ref["type"]):
        raise _scene_err("INVALID_IDENTIFIER")


def _js_identifier(s):
    return s != "" and not any(ord(c) in JS_SPACE or c in ':|"\\' for c in s)   # scene-core IDENTIFIER uses JavaScript \s (design Q4)


MAX_X_DEPTH = 64


def _value_depth(v) -> int:
    """Nesting of arrays/objects in a value ([] is 1), computed iteratively."""
    best, stack = 0, [(v, 1)]
    while stack:
        x, d = stack.pop()
        if isinstance(x, (list, dict)):
            best = max(best, d)
            stack.extend((y, d + 1) for y in (x.values() if isinstance(x, dict) else x))
    return best


def _check_x_value(v):
    """Design 6.11 step 1a (rev 5) per value: the value is level 0, each array/object adds a level, a container at level 64 or
    deeper is TOO_DEEP; leaves: string without lone surrogate, non-negative safe integer, boolean; null or anything else
    INVALID_VALUE. Depth-first in document order, first failure wins."""
    stack = [(v, 0)]
    while stack:
        x, lvl = stack.pop()
        if isinstance(x, (list, dict)):
            if lvl >= MAX_X_DEPTH and "D05" not in MUT:
                raise _scene_err("TOO_DEEP")
            kids = list(x.values()) if isinstance(x, dict) else list(x)
            stack.extend((y, lvl + 1) for y in reversed(kids))
        elif "D09" in MUT:
            continue
        elif isinstance(x, bool):
            continue
        elif isinstance(x, str):
            if not well_formed(x):
                raise _scene_err("INVALID_STRING")
        elif isinstance(x, int):
            if not 0 <= x <= 2 ** 53 - 1:
                raise _scene_err("INVALID_NUMBER")
        elif isinstance(x, float):
            raise _scene_err("INVALID_NUMBER")
        else:
            raise _scene_err("INVALID_VALUE")


REMOVED_BY_PROJECTION = ("groups", "layout_intent", "interaction")


def check_x_values(s, *, skip_enrichments: bool, skip_removed: bool = False):
    """Every x- value of the schema objects, visited depth-first in document order (design 6.11 step 1a)."""
    stack = [s]
    while stack:
        x = stack.pop()
        if isinstance(x, dict):
            pending = []
            for k, v in x.items():
                if X_KEY.fullmatch(k):
                    pending.append(("value", v))
                elif skip_enrichments and k == "enrichments" and x is s:
                    continue
                elif skip_removed and k in REMOVED_BY_PROJECTION:
                    continue
                else:
                    pending.append(("walk", v))
            for kind, v in reversed(pending):
                stack.append(("__v__", v) if kind == "value" else v)
        elif isinstance(x, tuple) and x[0] == "__v__":
            _check_x_value(x[1])
        elif isinstance(x, list):
            stack.extend(reversed(x))


def decode_json(data: bytes):
    try:
        text = data.decode("utf-8")
    except UnicodeDecodeError:
        raise _scene_err("SCHEMA")
    if text.startswith("\ufeff"):
        raise _scene_err("SCHEMA")
    try:
        v = json.loads(text)
    except RecursionError:                            # CPython's C recursion limit; parse deep documents iteratively
        v = _json_iter(text)
    except ValueError:
        raise _scene_err("SCHEMA")
    return v


_WS = re.compile(r"[ \t\n\r]*")
_NUM = re.compile(r"-?(?:0|[1-9][0-9]*)(?:\.[0-9]+)?(?:[eE][+-]?[0-9]+)?")


def _json_iter(text: str):
    """Iterative RFC 8259 parser with json.loads semantics (used only when json.loads exceeds the C recursion limit)."""
    from json.decoder import scanstring
    i = _WS.match(text, 0).end()
    stack, cur_key, result, done = [], [], None, False

    def put(val):
        nonlocal result, done
        if not stack:
            result, done = val, True
        elif isinstance(stack[-1], list):
            stack[-1].append(val)
        else:
            stack[-1][cur_key.pop()] = val
    try:
        while True:
            i = _WS.match(text, i).end()
            if done:
                break
            c = text[i]
            if c == "[":
                j = _WS.match(text, i + 1).end()
                if text[j] != "]":
                    stack.append([])
                    i = j
                    continue
                val, i = [], j + 1
            elif c == "{":
                j = _WS.match(text, i + 1).end()
                if text[j] != "}":
                    if text[j] != '"':
                        raise ValueError
                    k, i = scanstring(text, j + 1)
                    i = _WS.match(text, i).end()
                    if text[i] != ":":
                        raise ValueError
                    stack.append({})
                    cur_key.append(k)
                    i += 1
                    continue
                val, i = {}, j + 1
            elif c == '"':
                val, i = scanstring(text, i + 1)
            elif text.startswith("true", i):
                val, i = True, i + 4
            elif text.startswith("false", i):
                val, i = False, i + 5
            elif text.startswith("null", i):
                val, i = None, i + 4
            else:
                m = _NUM.match(text, i)
                if not m:
                    raise ValueError
                tok = m.group(0)
                val = float(tok) if any(ch in tok for ch in ".eE") else int(tok)
                i = m.end()
            put(val)
            while stack:                               # after a value: ',' or a closer
                i = _WS.match(text, i).end()
                c = text[i]
                if c == ",":
                    i += 1
                    if isinstance(stack[-1], dict):
                        i = _WS.match(text, i).end()
                        if text[i] != '"':
                            raise ValueError
                        k, i = scanstring(text, i + 1)
                        i = _WS.match(text, i).end()
                        if text[i] != ":":
                            raise ValueError
                        cur_key.append(k)
                        i += 1
                    break
                if c in "]}" and (c == "]") == isinstance(stack[-1], list):
                    i += 1
                    put(stack.pop())
                    continue
                raise ValueError
        if i != len(text):
            raise ValueError
        return result
    except (ValueError, IndexError):
        raise _scene_err("SCHEMA")


def verify_core_scene(data: bytes) -> dict:
    """Minimal IGS/1 5.8 model (schema, canonical, F1, F3), used for projections; cross-checked against the frozen dist."""
    s = decode_json(data)
    if not isinstance(s, dict):
        raise _scene_err("SCHEMA")
    if "extensions" in s:
        ex = s["extensions"]
        if not isinstance(ex, list):
            raise _scene_err("SCHEMA")
        if ex:
            raise IgsError("UNSUPPORTED_EXTENSION")
        raise _scene_err("NON_CANONICAL")          # V1a answers [] before any field check (observed on the frozen dist, V03)
    top = {"igs", "address_scheme", "source", "graph", "nodes", "edges", "extensions"}
    for k in s:
        if k in ("groups", "enrichments", "layout_intent"):
            raise _scene_err("RESERVED_FIELD")
        if k not in top and not X_KEY.fullmatch(k):
            raise _scene_err("UNKNOWN_FIELD")
    for n in s.get("nodes", []):                       # per object, keys in document order (observed V1a interleaving, V89)
        for k in n:
            if k in RESERVED_OBJ:
                raise _scene_err("RESERVED_FIELD")
            if X_KEY.fullmatch(k):
                _check_x_value(n[k])
            elif k not in ("ref", "category", "label"):
                raise _scene_err("UNKNOWN_FIELD")
        _check_ref(n["ref"])
    for e in s.get("edges", []):
        for k in e:
            if k in RESERVED_OBJ:
                raise _scene_err("RESERVED_FIELD")
            if X_KEY.fullmatch(k):
                _check_x_value(e[k])
            elif k not in ("ref", "label"):
                raise _scene_err("UNKNOWN_FIELD")
        r = e["ref"]
        _check_ref(r["src"])
        _check_ref(r["tgt"])
        if not _js_identifier(r["rel"]):
            raise _scene_err("INVALID_IDENTIFIER")
        if not re.fullmatch(r"0|[1-9][0-9]*", r["ord"]):
            raise _scene_err("INVALID_ORDINAL")
    check_x_values(s, skip_enrichments=False)          # x- values elsewhere (top, graph, source, refs)
    canonical = dict(s)
    canonical["nodes"] = sorted(s["nodes"], key=lambda n: wire_node_key(n["ref"]))
    canonical["edges"] = sorted(s["edges"], key=lambda e: edge_key(e["ref"]))
    if "extensions" in canonical and canonical["extensions"] == []:
        del canonical["extensions"]
    if canon_bytes(canonical) != data:
        raise _scene_err("NON_CANONICAL")
    keys = [canon(n["ref"]) for n in s["nodes"]]
    if len(set(keys)) != len(keys):
        raise _scene_err("DUPLICATE_NODE_REF")
    ek = [canon(e["ref"]) for e in s["edges"]]
    if len(set(ek)) != len(ek):
        raise _scene_err("DUPLICATE_EDGE_REF")
    ks = set(keys)
    for e in s["edges"]:
        if canon(e["ref"]["src"]) not in ks or canon(e["ref"]["tgt"]) not in ks:
            raise _scene_err("DANGLING_EDGE_ENDPOINT")
        if not s["graph"]["directed"] and wire_node_key(e["ref"]["src"]) > wire_node_key(e["ref"]["tgt"]):
            raise _scene_err("NON_CANONICAL_ENDPOINTS")
    for n in s["nodes"]:
        if n["category"] != n["ref"]["type"]:
            raise _scene_err("CATEGORY_MISMATCH")
        if n["label"] != n["ref"]["id"][2:]:
            raise _scene_err("LABEL_MISMATCH")
    for e in s["edges"]:
        if e["label"] != e["ref"]["rel"]:
            raise _scene_err("LABEL_MISMATCH")
        if e["ref"]["ord"] != "0":
            raise _scene_err("UNEXPECTED_ORDINAL")
    return s


def _hv(cond):
    if not cond:
        raise _scene_err("INVALID_HINT_VALUE")


def _role_ok(v):
    return isinstance(v, str) and (v in ROLE or bool(X_RE.fullmatch(v)))


def _obj_fields(o, edge):
    for k, v in o.items():
        if k == "display_label" or k == "a11y_text":
            _hv(isinstance(v, str) and v != "")
        elif k in ("role", "ring", "a11y_role"):
            if edge and k != "role":
                raise _scene_err("RESERVED_FIELD")
            _hv(_role_ok(v))
        elif k == "emphasis":
            _hv(isinstance(v, str) and v in EMPHASIS)
        elif k == "badge":
            if edge:
                raise _scene_err("RESERVED_FIELD")
            _hv(isinstance(v, str) and 1 <= len(v) <= 16 and not any(ord(c) < 0x20 or 0x7F <= ord(c) <= 0x9F for c in v))
        elif k == "visibility":
            _hv(isinstance(v, str) and v in VISIBILITY)
        elif k == "lod_min":
            _hv(_is_int(v) and 0 <= v <= 1024)
        elif k == "interaction":
            _hv(isinstance(v, dict))
            allowed = ("selectable", "focusable") if edge else ("selectable", "focusable", "expandable", "drilldown")
            for ik, iv in v.items():
                if X_KEY.fullmatch(ik):
                    continue
                _hv(ik in allowed and isinstance(iv, bool))


def _canonical_enriched(s):
    c = json.loads(json.dumps(s))
    c["nodes"] = sorted(c["nodes"], key=lambda n: wire_node_key(n["ref"]))
    c["edges"] = sorted(c["edges"], key=lambda e: edge_key(e["ref"]))
    for o in c["nodes"] + c["edges"]:
        if o.get("interaction") == {}:
            del o["interaction"]
    if "groups" in c:
        for g in c["groups"]:
            g["members"] = sorted(g["members"], key=wire_node_key)
        c["groups"] = sorted(c["groups"], key=lambda g: u8(g["id"]))
        if not c["groups"]:
            del c["groups"]
    if "layout_intent" in c:
        li = c["layout_intent"]
        if "nodes" in li:
            li["nodes"] = sorted([e for e in li["nodes"] if set(e) - {"ref"}], key=lambda e: wire_node_key(e["ref"]))
            if not li["nodes"]:
                del li["nodes"]
        if not li:
            del c["layout_intent"]
    return c


def verify_enriched_scene(data: bytes, core_verify=verify_core_scene):
    s = decode_json(data)
    if not isinstance(s, dict) or "extensions" not in s or not isinstance(s["extensions"], list) or s["extensions"] == []:
        if "M39" in MUT and isinstance(s, dict) and s.get("extensions") == []:
            raise IgsError("UNSUPPORTED_EXTENSION")
        core_verify(data)
        return {"core_only": True}
    if s["extensions"] != ["igs-igdm/1"]:
        raise IgsError("UNSUPPORTED_EXTENSION")
    # step 1a (rev 5): x- values, EnrichmentRecord excluded; mutants D06 (removed objects skipped), D07 (after step 3), D08 (record included)
    if "D07" not in MUT:
        check_x_values(s, skip_enrichments="D08" not in MUT, skip_removed="D06" in MUT)
    # step 2 schema
    top = {"igs", "address_scheme", "source", "graph", "nodes", "edges", "extensions", "enrichments", "groups", "layout_intent"}
    for k in s:
        if k not in top and not X_KEY.fullmatch(k):
            raise _scene_err("UNKNOWN_FIELD")
    en = s.get("enrichments")
    if not isinstance(en, list) or len(en) != 1 or not isinstance(en[0], dict):
        raise _scene_err("INVALID_ENRICHMENT")
    rec = en[0]
    if "M38" in MUT:
        rec = {k: v for k, v in rec.items() if not X_KEY.fullmatch(k)}
    if set(rec) != {"kind", "payload_sha256", "igdm_payload_sha256"} or rec["kind"] != "IGDC/1" or \
            not all(isinstance(rec[k], str) and HEX64.fullmatch(rec[k]) for k in ("payload_sha256", "igdm_payload_sha256")):
        raise _scene_err("INVALID_ENRICHMENT")
    for objs, core in ((s["nodes"], ("ref", "category", "label")), (s["edges"], ("ref", "label"))):
        for o in objs:                                 # closed objects (step 2): unknown non-x- key -> UNKNOWN_FIELD
            for k in o:
                if k not in core and k not in RESERVED_OBJ and not X_KEY.fullmatch(k):
                    raise _scene_err("UNKNOWN_FIELD")
    for n in s["nodes"]:
        _obj_fields({k: v for k, v in n.items() if k in RESERVED_OBJ}, False)
    for e in s["edges"]:
        _obj_fields({k: v for k, v in e.items() if k in RESERVED_OBJ}, True)
    if "groups" in s:
        _hv(isinstance(s["groups"], list))
        for g in s["groups"]:
            for k in g:
                if k not in ("id", "intent", "members", "parent", "display_label", "role", "collapsed", "visibility", "lod_min",
                             "a11y_text") and not X_KEY.fullmatch(k):
                    raise _scene_err("UNKNOWN_FIELD")
            _hv(isinstance(g.get("id"), str) and bool(KEY_TOKEN.fullmatch(g["id"])))
            _hv(g.get("intent") in ("hull", "hierarchy", "collapse", "aggregate"))
            _hv(isinstance(g.get("members"), list))
            if "parent" in g:
                _hv(isinstance(g["parent"], str) and bool(KEY_TOKEN.fullmatch(g["parent"])))
            if "collapsed" in g:
                _hv(isinstance(g["collapsed"], bool))
            _obj_fields({k: v for k, v in g.items() if k in ("display_label", "role", "visibility", "lod_min", "a11y_text")}, False)
            for m in g["members"]:
                _check_ref(m)
    if "layout_intent" in s:
        li = s["layout_intent"]
        _hv(isinstance(li, dict))
        for k, v in li.items():
            if k == "family":
                _hv(isinstance(v, str) and (v in FAMILY or bool(X_RE.fullmatch(v))))
            elif k == "direction":
                _hv(isinstance(v, str) and v in DIRECTION and "family" in li)
            elif k == "stability":
                _hv(isinstance(v, str) and v in STABILITY)
            elif k == "nodes":
                _hv(isinstance(v, list))
                for e in v:
                    for ek, ev in e.items():
                        if ek == "ref":
                            _check_ref(ev)
                        elif ek == "rank":
                            _hv(isinstance(ev, str) and bool(re.fullmatch(r"0|[1-9][0-9]*", ev)) and len(ev) <= 19 and int(ev) <= INT63)
                        elif ek == "anchor":
                            _hv(isinstance(ev, bool))
                        elif not X_KEY.fullmatch(ek):
                            raise _scene_err("UNKNOWN_FIELD")
                    _hv("ref" in e)
            elif not X_KEY.fullmatch(k):
                raise _scene_err("UNKNOWN_FIELD")
    # step 3 canonical form
    if canon_bytes(_canonical_enriched(s)) != data:
        raise _scene_err("NON_CANONICAL")
    if "D07" in MUT:
        check_x_values(s, skip_enrichments=True)
    # step 4 projection
    proj = {k: v for k, v in s.items() if k not in ("extensions", "enrichments", "groups", "layout_intent")}
    proj["nodes"] = [{k: v for k, v in n.items() if k not in RESERVED_OBJ} for n in s["nodes"]]
    proj["edges"] = [{k: v for k, v in e.items() if k not in RESERVED_OBJ} for e in s["edges"]]
    core_bytes = canon_bytes(proj)
    core_verify(core_bytes)
    # step 5 integrity
    groups = s.get("groups", [])
    ids = [g["id"] for g in groups]
    if len(set(ids)) != len(ids):
        raise _scene_err("DUPLICATE_GROUP")
    parent = {g["id"]: g.get("parent") for g in groups}
    for g in groups:
        if g.get("parent") is not None and g["parent"] not in parent:
            raise _scene_err("UNKNOWN_PARENT_GROUP")
    for g in sorted(ids, key=u8):
        seen, cur = set(), g
        while cur is not None:
            if cur in seen:
                raise _scene_err("GROUP_CYCLE")
            seen.add(cur)
            cur = parent[cur]
    for g in ids:
        if len(ancestors(g, parent)) > 64:
            raise _scene_err("GROUP_DEPTH")
    rk = lambda r: (r["type"], r["id"])                # a ref names a node by (type, id); its own x- keys do not
    nodes = {rk(n["ref"]) for n in s["nodes"]}
    for g in groups:
        for m in g["members"]:
            if rk(m) not in nodes:
                raise _scene_err("DANGLING_MEMBER")
    lnodes = s.get("layout_intent", {}).get("nodes", [])
    for e in lnodes:
        if rk(e["ref"]) not in nodes:
            raise _scene_err("DANGLING_LAYOUT_NODE")
    for g in groups:
        ms = [rk(m) for m in g["members"]]
        if len(set(ms)) != len(ms):
            raise _scene_err("DUPLICATE_MEMBER")
    ls = [rk(e["ref"]) for e in lnodes]
    if len(set(ls)) != len(ls):
        raise _scene_err("DUPLICATE_LAYOUT_NODE")
    gm = {g["id"]: (g["intent"], g.get("parent")) for g in groups}
    mem = []
    for g in groups:
        for m in g["members"]:
            mem.append((g["id"], (m["type"], m["id"]), u8(f"{g['id']}/{m['type']}:{m['id']}")))
    v = relation_violation(gm, mem, lambda g, nk: g)
    if v:
        raise _scene_err(v[0])
    return {"scene": s, "sceneSha256": sha(data), "coreSceneBytes": core_bytes}
