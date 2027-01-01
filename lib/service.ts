import { randomInt, randomUUID } from 'node:crypto';
import { q, one, tx, type Db } from './db';
import { fail } from './errors';
import * as E from './engine';
import { applyPatch, clashes, stamp, EMPTY, type Field } from './merge';
import { problemsFor, type CourseTee, type Tee } from './tees';
import { loadBoard, scoreMatch, isDone, lineup, type Match, type Player, type Tournament } from './data';
import { hashPassword, newPin, type Actor } from './auth';

export async function audit(
  db: Db | undefined, tournamentId: number, actor: Actor, action: string,
  extra: { matchId?: number; hole?: number; old?: string; new?: string; note?: string } = {},
) {
  await q(
    `insert into audit_log (tournament_id, match_id, actor_role, actor_name, action, hole, old_value, new_value, note)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
    [tournamentId, extra.matchId ?? null, actor.role, actor.name, action, extra.hole ?? null, extra.old ?? null, extra.new ?? null, extra.note ?? ''],
    db,
  );
}

/** Serialises all changes within one tournament. */
async function locked<T>(tournamentId: number, fn: (db: Db) => Promise<T>) {
  return tx(async (db) => {
    await q('select id from tournaments where id=$1 for update', [tournamentId], db);
    return fn(db);
  });
}

async function findMatch(matchId: number) {
  const row = await one<{ tournament_id: number }>('select tournament_id from matches where id=$1', [matchId]);
  if (!row) fail('Match not found.');
  return row.tournament_id;
}

// ---------- players ----------

export function checkIndex(t: Tournament, index: number | null) {
  if (index == null) return;
  if (!Number.isFinite(index) || index < -10 || index > 54) fail('Handicap index must be between -10 and 54.');
  const { hcpMin, hcpMax } = t.settings;
  if ((hcpMin != null && index < hcpMin) || (hcpMax != null && index > hcpMax))
    fail(`Handicap index ${index} is outside this tournament's cut-off.`);
}

/** Lines of: Name, Handicap, Gender, Date of birth, Password. Only the name is required. */
export async function importPlayers(t: Tournament, text: string) {
  const created: { name: string; password: string }[] = [];
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length > 300) fail('Import at most 300 players at a time.');
  const rows: { name: string; index: number | null; gender: string; dob: string | null; password: string }[] = [];
  for (const [i, line] of lines.entries()) {
    const [name, hcp = '', gender = '', dob = '', pass = ''] = line.split(/[,\t]/).map((s) => s.trim());
    if (i === 0 && name.toLowerCase() === 'name') continue;
    const index = hcp === '' ? null : Number(hcp);
    if (!name) fail(`Line ${i + 1}: the name is missing.`);
    if (index != null && Number.isNaN(index)) fail(`Line ${i + 1}: "${hcp}" is not a handicap.`);
    if (dob && !/^\d{4}-\d{2}-\d{2}$/.test(dob)) fail(`Line ${i + 1}: write the date of birth as YYYY-MM-DD.`);
    checkIndex(t, index);
    if (pass && pass.length < 4) fail(`Line ${i + 1}: password needs at least 4 characters.`);
    rows.push({ name, index, gender, dob: dob || null, password: pass || newPin() });
  }
  await locked(t.id, async (db) => {
    for (const r of rows) {
      const res = await q(
        `insert into players (tournament_id, name, password_hash, handicap_index, gender, dob)
         values ($1,$2,$3,$4,$5,$6) on conflict (tournament_id, name) do nothing returning id`,
        [t.id, r.name, await hashPassword(r.password), r.index, r.gender, r.dob],
        db,
      );
      if (res.length) created.push({ name: r.name, password: r.password });
    }
  });
  return { created, skipped: rows.length - created.length };
}

// ---------- pods and fixtures ----------

