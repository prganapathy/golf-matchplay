import { test } from 'node:test';
import assert from 'node:assert/strict';
import { eligibleTees, teeProblems, type Tee } from '../lib/tees.ts';

const tee = (id: string, rating: number, extra: Partial<Tee> = {}): Tee =>
  ({ id, name: id, color: '', gender: '', rating, slope: 120, ...extra });
const tees = [tee('blue', 73), tee('white', 71), tee('gold', 69, { minAge: 60 }), tee('red', 68, { allowGender: 'F' })];
const man = { dob: '1985-05-01', handicap_index: 12, gender: 'M' };
const ids = (p: typeof man) => eligibleTees('2027-01-15', p, tees).map((t) => t.id);

test('default is the lowest rating the player is eligible for', () => {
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
