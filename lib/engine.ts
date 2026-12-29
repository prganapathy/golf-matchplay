// Pure match play rules. No database or framework code here.

export type Hole = { n: number; par: number; si: number };
export type Side = 'p1' | 'p2' | 'halve';
export type HoleEntry = { p1: number | null; p2: number | null; conceded: Side | null };

export function courseHandicap(index: number, slope: number, rating: number, par: number, holes: number): number {
  const hi = holes === 9 ? index / 2 : index;
  return hi * (slope / 113) + (rating - par);
}

export function playingHandicap(courseHcp: number, allowancePct: number): number {
  return Math.round((courseHcp * allowancePct) / 100) || 0;
}

/** Strokes received on each hole number for a given handicap difference. */
export function strokesByHole(diff: number, holes: Hole[]): Record<number, number> {
  const ranked = [...holes].sort((a, b) => a.si - b.si);
  const out: Record<number, number> = {};
  const n = ranked.length;
  ranked.forEach((h, i) => {
    out[h.n] = Math.floor(diff / n) + (i < diff % n ? 1 : 0);
  });
  return out;
}

export function playOrder(total: number, start: number): number[] {
  return Array.from({ length: total }, (_, i) => ((start - 1 + i) % total) + 1);
}

/** Course hole played as the nth hole of the match (n > total means sudden death). */
export function holeAt(position: number, total: number, start: number): number {
  return ((start - 1 + position - 1) % total) + 1;
}

export function holeResult(e: HoleEntry | undefined, s1: number, s2: number): Side | null {
  if (!e) return null;
  if (e.conceded) return e.conceded;
  if (e.p1 == null || e.p2 == null) return null;
  const a = e.p1 - s1;
  const b = e.p2 - s2;
  return a < b ? 'p1' : b < a ? 'p2' : 'halve';
}

export type MatchState = {
  thru: number;
  diff: number; // positive: player 1 is up
  decided: boolean;
  winner: 'p1' | 'p2' | 'halve' | null;
  text: string;
};

/** results[i] is the result of the (i+1)th hole played. Stops at the first gap. */
export function matchState(results: (Side | null)[], total: number, suddenDeath: boolean): MatchState {
  let diff = 0;
  let thru = 0;
  for (const r of results) {
    if (r == null) break;
    thru++;
    diff += r === 'p1' ? 1 : r === 'p2' ? -1 : 0;
    const winner = diff > 0 ? 'p1' : 'p2';
    if (thru > total) {
      if (diff !== 0) return { thru, diff, decided: true, winner, text: `1 UP (${ordinal(thru)})` };
      continue;
    }
    const left = total - thru;
    if (Math.abs(diff) > left) {
      const text = left === 0 ? `${Math.abs(diff)} UP` : `${Math.abs(diff)} & ${left}`;
      return { thru, diff, decided: true, winner, text };
    }
    if (left === 0 && diff === 0 && !suddenDeath) return { thru, diff, decided: true, winner: 'halve', text: 'Halved' };
  }
  const text = thru === 0 ? 'Not started' : diff === 0 ? 'AS' : `${Math.abs(diff)} UP`;
  return { thru, diff, decided: false, winner: null, text };
}

function ordinal(n: number) {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}

export function roundRobin(ids: number[], legs: number): { p1: number; p2: number; round: number }[] {
  const list: (number | null)[] = [...ids];
  if (list.length % 2) list.push(null);
  const n = list.length;
  const out: { p1: number; p2: number; round: number }[] = [];
  if (n < 2) return out;
  for (let leg = 0; leg < legs; leg++) {
    const ring = [...list];
    for (let r = 0; r < n - 1; r++) {
      for (let i = 0; i < n / 2; i++) {
        const a = ring[i];
        const b = ring[n - 1 - i];
        if (a != null && b != null) {
          const [p1, p2] = leg % 2 ? [b, a] : [a, b];
          out.push({ p1, p2, round: leg * (n - 1) + r + 1 });
        }
      }
      ring.splice(1, 0, ring.pop()!);
    }
  }
  return out;
}

export type PodResult = {
  p1: number;
  p2: number;
  winner: number | null; // null = halved
  /** +1 player 1 won the hole, -1 player 2, 0 halved; indexed by order of play. */
  holes: number[];
};
export type Points = { win: number; halve: number; loss: number };
export type Standing = {
  id: number;
  played: number;
  won: number;
  halved: number;
  lost: number;
  points: number;
  holesWon: number;
  margin: number;
  countback: number[]; // net holes over the last 9, 6, 3 and 1
  rank: number;
  tied: boolean; // still level after every automatic tie-breaker
};

const COUNTBACK = [9, 6, 3, 1];