export async function autoDraw(tournamentId: number, count: number, seeded: boolean) {
  await locked(tournamentId, async (db) => {
    const b = await loadBoard(tournamentId, db);
    if (b.matches.some((m) => m.status !== 'open' || m.scheduled_at))
      fail('Matches are already scheduled or scored. Move players individually instead.');
    if (b.t.status === 'knockout' || b.t.status === 'completed') fail('The knockout draw is locked.');
    const field = b.players.filter((p) => p.check_in !== 'withdrawn' && p.check_in !== 'no_show');
    if (!(count >= 1) || field.length < count * 2) fail('Each pod needs at least two players.');
    const order = [...field];
    for (let i = order.length - 1; i > 0; i--) {
      const j = randomInt(i + 1);
      [order[i], order[j]] = [order[j], order[i]];
    }
    if (seeded) order.sort((a, z) => (a.handicap_index ?? 99) - (z.handicap_index ?? 99));
    await q('delete from matches where tournament_id=$1', [tournamentId], db);
    await q('update players set pod_id=null where tournament_id=$1', [tournamentId], db);
    await q('delete from pods where tournament_id=$1', [tournamentId], db);
    const podIds: number[] = [];
    for (let i = 0; i < count; i++) {
      const name = count <= 26 ? `Pod ${String.fromCharCode(65 + i)}` : `Pod ${i + 1}`;
      podIds.push((await one('insert into pods (tournament_id, name) values ($1,$2) returning id', [tournamentId, name], db))!.id);
    }
    for (const [i, p] of order.entries()) {
      const lap = Math.floor(i / count);
      const slot = lap % 2 ? count - 1 - (i % count) : i % count; // snake draw
      await q('update players set pod_id=$1 where id=$2', [podIds[slot], p.id], db);
    }
    await q(`update tournaments set status='setup', draw=null where id=$1`, [tournamentId], db);
  });
}

/** Adds missing round-robin matches and removes unplayed ones that no longer fit the pods. */
export async function makeFixtures(tournamentId: number) {
  return locked(tournamentId, async (db) => {
    const b = await loadBoard(tournamentId, db);
    if (b.t.status === 'knockout' || b.t.status === 'completed') fail('The knockout draw is locked.');
    if (!b.pods.length) fail('Create pods first.');
    const key = (pod: number | null, a: number | null, z: number | null) => `${pod}:${Math.min(a!, z!)}-${Math.max(a!, z!)}`;
    const existing = new Map<string, Match[]>();
    for (const m of b.matches.filter((x) => x.stage === 'pod')) {
      const k = key(m.pod_id, m.p1_id, m.p2_id);
      existing.set(k, [...(existing.get(k) ?? []), m]);
    }
    let added = 0;
    for (const pod of b.pods) {
      const ids = b.players.filter((p) => p.pod_id === pod.id).map((p) => p.id);
      if (ids.length < 2) fail(`${pod.name} needs at least two players.`);
      if (ids.length <= b.t.settings.advance) fail(`${pod.name} has no one to eliminate: add players or lower the advancement rule.`);
      for (const f of E.roundRobin(ids, b.t.settings.legs)) {
        if (existing.get(key(pod.id, f.p1, f.p2))?.shift()) continue;
        if ([f.p1, f.p2].some((id) => b.byId.get(id)!.check_in === 'withdrawn')) continue;
        await q(
          `insert into matches (tournament_id, stage, pod_id, round, p1_id, p2_id) values ($1,'pod',$2,$3,$4,$5)`,
          [tournamentId, pod.id, f.round, f.p1, f.p2], db,
        );
        added++;
      }
    }
    const orphans = [...existing.values()].flat();
    if (orphans.some((m) => m.status !== 'open'))
      fail('This change would delete a match that already has scores. Move the player back, or clear that match first.');
    for (const m of orphans) await q('delete from matches where id=$1', [m.id], db);
    await q(`update tournaments set status='pods' where id=$1`, [tournamentId], db);
    return { added, removed: orphans.length };
  });
}

// ---------- scoring ----------

export function mayScore(t: Tournament, m: Match, actor: Actor): boolean {
  if (actor.role !== 'player') return actor.canEditScores;
  if (m.status === 'submitted' || m.status === 'verified') return false;
  if (actor.id !== m.p1_id && actor.id !== m.p2_id) return false;
  return t.settings.collaborative || !m.primary_scorer_id || m.primary_scorer_id === actor.id;
}

