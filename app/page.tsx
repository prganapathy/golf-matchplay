import { redirect } from 'next/navigation';
import { currentActor } from '@/lib/auth';
import { one } from '@/lib/db';

export const dynamic = 'force-dynamic';

export default async function Home() {
  const actor = await currentActor();
  if (actor?.role === 'player') {
    const t = await one('select slug from tournaments where id=$1', [actor.tournamentId]);
    redirect(`/t/${t!.slug}/home`);
  }
  if (actor) redirect('/admin');
  if (!(await one('select 1 from users limit 1'))) redirect('/setup');
  return (
    <>
      <h1>Clubhouse Match Play</h1>
      <p>Players: open the tournament link your organiser shared.</p>
      <p><a href="/login">Staff and admin sign in</a></p>
    </>
  );
}
