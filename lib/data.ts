import { notFound } from 'next/navigation';
import { q, one, type Db } from './db';
import * as E from './engine';
import { defaultTeeId, type Defaults, type Tee } from './tees';

export type { Tee };

export type Course = { id?: number; name: string; location: string; holes: E.Hole[]; tees: Tee[]; defaultTee?: Defaults };
export type Settings = {
  net: boolean;
  allowance: number;
  hcpMin: number | null;
  hcpMax: number | null;
  points: E.Points;
  advance: number;
  legs: number;
  thirdPlace: boolean;
  collaborative: boolean;
};
export type Tournament = {
  id: number;
  slug: string;
  name: string;
  start_date: string;
  timezone: string;
  course: Course;
  settings: Settings;
  stage_windows: Record<string, { start: string; end: string }>;
  draw: number[] | null;
  status: 'setup' | 'pods' | 'knockout' | 'completed' | 'archived';
  champion_id: number | null;
};
export type Player = {
  id: number;
  tournament_id: number;
  name: string;
  handicap_index: number | null;
  hcp_verified: boolean;
  hcp_note: string;
  gender: string;
  dob: string | null;
  contact: string;
  tee_id: string | null;
  default_tee_id: string | null;
  tee_override_note: string;
  tee_locked_at: Date | null;
  pod_id: number | null;
  check_in: string;
  checked_in_at: Date | null;
  checked_in_by: string | null;
};
export type Pod = { id: number; name: string; tiebreak_order: number[] };
export type HoleRow = {
  match_id: number;
  seq: number;
  p1: number | null;
  p2: number | null;
  conceded: E.Side | null;
  updated_by: string;
  updated_at: Date;
  authors: import('./merge').Authors;
};
export type Entry = {
  match_id: number;
  player_id: number;
  handicap_index: number | null;
  tee_id: string;
  override_note: string;
  confirmed_by: string;
};
export type Match = {
  id: number;
  tournament_id: number;
  stage: 'pod' | 'ko';
  pod_id: number | null;
  round: number;
  slot: number;
  is_third_place: boolean;
  p1_id: number | null;
  p2_id: number | null;
  scheduled_at: string | null;
  start_hole: number;
  primary_scorer_id: number | null;
  status: 'open' | 'in_progress' | 'submitted' | 'verified';
  result_type: string;
  winner_id: number | null;
  result_text: string;
  strokes: { p1: number; p2: number } | null;
  card_received_at: Date | null;
  card_received_by: string | null;
  updated_by: string | null;
  updated_at: Date | null;
  holes: HoleRow[];
  entries: Entry[];
};

export const isDone = (m: Match) => m.status === 'submitted' || m.status === 'verified';

/** The player's own default tee, or else the tournament's default for their gender. */
export function teeFor(t: Tournament, p: Player): Tee | null {
  const find = (id?: string | null) => t.course.tees.find((x) => x.id === id);
  return find(p.default_tee_id) ?? find(defaultTeeId(t.course.defaultTee, p.gender)) ?? null;
}

export function playingHcp(t: Tournament, index: number | null, tee: Tee | null | undefined): number {
  if (!t.settings.net || index == null || !tee) return 0;
  const par = t.course.holes.reduce((s, h) => s + h.par, 0);
  const ch = E.courseHandicap(index, tee.slope, tee.rating, par, t.course.holes.length);
  return E.playingHandicap(ch, t.settings.allowance);
}

/** What a player will play off in one match: their confirmation, or else the latest defaults. */
export function lineup(t: Tournament, m: Match, p: Player) {
  const entry = m.entries.find((e) => e.player_id === p.id);
  const index = entry ? entry.handicap_index : p.handicap_index;
  const tee = entry ? t.course.tees.find((x) => x.id === entry.tee_id) ?? null : teeFor(t, p);
  return { entry, index, tee, ph: playingHcp(t, index, tee) };
}

