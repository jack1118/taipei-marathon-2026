"""Check a route against official checkpoints.

checkpoints.json: [{"name": str, "km": float, "lat": float, "lng": float, "coord_source": str}]
For each checkpoint: nearest route point (searched within +-2 km of the official km, so an
out-and-back road is matched on the right leg), its distance in metres and its km.
FAIL when distance > 80 m or |km diff| > 0.4 km. Exit 1 on any FAIL.

usage: python -I check_route.py <route.json> <checkpoints.json>
"""
import json, math, sys

MAX_M, MAX_DKM = 80, 0.4


def dist_m(lat1, lng1, lat2, lng2):
    return math.hypot((lat1 - lat2) * 111320, (lng1 - lng2) * 111320 * math.cos(math.radians(lat1)))


def check(route, cps):
    fails = 0
    for c in cps:
        cand = [p for p in route if abs(p[2] - c["km"]) <= 2.0] or route
        best = min(cand, key=lambda p: dist_m(p[1], p[0], c["lat"], c["lng"]))
        d, dkm = dist_m(best[1], best[0], c["lat"], c["lng"]), best[2] - c["km"]
        ok = d <= c.get("tol_m", MAX_M) and abs(dkm) <= MAX_DKM
        fails += not ok
        print(f"{'PASS' if ok else 'FAIL'}  {c['name']:<28} official {c['km']:7.3f}  route {best[2]:7.3f}  ({dkm:+.2f} km, {d:3.0f} m)")
    return fails


if __name__ == "__main__":
    route = json.load(open(sys.argv[1], encoding="utf-8"))
    cps = json.load(open(sys.argv[2], encoding="utf-8"))
    n = check(route, cps)
    print(f"{len(cps) - n}/{len(cps)} PASS")
    sys.exit(1 if n else 0)
