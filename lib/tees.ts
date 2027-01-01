// Tee eligibility. No database or framework code here.

export type CourseTee = {
  id: string;
  name: string;
  color: string;
  gender: string; // who the rating is for: 'M', 'F' or '' (any)
  rating: number;
  slope: number;
  distance?: number | null;
};
/** A tee as used in one tournament, with that tournament's restrictions. */
export type Tee = CourseTee & {
  allowGender?: string;
  minAge?: number | null;
  maxAge?: number | null;
  minHcp?: number | null;
  maxHcp?: number | null;
  match?: 'all' | 'any'; // how the age and handicap conditions combine
};
type Who = { dob: string | null; handicap_index: number | null; gender: string; default_tee_id?: string | null };

export function ageOn(date: string, dob: string) {
  return Number(date.slice(0, 4)) - Number(dob.slice(0, 4)) - (date.slice(5) < dob.slice(5) ? 1 : 0);
}

export function teeProblems(startDate: string, p: Who, tee: Tee): string[] {
  const age: string[] = [];
  const hcp: string[] = [];
  const hasAge = tee.minAge != null || tee.maxAge != null;
  const hasHcp = tee.minHcp != null || tee.maxHcp != null;
  if (hasAge) {
    if (!p.dob) age.push('date of birth is missing');
    else {
      const years = ageOn(startDate, p.dob);
      if (tee.minAge != null && years < tee.minAge) age.push(`age ${years} is under ${tee.minAge}`);
      if (tee.maxAge != null && years > tee.maxAge) age.push(`age ${years} is over ${tee.maxAge}`);
    }
  }
  if (hasHcp) {
    if (p.handicap_index == null) hcp.push('handicap index is missing');
    else {
      if (tee.minHcp != null && p.handicap_index < tee.minHcp) hcp.push(`index is under ${tee.minHcp}`);
      if (tee.maxHcp != null && p.handicap_index > tee.maxHcp) hcp.push(`index is over ${tee.maxHcp}`);
    }
  }
  // "Any" only matters when both kinds of condition are set: passing one is enough.
  const passesOne = tee.match === 'any' && hasAge && hasHcp && (!age.length || !hcp.length);
  const out = passesOne ? [] : [...age, ...hcp];
  // The gender restriction always applies.
  const allowed = tee.allowGender ?? tee.gender;
  if (allowed && p.gender.toUpperCase() !== allowed.toUpperCase())
    out.push(p.gender ? `tee is restricted to ${allowed}` : 'gender is missing');
  return out;
}

/** The organiser's choice of standard tee for men and for women in one tournament. */
export type Defaults = { M?: string; F?: string };

export function defaultTeeId(defaults: Defaults | undefined, gender: string, own?: string | null): string | undefined {
  if (own) return own; // set for this player by the organiser
  const g = gender.toUpperCase();
  return g === 'M' || g === 'F' ? defaults?.[g] || undefined : undefined;
}

/** A player's default tee is always open to them; restrictions apply to the others. */
export function problemsFor(startDate: string, p: Who, tee: Tee, defaults?: Defaults): string[] {
  return tee.id === defaultTeeId(defaults, p.gender, p.default_tee_id) ? [] : teeProblems(startDate, p, tee);
}

/** Every tee the player may choose, lowest course rating first. */
export function allowedTees<T extends Tee>(startDate: string, p: Who, tees: T[], defaults?: Defaults): T[] {
  return tees
    .filter((t) => problemsFor(startDate, p, t, defaults).length === 0)
    .sort((a, b) => a.rating - b.rating || a.slope - b.slope);
}
