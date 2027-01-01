'use server';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { q, one, tx } from '@/lib/db';
import { fail, UserError } from '@/lib/errors';
import {
  attempt, checkPassword, hashPassword, startSession, endSession, currentActor, requireAdmin, requireStaff, newPin,
} from '@/lib/auth';
import { loadBoard, type Settings } from '@/lib/data';
import type { CourseTee } from '@/lib/tees';
import * as S from '@/lib/service';

const str = (f: FormData, k: string) => String(f.get(k) ?? '').trim();
const num = (f: FormData, k: string) => Number(str(f, k));
const opt = (f: FormData, k: string) => (str(f, k) === '' ? null : Number(str(f, k)));

function message(e: unknown) {
  if (e instanceof UserError) return e.message;
  if ((e as { code?: string }).code === '23505') return 'That name is already in use.';
  if ((e as { code?: string }).code?.startsWith('22')) return 'One of the values is not in the right format.';
  throw e;
}

/** Runs a change, then returns to the page it came from with a message. */
async function run(f: FormData, fn: () => Promise<string | void>) {
  const back = str(f, 'back');
  const path = back.startsWith('/') && !back.startsWith('//') ? back : '/';
  let query = '';
  try {
    const msg = await fn();
    if (msg) query = 'msg=' + encodeURIComponent(msg);
  } catch (e) {
    query = 'err=' + encodeURIComponent(message(e));
  }
  revalidatePath('/', 'layout');
  redirect(query ? `${path}${path.includes('?') ? '&' : '?'}${query}` : path);
}

async function actorOrFail() {
  return (await currentActor()) ?? fail('Please sign in again.');
}

// ---------- accounts ----------

export async function setupAdmin(f: FormData) {
  await run(f, async () => {
    if (!process.env.SETUP_KEY || str(f, 'key') !== process.env.SETUP_KEY) fail('Wrong setup key.');
    if (str(f, 'password').length < 10) fail('Use at least 10 characters for the Super Admin password.');
    const hash = await hashPassword(str(f, 'password'));
    await tx(async (db) => {
      await q('lock table users', [], db);
      if (await one('select 1 from users limit 1', [], db)) fail('Setup has already been done.');
      await q(`insert into users (username, name, password_hash, role) values ($1,$2,$3,'admin')`,
        [str(f, 'username').toLowerCase(), str(f, 'name'), hash], db);
    });
    return 'Account created. Sign in below.';
  });
}

export async function staffLogin(f: FormData) {
  await run(f, async () => {
    const username = str(f, 'username').toLowerCase();
    const u = await one('select * from users where username=$1 and active', [username]);
    await attempt(`user:${username}`, async () => !!u && (await checkPassword(str(f, 'password'), u.password_hash)));
    await startSession('user', u.id);
    redirect('/admin');
  });
}

export async function playerLogin(f: FormData) {
  const back = str(f, 'back');
  let ok = false;
  let error = '';
  try {
    const id = num(f, 'player');
    const p = await one('select * from players where id=$1', [id || 0]);
    await attempt(`player:${id}`, async () => !!p && (await checkPassword(str(f, 'password'), p.password_hash)));
    await startSession('player', id);
    ok = true;
  } catch (e) {
    error = message(e);
  }
  redirect(ok ? `${back}/home` : `${back}?err=${encodeURIComponent(error)}`);
}

export async function logout(f: FormData) {
  await endSession();
  redirect(str(f, 'back') || '/');
}

export async function saveStaff(f: FormData) {
  await requireAdmin();
  await run(f, async () => {
    const id = num(f, 'id');
    const password = str(f, 'password');
    if (password && password.length < 8) fail('Staff passwords need at least 8 characters.');
    const flags = [f.has('can_edit_scores'), f.has('can_allocate')];
    if (id) {
      await q(`update users set can_edit_scores=$2, can_allocate=$3, active=$4 where id=$1 and role='staff'`,
        [id, ...flags, f.has('active')]);
      if (password) await q(`update users set password_hash=$2 where id=$1 and role='staff'`, [id, await hashPassword(password)]);
      if (password || !f.has('active')) await q(`delete from sessions where kind='user' and ref_id=$1`, [id]);
      return 'Staff account updated.';
    }
    if (!str(f, 'username') || !str(f, 'name') || !password) fail('Fill in name, username and password.');
    await q(
      `insert into users (username, name, password_hash, role, can_edit_scores, can_allocate) values ($1,$2,$3,'staff',$4,$5)`,
      [str(f, 'username').toLowerCase(), str(f, 'name'), await hashPassword(password), ...flags]);
    return 'Staff account created.';
  });
}

