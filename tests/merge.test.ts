import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyPatch, clashes, EMPTY } from '../lib/merge.ts';

const by = (key: string) => ({ key, name: key });

test('each scorer changes only the score they enter', () => {
  const first = applyPatch(EMPTY, { field: 'p1', value: 4 });
  assert.deepEqual(applyPatch(first, { field: 'p2', value: 5 }), { p1: 4, p2: 5, conceded: null });
  assert.deepEqual(clashes(first, { field: 'p2', value: 5 }, { p1: by('a') }, 'b'), []);
});

test('a different value for someone else’s entry is a clash, the same value is not', () => {
  const card = { p1: 4, p2: null, conceded: null };
  assert.deepEqual(clashes(card, { field: 'p1', value: 5 }, { p1: by('a') }, 'b'), ['p1']);
  assert.deepEqual(clashes(card, { field: 'p1', value: null }, { p1: by('a') }, 'b'), ['p1']);
  assert.deepEqual(clashes(card, { field: 'p1', value: 4 }, { p1: by('a') }, 'b'), []);
  assert.deepEqual(clashes(card, { field: 'p1', value: 5 }, { p1: by('a') }, 'a'), []);
});

test('giving a hole clashes with scores someone else entered, and the reverse', () => {
  assert.deepEqual(clashes({ p1: 4, p2: 5, conceded: null }, { field: 'conceded', value: 'p2' }, { p1: by('a'), p2: by('b') }, 'b'), ['p1']);
  assert.deepEqual(clashes({ p1: null, p2: null, conceded: 'p1' }, { field: 'p2', value: 4 }, { conceded: by('a') }, 'b'), ['conceded']);
});
