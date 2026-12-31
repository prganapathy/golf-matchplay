import { headers } from 'next/headers';
import { requireStaff } from '@/lib/auth';
import { loadBoard } from '@/lib/data';
import { allowedTees } from '@/lib/tees';
import { TeeRules } from '@/components/TeeRules';
import { saveTournament, archiveTournament } from '@/app/actions';
import { SettingsFields } from '@/components/SettingsFields';
import { ConfirmButton } from '@/components/client';
import * as E from '@/lib/engine';

export default async function Overview({ params }: { params: Promise<{ id: string }> }) {
  const a = await requireStaff();
  const b = await loadBoard(Number((await params).id));
  const h = await headers();
  const link = `${h.get('x-forwarded-proto') ?? 'http'}://${h.get('host')}/t/${b.t.slug}`;
  const back = `/admin/t/${b.t.id}`;

  const expected = b.rounds || Math.ceil(Math.log2(Math.max(2, b.pods.length * b.t.settings.advance)));
  const stages = ['Pod stage', ...Array.from({ length: expected }, (_, i) => E.roundName(i + 1, expected))];
  if (b.t.settings.thirdPlace) stages.push('Third place');
  const locked = b.t.status === 'knockout' || b.matches.some((m) => m.status !== 'open');

  return (
    <>
      <div className="panel">
        <strong>Player link</strong>
        <p><a href={link}>{link}</a></p>
        <p className="muted">{b.t.course.name} · starts {b.t.start_date} · {b.players.length} players · {b.matches.length} matches</p>
      </div>
      <h2>Exports (open in Excel)</h2>
      <p className="row">
        {['players', 'matches', 'holes', 'standings', 'audit'].map((k) => <a key={k} href={`/api/export/${b.t.id}?type=${k}`}>{k}.csv</a>)}
      </p>
      {a.role === 'admin' && (
        <>
          <TeeRules t={b.t} back={back} />
          {(!b.t.course.defaultTee?.M || !b.t.course.defaultTee?.F) && (
            <p className="flash bad">Choose the default men&apos;s and women&apos;s tees. Until then, players have no tee preselected.</p>
          )}
          {(() => {
            const stuck = b.players.filter((p) => !allowedTees(b.t.start_date, p, b.t.course.tees, b.t.course.defaultTee).length);
            return stuck.length > 0 && <p className="flash bad">No tee available for: {stuck.map((p) => p.name).join(', ')}</p>;
          })()}
          <h2>Settings and stage deadlines</h2>
          <form action={saveTournament} className="stack panel">
            <input type="hidden" name="back" value={back} /><input type="hidden" name="t" value={b.t.id} />
            {locked && <p className="muted">Scoring has started, so format settings are fixed. Deadlines can still change.</p>}
            <fieldset disabled={locked} className="stack" style={{ border: 0, padding: 0, margin: 0 }}>
              <SettingsFields s={b.t.settings} />
            </fieldset>
            {stages.map((s) => (
              <div className="row" key={s}>
                <input type="hidden" name="stage" value={s} />
                <strong style={{ width: '9em' }}>{s}</strong>
                <label>From<input type="date" name={`start:${s}`} defaultValue={b.t.stage_windows[s]?.start} /></label>
                <label>To<input type="date" name={`end:${s}`} defaultValue={b.t.stage_windows[s]?.end} /></label>
              </div>
            ))}
            <button>Save</button>
          </form>
          <form action={archiveTournament}>
            <input type="hidden" name="back" value="/admin" /><input type="hidden" name="t" value={b.t.id} />
            <p><ConfirmButton className="danger" ask="Archive this tournament?">Archive tournament</ConfirmButton></p>
          </form>
        </>
      )}
    </>
  );
}
