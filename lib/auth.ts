import { randomBytes, scrypt, timingSafeEqual, createHash, randomInt } from 'node:crypto';
import { promisify } from 'node:util';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { q, one } from './db';
import { fail } from './errors';

const derive = promisify(scrypt) as (p: string, s: Buffer, n: number) => Promise<Buffer>;

export async function hashPassword(password: string) {
  const salt = randomBytes(16);
  return `${salt.toString('hex')}:${(await derive(password, salt, 32)).toString('hex')}`;
}
export async function checkPassword(password: string, stored: string) {
  const [salt, hash] = stored.split(':');
  return timingSafeEqual(await derive(password, Buffer.from(salt, 'hex'), 32), Buffer.from(hash, 'hex'));
}
export const newPin = () => String(randomInt(0, 1_000_000)).padStart(6, '0');

const sha = (s: string) => createHash('sha256').update(s).digest('hex');

export type Actor =
  | { role: 'admin' | 'staff'; id: number; name: string; canEditScores: boolean; canAllocate: boolean }
  | { role: 'player'; id: number; name: string; tournamentId: number };

/** Five wrong guesses lock a login for ten minutes. */
export async function attempt(key: string, verify: () => Promise<boolean>) {
  const recent = await one<{ n: string }>(
    `select count(*) n from login_failures where key=$1 and at > now() - interval '10 minutes'`,
    [key],
  );
  if (Number(recent!.n) >= 5) fail('Too many wrong attempts. Wait 10 minutes or ask the tournament desk.');
  if (await verify()) {
    await q('delete from login_failures where key=$1', [key]);
    return;
  }
  await q('insert into login_failures (key) values ($1)', [key]);
  fail('Wrong name or password.');
}

export async function startSession(kind: 'user' | 'player', id: number) {
  const token = randomBytes(32).toString('hex');
  await q(`insert into sessions values ($1,$2,$3, now() + interval '7 days')`, [sha(token), kind, id]);
  (await cookies()).set('session', token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production' && process.env.INSECURE_COOKIES !== '1',
    path: '/',
    maxAge: 7 * 86400,
  });
}

export async function endSession() {
  const jar = await cookies();
  const token = jar.get('session')?.value;
  if (token) await q('delete from sessions where token_hash=$1', [sha(token)]);
  jar.delete('session');
}

export async function currentActor(): Promise<Actor | null> {
  const token = (await cookies()).get('session')?.value;
  if (!token) return null;
  const s = await one('select kind, ref_id from sessions where token_hash=$1 and expires_at > now()', [sha(token)]);
  if (!s) return null;
  if (s.kind === 'user') {
    const u = await one('select * from users where id=$1 and active', [s.ref_id]);
    return u
      ? {
          role: u.role,
          id: u.id,
          name: u.name,
          canEditScores: u.role === 'admin' || u.can_edit_scores,
          canAllocate: u.role === 'admin' || u.can_allocate,
        }
      : null;
  }
  const p = await one('select id, name, tournament_id from players where id=$1', [s.ref_id]);
  return p ? { role: 'player', id: p.id, name: p.name, tournamentId: p.tournament_id } : null;
}

export async function requireStaff() {
  const a = await currentActor();
  if (!a || a.role === 'player') redirect('/login');
  return a;
}
export async function requireAdmin() {
  const a = await requireStaff();
  if (a.role !== 'admin') redirect('/admin?err=' + encodeURIComponent('Only the Super Admin can do that.'));
  return a;
}
