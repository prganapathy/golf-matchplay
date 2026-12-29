import { loadBoard, type Match } from '@/lib/data';
import { requireStaff } from '@/lib/auth';
import { AutoRefresh } from '@/components/client';
import { MatchList } from '@/components/views';

export default async function Verify({ params, searchParams }: {
  params: Promise<{ id: string }>; searchParams: Promise<{ pod?: string; card?: string }>;
}) {
  await requireStaff();
  const b = await loadBoard(Number((await params).id));
  const { pod, card } = await searchParams;

  // A pod match matters if either player is in, or one win away from, a qualifying place.
  const contending = new Set<number>();
  for (const t of b.tables) {
    const line = t.rows[b.t.settings.advance - 1]?.points ?? 0;
    t.rows.filter((r) => r.points >= line - b.t.settings.points.win).forEach((r) => contending.add(r.id));
  }
  const matters = (m: Match) => m.stage === 'ko' || contending.has(m.p1_id!) || contending.has(m.p2_id!);
  const filtered = b.matches.filter((m) =>
    (!pod || String(m.pod_id) === pod) && (!card || (card === 'yes') === !!m.card_received_at));
  const waiting = filtered.filter((m) => m.status === 'submitted').sort((x, y) => Number(matters(y)) - Number(matters(x)));
  const overdue = filtered.filter((m) => b.views.get(m.id)!.overdue);
  return (
    <>
      <form className="row">
        <label>Pod<select name="pod" defaultValue={pod ?? ''}><option value="">All</option>{b.pods.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
        <label>Paper card<select name="card" defaultValue={card ?? ''}><option value="">Any</option><option value="yes">Received</option><option value="no">Not received</option></select></label>
        <button className="ghost">Filter</button>
        <AutoRefresh />
      </form>
      <h2>Priority: affects qualification or knockout ({waiting.filter(matters).length})</h2>
      <MatchList b={b} matches={waiting.filter(matters)} />
      <h2>Other submitted matches</h2>
      <MatchList b={b} matches={waiting.filter((m) => !matters(m))} />
      <h2>Overdue ({overdue.length})</h2>
      <MatchList b={b} matches={overdue} />
    </>
  );
}
