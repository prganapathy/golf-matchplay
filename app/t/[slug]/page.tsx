import { notFound } from 'next/navigation';
import { q, one } from '@/lib/db';
import { playerLogin } from '@/app/actions';

export const dynamic = 'force-dynamic';

export default async function PlayerLogin({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const t = await one(`select id, name from tournaments where slug=$1 and status <> 'archived'`, [slug]);
  if (!t) notFound();
  const players = await q('select id, name from players where tournament_id=$1 order by name', [t.id]);
  return (
    <>
      <h1>{t.name}</h1>
      <form action={playerLogin} className="stack panel">
        <input type="hidden" name="back" value={`/t/${slug}`} />
        <label>Your name<select name="player" required defaultValue=""><option value="" disabled>Choose…</option>{players.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
        <label>Password<input name="password" type="password" required /></label>
        <button>Open my matches</button>
      </form>
    </>
  );
}