export type HoleInput = { seq: number; field: Field; value: number | E.Side | null; confirm?: string };

/** Raised when a change would alter what someone else entered and has not been confirmed. */
export class ScoreConflict extends Error {
  token: string;
  constructor(message: string, token: string) {
    super(message);
    this.token = token;
  }
}

export async function saveHole(matchId: number, actor: Actor, input: HoleInput, note = '') {
  const tid = await findMatch(matchId);
  const { seq, field, value } = input;
  if (field === 'conceded') {
    if (value != null && !['p1', 'p2', 'halve'].includes(value as string)) fail('Unknown hole result.');
  } else if (field === 'p1' || field === 'p2') {
    if (value != null && !(Number.isInteger(value) && (value as number) >= 1 && (value as number) <= 30))
      fail('Scores must be from 1 to 30.');
  } else fail('Please reload the page and enter the score again.');
  return locked(tid, async (db) => {
    const b = await loadBoard(tid, db);
    const m = b.matches.find((x) => x.id === matchId)!;
    if (b.t.status === 'completed' && actor.role !== 'admin') fail('The tournament is closed.');
    if (!m.p1_id || !m.p2_id) fail('Both players are not known yet.');
    if (!mayScore(b.t, m, actor)) fail('You cannot edit this card.');
    // Both players confirm handicap and tee before the first score, which then fixes the strokes.
    if (!m.strokes && value != null) {
      for (const id of [m.p1_id, m.p2_id]) {
        const player = b.byId.get(id)!;
        const { entry, tee } = lineup(b.t, m, player);
        if (!entry) fail(`${player.name} has not confirmed handicap and tee for this match.`);
        const stillAllowed = tee && (entry.override_note ||
          !problemsFor(b.t.start_date, { ...player, handicap_index: entry.handicap_index }, tee, b.t.course.defaultTee).length);
        if (!stillAllowed) fail(`${player.name}'s tee is no longer allowed. Confirm handicap and tee again.`);
      }
    }
    const total = b.t.course.holes.length;
    const max = m.stage === 'ko' ? total + 18 : total;
    if (!Number.isInteger(seq) || seq < 1 || seq > max) fail('No such hole.');

    const before = m.holes.find((h) => h.seq === seq);
    const show = (h?: { p1: number | null; p2: number | null; conceded: string | null }) =>
      !h ? '' : h.conceded ? `hole to ${h.conceded}` : `${h.p1 ?? '-'} / ${h.p2 ?? '-'}`;
    const current: E.HoleEntry = before ? { p1: before.p1, p2: before.p2, conceded: before.conceded } : EMPTY;
    // Rows saved before authors were recorded count as entered by whoever last updated them.
    const legacy = before && { key: before.updated_by === actor.name ? `${actor.role}:${actor.id}` : '', name: before.updated_by };
    const authors = { ...before?.authors };
    for (const f of ['p1', 'p2', 'conceded'] as Field[]) if (current[f] != null && !authors[f]) authors[f] = legacy;
    const me = `${actor.role}:${actor.id}`;
    const next = applyPatch(current, { field, value });
    const disputed = clashes(current, { field, value }, authors, me);
    if (disputed.length && input.confirm !== stamp(current)) {
      const fullName = (side: string) => b.byId.get(side === 'p1' ? m.p1_id! : m.p2_id!)!.name;
      const describe = (f: Field, v: number | E.Side | null) =>
        f === 'conceded' ? (v === 'halve' ? 'a halved hole' : `the hole to ${fullName(v as string)}`)
        : `${v} for ${fullName(f)}`;
      const theirs = disputed.map((f) => `${authors[f]?.name ?? 'Someone'} entered ${describe(f, current[f])}`).join(' and ');
      const mine = value == null ? 'no score' : describe(field, value);
      throw new ScoreConflict(`${theirs}. You entered ${mine}.`, stamp(current));
    }
    if (next.p1 == null && next.p2 == null && !next.conceded) {
      await q('delete from match_holes where match_id=$1 and seq=$2', [matchId, seq], db);
    } else {
      // Ownership stays with the first scorer when someone else enters the same value.
      for (const f of ['p1', 'p2', 'conceded'] as Field[]) {
        if (next[f] == null) delete authors[f];
        else if (next[f] !== current[f]) authors[f] = { key: me, name: actor.name };
      }
      await q(
        `insert into match_holes (match_id, seq, p1, p2, conceded, updated_by, authors) values ($1,$2,$3,$4,$5,$6,$7)
         on conflict (match_id, seq) do update set p1=$3, p2=$4, conceded=$5, updated_by=$6, authors=$7, updated_at=now()`,
        [matchId, seq, next.p1, next.p2, next.conceded, actor.name, JSON.stringify(authors)], db,
      );
    }
    const strokes = m.strokes ?? { p1: lineup(b.t, m, b.byId.get(m.p1_id)!).ph, p2: lineup(b.t, m, b.byId.get(m.p2_id)!).ph };
    await q(
      `update matches set strokes=$2, updated_by=$3, updated_at=now(),
         status = case when status='open' then 'in_progress' else status end where id=$1`,
      [matchId, JSON.stringify(strokes), actor.name], db,
    );
    await q(`update players set check_in='on_course' where id in ($1,$2) and check_in in ('not_checked_in','checked_in')
             and checked_in_at is not null`, [m.p1_id, m.p2_id], db);
    if (actor.role !== 'player' || disputed.length)
      await audit(db, tid, actor, 'score_edit', {
        matchId, hole: seq, old: show(before), new: show(next), note: disputed.length ? 'confirmed change to another entry' : note,
      });

    // A correction to a finished match must still give a finished match.
    if (isDone(m)) {
      const fresh = (await loadBoard(tid, db)).matches.find((x) => x.id === matchId)!;
      const { state } = scoreMatch(b.t, fresh, b.byId.get(m.p1_id), b.byId.get(m.p2_id));
      if (!state.decided) fail('That change would leave a finished match undecided. Reopen the match first.');
      const winner = state.winner === 'p1' ? m.p1_id : state.winner === 'p2' ? m.p2_id : null;
      await setResult(db, b.t, fresh, winner, state.text, 'played', 'submitted');
    }
  });
}

