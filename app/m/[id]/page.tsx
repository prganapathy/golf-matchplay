import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { one } from '@/lib/db';
import { currentActor } from '@/lib/auth';
import { loadBoard, isDone, lineup } from '@/lib/data';
import { mayScore } from '@/lib/service';
import { schedule, setScorer, submitMatch, matchAction } from '@/app/actions';
import { Scorecard } from '@/components/Scorecard';
import { AutoRefresh, ConfirmButton } from '@/components/client';
import { MatchEntry } from '@/components/MatchEntry';
import { MatchBadges, HcpBadge, nameOf, result, when } from '@/components/views';

export const dynamic = 'force-dynamic';

export default async function MatchPage({ params }: { params: Promise<{ id: string }> }) {
  const id = Number((await params).id);
  const row = Number.isInteger(id) ? await one('select tournament_id from matches where id=$1', [id]) : undefined;
  if (!row) notFound();
  const actor = await currentActor();
  if (!actor || (actor.role === 'player' && actor.tournamentId !== row.tournament_id)) redirect('/');
  const b = await loadBoard(row.tournament_id);
  const m = b.matches.find((x) => x.id === id)!;
  const v = b.views.get(m.id)!;
  const p1 = b.byId.get(m.p1_id!);
  const p2 = b.byId.get(m.p2_id!);
  if (!p1 || !p2) notFound();

  const mine = actor.role === 'player' && (actor.id === p1.id || actor.id === p2.id);
  const sides = [p1, p2].map((p) => ({ player: p, ...lineup(b.t, m, p) }));
  const beforeStart = !m.strokes && !isDone(m);
  const ready = !beforeStart || sides.every((x) => x.entry);
  const editable = ready && mayScore(b.t, m, actor) && (b.t.status !== 'completed' || actor.role === 'admin');
  const staffConfirms = actor.role !== 'player' && (actor.canEditScores || actor.canAllocate);
  const canSchedule = !isDone(m) && (mine || (actor.role !== 'player' && actor.canAllocate));
  const hidden = (<><input type="hidden" name="back" value={`/m/${m.id}`} /><input type="hidden" name="match" value={m.id} /></>);
  const time = (d: Date) => d.toLocaleTimeString('en-GB', { timeZone: b.t.timezone, hour: '2-digit', minute: '2-digit' });
  const slug = b.t.slug;
  const receiver = v.ph.p1 === v.ph.p2 ? null : v.ph.p1 > v.ph.p2 ? 0 : 1;

  return (
    <>
      <p className="row">
        <Link href={actor.role === 'player' ? `/t/${slug}/home` : `/admin/t/${b.t.id}/matches`}>← Back</Link>
        <AutoRefresh seconds={15} />
      </p>
      <h1>{p1.name} v {p2.name}</h1>
      <p><MatchBadges b={b} m={m} /> {m.scheduled_at && <span>{when(m.scheduled_at)}</span>} {result(b, m) && <strong>{result(b, m)}</strong>}</p>
      <p className="muted">
        {p1.name} <HcpBadge verified={p1.hcp_verified} /> {p2.name} <HcpBadge verified={p2.hcp_verified} />
        <br />
        {b.t.settings.net && !m.strokes && !sides.every((x) => x.tee) ? 'Strokes will show once both players have a tee.'
          : !b.t.settings.net ? 'Gross match: no strokes.'
          : receiver === null ? 'Level handicaps: no strokes.'
          : `${receiver === 0 ? p1.name : p2.name} receives ${Math.abs(v.ph.p1 - v.ph.p2)} strokes (playing handicaps ${v.ph.p1} and ${v.ph.p2}).`}
      </p>

      <div className="panel stack">
        <strong>{beforeStart ? 'Before you play: handicap and tee' : 'Handicap and tee for this match'}</strong>
        {sides.map(({ player, entry, index, tee }) => {
          const canConfirm = beforeStart && (staffConfirms || (actor.role === 'player' && actor.id === player.id));
          return (
            <div key={player.id}>
              <div>
                {player.name}:{' '}
                {entry
                  ? <span>index {index ?? '—'}, {tee?.name ?? 'removed'} tee <span className="badge ok">Confirmed</span></span>
                  : beforeStart ? <span className="badge warn">Not confirmed yet</span> : <span className="muted">not recorded</span>}
              </div>
              {canConfirm && (
                <details open={!entry && !staffConfirms}>
                  <summary>{entry ? 'Change' : 'Confirm'} for {player.name}</summary>
                  <MatchEntry
                    matchId={m.id} playerId={player.id} startDate={b.t.start_date} tees={b.t.course.tees}
                    who={{ dob: player.dob, gender: player.gender, handicap_index: index, default_tee_id: player.default_tee_id }}
                    current={entry?.tee_id} defaults={b.t.course.defaultTee} admin={actor.role === 'admin'}
                  />
                </details>
              )}
            </div>
          );
        })}
        {beforeStart && !ready && <span className="muted">Scoring opens when both players are confirmed.</span>}
        {beforeStart && b.t.settings.net && !ready && <span className="muted tiny">The strokes shown above are provisional until then.</span>}
      </div>

      {canSchedule && (
        <details className="panel" open={!m.scheduled_at && mine}>
          <summary>Scheduled date and time</summary>
          <form action={schedule} className="row">
            {hidden}
            <label>Play on<input type="datetime-local" name="when" defaultValue={m.scheduled_at ?? ''} /></label>
            <label>Starting hole<input className="short" type="number" name="startHole" min={1} max={b.t.course.holes.length} defaultValue={m.start_hole} disabled={m.status !== 'open'} /></label>
            <button>Save</button>
          </form>
          {v.deadline && <p className="muted tiny">This stage ends {v.deadline}.</p>}
        </details>
      )}

      {actor.role !== 'player' && actor.canAllocate && !isDone(m) && (
        <form action={setScorer} className="row">
          {hidden}
          <label>Primary scorer<select name="scorer" defaultValue={m.primary_scorer_id ?? ''}><option value="">Either player</option><option value={p1.id}>{p1.name}</option><option value={p2.id}>{p2.name}</option></select></label>
          <button className="ghost">Save</button>
        </form>
      )}
      {m.primary_scorer_id && <p className="muted">Primary scorer: {nameOf(b, m.primary_scorer_id)}</p>}

      {(mine || actor.role !== 'player' || m.holes.length > 0) && (
        <Scorecard
          key={m.id}
          matchId={m.id}
          names={[p1.name, p2.name]}
          holes={b.t.course.holes}
          startHole={m.start_hole}
          knockout={m.stage === 'ko'}
          editable={editable}
          submit={editable && !isDone(m) ? (
        <form action={submitMatch} className="panel stack">
          {hidden}
          <span className="muted">Submit once the match is decided and every score shows as saved. Players cannot edit after submitting.</span>
          <ConfirmButton ask="Submit this result and lock the card?">Submit result</ConfirmButton>
        </form>
          ) : null}
          rows={(() => {
            // Sudden-death rows are sent ahead so the next one appears without a reload.
            const total = v.total;
            const count = m.stage === 'ko' ? total + 18 : total;
            return Array.from({ length: count }, (_, i) => {
              const r = v.rows[i] ?? v.rows[(i - total) % total];
              const e = m.holes.find((h) => h.seq === i + 1);
              return {
                seq: i + 1, s1: r.s1, s2: r.s2,
                entry: e && { p1: e.p1, p2: e.p2, conceded: e.conceded, by: e.updated_by, at: time(e.updated_at) },
              };
            });
          })()}
        />
      )}

      {actor.role !== 'player' && (
        <div className="panel stack">
          <strong>Tournament desk</strong>
          {m.card_received_at
            ? <span className="muted">Paper card received by {m.card_received_by} at {time(m.card_received_at)}.</span>
            : <form action={matchAction}>{hidden}<input type="hidden" name="action" value="card" /><button className="ghost">Mark paper card received</button></form>}
          {actor.canEditScores && (
            <>
              <div className="row">
                {m.status === 'submitted' && <form action={matchAction}>{hidden}<input type="hidden" name="action" value="verify" /><button>Verify result</button></form>}
                {isDone(m) && <form action={matchAction}>{hidden}<input type="hidden" name="action" value="reopen" /><ConfirmButton className="ghost" ask="Reopen this match for editing?">Reopen</ConfirmButton></form>}
                {actor.role === 'admin' && m.holes.length + (isDone(m) ? 1 : 0) > 0 && (
                  <form action={matchAction}>{hidden}<input type="hidden" name="action" value="clear" /><ConfirmButton className="danger" ask="Delete every score on this card?">Clear card</ConfirmButton></form>
                )}
              </div>
              {!isDone(m) && (
                <form action={matchAction} className="row">
                  {hidden}
                  <label>Award without finishing<select name="action"><option value="walkover">Walkover</option><option value="forfeit">Forfeit</option><option value="concession">Concession</option></select></label>
                  <label>Winner<select name="winner"><option value={p1.id}>{p1.name}</option><option value={p2.id}>{p2.name}</option></select></label>
                  <label>Note<input name="note" /></label>
                  <ConfirmButton className="ghost" ask="Award this match?">Award</ConfirmButton>
                </form>
              )}
            </>
          )}
        </div>
      )}
    </>
  );
}
