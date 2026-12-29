import { loadBoard } from '@/lib/data';
import { requireStaff } from '@/lib/auth';
import { checkIn } from '@/app/actions';
import { ResetPin } from '@/components/client';

const LABEL: Record<string, string> = {
  not_checked_in: 'Not checked in', checked_in: 'Checked in', on_course: 'On course', no_show: 'No-show', withdrawn: 'Withdrawn',
};

export default async function CheckIn({ params, searchParams }: {
  params: Promise<{ id: string }>; searchParams: Promise<{ find?: string }>;
}) {
  await requireStaff();
  const b = await loadBoard(Number((await params).id));
  const find = (await searchParams).find?.toLowerCase() ?? '';
  const expected = b.players.filter((p) => p.check_in !== 'withdrawn');
  const arrived = expected.filter((p) => p.checked_in_at);
  const path = `/admin/t/${b.t.id}/checkin`;
  return (
    <>
      <p><strong>{arrived.length} checked in</strong> of {expected.length} expected.</p>
      {arrived.some((p) => !p.pod_id) && <p className="flash bad">Checked in without a pod: {arrived.filter((p) => !p.pod_id).map((p) => p.name).join(', ')}</p>}
      <form className="row"><label>Search<input name="find" defaultValue={find} /></label><button className="ghost">Search</button></form>
      <ul className="cards">
        {b.players.filter((p) => p.name.toLowerCase().includes(find)).map((p) => (
          <li key={p.id}>
            <strong>{p.name}</strong> <span className="badge">{LABEL[p.check_in]}</span>
            <span className="muted tiny">
              {p.checked_in_at && `${p.checked_in_at.toLocaleString('en-GB', { timeZone: b.t.timezone, dateStyle: 'medium', timeStyle: 'short' })} by ${p.checked_in_by}`}
            </span>
            <div className="row">
              {[['checked_in', 'Check in'], ['no_show', 'No-show'], ['withdrawn', 'Withdraw'], ['not_checked_in', 'Undo']].map(([status, label]) => (
                <form action={checkIn} key={status}>
                  <input type="hidden" name="back" value={find ? `${path}?find=${encodeURIComponent(find)}` : path} />
                  <input type="hidden" name="player" value={p.id} /><input type="hidden" name="status" value={status} />
                  <button className={status === 'checked_in' ? 'small' : 'ghost small'} disabled={p.check_in === status}>{label}</button>
                </form>
              ))}
              <ResetPin player={p.id} />
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}