/** Stroke allocation and running state for one match. */
export function scoreMatch(t: Tournament, m: Match, p1?: Player, p2?: Player) {
  const total = t.course.holes.length;
  const ph = m.strokes ?? { p1: p1 ? lineup(t, m, p1).ph : 0, p2: p2 ? lineup(t, m, p2).ph : 0 };
  const diff = Math.abs(ph.p1 - ph.p2);
  const alloc = E.strokesByHole(diff, t.course.holes);
  const bySeq = new Map(m.holes.map((h) => [h.seq, h]));
  const extras = m.stage === 'ko' ? Math.max(1, ...m.holes.map((h) => h.seq - total + 1)) : 0;
  const rows = Array.from({ length: total + extras }, (_, i) => {
    const seq = i + 1;
    const hole = t.course.holes.find((h) => h.n === E.holeAt(seq, total, m.start_hole))!;
    const s1 = ph.p1 > ph.p2 ? alloc[hole.n] : 0;
    const s2 = ph.p2 > ph.p1 ? alloc[hole.n] : 0;
    const entry = bySeq.get(seq);
    return { seq, hole, s1, s2, entry, result: E.holeResult(entry, s1, s2) };
  });
  const state = E.matchState(rows.map((r) => r.result), total, m.stage === 'ko');
  return { ph, rows, state, total };
}

export function localToday(timezone: string) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: timezone }).format(new Date());
}

export function windowKey(t: Tournament, m: Match, rounds: number) {
  if (m.stage === 'pod') return 'Pod stage';
  return m.is_third_place ? 'Third place' : E.roundName(m.round, rounds);
}

export type Board = Awaited<ReturnType<typeof loadBoard>>;

export async function loadBoard(tournamentId: number, db?: Db) {
  const t = await one<Tournament>('select * from tournaments where id=$1', [tournamentId], db);
  if (!t) notFound();
  const players = await q<Player>('select * from players where tournament_id=$1 order by name', [t.id], db);
  const pods = await q<Pod>('select * from pods where tournament_id=$1 order by name', [t.id], db);
  const matches = await q<Match>(
    'select * from matches where tournament_id=$1 order by stage desc, round, is_third_place, slot, pod_id, id',
    [t.id],
    db,
  );
  const holes = await q<HoleRow>(
    'select h.* from match_holes h join matches m on m.id=h.match_id where m.tournament_id=$1 order by seq',
    [t.id],
    db,
  );
  const entries = await q<Entry>(
    'select e.* from match_entries e join matches m on m.id=e.match_id where m.tournament_id=$1',
    [t.id],
    db,
  );
  for (const m of matches) {
    m.holes = holes.filter((h) => h.match_id === m.id);
    m.entries = entries.filter((e) => e.match_id === m.id && (e.player_id === m.p1_id || e.player_id === m.p2_id));
  }
  const byId = new Map(players.map((p) => [p.id, p]));
  const rounds = Math.max(0, ...matches.filter((m) => m.stage === 'ko' && !m.is_third_place).map((m) => m.round));
  const today = localToday(t.timezone);

  const view = (m: Match) => {
    const score = scoreMatch(t, m, byId.get(m.p1_id!), byId.get(m.p2_id!));
    const end = t.stage_windows[windowKey(t, m, rounds)]?.end;
    const overdue = !isDone(m) && !!end && today > end && !!m.p1_id && !!m.p2_id;
    const label =
      m.status === 'verified' ? 'Verified'
      : m.status === 'submitted' ? (m.card_received_at ? 'Card received' : 'Submitted')
      : m.status === 'in_progress' ? 'In progress'
      : m.scheduled_at ? 'Scheduled'
      : 'Unscheduled';
    return { ...score, overdue, label, deadline: end ?? null };
  };
  const views = new Map(matches.map((m) => [m.id, view(m)]));

  const tables = pods.map((pod) => {
    const members = players.filter((p) => p.pod_id === pod.id);
    const podMatches = matches.filter((m) => m.pod_id === pod.id);
    const results: E.PodResult[] = podMatches.filter(isDone).map((m) => {
      const v = views.get(m.id)!;
      return {
        p1: m.p1_id!,
        p2: m.p2_id!,
        winner: m.winner_id,
        holes:
          m.result_type === 'played'
            ? v.rows.slice(0, v.state.thru).map((r) => (r.result === 'p1' ? 1 : r.result === 'p2' ? -1 : 0))
            : [],
      };
    });
    const rows = E.standings(members.map((p) => p.id), results, t.settings.points, t.course.holes.length, pod.tiebreak_order);
    // A pod left with one player after a withdrawal has no matches to wait for.
    const complete = (podMatches.length > 0 || members.length === 1) && podMatches.every(isDone);
    return { pod, rows, complete, matches: podMatches };
  });

  return { t, players, pods, matches, byId, views, tables, rounds, today };
}