/** Records a result and carries the winner (and third-place loser) forward. */
async function setResult(
  db: Db, t: Tournament, m: Match, winnerId: number | null, text: string, type: string, status: Match['status'],
) {
  await q('update matches set winner_id=$2, result_text=$3, result_type=$4, status=$5 where id=$1', [m.id, winnerId, text, type, status], db);
  if (m.stage === 'ko') await propagate(db, t);
}

async function propagate(db: Db, t: Tournament) {
  const all = await q<Match>(`select * from matches where tournament_id=$1 and stage='ko' order by round, slot`, [t.id], db);
  const out = new Set(
    (await q<{ id: number }>(`select id from players where tournament_id=$1 and check_in='withdrawn'`, [t.id], db)).map((p) => p.id),
  );
  const rounds = Math.max(...all.filter((m) => !m.is_third_place).map((m) => m.round));
  const at = (round: number, slot: number, third = false) =>
    all.find((m) => m.round === round && m.slot === slot && m.is_third_place === third);
  const involvesWithdrawn = (m: Match) => out.has(m.p1_id!) || out.has(m.p2_id!);
  /** A knockout match against someone who has withdrawn is awarded as soon as both names are known. */
  const settle = async (m: Match) => {
    if (isDone(m) || !m.p1_id || !m.p2_id || !involvesWithdrawn(m)) return;
    Object.assign(m, { status: 'verified', result_type: 'walkover', winner_id: out.has(m.p1_id) ? m.p2_id : m.p1_id });
    await q(`update matches set status='verified', result_type='walkover', result_text='Walkover', winner_id=$2 where id=$1`,
      [m.id, m.winner_id], db);
  };
  const put = async (target: Match | undefined, side: 'p1_id' | 'p2_id', id: number | null) => {
    if (!target || target[side] === id) return;
    if (target.status !== 'open') {
      // An automatic walkover can be undone; a played match cannot.
      const played = await one('select 1 from match_holes where match_id=$1 limit 1', [target.id], db);
      if (played || target.result_type !== 'walkover' || !involvesWithdrawn(target))
        fail('The next knockout match has already started, so this winner cannot change. Clear that match first.');
      Object.assign(target, { status: 'open', result_type: 'played', winner_id: null });
      await q(`update matches set status='open', result_type='played', result_text='', winner_id=null where id=$1`, [target.id], db);
    }
    target[side] = id;
    await q(`update matches set ${side}=$2, strokes=null, primary_scorer_id=null where id=$1`, [target.id, id], db);
  };
  for (const m of all.filter((x) => !x.is_third_place)) {
    await settle(m);
    const done = isDone(m);
    const bye = m.round === 1 && (!m.p1_id || !m.p2_id);
    const winner = bye ? (m.p1_id ?? m.p2_id) : done ? m.winner_id : null;
    if (m.round < rounds) {
      await put(at(m.round + 1, Math.floor(m.slot / 2)), m.slot % 2 ? 'p2_id' : 'p1_id', winner);
    } else {
      await q('update tournaments set champion_id=$2 where id=$1', [t.id, winner], db);
    }
    if (m.round === rounds - 1) {
      const loser = done ? (m.winner_id === m.p1_id ? m.p2_id : m.p1_id) : null;
      await put(at(rounds, 1, true), m.slot % 2 ? 'p2_id' : 'p1_id', loser);
    }
  }
  const third = at(rounds, 1, true);
  if (third) await settle(third);
}

