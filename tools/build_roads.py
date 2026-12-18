"""tools/official_roads.json -> site/data/roads.js (route segments shown in the 路線 card).

usage: python -I tools/build_roads.py
"""
import json, os

HERE = os.path.dirname(os.path.abspath(__file__))
src = json.load(open(os.path.join(HERE, "official_roads.json"), encoding="utf-8"))
NAME = {"(河濱)": "河濱自行車道", "環東": "環東高架"}
out = {}
for course in ("full", "half"):
    out[course] = [[NAME.get(n, n), a, b] for n, a, b in src[course]]
js = ("// 由 tools/build_roads.py 自 tools/official_roads.json 產生（來源：秩序冊「各路口管制時間表」）\n"
      "export const ROADS = " + json.dumps(out, ensure_ascii=False) + ";\n")
open(os.path.join(HERE, "..", "site", "data", "roads.js"), "w", encoding="utf-8").write(js)
print({k: len(v) for k, v in out.items()})
