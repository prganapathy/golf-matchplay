import { loadBoard } from '@/lib/data';
import { requireStaff } from '@/lib/auth';
import { autoDraw, addPod, assignPod, makeFixtures, setTiebreak } from '@/app/actions';
import { ConfirmButton } from '@/components/client';
import { PodTables, nameOf } from '@/components/views';

export default async function Pods({ params }: { params: Promise<{ id: string }> }) {
  const a = await requireStaff();
  const b = await loadBoard(Number((await params).id));
  const hidden = (
    <><input type="hidden" name="back" value={`/admin/t/${b.t.id}/pods`} /><input type="hidden" name="t" value={b.t.id} /></>
  );
  const open = b.t.status === 'setup' || b.t.status === 'pods';
  return (
    <>
      {a.canAllocate && open && (
        <div className="panel stack">
          <form action={autoDraw} className="row">
            {hidden}
            <label>Number of pods<input className="short" name="count" type="number" min={1} defaultValue={b.pods.length || 2} /></label>
            <label>Method<select name="method"><option value="seeded">Seeded by handicap</option><option value="random">Random</option></select></label>
            <ConfirmButton className="ghost" ask="Redraw all pods? Current pods are replaced.">Draw pods</ConfirmButton>
          </form>
          <form action={addPod} className="row">{hidden}<label>New pod name<input name="name" /></label><button className="ghost">Add pod</button></form>
          <details open={b.players.some((p) => !p.pod_id)}>
            <summary>Move players ({b.players.filter((p) => !p.pod_id).length} unassigned)</summary>
            {b.players.map((p) => (
              <form action={assignPod} className="row" key={p.id}>
                {hidden}<input type="hidden" name="player" value={p.id} />
                <span style={{ minWidth: '11em' }}>{p.name}</span>
                <select name="pod" defaultValue={p.pod_id ?? ''}><option value="">Unassigned</option>{b.pods.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
                <button className="ghost small">Move</button>
              </form>
            ))}
          </details>
          <form action={makeFixtures}>{hidden}<button>{b.matches.length ? 'Update fixtures' : 'Create round-robin fixtures'}</button></form>
        </div>
      )}
      <PodTables b={b} />
      {a.role === 'admin' && open && b.tables.filter((t) => t.complete && t.rows.some((r) => r.tied)).map((t) => (
        <form action={setTiebreak} className="panel stack" key={t.pod.id}>
          {hidden}<input type="hidden" name="pod" value={t.pod.id} />
          <strong>{t.pod.name}: record the playoff order (1 = best)</strong>
          {t.rows.filter((r) => r.tied).map((r) => (
            <label key={r.id}>{nameOf(b, r.id)}<input className="short" type="number" min={1} name={`order:${r.id}`} required /></label>
          ))}
          <button>Save order</button>
        </form>
      ))}
    </>
  );
}