// ---------- withdrawals ----------

/** Has play begun, as far as withdrawing this player is concerned? */
export function hasBegun(matches: Match[], playerId: number) {
  return matches.some((m) => isDone(m) && m.p1_id && m.p2_id) ||
    matches.some((m) => (m.p1_id === playerId || m.p2_id === playerId) && m.holes.length > 0);
}

/**
 * Before play begins the player is simply taken out of the fixtures. Afterwards their unfinished
 * matches are awarded to the opponents; results already completed stand.
 */
export async function withdrawPlayer(playerId: number, actor: Actor) {
  if (actor.role === 'player') fail('Not allowed.');
  const row = await one<{ tournament_id: number }>('select tournament_id from players where id=$1', [playerId]);
  if (!row) fail('Player not found.');
  const tid = row.tournament_id;
  return locked(tid, async (db) => {
    const b = await loadBoard(tid, db);
    if (b.t.status === 'completed' || b.t.status === 'archived') fail('The tournament is closed.');
    const player = b.byId.get(playerId)!;
    const mine = b.matches.filter((m) => (m.p1_id === playerId || m.p2_id === playerId) && !isDone(m));
    const begun = hasBegun(b.matches, playerId);
    await q(`update players set check_in='withdrawn' where id=$1`, [playerId], db);
    let awarded = 0;
    if (!begun) {
      await q(`delete from matches where tournament_id=$1 and stage='pod' and (p1_id=$2 or p2_id=$2)`, [tid, playerId], db);
      await q('update players set pod_id=null where id=$1', [playerId], db);
      await q('update tournaments set draw=null where id=$1', [tid], db);
    } else {
      for (const m of mine) {
        if (!m.p1_id || !m.p2_id) continue; // awarded later, when the opponent is known
        const winner = m.p1_id === playerId ? m.p2_id : m.p1_id;
        await setResult(db, b.t, m, winner, 'Walkover', 'walkover', 'verified');
        await audit(db, tid, actor, 'walkover', { matchId: m.id, new: b.byId.get(winner)!.name, note: `${player.name} withdrew` });
        awarded++;
      }
    }
    await audit(db, tid, actor, 'withdraw', { new: player.name });
    return { name: player.name, begun, awarded };
  });
}

export async function submitMatch(matchId: number, actor: Actor) {
  const tid = await findMatch(matchId);
  await locked(tid, async (db) => {
    const b = await loadBoard(tid, db);
    const m = b.matches.find((x) => x.id === matchId)!;
    if (!mayScore(b.t, m, actor) || isDone(m)) fail('This card cannot be submitted.');
    const { state } = b.views.get(m.id)!;
    if (!state.decided) fail('The match is not decided yet.');
    const winner = state.winner === 'p1' ? m.p1_id : state.winner === 'p2' ? m.p2_id : null;
    await setResult(db, b.t, m, winner, state.text, 'played', 'submitted');
    await audit(db, tid, actor, 'submit', { matchId, new: state.text });
  });
}

