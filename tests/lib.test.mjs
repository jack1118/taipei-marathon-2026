import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bearing, computeHeadings, idxAtKm, stepIdx, panoFor, nearbyLandmarks, nearestIdx } from '../site/lib.js';

// straight line due north, one point every 10 m (0.00009 deg lat ≈ 10 m)
const north = Array.from({ length: 101 }, (_, i) => [121.5, 25 + i * 0.00009, i * 0.01, 5]);

test('bearing: north is 0, east is 90', () => {
  assert.ok(Math.abs(bearing([0, 0], [0, 1]) - 0) < 1e-6);
  assert.ok(Math.abs(bearing([0, 0], [1, 0]) - 90) < 1e-6);
});

test('computeHeadings: straight north route heads ~0 everywhere', () => {
  const H = computeHeadings(north, 60);
  assert.equal(H.length, north.length);
  for (const h of H) assert.ok(h < 1 || h > 359, `heading ${h}`);
});

test('idxAtKm clamps outside the route', () => {
  assert.equal(idxAtKm(north, -5), 0);
  assert.equal(idxAtKm(north, 0.5), 50);
  assert.equal(idxAtKm(north, 99), north.length - 1);
});

test('stepClampsAtEnds', () => {
  assert.equal(stepIdx(north, north.length - 1, +1, 20), north.length - 1);
  assert.equal(stepIdx(north, 0, -1, 20), 0);
  assert.equal(stepIdx(north, 10, +1, 20), 12);
  assert.equal(stepIdx(north, 10, -1, 20), 8);
});

test('panoFor finds a neighbour within two slots, else null', () => {
  const P = [null, null, [5, 'A', '2025-01', 0, 0], null, null, null, null, null];
  assert.equal(panoFor(P, 0.00)[1], 'A');   // slot 0 -> slot 2
  assert.equal(panoFor(P, 0.08)[1], 'A');   // slot 4 -> slot 2
  assert.equal(panoFor(P, 0.12), null);     // slot 6: nearest is 4 slots away
  assert.equal(panoFor([], 1), null);
});

test('nearbyLandmarks: ahead and sides only, nearest first, max n', () => {
  const p = north[50];
  const L = [
    ['ahead', 121.5, p[1] + 0.002],        // ~220 m north
    ['behind', 121.5, p[1] - 0.001],       // ~110 m south -> excluded
    ['right', 121.501, p[1]],              // ~100 m east
    ['far', 121.5, p[1] + 0.02],           // > 800 m -> excluded
  ];
  const r = nearbyLandmarks(p, 0, L, 800, 2);
  assert.deepEqual(r.map(o => o.t), ['right', 'ahead']);
  assert.equal(r[0].dir, '右側');
  assert.equal(r[1].dir, '正前方');
});

test('nearestIdx picks the closest route point', () => {
  assert.equal(nearestIdx(north, { lng: 121.5, lat: 25 + 30 * 0.00009 + 0.00001 }), 30);
});
