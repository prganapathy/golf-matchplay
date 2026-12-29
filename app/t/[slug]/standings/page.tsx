import Link from 'next/link';
import { playerBoard } from '@/lib/player';
import { AutoRefresh } from '@/components/client';
import { PodTables, Bracket, MatchList } from '@/components/views';

export const dynamic = 'force-dynamic';

export default async function Standings({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { b } = await playerBoard(slug);
  return (
    <>
      <h1>{b.t.name}</h1>
      <nav className="tabs"><Link href={`/t/${slug}/home`}>My matches</Link><Link href={`/t/${slug}/standings`}>Standings and bracket</Link></nav>
      <AutoRefresh />
      <h2>Knockout</h2>
      <Bracket b={b} />
      <h2>Pods</h2>
      <PodTables b={b} />
      <h2>All pod matches</h2>
      <MatchList b={b} matches={b.matches.filter((m) => m.stage === 'pod')} />
    </>
  );
}
