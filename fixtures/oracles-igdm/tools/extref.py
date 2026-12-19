#!/usr/bin/env python3
"""Ext's Python reference at the pin, used ONLY for reader-parity verdicts (design 11.3 groups H and D; OD-9).

Set EXT_SRC to `<isongraph-ext clone at 86c463f>/isongraph-ext/src` (required; there is no default). Needs ison-py 1.2.0.
Every function returns a verdict tuple: ("ok",) or ("reject", code, step, field), or ("crash", exception name).
"""
from __future__ import annotations

import os
import sys

if not os.environ.get("EXT_SRC"):
    sys.exit("extref: set EXT_SRC to <isongraph-ext clone at 86c463f>/isongraph-ext/src")
sys.path.insert(0, os.environ["EXT_SRC"])

import ison_parser  # noqa: E402
from isongraph_ext.igdm import records as R  # noqa: E402
from isongraph_ext.igdc import verify_hints, parse_id, tag_id, IGDCError, TwinGuard  # noqa: E402
from isongraph_ext.igar import inspect_receipt, IGARError, TrustPolicy, DeliveryPins  # noqa: E402

assert ison_parser.__version__ == "1.2.0"


def limits(over: dict | None):
    m = {"maxPayloadBytes": "max_payload_bytes", "maxRowsPerTable": "max_rows_per_table", "maxGroupDepth": "max_group_depth"}
    return R.Limits(**{m[k]: v for k, v in (over or {}).items()})


def _run(fn):
    try:
        fn()
        return ("ok",)
    except (IGDCError, IGARError) as e:
        return ("reject", e.code, e.step, e.field)
    except Exception as e:  # noqa: BLE001  (an uncaught reference error is itself a recorded fact)
        return ("crash", type(e).__name__)


def hints(data: bytes, lim=None):
    return _run(lambda: verify_hints(data, limits=limits(lim)))


def receipt(data: bytes, lim=None):
    return _run(lambda: inspect_receipt(data, limits=limits(lim)))


def policy(data: bytes, lim=None):
    return _run(lambda: TrustPolicy.from_ison(data, limits=limits(lim)))


def pins(data: bytes, names, lim=None):
    return _run(lambda: DeliveryPins.from_sha256sums(data, names=frozenset(names), limits=limits(lim)))


def address(op: str, value):
    if op == "parse":
        return _run(lambda: parse_id(value))
    if op == "tag":
        return _run(lambda: tag_id(value))
    raise ValueError(op)


def model(data: bytes):
    """ison-py's typed model of a hint document (group M)."""
    return ison_parser.loads(data.decode("utf-8"))
