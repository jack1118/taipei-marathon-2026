"""Reduce pano.json to [routeIdx, pano_id] per 20 m slot (null kept).

Google Street View policy: pano IDs may be stored indefinitely, other Google Maps Content
(capture date, pano location, copyright) may not be pre-fetched or stored.
https://developers.google.com/maps/documentation/streetview/policies

usage: python -I strip_pano.py <pano.json> [...]
"""
import json, sys

for path in sys.argv[1:]:
    P = json.load(open(path, encoding="utf-8"))
    out = [[o[0], o[1]] if o else None for o in P]
    json.dump(out, open(path, "w", encoding="utf-8"), separators=(",", ":"))
    print(path, len(out), "slots,", sum(1 for o in out if o), "panos")
