import Link from 'next/link';
import { playerBoard } from '@/lib/player';
import { logout } from '@/app/actions';
import { AutoRefresh } from '@/components/client';
import { MatchList } from '@/components/views';
import { TeeChoice } from '@/components/TeeChoice';
import { teeFor } from '@/lib/data';

export const dynamic = 'force-dynamic';

export default async function Home({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { actor, b } = await playerBoard(slug);
  const mine = b.matches.filter((m) => actor.role === 'player' && (m.p1_id === actor.id || m.p2_id === actor.id));
  return (
    <>
      <header className="top">
        <h1>{actor.name}</h1>
        <form action={logout}><input type="hidden" name="back" value={`/t/${slug}`} /><button className="ghost small">Sign out</button></form>
      </header>
      <nav className="tabs"><Link href={`/t/${slug}/home`}>My matches</Link><Link href={`/t/${slug}/standings`}>Standings and bracket</Link></nav>
      <AutoRefresh />
      {actor.role === 'player' && (b.byId.get(actor.id)!.tee_locked_at
        ? <p className="muted">Your tee: <strong>{teeFor(b.t, b.byId.get(actor.id)!)?.name}</strong> (locked)</p>
        : <TeeChoice t={b.t} player={b.byId.get(actor.id)!} back={`/t/${slug}/home`} />)}
      <h2>My matches</h2>
      <MatchList b={b} matches={mine} />
      <h2>Course</h2>
      <p className="muted">{b.t.course.name}: {b.t.course.tees.map((t) => `${t.name} (rating ${t.rating}, slope ${t.slope}${t.distance ? `, ${t.distance} yds` : ''})`).join(', ')}</p>
      <div className="scroll">
        <table>
          <tbody>
            <tr><th>Hole</th>{b.t.course.holes.map((h) => <td key={h.n}>{h.n}</td>)}</tr>
            <tr><th>Par</th>{b.t.course.holes.map((h) => <td key={h.n}>{h.par}</td>)}</tr>
            <tr><th>SI</th>{b.t.course.holes.map((h) => <td key={h.n}>{h.si}</td>)}</tr>
          </tbody>
        </table>
      </div>
    </>
  );
}