export async function staffMatchAction(matchId: number, actor: Actor, action: string, arg = '', note = '') {
  if (actor.role === 'player') fail('Not allowed.');
  const tid = await findMatch(matchId);
  await locked(tid, async (db) => {
    const b = await loadBoard(tid, db);
    const m = b.matches.find((x) => x.id === matchId)!;
    if (b.t.status === 'completed' && actor.role !== 'admin') fail('The tournament is closed.');
    const needsEdit = () => actor.canEditScores || fail('Your account cannot edit or verify scores.');
    if (action === 'card') {
      await q('update matches set card_received_at=now(), card_received_by=$2 where id=$1', [matchId, actor.name], db);
    } else if (action === 'verify') {
      needsEdit();
      if (m.status !== 'submitted') fail('Only a submitted match can be verified.');
      await q(`update matches set status='verified' where id=$1`, [matchId], db);
    } else if (action === 'reopen') {
      needsEdit();
      if (!isDone(m)) fail('This match is not finished.');
      await setResult(db, b.t, m, null, '', 'played', m.holes.length ? 'in_progress' : 'open');
    } else if (action === 'clear') {
      if (actor.role !== 'admin') fail('Only the Super Admin can clear a card.');
      await q('delete from match_holes where match_id=$1', [matchId], db);
      await q('update matches set strokes=null, card_received_at=null, card_received_by=null where id=$1', [matchId], db);
      await setResult(db, b.t, m, null, '', 'played', 'open');
    } else if (action === 'walkover' || action === 'forfeit' || action === 'concession') {
      needsEdit();
      const winner = Number(arg);
      if (!m.p1_id || !m.p2_id || (winner !== m.p1_id && winner !== m.p2_id)) fail('Choose the winner.');
      const label = { walkover: 'Walkover', forfeit: 'Forfeit', concession: 'Conceded' }[action];
      await setResult(db, b.t, m, winner, label, action, 'submitted');
    } else fail('Unknown action.');
    await audit(db, tid, actor, action, { matchId, new: arg, note });
  });
}

export async function scheduleMatch(matchId: number, actor: Actor, when: string, startHole: number) {
  const tid = await findMatch(matchId);
  await locked(tid, async (db) => {
    const b = await loadBoard(tid, db);
    const m = b.matches.find((x) => x.id === matchId)!;
    const mine = actor.role === 'player' && (actor.id === m.p1_id || actor.id === m.p2_id);
    if (actor.role === 'player' ? !mine : !actor.canAllocate) fail('You cannot schedule this match.');
    if (isDone(m)) fail('This match is already finished.');
    if (when && !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(when)) fail('Choose a date and time.');
    if (actor.role === 'player' && when) {
      const key = m.stage === 'pod' ? 'Pod stage' : m.is_third_place ? 'Third place' : E.roundName(m.round, b.rounds);
      const w = b.t.stage_windows[key];
      const day = when.slice(0, 10);
      if (w && (day < w.start || day > w.end)) fail(`Pick a date from ${w.start} to ${w.end}.`);
    }
    const total = b.t.course.holes.length;
    const hole = m.status === 'open' && startHole >= 1 && startHole <= total ? startHole : m.start_hole;
    await q('update matches set scheduled_at=$2, start_hole=$3 where id=$1', [matchId, when || null, hole], db);
    await audit(db, tid, actor, 'schedule', { matchId, old: m.scheduled_at ?? '', new: when });
  });
}

// ---------- knockout ----------

