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
};
type Who = { dob: string | null; handicap_index: number | null; gender: string };

export function ageOn(date: string, dob: string) {
  return Number(date.slice(0, 4)) - Number(dob.slice(0, 4)) - (date.slice(5) < dob.slice(5) ? 1 : 0);
}

export function teeProblems(startDate: string, p: Who, tee: Tee): string[] {
  const out: string[] = [];
  if (tee.minAge != null || tee.maxAge != null) {
    if (!p.dob) out.push('date of birth is missing');
    else {
      const age = ageOn(startDate, p.dob);
      if (tee.minAge != null && age < tee.minAge) out.push(`age ${age} is under ${tee.minAge}`);
      if (tee.maxAge != null && age > tee.maxAge) out.push(`age ${age} is over ${tee.maxAge}`);
    }
  }
  if (tee.minHcp != null || tee.maxHcp != null) {
    if (p.handicap_index == null) out.push('handicap index is missing');
    else {
      if (tee.minHcp != null && p.handicap_index < tee.minHcp) out.push(`index is under ${tee.minHcp}`);
      if (tee.maxHcp != null && p.handicap_index > tee.maxHcp) out.push(`index is over ${tee.maxHcp}`);
    }
  }
  const allowed = tee.allowGender ?? tee.gender;
  if (allowed && p.gender.toUpperCase() !== allowed.toUpperCase())
    out.push(p.gender ? `tee is restricted to ${allowed}` : 'gender is missing');
  return out;
}

/** Eligible tees, lowest course rating first (then lowest slope). The first is the default. */
export function eligibleTees<T extends Tee>(startDate: string, p: Who, tees: T[]): T[] {
  return tees
    .filter((t) => teeProblems(startDate, p, t).length === 0)
    .sort((a, b) => a.rating - b.rating || a.slope - b.slope);
}
