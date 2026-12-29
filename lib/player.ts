import { notFound, redirect } from 'next/navigation';
import { one } from './db';
import { currentActor } from './auth';
import { loadBoard } from './data';

/** Loads a tournament for a signed-in player of it, or for staff. */
export async function playerBoard(slug: string) {
  const t = await one('select id from tournaments where slug=$1', [slug]);
  if (!t) notFound();
  const actor = await currentActor();
  if (!actor || (actor.role === 'player' && actor.tournamentId !== t.id)) redirect(`/t/${slug}`);
  return { actor, b: await loadBoard(t.id) };
}
