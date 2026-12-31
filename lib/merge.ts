// How one scorer's change combines with what is already on the card. No database code here.
import type { HoleEntry, Side } from './engine.ts';

export type Field = 'p1' | 'p2' | 'conceded';
export type Patch = { field: Field; value: number | Side | null };
export type Author = { key: string; name: string };
export type Authors = Partial<Record<Field, Author>>;

export const EMPTY: HoleEntry = { p1: null, p2: null, conceded: null };

/** Changes only the field being entered. A score and a given hole replace each other. */
export function applyPatch(current: HoleEntry, { field, value }: Patch): HoleEntry {
  if (field === 'conceded')
    return value == null ? { ...current, conceded: null } : { p1: null, p2: null, conceded: value as Side };
  return { ...current, conceded: value == null ? current.conceded : null, [field]: value };
}

/** Entries made by someone else that this change would alter. */
export function clashes(current: HoleEntry, patch: Patch, authors: Authors, me: string): Field[] {
  const next = applyPatch(current, patch);
  return (['p1', 'p2', 'conceded'] as Field[]).filter(
    (f) => current[f] != null && next[f] !== current[f] && authors[f]?.key !== me,
  );
}

/** Identifies what the scorer was shown, so a confirmation cannot overwrite a newer change. */
export const stamp = (e: HoleEntry) => JSON.stringify([e.p1, e.p2, e.conceded]);