// ---------- courses ----------

export async function addCourse(f: FormData) {
  await requireAdmin();
  await run(f, async () => {
    const list = (k: string) => str(f, k).split(/[\s,]+/).filter(Boolean).map(Number);
    const pars = list('pars');
    const si = list('si');
    if (!str(f, 'name')) fail('Give the course a name.');
    if (pars.length !== 9 && pars.length !== 18) fail('Enter 9 or 18 pars.');
    if (pars.some((p) => !(p >= 3 && p <= 6))) fail('Each par must be from 3 to 6.');
    const n = pars.length;
    if (si.length !== n || new Set(si).size !== n || si.some((s) => !(Number.isInteger(s) && s >= 1 && s <= 18)))
      fail(`Enter ${n} different stroke indexes from 1 to 18.`);
    const holes = pars.map((par, i) => ({ n: i + 1, par, si: si[i] }));
    await q('insert into courses (name, location, holes) values ($1,$2,$3)', [str(f, 'name'), str(f, 'location'), JSON.stringify(holes)]);
    return 'Course saved. Now add its tee sets.';
  });
}

function readTee(f: FormData, id: string): CourseTee {
  const tee = {
    id, name: str(f, 'name'), color: str(f, 'color'), gender: str(f, 'gender'),
    rating: num(f, 'rating'), slope: num(f, 'slope'), distance: opt(f, 'distance'),
  };
  if (!tee.name || !(tee.rating > 20 && tee.rating < 90) || !(tee.slope >= 55 && tee.slope <= 155))
    fail('Enter a tee name, a course rating and a slope from 55 to 155.');
  if (!['', 'M', 'F'].includes(tee.gender)) fail('Choose a gender.');
  if (tee.distance != null && !(tee.distance > 0 && tee.distance < 20000)) fail('Check the total distance.');
  return tee;
}

export async function addTee(f: FormData) {
  await requireAdmin();
  await run(f, async () => {
    await q(`update courses set tees = tees || $2::jsonb where id=$1`,
      [num(f, 'course'), JSON.stringify([readTee(f, S.newTeeId())])]);
    return 'Tee set added.';
  });
}

export async function editTee(f: FormData) {
  await requireAdmin();
  await run(f, async () => {
    const id = str(f, 'tee');
    const tee = readTee(f, id);
    await q(
      `update courses set tees = (select jsonb_agg(case when x->>'id' = $2 then $3::jsonb else x end order by n)
         from jsonb_array_elements(tees) with ordinality as e(x, n)) where id=$1 and jsonb_array_length(tees) > 0`,
      [num(f, 'course'), id, JSON.stringify(tee)]);
    return 'Tee saved. To use the change in an existing tournament, open it and press "Reload tees from course".';
  });
}

export async function saveTeeRules(f: FormData) {
  await requireAdmin();
  await run(f, async () => {
    const b = await loadBoard(num(f, 't'));
    const tees = b.t.course.tees.map((tee) => {
      const n = (k: string) => opt(f, `${k}:${tee.id}`);
      const rules = {
        allowGender: str(f, `allowGender:${tee.id}`),
        match: str(f, `match:${tee.id}`) === 'any' ? ('any' as const) : ('all' as const),
        minAge: n('minAge'), maxAge: n('maxAge'), minHcp: n('minHcp'), maxHcp: n('maxHcp'),
      };
      if ((rules.minAge != null && rules.maxAge != null && rules.minAge > rules.maxAge) ||
          (rules.minHcp != null && rules.maxHcp != null && rules.minHcp > rules.maxHcp))
        fail(`${tee.name}: a minimum is higher than its maximum.`);
      return { ...tee, ...rules };
    });
    const chosen = (k: string) => (tees.some((x) => x.id === str(f, k)) ? str(f, k) : undefined);
    const defaultTee = { M: chosen('defaultM'), F: chosen('defaultF') };
    await q('update tournaments set course=$2 where id=$1', [b.t.id, JSON.stringify({ ...b.t.course, tees, defaultTee })]);
    return 'Tee settings saved.';
  });
}

