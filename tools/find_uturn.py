"""Find the sharpest heading reversal (U-turn) of a route within a km window.

usage: python -I find_uturn.py <route.json> <km_from> <km_to>
prints the km and lat/lng of the U-turn apex (point where the track reverses direction).
"""
import json, math, sys


def bearing(a, b):
    la1, la2 = math.radians(a[1]), math.radians(b[1])
    dl = math.radians(b[0] - a[0])
    y = math.sin(dl) * math.cos(la2)
    x = math.cos(la1) * math.sin(la2) - math.sin(la1) * math.cos(la2) * math.cos(dl)
    return (math.degrees(math.atan2(y, x)) + 360) % 360


R = json.load(open(sys.argv[1], encoding="utf-8"))
lo, hi = float(sys.argv[2]), float(sys.argv[3])
best = None
for i in range(5, len(R) - 5):
    if not (lo <= R[i][2] <= hi):
        continue
    turn = abs((bearing(R[i], R[i + 5]) - bearing(R[i - 5], R[i]) + 540) % 360 - 180)
    if best is None or turn > best[0]:
        best = (turn, i)
turn, i = best
print(f"U-turn {turn:.0f} deg at km {R[i][2]:.2f}  lat {R[i][1]:.6f} lng {R[i][0]:.6f}")
