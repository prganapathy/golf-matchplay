import { test } from 'node:test';
import assert from 'node:assert/strict';
import { allowedTees, defaultTeeId, teeProblems, type Tee } from '../lib/tees.ts';

const tee = (id: string, rating: number, extra: Partial<Tee> = {}): Tee =>
  ({ id, name: id, color: '', gender: '', rating, slope: 120, ...extra });
const tees = [tee('blue', 73), tee('white', 71), tee('gold', 69, { minAge: 60 }), tee('red', 68, { allowGender: 'F' })];
const man = { dob: '1985-05-01', handicap_index: 12, gender: 'M' };
const ids = (p: typeof man, d = {}) => allowedTees('2027-01-15', p, tees, d).map((t) => t.id);

test('lists the tees a player may choose, lowest rating first', () => {
  assert.deepEqual(ids(man), ['white', 'blue']);
  assert.deepEqual(ids({ ...man, dob: '1960-01-01' }), ['gold', 'white', 'blue']);
  assert.deepEqual(ids({ ...man, gender: 'F' }), ['red', 'white', 'blue']);
});

test('age is taken on the start date', () => {
  assert.equal(teeProblems('2027-01-15', { ...man, dob: '1967-01-16' }, tees[2]).length, 1);
  assert.equal(teeProblems('2027-01-15', { ...man, dob: '1967-01-15' }, tees[2]).length, 0);
});

test('the tournament restriction replaces the gender on the course tee', () => {
  assert.equal(teeProblems('2027-01-15', man, tee('a', 70, { gender: 'F' })).length, 1);
  assert.equal(teeProblems('2027-01-15', man, tee('a', 70, { gender: 'F', allowGender: '' })).length, 0);
});

test('all needs both conditions, any needs one, gender always applies', () => {
  const rules = { minAge: 60, minHcp: 18, allowGender: 'M' };
  const all = tee('g', 68, rules);
  const any = tee('g', 68, { ...rules, match: 'any' });
  const passes = (t: Tee, dob: string, index: number, gender = 'M') =>
    teeProblems('2027-01-15', { dob, handicap_index: index, gender }, t).length === 0;
  assert.equal(passes(all, '1960-01-01', 20), true);
  assert.equal(passes(all, '1960-01-01', 10), false);
  assert.equal(passes(any, '1960-01-01', 10), true);
  assert.equal(passes(any, '1990-01-01', 20), true);
  assert.equal(passes(any, '1990-01-01', 10), false);
  assert.equal(passes(any, '1960-01-01', 20, 'F'), false);
});

test('any with only one kind of condition still enforces it', () => {
  assert.equal(teeProblems('2027-01-15', man, tee('g', 68, { minAge: 60, match: 'any' })).length, 1);
});

test('the default tee comes from the tournament choice for that gender', () => {
  const d = { M: 'blue', F: 'red' };
  assert.equal(defaultTeeId(d, 'm'), 'blue');
  assert.equal(defaultTeeId(d, 'F'), 'red');
  assert.equal(defaultTeeId(d, ''), undefined);
});

test('a default tee stays open even if the restrictions would exclude the player', () => {
  assert.deepEqual(ids(man, { M: 'gold' }), ['gold', 'white', 'blue']);
});

test('a player’s own default overrides the tournament default and stays open to them', () => {
  const p = { ...man, default_tee_id: 'red' };
  assert.equal(defaultTeeId({ M: 'blue' }, 'M', 'red'), 'red');
  assert.deepEqual(allowedTees('2027-01-15', p, tees, { M: 'blue' }).map((t) => t.id), ['red', 'white', 'blue']);
});