export async function refreshTees(f: FormData) {
  await requireAdmin();
  await run(f, async () => {
    await S.refreshTees(num(f, 't'));
    return 'Tees reloaded from the course library.';
  });
}

export async function confirmEntry(f: FormData) {
  await run(f, async () => {
    await S.confirmEntry(num(f, 'match'), await actorOrFail(), num(f, 'player'), opt(f, 'handicap'), str(f, 'tee'), str(f, 'note'));
    return 'Handicap and tee confirmed for this match.';
  });
}

export async function removeTee(f: FormData) {
  await requireAdmin();
  await run(f, async () => {
    await q(
      `update courses set tees = coalesce((select jsonb_agg(x) from jsonb_array_elements(tees) x where x->>'id' <> $2), '[]') where id=$1`,
      [num(f, 'course'), str(f, 'tee')]);
  });
}

// ---------- tournaments ----------

function readSettings(f: FormData): Settings {
  const s: Settings = {
    net: str(f, 'net') === 'net',
    allowance: num(f, 'allowance'),
    hcpMin: opt(f, 'hcpMin'),
    hcpMax: opt(f, 'hcpMax'),
    points: { win: num(f, 'win'), halve: num(f, 'halve'), loss: num(f, 'loss') },
    advance: num(f, 'advance'),
    legs: num(f, 'legs'),
    thirdPlace: f.has('thirdPlace'),
    collaborative: f.has('collaborative'),
  };
  if (!(s.allowance >= 0 && s.allowance <= 100)) fail('Allowance must be from 0 to 100%.');
  if (![1, 2, 3].includes(s.advance) || ![1, 2].includes(s.legs)) fail('Check the pod settings.');
  if (!(s.points.win > s.points.halve && s.points.halve >= s.points.loss)) fail('A win must be worth more than a halve.');
  return s;
}

export async function createTournament(f: FormData) {
  await requireAdmin();
  await run(f, async () => {
    const c = await one('select * from courses where id=$1', [num(f, 'course')]);
    if (!c) fail('Choose a course.');
    if (!c.tees.length) fail('That course has no tee sets yet.');
    const name = str(f, 'name');
    if (!name || !str(f, 'date')) fail('Enter a name and start date.');
    const slug = `${name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'event'}-${newPin()}`;
    const snapshot = { id: c.id, name: c.name, location: c.location, holes: c.holes, tees: c.tees.map(S.tournamentTee) };
    const row = await one(
      'insert into tournaments (slug, name, start_date, course, settings) values ($1,$2,$3,$4,$5) returning id',
      [slug, name, str(f, 'date'), JSON.stringify(snapshot), JSON.stringify(readSettings(f))]);
    redirect(`/admin/t/${row.id}`);
  });
}

export async function saveTournament(f: FormData) {
  await requireAdmin();
  await run(f, async () => {
    const b = await loadBoard(num(f, 't'));
    const windows: Record<string, { start: string; end: string }> = {};
    for (const stage of f.getAll('stage').map(String)) {
      const start = str(f, `start:${stage}`);
      const end = str(f, `end:${stage}`);
      if (!start && !end) continue;
      if (!start || (end && end < start)) fail(`Check the dates for ${stage}.`);
      windows[stage] = { start, end: end || start };
    }
    const scored = b.matches.some((m) => m.status !== 'open');
    const settings = scored || b.t.status === 'knockout' ? b.t.settings : readSettings(f);
    await q('update tournaments set stage_windows=$2, settings=$3 where id=$1',
      [b.t.id, JSON.stringify(windows), JSON.stringify(settings)]);
    return 'Saved.';
  });
}

export async function archiveTournament(f: FormData) {
  await requireAdmin();
  await run(f, async () => {
    await q(`update tournaments set status='archived' where id=$1`, [num(f, 't')]);
    return 'Tournament archived.';
  });
}

// ---------- players ----------

export type PinState = { error?: string; note?: string; pins?: { name: string; password: string }[] };

