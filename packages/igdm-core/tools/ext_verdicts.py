"""Offline differential helper (design 39 section 11.3 group D): Ext's own reader verdicts for a batch of documents.

Usage (CPython 3.12 with ison-py 1.2.0 installed; never at run time, never in the browser):
    py -3.12 -P -E tools/ext_verdicts.py <isongraph-ext src dir> <batch.json> <out.json>
batch.json: [{"id": ..., "kind": "hints" | "receipt" | "policy", "path": ...}, ...]
out.json:   [{"id": ..., "code": ..., "step": ...} | {"id": ..., "ok": true} | {"id": ..., "crash": "<exception type>"}, ...]
"""
import json
import sys
import unicodedata

assert sys.version_info[:2] == (3, 12), sys.version
assert unicodedata.unidata_version == "15.0.0", unicodedata.unidata_version
sys.path.insert(0, sys.argv[1])

from isongraph_ext.igar.check import inspect_receipt  # noqa: E402
from isongraph_ext.igar.errors import IGARError  # noqa: E402
from isongraph_ext.igar.trust import TrustPolicy  # noqa: E402
from isongraph_ext.igdc.errors import IGDCError  # noqa: E402
from isongraph_ext.igdc.verify import verify_hints  # noqa: E402

RUN = {"hints": verify_hints, "receipt": inspect_receipt, "policy": TrustPolicy.from_ison}
out = []
for item in json.load(open(sys.argv[2], encoding="utf-8")):
    data = open(item["path"], "rb").read()
    try:
        RUN[item["kind"]](data)
        out.append({"id": item["id"], "ok": True})
    except (IGDCError, IGARError) as e:
        out.append({"id": item["id"], "code": e.code, "step": e.step})
    except Exception as e:  # an uncaught Ext error has no code and no step
        out.append({"id": item["id"], "crash": type(e).__name__})
json.dump(out, open(sys.argv[3], "w", encoding="utf-8"))
