import { requireStaff } from '@/lib/auth';
import { loadBoard, playingHcpFor, teeFor } from '@/lib/data';
import { teeProblems } from '@/lib/tees';
import { savePlayer, deletePlayer } from '@/app/actions';
import { ImportForm, ResetPin, ConfirmButton } from '@/components/client';
import { HcpBadge } from '@/components/views';

export default async function Players({ params }: { params: Promise<{ id: string }> }) {
  const a = await requireStaff();
  const b = await loadBoard(Number((await params).id));
  const back = <input type="hidden" name="back" value={`/admin/t/${b.t.id}/players`} />;
  return (
    <>
      {a.role === 'admin' && (<><h2>Add players</h2><div className="panel"><ImportForm t={b.t.id} /></div></>)}
      <h2>Roster ({b.players.length})</h2>
      <ul className="cards">
        {b.players.map((p) => (
          <li key={p.id}>
            <strong>{p.name}</strong> <HcpBadge verified={p.hcp_verified} />
            <span className="muted">Index {p.handicap_index ?? '—'} · playing handicap {teeFor(b.t, p) ? playingHcpFor(b.t, p) : '—'} · </span>
            {teeFor(b.t, p)
              ? <span className="muted">{teeFor(b.t, p)!.name} tee ({p.tee_locked_at ? 'locked' : 'default, not confirmed'})</span>
              : <span className="badge bad">No eligible tee</span>}
            {p.tee_locked_at && teeFor(b.t, p) && teeProblems(b.t.start_date, p, teeFor(b.t, p)!).length > 0 && (
              <span className="badge warn" title={p.tee_override_note}>Outside tee restrictions</span>
            )}
            {a.role === 'admin' && (
              <details>
                <summary>Edit</summary>
                <form action={savePlayer} className="row">
                  {back}<input type="hidden" name="player" value={p.id} />
                  <label>Index<input className="short" name="handicap" type="number" step="0.1" defaultValue={p.handicap_index ?? ''} /></label>
                  <label className="check"><input type="checkbox" name="verified" defaultChecked={p.hcp_verified} /> Verified</label>
                  <label>Verification note<input name="hcpNote" defaultValue={p.hcp_note} /></label>
                  <label>Gender<select name="gender" defaultValue={p.gender.toUpperCase()}><option value="">—</option><option>M</option><option>F</option></select></label>
                  <label>Date of birth<input name="dob" type="date" defaultValue={p.dob ?? ''} /></label>
                  <label>Tee<select name="tee" defaultValue={p.tee_locked_at ? (p.tee_id ?? '') : ''}><option value="">Not confirmed (player chooses)</option>{b.t.course.tees.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></label>
                  <label>Tee override note<input name="teeNote" defaultValue={p.tee_override_note} /></label>
                  <button>Save</button>
                </form>
                <div className="row">
                  <ResetPin player={p.id} />
                  <form action={deletePlayer}>
                    {back}<input type="hidden" name="player" value={p.id} />
                    <ConfirmButton className="danger small" ask={`Remove ${p.name}?`}>Remove</ConfirmButton>
                  </form>
                </div>
              </details>
            )}
          </li>
        ))}
      </ul>
    </>
  );
}