export async function importPlayers(_: PinState, f: FormData): Promise<PinState> {
  await requireAdmin();
  try {
    const b = await loadBoard(num(f, 't'));
    const { created, skipped } = await S.importPlayers(b.t, str(f, 'lines'));
    revalidatePath('/', 'layout');
    return { pins: created, note: `${created.length} added${skipped ? `, ${skipped} skipped as duplicates` : ''}.` };
  } catch (e) {
    return { error: message(e) };
  }
}

/** Staff desk and admin can issue a fresh password. It is shown once. */
export async function resetPin(_: PinState, f: FormData): Promise<PinState> {
  await requireStaff();
  const password = newPin();
  const p = await one('update players set password_hash=$2 where id=$1 returning name', [num(f, 'player'), await hashPassword(password)]);
  if (!p) return { error: 'Player not found.' };
  await q(`delete from sessions where kind='player' and ref_id=$1`, [num(f, 'player')]);
  return { pins: [{ name: p.name, password }] };
}

export async function savePlayer(f: FormData) {
  await requireAdmin();
  await run(f, async () => {
    const p = await one('select * from players where id=$1', [num(f, 'player')]);
    if (!p) fail('Player not found.');
    const b = await loadBoard(p.tournament_id);
    const next = {
      handicap_index: opt(f, 'handicap'), gender: str(f, 'gender'), dob: str(f, 'dob') || null,
    };
    S.checkIndex(b.t, next.handicap_index);
    await q(
      `update players set handicap_index=$2, hcp_verified=$3, hcp_note=$4, gender=$5, dob=$6 where id=$1`,
      [p.id, next.handicap_index, f.has('verified'), str(f, 'hcpNote'), next.gender, next.dob]);
    return `${p.name} saved. Matches already being scored keep their original strokes.`;
  });
}

export async function deletePlayer(f: FormData) {
  await requireAdmin();
  await run(f, async () => {
    const id = num(f, 'player');
    if (await one('select 1 from matches where p1_id=$1 or p2_id=$1 limit 1', [id]))
      fail('This player is in the fixtures. Move them out of their pod and update fixtures first, or record a walkover.');
    await q('delete from players where id=$1', [id]);
    return 'Player removed.';
  });
}

export async function checkIn(f: FormData) {
  const actor = await requireStaff();
  await run(f, async () => {
    const status = str(f, 'status');
    if (!['not_checked_in', 'checked_in', 'no_show'].includes(status)) fail('Unknown check-in status.');
    await q(
      `update players set check_in=$2,
         checked_in_at = case when $2='checked_in' then now() when $2='not_checked_in' then null else checked_in_at end,
         checked_in_by = case when $2='checked_in' then $3 when $2='not_checked_in' then null else checked_in_by end
       where id=$1 and check_in <> 'withdrawn'`,
      [num(f, 'player'), status, actor.name]);
  });
}

export async function setPlayerTee(f: FormData) {
  const actor = await requireStaff();
  await run(f, async () => {
    const p = await one('select id, name, tournament_id from players where id=$1', [num(f, 'player')]);
    if (!p) fail('Player not found.');
    const b = await loadBoard(p.tournament_id);
    const tee = b.t.course.tees.find((x) => x.id === str(f, 'tee'));
    if (str(f, 'tee') && !tee) fail('Choose a tee.');
    await q('update players set default_tee_id=$2 where id=$1', [p.id, tee?.id ?? null]);
    await S.audit(undefined, b.t.id, actor, 'default_tee', { new: `${p.name}: ${tee?.name ?? 'tournament default'}` });
    return `Default tee saved for ${p.name}.`;
  });
}

export async function withdrawPlayer(f: FormData) {
  const actor = await requireStaff();
  await run(f, async () => {
    const r = await S.withdrawPlayer(num(f, 'player'), actor);
    return r.begun
      ? `${r.name} withdrawn. ${r.awarded} match${r.awarded === 1 ? '' : 'es'} awarded as walkovers.`
      : `${r.name} withdrawn and removed from the fixtures.`;
  });
}

export async function reinstatePlayer(f: FormData) {
  await requireStaff();
  await run(f, async () => {
    await q(`update players set check_in='not_checked_in', checked_in_at=null, checked_in_by=null where id=$1 and check_in='withdrawn'`,
      [num(f, 'player')]);
    return 'Player reinstated. Walkovers already awarded stay; if they have no pod, assign one and update fixtures.';
  });
}

// ---------- pods, matches, knockout ----------