export async function qualifiers(tournamentId: number, db?: Db) {
  const b = await loadBoard(tournamentId, db);
  const blockers: string[] = [];
  const out: E.Qualifier[] = [];
  b.tables.forEach((table, i) => {
    const n = b.t.settings.advance;
    // Players who have withdrawn cannot qualify; the next player moves up.
    const active = table.rows.filter((r) => b.byId.get(r.id)!.check_in !== 'withdrawn');
    const through = active.slice(0, n);
    const level = (x: E.Standing, y: E.Standing) => x.tied && x.rank === y.rank;
    if (!table.complete) blockers.push(`${table.pod.name} still has unfinished matches.`);
    else if (active[n] && level(active[n], active[n - 1]))
      blockers.push(`${table.pod.name} has a tie across the qualification line. Set the playoff order.`);
    else if (through.some((r) => active.some((x) => x.id !== r.id && level(r, x))))
      blockers.push(`${table.pod.name} has tied qualifiers. Set the playoff order to fix their seeding.`);
    for (const [pos, r] of through.entries())
      out.push({ id: r.id, pod: i, position: pos + 1, ppm: r.points / (r.played || 1), mpm: r.margin / (r.played || 1) });
  });
  const unverified = b.matches.filter((m) => m.stage === 'pod' && m.status === 'submitted').length;
  return { board: b, list: E.seedOrder(out), blockers, unverified };
}

export async function draftDraw(tournamentId: number) {
  const { list, blockers, board } = await qualifiers(tournamentId);
  if (board.t.status !== 'pods') fail('The draw can only be made after pod fixtures exist and before it is locked.');
  if (blockers.length) fail(blockers[0]);
  if (list.length < 2) fail('At least two qualifiers are needed.');
  const seeds = E.separatePods(list.map((x) => x.id), new Map(list.map((x) => [x.id, x.pod])));
  await q('update tournaments set draw=$2 where id=$1', [tournamentId, JSON.stringify(seeds)]);
}

export async function lockDraw(tournamentId: number, actor: Actor, confirmUnverified: boolean) {
  await locked(tournamentId, async (db) => {
    const { board, list, blockers, unverified } = await qualifiers(tournamentId, db);
    const seeds = board.t.draw;
    if (board.t.status !== 'pods' || !seeds) fail('Create a draft draw first.');
    if (blockers.length) fail(blockers[0]);
    if (seeds.length !== list.length || !list.every((x) => seeds.includes(x.id)))
      fail('Pod results have changed since the draft. Create the draft again.');
    if (unverified && !confirmUnverified) fail(`${unverified} pod results are not verified. Tick the box to lock anyway.`);
    const pairs = E.firstRound(seeds);
    const rounds = Math.log2(pairs.length * 2);
    for (let r = 1; r <= rounds; r++) {
      const count = 2 ** (rounds - r);
      for (let s = 0; s < count; s++) {
        const [a, z] = r === 1 ? pairs[s] : [null, null];
        await q(
          `insert into matches (tournament_id, stage, round, slot, p1_id, p2_id) values ($1,'ko',$2,$3,$4,$5)`,
          [tournamentId, r, s, a, z], db,
        );
      }
    }
    if (board.t.settings.thirdPlace && seeds.length >= 4)
      await q(
        `insert into matches (tournament_id, stage, round, slot, is_third_place) values ($1,'ko',$2,1,true)`,
        [tournamentId, rounds], db,
      );
    await q(`update tournaments set status='knockout' where id=$1`, [tournamentId], db);
    await propagate(db, board.t);
    await audit(db, tournamentId, actor, 'lock_draw', { new: seeds.join(',') });
  });
}

export async function closeTournament(tournamentId: number, actor: Actor, confirmUnverified: boolean) {
  await locked(tournamentId, async (db) => {
    const b = await loadBoard(tournamentId, db);
    if (b.t.status !== 'knockout' || !b.t.champion_id) fail('The final has not been decided.');
    const ko = b.matches.filter((m) => m.stage === 'ko' && m.p1_id && m.p2_id);
    if (ko.some((m) => !isDone(m))) fail('A knockout match is still open.');
    if (ko.some((m) => m.status !== 'verified') && !confirmUnverified)
      fail('Some knockout results are not verified. Tick the box to close anyway.');
    await q(`update tournaments set status='completed' where id=$1`, [tournamentId], db);
    await audit(db, tournamentId, actor, 'close');
  });
}

