import { loadBoard } from '@/lib/data';
import { requireStaff } from '@/lib/auth';
import { qualifiers } from '@/lib/service';
import { draftDraw, moveSeed, lockDraw, closeTournament } from '@/app/actions';
import { ConfirmButton } from '@/components/client';
import { Bracket, nameOf } from '@/components/views';
import * as E from '@/lib/engine';

export default async function Draw({ params }: { params: Promise<{ id: string }> }) {
  const a = await requireStaff();
  const b = await loadBoard(Number((await params).id));
  const hidden = (
    <><input type="hidden" name="back" value={`/admin/t/${b.t.id}/draw`} /><input type="hidden" name="t" value={b.t.id} /></>
  );
  const confirmBox = (text: string) => <label className="check"><input type="checkbox" name="confirm" /> {text}</label>;

  if (b.t.status !== 'pods') {
    return (
      <>
        {b.t.status === 'setup' && <p className="muted">Create the pod fixtures first.</p>}
        {b.t.status !== 'setup' && <Bracket b={b} />}
        {a.role === 'admin' && b.t.status === 'knockout' && (
          <form action={closeTournament} className="panel stack">
            {hidden}
            {confirmBox('Close even if some results are unverified')}
            <ConfirmButton ask="Close the tournament and confirm the champion?">Close tournament</ConfirmButton>
          </form>
        )}
      </>
    );
  }

  const { blockers, unverified } = await qualifiers(b.t.id);
  const seeds = b.t.draw;
  return (
    <>
      {blockers.map((x) => <p className="flash bad" key={x}>{x}</p>)}
      {unverified > 0 && <p className="flash bad">{unverified} pod results are still unverified.</p>}
      {a.role === 'admin' ? (
        <>
          <form action={draftDraw}>{hidden}<button className="ghost" disabled={!!blockers.length}>{seeds ? 'Reset draft draw' : 'Create draft draw'}</button></form>
          {seeds && (
            <>
              <h2>Seeding</h2>
              <ol className="panel">
                {seeds.map((id, i) => (
                  <li key={id}>
                    <div className="row">
                      <span style={{ minWidth: '12em' }}>{nameOf(b, id)} <span className="muted tiny">{b.pods.find((p) => p.id === b.byId.get(id)?.pod_id)?.name}</span></span>
                      {[[-1, '↑'], [1, '↓']].map(([dir, label]) => (
                        <form action={moveSeed} key={label}>
                          {hidden}<input type="hidden" name="index" value={i} /><input type="hidden" name="dir" value={dir} />
                          <button className="ghost small" aria-label={`Move ${nameOf(b, id)} ${dir === -1 ? 'up' : 'down'}`}>{label}</button>
                        </form>
                      ))}
                    </div>
                  </li>
                ))}
              </ol>
              <h2>First round</h2>
              <ul className="cards">
                {E.firstRound(seeds).map(([x, y], i) => <li key={i}>{nameOf(b, x) ?? 'Bye'} v {nameOf(b, y) ?? 'Bye'}</li>)}
              </ul>
              <form action={lockDraw} className="panel stack">
                {hidden}
                {unverified > 0 && confirmBox('Lock the draw even though some results are unverified')}
                <ConfirmButton ask="Lock the knockout draw? Pods and fixtures can no longer change.">Lock draw</ConfirmButton>
              </form>
            </>
          )}
        </>
      ) : <p className="muted">The Super Admin makes the knockout draw.</p>}
    </>
  );
}
