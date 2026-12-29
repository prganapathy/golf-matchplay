import { loadBoard } from '@/lib/data';
import { requireStaff } from '@/lib/auth';
import { AutoRefresh } from '@/components/client';
import { MatchList, Bracket } from '@/components/views';

export default async function Matches({ params }: { params: Promise<{ id: string }> }) {
  await requireStaff();
  const b = await loadBoard(Number((await params).id));
  return (
    <>
      <AutoRefresh />
      {b.matches.some((m) => m.stage === 'ko') && (<><h2>Knockout</h2><Bracket b={b} /></>)}
      <h2>Pod matches</h2>
      <MatchList b={b} matches={b.matches.filter((m) => m.stage === 'pod')} />
    </>
  );
}
