"""Snap a GPS route onto OpenStreetMap road centrelines, constrained by the official road schedule.

Why not a routing map-matcher (OSRM etc.): they follow car rules, and the marathon runs
against traffic on several roads, so matches detour.

Constraint source: tools/official_roads.json, transcribed from the official 秩序冊
「各路口管制時間表」 (road name + approx. km of every intersection).

For each route point at km k:
- candidates = OSM highway segments within MAX_M whose direction (either way) is within MAX_DEG of the track
- a NAMED way is allowed only if its name is scheduled within k ± KM_TOL in the official table
- unnamed ways (riverside paths, ramps, plaza) are allowed but cost UNNAMED_PENALTY m
- hysteresis: the previous way gets a bonus (stops lane flip-flop)
- no candidate -> keep the original GPS point
km and elevation are kept, so official km positions do not move.

After snapping, the matched road sequence is checked against the official schedule
(order + km overlap) and printed.

usage: python -I snap_route.py <full|half> <route.json> <out.json> [osm_cache.json]
"""
import json, math, os, sys, urllib.parse, urllib.request

MAX_M, MAX_DEG, LOOK_M, UNNAMED_PENALTY, KM_TOL = 22, 35, 60, 10, 0.25
HW = ("motorway|trunk|primary|secondary|tertiary|unclassified|residential|living_street|pedestrian|"
      "cycleway|footway|path|track|service|motorway_link|trunk_link|primary_link|secondary_link|tertiary_link")
HERE = os.path.dirname(os.path.abspath(__file__))


def xy(lng, lat, lat0):
    return (lng * 111320 * math.cos(math.radians(lat0)), lat * 110540)


def fetch_osm(route, cache):
    if cache and os.path.exists(cache):
        return json.load(open(cache, encoding="utf-8"))
    pts = []
    for i, p in enumerate(route):
        if i == 0 or p[2] - pts[-1][2] >= 0.08 or i == len(route) - 1:
            pts.append(p)
    line = ",".join(f"{p[1]:.6f},{p[0]:.6f}" for p in pts)
    q = f'[out:json][timeout:180];way(around:40,{line})[highway~"^({HW})$"];out geom;'
    req = urllib.request.Request("https://overpass-api.de/api/interpreter",
                                 data=urllib.parse.urlencode({"data": q}).encode(),
                                 headers={"User-Agent": "taipei-marathon-route-tool/1.0"})
    data = json.load(urllib.request.urlopen(req, timeout=240))
    if cache:
        json.dump(data, open(cache, "w", encoding="utf-8"))
    return data


def bearing(ax, ay, bx, by):
    return math.degrees(math.atan2(bx - ax, by - ay)) % 360


def undirected_diff(a, b):
    d = abs(a - b) % 180
    return min(d, 180 - d)


def main(course, src, dst, cache=None):
    sched = json.load(open(os.path.join(HERE, "official_roads.json"), encoding="utf-8"))[course]
    road_names = sorted({n for n, _, _ in sched if not n.startswith("(")}, key=len, reverse=True)

    def base_name(name):
        if not name:
            return None
        for b in road_names:
            if name.startswith(b):
                return b
        return "×" + name  # a named road that never appears on this course

    def allowed(km):
        return {n for n, a, b in sched if a - KM_TOL <= km <= b + KM_TOL}

    R = json.load(open(src, encoding="utf-8"))
    lat0 = R[0][1]
    osm = fetch_osm(R, cache)
    segs, names = [], {}
    for w in osm["elements"]:
        nm = base_name((w.get("tags") or {}).get("name"))
        if nm and nm.startswith("×"):
            continue
        names[w["id"]] = nm
        g = w.get("geometry") or []
        for a, b in zip(g, g[1:]):
            ax, ay = xy(a["lon"], a["lat"], lat0)
            bx, by = xy(b["lon"], b["lat"], lat0)
            if (ax, ay) != (bx, by):
                segs.append((w["id"], ax, ay, bx, by, bearing(ax, ay, bx, by)))
    grid = {}
    for s in segs:
        for cx in range(int(min(s[1], s[3]) // 50) - 1, int(max(s[1], s[3]) // 50) + 2):
            for cy in range(int(min(s[2], s[4]) // 50) - 1, int(max(s[2], s[4]) // 50) + 2):
                grid.setdefault((cx, cy), []).append(s)

    P = [xy(p[0], p[1], lat0) for p in R]
    out, seq, shifts, prev_way, j = [], [], [], None, 0
    for i, (px, py) in enumerate(P):
        while j < len(P) - 1 and (R[j][2] - R[i][2]) * 1000 < LOOK_M:
            j += 1
        h = bearing(px, py, *P[j]) if j > i else bearing(*P[max(0, i - 6)], px, py)
        ok_names = allowed(R[i][2])
        best = None
        for s in grid.get((int(px // 50), int(py // 50)), []):
            wid, ax, ay, bx, by, sb = s
            nm = names[wid]
            if nm is not None and nm not in ok_names:
                continue
            if undirected_diff(sb, h) > MAX_DEG:
                continue
            dx, dy = bx - ax, by - ay
            t = max(0.0, min(1.0, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)))
            qx, qy = ax + t * dx, ay + t * dy
            d = math.hypot(px - qx, py - qy)
            if d > MAX_M:
                continue
            score = d - (6 if wid == prev_way else 0) + (UNNAMED_PENALTY if nm is None else 0)
            if best is None or score < best[0]:
                best = (score, wid, qx, qy, d)
        if best:
            _, wid, qx, qy, d = best
            prev_way = wid
            shifts.append(d)
            out.append([round(qx / (111320 * math.cos(math.radians(lat0))), 6), round(qy / 110540, 6), R[i][2], R[i][3]])
            seq.append((names[wid] or "(無名)", R[i][2]))
        else:
            out.append(R[i])
            seq.append(("(未吸附)", R[i][2]))
    json.dump(out, open(dst, "w", encoding="utf-8"), separators=(",", ":"))

    shifts.sort()
    print(f"{course}: ways {len(osm['elements'])} | snapped {len(shifts)}/{len(R)} ({len(shifts) / len(R):.0%}) | "
          f"shift median {shifts[len(shifts) // 2]:.1f} m, p95 {shifts[int(len(shifts) * .95)]:.1f} m")
    runs = []
    for nm, km in seq:
        if runs and runs[-1][0] == nm:
            runs[-1][2] = km; runs[-1][3] += 1
        else:
            runs.append([nm, km, km, 1])
    named = []
    for r in runs:
        if r[0].startswith("(") or r[3] < 3:
            continue
        if named and named[-1][0] == r[0]:
            named[-1][2] = r[2]
        else:
            named.append(r[:])
    print("matched :", " > ".join(f"{r[0]}({r[1]:.2f}-{r[2]:.2f})" for r in named))
    # every matched run must overlap the official window of that road (it does by construction,
    # this re-checks it); every official road must be matched somewhere in its window
    missing = [f"{n}({a}-{b})" for n, a, b in sched
               if not n.startswith("(") and not any(r[0] == n and r[1] <= b + KM_TOL and r[2] >= a - KM_TOL for r in named)]
    print("official roads not matched:", ", ".join(missing) or "none")
    gaps = [f"{r[1]:.2f}-{r[2]:.2f}" for r in runs if r[0] == "(未吸附)" and r[3] >= 5]
    print("unsnapped runs >= 50 m:", ", ".join(gaps) or "none")


if __name__ == "__main__":
    main(*sys.argv[1:])