/** Before each match: the player's latest handicap index and the tee they will play. */
export async function confirmEntry(
  matchId: number, actor: Actor, playerId: number, index: number | null, teeId: string, note: string,
) {
  const tid = await findMatch(matchId);
  await locked(tid, async (db) => {
    const b = await loadBoard(tid, db);
    const m = b.matches.find((x) => x.id === matchId)!;
    if (playerId !== m.p1_id && playerId !== m.p2_id) fail('That player is not in this match.');
    if (actor.role === 'player' ? actor.id !== playerId : !actor.canEditScores && !actor.canAllocate)
      fail('You cannot confirm this for that player.');
    if (isDone(m) || m.strokes) fail('Scoring has started, so handicap and tee are fixed for this match.');
    const player = b.byId.get(playerId)!;
    if (index == null && b.t.settings.net) fail('Enter the handicap index.');
    checkIndex(b.t, index);
    if (index != null) index = Math.round(index * 10) / 10;
    const tee = b.t.course.tees.find((x) => x.id === teeId);
    if (!tee) fail('Choose a tee.');
    const problems = problemsFor(b.t.start_date, { ...player, handicap_index: index }, tee, b.t.course.defaultTee);
    const override = problems.length ? note : '';
    if (problems.length && !(actor.role === 'admin' && override))
      fail(`${tee.name} tee not allowed: ${problems.join(', ')}.`);
    await q(
      `insert into match_entries (match_id, player_id, handicap_index, tee_id, override_note, confirmed_by)
       values ($1,$2,$3,$4,$5,$6)
       on conflict (match_id, player_id) do update
         set handicap_index=$3, tee_id=$4, override_note=$5, confirmed_by=$6, confirmed_at=now()`,
      [matchId, playerId, index, teeId, override, actor.name], db);
    if (index !== player.handicap_index) {
      // A new figure has not been checked by the organiser yet.
      await q('update players set handicap_index=$2, hcp_verified=false where id=$1', [playerId, index], db);
    }
    await audit(db, tid, actor, 'confirm_entry', {
      matchId, old: `${player.name}: index ${player.handicap_index ?? '-'}`,
      new: `index ${index ?? '-'}, ${tee.name} tee`, note: override,
    });
  });
}

/** Copies the course library's current tees into a tournament, keeping its restrictions. */
export async function refreshTees(tournamentId: number) {
  await locked(tournamentId, async (db) => {
    const b = await loadBoard(tournamentId, db);
    const c = await one(
      'select * from courses where ($1::int is not null and id=$1) or ($1::int is null and name=$2) order by id limit 1',
      [b.t.course.id ?? null, b.t.course.name], db);
    if (!c || !c.tees.length) fail('The course or its tees are no longer in the library.');
    const tees = (c.tees as CourseTee[]).map((tee) => {
      const old = b.t.course.tees.find((x) => x.id === tee.id);
      return {
        ...tournamentTee(tee),
        ...(old && {
          allowGender: old.allowGender ?? old.gender,
          minAge: old.minAge, maxAge: old.maxAge, minHcp: old.minHcp, maxHcp: old.maxHcp, match: old.match,
        }),
      };
    });
    await q('update tournaments set course=$2 where id=$1', [tournamentId, JSON.stringify({ ...b.t.course, id: c.id, tees })], db);
    await q('update players set default_tee_id=null where tournament_id=$1 and not (default_tee_id = any($2))',
      [tournamentId, tees.map((x) => x.id)], db);
    // Unplayed matches that chose a removed tee must be confirmed again.
    await q(
      `delete from match_entries e using matches m where m.id=e.match_id and m.tournament_id=$1
         and m.strokes is null and not (e.tee_id = any($2))`,
      [tournamentId, tees.map((x) => x.id)], db);
  });
}

export function tournamentTee(t: CourseTee): Tee {
  const { id, name, color, gender, rating, slope, distance } = t;
  return { id, name, color, gender, rating, slope, distance: distance ?? null, allowGender: gender,
    minAge: null, maxAge: null, minHcp: null, maxHcp: null };
}

export const newTeeId = () => randomUUID().slice(0, 8);
