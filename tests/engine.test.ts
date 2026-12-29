import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../lib/engine.ts';

const holes = Array.from({ length: 18 }, (_, i) => ({ n: i + 1, par: 4, si: i + 1 }));
const seq = (s: string): (E.Side | null)[] => [...s].map((c) => (c === 'a' ? 'p1' : c === 'b' ? 'p2' : 'halve'));

test('course and playing handicap', () => {
  const ch = E.courseHandicap(10, 130, 71.2, 72, 18);
  assert.ok(Math.abs(ch - 10.704) < 0.001);
  assert.equal(E.playingHandicap(ch, 100), 11);
  assert.equal(E.playingHandicap(ch, 75), 8);
});

test('strokes go to the hardest holes, wrapping past 18', () => {
  const s = E.strokesByHole(20, holes);
  assert.equal(s[1], 2);
  assert.equal(s[2], 2);
  assert.equal(s[3], 1);
  assert.equal(Object.values(s).reduce((a, b) => a + b), 20);
});

test('net hole result and concessions', () => {
  assert.equal(E.holeResult({ p1: 5, p2: 4, conceded: null }, 1, 0), 'halve');
  assert.equal(E.holeResult({ p1: 5, p2: null, conceded: null }, 0, 0), null);
  assert.equal(E.holeResult({ p1: null, p2: null, conceded: 'p2' }, 0, 0), 'p2');
});

test('closes out 3 & 2 and ignores later holes', () => {
  const s = E.matchState(seq('aaa' + '='.repeat(13) + 'bb'), 18, false);
  assert.equal(s.text, '3 & 2');
  assert.equal(s.thru, 16);
});

test('live status, dormie, halved and sudden death', () => {
  assert.equal(E.matchState(seq('ab'), 18, false).text, 'AS');
  assert.equal(E.matchState(seq('a'.repeat(2) + '='.repeat(14)), 18, false).decided, false);
  assert.equal(E.matchState(seq('='.repeat(18)), 18, false).winner, 'halve');
  assert.equal(E.matchState(seq('='.repeat(18)), 18, true).decided, false);
  const sd = E.matchState(seq('='.repeat(19) + 'b'), 18, true);
  assert.equal(sd.winner, 'p2');
  assert.equal(sd.text, '1 UP (20th)');
  assert.equal(E.matchState(seq('='.repeat(17) + 'a'), 18, false).text, '1 UP');
});

test('a missing hole stops the running score', () => {
  assert.equal(E.matchState(['p1', null, 'p1'], 18, false).thru, 1);
});

test('shotgun order wraps', () => {
  assert.deepEqual(E.playOrder(18, 7).slice(10, 14), [17, 18, 1, 2]);
  assert.equal(E.holeAt(19, 18, 7), 7);
});

test('round robin pairs everyone once per leg', () => {
  for (const n of [3, 4, 5]) {
    const ids = Array.from({ length: n }, (_, i) => i + 1);
    const one = E.roundRobin(ids, 1);
    assert.equal(one.length, (n * (n - 1)) / 2);
    assert.equal(new Set(one.map((m) => [m.p1, m.p2].sort().join('-'))).size, one.length);
    assert.equal(E.roundRobin(ids, 2).length, one.length * 2);
  }
});

const pts = { win: 2, halve: 1, loss: 0 };

test('head to head separates two tied players', () => {
  const t = E.standings([1, 2, 3], [
    { p1: 1, p2: 2, winner: 1, holes: [1] },
    { p1: 2, p2: 3, winner: 2, holes: [1, 1, 1, 1] },
  ], pts, 18);
  assert.deepEqual(t.map((r) => r.id), [1, 2, 3]);
});

test('three way tie falls to holes margin, full tie is flagged then overridden', () => {
  const circle = (m: number) => [
    { p1: 1, p2: 2, winner: 1, holes: [1, 1, 1] },
    { p1: 2, p2: 3, winner: 2, holes: [1] },
    { p1: 3, p2: 1, winner: 3, holes: Array(m).fill(1) },
  ];
  assert.equal(E.standings([1, 2, 3], circle(1), pts, 18)[0].id, 1);
  const level = [
    { p1: 1, p2: 2, winner: null, holes: [] },
  ];
  const tied = E.standings([1, 2], level, pts, 18);
  assert.ok(tied.every((r) => r.tied && r.rank === 1));
  const fixed = E.standings([1, 2], level, pts, 18, [2, 1]);
  assert.deepEqual(fixed.map((r) => r.id), [2, 1]);
  assert.ok(fixed.every((r) => !r.tied));
});

test('bracket gives byes to top seeds and separates pods', () => {
  assert.deepEqual(E.firstRound([1, 2, 3, 4, 5, 6]), [[1, null], [4, 5], [2, null], [3, 6]]);
  const pod = new Map([[1, 1], [2, 2], [3, 2], [4, 1]]);
  const seeds = E.separatePods([1, 2, 3, 4], pod);
  for (const [a, b] of E.firstRound(seeds)) assert.notEqual(pod.get(a!), pod.get(b!));
});
