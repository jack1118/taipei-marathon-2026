"""GPX -> route JSON [[lng, lat, km, ele], ...].

Keeps only position, elevation and cumulative distance (no time, heart rate, cadence, device).
Distance is scaled so the last point equals the official race distance.

usage: python -I gpx2route.py <in.gpx> <out.json> <spacing_m> <official_km>
"""
import json, math, re, sys


def haversine(p, q):
    la1, la2 = math.radians(p[0]), math.radians(q[0])
    h = math.sin((la2 - la1) / 2) ** 2 + math.cos(la1) * math.cos(la2) * math.sin(math.radians(q[1] - p[1]) / 2) ** 2
    return 2 * 6371000 * math.asin(math.sqrt(h))


def main(src, dst, spacing, official_km):
    s = open(src, encoding="utf-8").read()
    pts = [(float(a), float(b), float(c)) for a, b, c in
           re.findall(r'<trkpt lat="([\d.]+)" lon="([\d.]+)">\s*<ele>([\d.\-]+)</ele>', s)]
    out, cum, acc = [], 0.0, 0.0
    for i, p in enumerate(pts):
        if i:
            d = haversine(pts[i - 1], p)
            cum += d
            acc += d
        if i == 0 or acc >= spacing or i == len(pts) - 1:
            out.append([p[1], p[0], cum, p[2]])
            acc = 0.0
    scale = official_km * 1000 / cum
    route = [[round(x, 6), round(y, 6), round(m * scale / 1000, 4), round(e, 1)] for x, y, m, e in out]
    json.dump(route, open(dst, "w", encoding="utf-8"), separators=(",", ":"))
    print(f"points {len(route)}  gps {cum / 1000:.2f} km -> {official_km} km (scale {scale:.4f})")


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2], float(sys.argv[3]), float(sys.argv[4]))