export function standings(
  ids: number[],
  results: PodResult[],
  pts: Points,
  total: number,
  override: number[] = [],
): Standing[] {
  const rows = new Map<number, Standing>(
    ids.map((id) => [
      id,
      { id, played: 0, won: 0, halved: 0, lost: 0, points: 0, holesWon: 0, margin: 0, countback: [0, 0, 0, 0], rank: 0, tied: false },
    ]),
  );
  for (const m of results) {
    for (const [id, sign] of [[m.p1, 1], [m.p2, -1]] as const) {
      const row = rows.get(id);
      if (!row) continue;
      row.played++;
      if (m.winner == null) (row.halved++, (row.points += pts.halve));
      else if (m.winner === id) (row.won++, (row.points += pts.win));
      else (row.lost++, (row.points += pts.loss));
      m.holes.forEach((h, i) => {
        const v = h * sign;
        row.margin += v;
        if (v > 0) row.holesWon++;
        COUNTBACK.forEach((k, j) => {
          if (i >= total - k && i < total) row.countback[j] += v;
        });
      });
    }
  }

  const headToHead = (group: number[]) => {
    const score = new Map(group.map((id) => [id, 0]));
    for (const m of results) {
      if (!score.has(m.p1) || !score.has(m.p2)) continue;
      for (const id of [m.p1, m.p2]) {
        score.set(id, score.get(id)! + (m.winner == null ? pts.halve : m.winner === id ? pts.win : pts.loss));
      }
    }
    return score;
  };

  // Each step splits a tied group; a smaller group restarts at head-to-head.
  const steps: ((group: number[]) => (id: number) => number)[] = [
    (g) => {
      const h = headToHead(g);
      return (id) => h.get(id)!;
    },
    () => (id) => rows.get(id)!.margin,
    () => (id) => rows.get(id)!.holesWon,
    ...COUNTBACK.map((_, j) => () => (id: number) => rows.get(id)!.countback[j]),
    () => (id) => {
      const i = override.indexOf(id);
      return i < 0 ? -override.length : -i;
    },
  ];

  const split = (group: number[], key: (id: number) => number) => {
    const sorted = [...group].sort((a, b) => key(b) - key(a));
    const out: number[][] = [];
    for (const id of sorted) {
      const last = out[out.length - 1];
      if (last && key(last[0]) === key(id)) last.push(id);
      else out.push([id]);
    }
    return out;
  };

  const resolve = (group: number[]): number[][] => {
    if (group.length < 2) return [group];
    for (const step of steps) {
      const parts = split(group, step(group));
      if (parts.length > 1) return parts.flatMap(resolve);
    }
    return [group];
  };

  const ordered: Standing[] = [];
  for (const block of split(ids, (id) => rows.get(id)!.points).flatMap(resolve)) {
    const rank = ordered.length + 1;
    for (const id of block) ordered.push({ ...rows.get(id)!, rank, tied: block.length > 1 });
  }
  return ordered;
}

export type Qualifier = { id: number; pod: number; position: number; ppm: number; mpm: number };

/** Pod winners first, then runners-up; within a position, by points and holes margin per match. */
export function seedOrder(q: Qualifier[]): Qualifier[] {
  return [...q].sort((a, b) => a.position - b.position || b.ppm - a.ppm || b.mpm - a.mpm || a.pod - b.pod);
}

function bracketPositions(size: number): number[] {
  let order = [1];
  while (order.length < size) {
    const sum = order.length * 2 + 1;
    order = order.flatMap((s) => [s, sum - s]);
  }
  return order;
}

/** First round pairs from a seed list. null = bye. Byes go to the top seeds. */
export function firstRound(seeds: number[]): [number | null, number | null][] {
  let size = 2;
  while (size < seeds.length) size *= 2;
  const slots = bracketPositions(size).map((s) => seeds[s - 1] ?? null);
  const pairs: [number | null, number | null][] = [];
  for (let i = 0; i < size; i += 2) pairs.push([slots[i], slots[i + 1]]);
  return pairs;
}

/** Swap lower seeds so players from the same pod do not meet in round one, where possible. */
export function separatePods(seeds: number[], podOf: Map<number, number>): number[] {
  const out = [...seeds];
  const clashes = (list: number[]) =>
    firstRound(list).filter(([a, b]) => a != null && b != null && podOf.get(a) === podOf.get(b)).length;
  for (let guard = 0; guard < out.length && clashes(out) > 0; guard++) {
    let best: [number, number] | null = null;
    let score = clashes(out);
    for (let i = out.length - 1; i > 0; i--) {
      for (let j = i - 1; j >= Math.floor(out.length / 2); j--) {
        [out[i], out[j]] = [out[j], out[i]];
        const c = clashes(out);
        [out[i], out[j]] = [out[j], out[i]];
        if (c < score) (best = [i, j]), (score = c);
      }
    }
    if (!best) break;
    const [i, j] = best;
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export function roundName(round: number, rounds: number): string {
  const fromEnd = rounds - round;
  return fromEnd === 0 ? 'Final' : fromEnd === 1 ? 'Semifinals' : fromEnd === 2 ? 'Quarterfinals' : `Round of ${2 ** (fromEnd + 1)}`;
}
