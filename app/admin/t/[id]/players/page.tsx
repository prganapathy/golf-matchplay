import { requireStaff } from '@/lib/auth';
import { loadBoard, playingHcp, teeFor } from '@/lib/data';
import { savePlayer, deletePlayer, setPlayerTee, withdrawPlayer, reinstatePlayer } from '@/app/actions';
import { ImportForm, ResetPin, ConfirmButton } from '@/components/client';
import { HcpBadge, nameOf } from '@/components/views';
import { isDone } from '@/lib/data';
import { hasBegun } from '@/lib/service';
import { problemsFor } from '@/lib/tees';

export default async function Players({ params }: { params: Promise<{ id: string }> }) {
  const a = await requireStaff();
  const b = await loadBoard(Number((await params).id));
  const back = <input type="hidden" name="back" value={`/admin/t/${b.t.id}/players`} />;
  return (
    <>
      {a.role === 'admin' && (<><h2>Add players</h2><div className="panel"><ImportForm t={b.t.id} /></div></>)}
      <h2>Roster ({b.players.length})</h2>
      <ul className="cards">
        {b.players.map((p) => {
          const withdrawn = p.check_in === 'withdrawn';
          const open = b.matches.filter((m) => (m.p1_id === p.id || m.p2_id === p.id) && m.p1_id && m.p2_id && !isDone(m));
          const begun = hasBegun(b.matches, p.id);
          const tee = teeFor(b.t, p);
          const closed = b.t.status === 'completed' || b.t.status === 'archived';
          return (
          <li key={p.id}>
            <strong>{p.name}</strong> {withdrawn && <span className="badge bad">Withdrawn</span>} <HcpBadge verified={p.hcp_verified} />
            <span className="muted">Index {p.handicap_index ?? '—'} · </span>
            {teeFor(b.t, p)
              ? <span className="muted">default {teeFor(b.t, p)!.name} tee, playing handicap {playingHcp(b.t, p.handicap_index, teeFor(b.t, p))}</span>
              : <span className="badge warn">{p.gender ? 'No default tee set' : 'Gender missing'}</span>}
            <form action={setPlayerTee} className="row">
              {back}<input type="hidden" name="player" value={p.id} />
              <label>Default tee
                <select name="tee" key={p.default_tee_id ?? ''} defaultValue={p.default_tee_id ?? ''}>
                  <option value="">Tournament default</option>
                  {b.t.course.tees.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}{problemsFor(b.t.start_date, { ...p, default_tee_id: null }, t, b.t.course.defaultTee).length ? ' (outside restrictions)' : ''}
                    </option>
                  ))}
                </select>
              </label>
              <button className="ghost">Save tee</button>
            </form>
            <div className="row">
              <ResetPin player={p.id} />
              {withdrawn && (
                <form action={reinstatePlayer}>{back}<input type="hidden" name="player" value={p.id} /><button className="ghost small">Reinstate</button></form>
              )}
            </div>
            {!closed && (!withdrawn || open.length > 0) && (
              <details>
                <summary className="warn-text">Withdraw {p.name}</summary>
                {begun && open.length > 0 ? (
                  <>
                    <p>These unfinished matches will be awarded to the opponent as walkovers. Completed results stand.</p>
                    <ul>{open.map((m) => <li key={m.id}>{nameOf(b, m.p1_id === p.id ? m.p2_id : m.p1_id)} wins ({m.stage === 'pod' ? 'pod' : 'knockout'} match{m.holes.length ? ', already part scored' : ''})</li>)}</ul>
                  </>
                ) : begun
                  ? <p>There are no unfinished matches to award.</p>
                  : <p>Play has not begun, so {p.name} will simply be removed from the pod and fixtures.</p>}
                <form action={withdrawPlayer}>
                  {back}<input type="hidden" name="player" value={p.id} />
                  <ConfirmButton className="danger" ask={begun && open.length ? `Withdraw ${p.name} and award ${open.length} walkover(s)? This cannot be undone in one step.` : `Withdraw ${p.name}?`}>
                    Confirm withdrawal
                  </ConfirmButton>
                </form>
              </details>
            )}
            {a.role === 'admin' && (
              <details>
                <summary>Edit details</summary>
                <form action={savePlayer} className="row">
                  {back}<input type="hidden" name="player" value={p.id} />
                  <label>Index<input className="short" name="handicap" type="number" step="0.1" defaultValue={p.handicap_index ?? ''} /></label>
                  <label className="check"><input type="checkbox" name="verified" defaultChecked={p.hcp_verified} /> Verified</label>
                  <label>Verification note<input name="hcpNote" defaultValue={p.hcp_note} /></label>
                  <label>Gender<select name="gender" defaultValue={p.gender.toUpperCase()}><option value="">—</option><option>M</option><option>F</option></select></label>
                  <label>Date of birth<input name="dob" type="date" defaultValue={p.dob ?? ''} /></label>
                  <button>Save</button>
                </form>
                <div className="row">
                  <form action={deletePlayer}>
                    {back}<input type="hidden" name="player" value={p.id} />
                    <ConfirmButton className="danger small" ask={`Remove ${p.name}?`}>Remove</ConfirmButton>
                  </form>
                </div>
              </details>
            )}
          </li>
          );
        })}
      </ul>
    </>
  );
}
