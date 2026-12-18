import { test } from 'node:test';
import assert from 'node:assert/strict';
import { COURSES, COMMON } from '../site/data/courses.js';

const inc = a => a.every((x, i) => i === 0 || x > a[i - 1]);

test('start times and distances match the regulation', () => {
  assert.equal(COURSES.full.assemble, '06:00');
  assert.equal(COURSES.full.start, '06:30');
  assert.equal(COURSES.full.limitMin, 330);
  assert.equal(COURSES.full.distanceKm, 42.195);
  assert.equal(COURSES.half.assemble, '06:30');
  assert.equal(COURSES.half.start, '07:00');
  assert.equal(COURSES.half.limitMin, 180);
  assert.equal(COURSES.half.distanceKm, 21.0975);
});

for (const id of ['full', 'half']) {
  test(`${id}: cutoffs and aid stations are ordered; last cutoff is the finish`, () => {
    const c = COURSES[id];
    assert.ok(inc(c.cutoffs.map(x => x.km)));
    assert.ok(inc(c.aid.map(x => x.km)));
    assert.equal(c.cutoffs.at(-1).km, c.distanceKm);
    assert.ok(c.cutoffs.every(x => /^\d\d:\d\d$/.test(x.time)));
    assert.ok(c.aid.every(a => a.items.includes('水') && a.items.includes('運動飲料')));
    assert.ok(c.sources.length >= 1 && c.sources.every(s => s.url.startsWith('https://www.taipeicitymarathon.com/')));
  });
}

test('counts match the official tables', () => {
  assert.equal(COURSES.full.cutoffs.length, 7);
  assert.equal(COURSES.half.cutoffs.length, 4);
  assert.equal(COURSES.full.aid.length, 15);
  assert.equal(COURSES.half.aid.length, 7);
});

test('common info has a timestamp and the race-day kit rule', () => {
  assert.match(COMMON.updatedAt, /^2026-12-18 \d\d:\d\d$/);
  assert.ok(COMMON.pickupKit.noRaceDay);
  assert.ok(COMMON.pickupKit.time.endsWith(COMMON.pickupKit.lastDay));
  const d = COMMON.pickupKit.days;
  assert.equal(d.length, 3);
  assert.equal(`${d[2].label}${d[2].open}–${d[2].close}`, COMMON.pickupKit.lastDay);
  assert.ok(COMMON.pickupKit.time.startsWith(`12/17（四）–12/18（五）${d[0].open}–${d[0].close}`));
  assert.equal(`${d[2].date}T${d[2].close}:00+08:00`, COMMON.pickupKit.deadline);
  assert.equal(new Date(COMMON.pickupKit.deadline).toISOString(), '2026-12-19T10:00:00.000Z');
});