async function allocator() {
  const a = await requireStaff();
  if (!a.canAllocate) fail('Your account cannot change pods or fixtures.');
  return a;
}

export async function autoDraw(f: FormData) {
  await run(f, async () => {
    await allocator();
    await S.autoDraw(num(f, 't'), num(f, 'count'), str(f, 'method') === 'seeded');
    return 'Pods drawn. Check them, then create the fixtures.';
  });
}

async function drawOpen(t: number) {
  if (!(await one(`select 1 from tournaments where id=$1 and status in ('setup','pods')`, [t])))
    fail('Pods cannot change after the knockout draw is locked.');
}

export async function addPod(f: FormData) {
  await run(f, async () => {
    await allocator();
    await drawOpen(num(f, 't'));
    if (!str(f, 'name')) fail('Name the pod.');
    await q('insert into pods (tournament_id, name) values ($1,$2)', [num(f, 't'), str(f, 'name')]);
  });
}

export async function assignPod(f: FormData) {
  await run(f, async () => {
    await allocator();
    await drawOpen(num(f, 't'));
    await q(
      `update players set pod_id=(select id from pods where id=$2 and tournament_id=players.tournament_id) where id=$1`,
      [num(f, 'player'), num(f, 'pod') || null]);
    return 'Player moved. Press "Update fixtures" to apply it to the matches.';
  });
}

export async function makeFixtures(f: FormData) {
  await run(f, async () => {
    await allocator();
    const r = await S.makeFixtures(num(f, 't'));
    return `Fixtures updated: ${r.added} added, ${r.removed} removed.`;
  });
}

export async function setTiebreak(f: FormData) {
  await requireAdmin();
  await run(f, async () => {
    const ranks = [...f.entries()].filter(([k]) => k.startsWith('order:'))
      .map(([k, v]) => ({ id: Number(k.slice(6)), pos: Number(v) || 999 }))
      .sort((a, b) => a.pos - b.pos);
    await q('update pods set tiebreak_order=$2 where id=$1', [num(f, 'pod'), JSON.stringify(ranks.map((r) => r.id))]);
    return 'Playoff order saved.';
  });
}

export async function schedule(f: FormData) {
  await run(f, async () => {
    await S.scheduleMatch(num(f, 'match'), await actorOrFail(), str(f, 'when'), num(f, 'startHole'));
    return 'Schedule saved.';
  });
}

export async function setScorer(f: FormData) {
  await run(f, async () => {
    await allocator();
    await q('update matches set primary_scorer_id=$2 where id=$1 and ($2::int is null or $2 in (p1_id, p2_id))',
      [num(f, 'match'), num(f, 'scorer') || null]);
    return 'Primary scorer saved.';
  });
}

export async function submitMatch(f: FormData) {
  await run(f, async () => {
    await S.submitMatch(num(f, 'match'), await actorOrFail());
    return 'Card submitted.';
  });
}

export async function matchAction(f: FormData) {
  await run(f, async () => {
    await S.staffMatchAction(num(f, 'match'), await requireStaff(), str(f, 'action'), str(f, 'winner'), str(f, 'note'));
    return 'Done.';
  });
}

export async function draftDraw(f: FormData) {
  await requireAdmin();
  await run(f, () => S.draftDraw(num(f, 't')));
}

export async function moveSeed(f: FormData) {
  await requireAdmin();
  await run(f, async () => {
    const b = await loadBoard(num(f, 't'));
    const seeds = [...(b.t.draw ?? [])];
    const i = num(f, 'index');
    const j = i + num(f, 'dir');
    if (b.t.status !== 'pods' || seeds[i] == null || seeds[j] == null) return;
    [seeds[i], seeds[j]] = [seeds[j], seeds[i]];
    await q('update tournaments set draw=$2 where id=$1', [b.t.id, JSON.stringify(seeds)]);
  });
}

export async function lockDraw(f: FormData) {
  const actor = await requireAdmin();
  await run(f, async () => {
    await S.lockDraw(num(f, 't'), actor, f.has('confirm'));
    return 'Knockout draw locked.';
  });
}

export async function closeTournament(f: FormData) {
  const actor = await requireAdmin();
  await run(f, async () => {
    await S.closeTournament(num(f, 't'), actor, f.has('confirm'));
    return 'Tournament closed. Champion confirmed.';
  });
}
