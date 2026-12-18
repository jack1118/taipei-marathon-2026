// Pure route helpers (no DOM). Route point = [lng, lat, km, ele].

const M_PER_DEG_LAT = 111320;
const mPerDegLng = lat => 111320 * Math.cos(lat * Math.PI / 180);

export function distM(a, b) {
  return Math.hypot((a[0] - b[0]) * mPerDegLng(a[1]), (a[1] - b[1]) * M_PER_DEG_LAT);
}

export function bearing(a, b) {
  const r = d => d * Math.PI / 180, la1 = r(a[1]), la2 = r(b[1]), dl = r(b[0] - a[0]);
  const y = Math.sin(dl) * Math.cos(la2);
  const x = Math.cos(la1) * Math.sin(la2) - Math.sin(la1) * Math.cos(la2) * Math.cos(dl);
  return (Math.atan2(y, x) * 180 / Math.PI + 360) % 360;
}

// Heading at each point = bearing to the point lookaheadM further on (smooths GPS jitter).
export function computeHeadings(route, lookaheadM = 60) {
  const H = new Array(route.length);
  let j = 0;
  for (let i = 0; i < route.length; i++) {
    if (j < i) j = i;
    while (j < route.length - 1 && (route[j][2] - route[i][2]) * 1000 < lookaheadM) j++;
    H[i] = j > i ? bearing(route[i], route[j]) : (i ? H[i - 1] : 0);
  }
  return H;
}

export function idxAtKm(route, km) {
  if (km <= route[0][2]) return 0;
  const i = route.findIndex(p => p[2] >= km - 1e-9);
  return i < 0 ? route.length - 1 : i;
}

export function stepIdx(route, idx, dir, stepM) {
  return idxAtKm(route, route[idx][2] + dir * stepM / 1000);
}

// panos[k] covers km k*stepM/1000; look at k, k-1, k+1, k-2, k+2.
export function panoFor(panos, km, stepM = 20) {
  const k = Math.round(km * 1000 / stepM);
  for (const d of [0, -1, 1, -2, 2]) if (panos[k + d]) return panos[k + d];
  return null;
}

const DIRS = ['正前方', '右前方', '右側', '右後方', '後方', '左後方', '左側', '左前方'];

// Landmarks within maxM that are ahead or to the side (relative bearing not within 110–250°).
export function nearbyLandmarks(p, heading, landmarks, maxM = 800, n = 2) {
  return landmarks
    .map(([t, x, y]) => ({ t, rel: (bearing(p, [x, y]) - heading + 360) % 360, distM: distM(p, [x, y]) }))
    .filter(o => o.distM < maxM && (o.rel <= 110 || o.rel >= 250))
    .sort((a, b) => a.distM - b.distM)
    .slice(0, n)
    .map(o => ({ t: o.t, dir: DIRS[Math.round(o.rel / 45) % 8], distM: Math.round(o.distM / 10) * 10 }));
}

export function nearestIdx(route, ll) {
  let best = 0, bd = Infinity;
  route.forEach((p, i) => { const d = distM(p, [ll.lng, ll.lat]); if (d < bd) { bd = d; best = i; } });
  return best;
}

// Position on the polyline at a given km (linear between neighbouring points): [lng, lat, segIdx].
export function pointAtKm(route, km) {
  if (km <= route[0][2]) return [route[0][0], route[0][1], 0];
  const last = route.length - 1;
  if (km >= route[last][2]) return [route[last][0], route[last][1], last];
  let i = Math.max(0, idxAtKm(route, km) - 1);
  while (i < last - 1 && route[i + 1][2] < km) i++;
  const a = route[i], b = route[i + 1], t = (km - a[2]) / (b[2] - a[2] || 1);
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, i];
}

// Interpolate between two bearings along the shorter arc; result in [0, 360).
export function lerpAngle(a, b, t) {
  const d = ((b - a + 540) % 360) - 180;
  return (a + d * t + 360) % 360;
}
