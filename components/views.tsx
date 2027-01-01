import Link from 'next/link';
import { isDone, type Board, type Match } from '@/lib/data';
import * as E from '@/lib/engine';

export const nameOf = (b: Board, id: number | null) => (id ? (b.byId.get(id)?.name ?? '?') : null);

export function when(value: string | null) {
  if (!value) return '';
  return new Date(value + 'Z').toLocaleString('en-GB', {
    timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit',
  });
}

export function HcpBadge({ verified }: { verified: boolean }) {
  return <span className={`badge ${verified ? 'ok' : 'warn'}`}>{verified ? 'Hcp verified' : 'Hcp unverified'}</span>;
}

export function MatchBadges({ b, m }: { b: Board; m: Match }) {
  const v = b.views.get(m.id)!;
  return (
    <>
      <span className={`badge ${m.status === 'verified' ? 'ok' : ''}`}>{v.label}</span>
      {v.overdue && <span className="badge bad">Overdue</span>}
    </>
  );
}

export function result(b: Board, m: Match) {
  const v = b.views.get(m.id)!;
  if (isDone(m)) return m.winner_id ? `${nameOf(b, m.winner_id)} · ${m.result_text}` : 'Halved';
  if (m.status !== 'in_progress') return '';
  if (v.state.diff === 0) return `All square thru ${v.state.thru}`;
  return `${nameOf(b, v.state.diff > 0 ? m.p1_id : m.p2_id)} ${v.state.text} thru ${v.state.thru}`;
}

export function MatchList({ b, matches }: { b: Board; matches: Match[] }) {
  if (!matches.length) return <p className="muted">No matches to show.</p>;
  return (
    <ul className="cards">
      {matches.map((m) => {
        const bye = m.stage === 'ko' && m.round === 1 && (!m.p1_id || !m.p2_id);
        const stage = m.stage === 'pod' ? b.pods.find((p) => p.id === m.pod_id)?.name
          : m.is_third_place ? 'Third place' : E.roundName(m.round, b.rounds);
        const body = (
          <>
            <div className="muted tiny">{stage}{b.views.get(m.id)!.deadline && !isDone(m) ? ` · play by ${b.views.get(m.id)!.deadline}` : ''}</div>
            <div><strong>{nameOf(b, m.p1_id) ?? (bye ? 'Bye' : 'To be decided')}</strong> v <strong>{nameOf(b, m.p2_id) ?? (bye ? 'Bye' : 'To be decided')}</strong></div>
            {!bye && (
              <div>
                <MatchBadges b={b} m={m} /> {m.scheduled_at && !isDone(m) && <span>{when(m.scheduled_at)} </span>}
                <span>{result(b, m)}</span>
              </div>
            )}
          </>
        );
        return <li key={m.id}>{m.p1_id && m.p2_id ? <Link href={`/m/${m.id}`}>{body}</Link> : <div>{body}</div>}</li>;
      })}
    </ul>
  );
}

export function PodTables({ b }: { b: Board }) {
  return (
    <>
      {b.tables.map(({ pod, rows, complete }) => (
        <section key={pod.id}>
          <h3>{pod.name}</h3>
          <div className="scroll">
            <table>
              <thead><tr><th>#</th><th>Player</th><th>P</th><th>W</th><th>H</th><th>L</th><th>Pts</th><th>Holes</th><th>Status</th></tr></thead>
              <tbody>
                {rows.map((r) => {
                  const withdrawn = b.byId.get(r.id)?.check_in === 'withdrawn';
                  const place = rows.filter((x) => b.byId.get(x.id)?.check_in !== 'withdrawn').findIndex((x) => x.id === r.id);
                  const through = place >= 0 && place < b.t.settings.advance;
                  return (
                    <tr key={r.id} className={through ? 'through' : ''}>
                      <td>{r.tied ? 'T' : ''}{r.rank}</td>
                      <td>{nameOf(b, r.id)}</td>
                      <td>{r.played}</td><td>{r.won}</td><td>{r.halved}</td><td>{r.lost}</td><td><strong>{r.points}</strong></td>
                      <td>{r.margin > 0 ? '+' : ''}{r.margin}</td>
                      <td>
                        {withdrawn ? 'Withdrawn' : r.played === 0 ? '' : complete ? (through ? (r.tied ? 'Playoff' : 'Qualified') : 'Out') : through ? 'In a qualifying place' : ''}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      ))}
      {!b.tables.length && <p className="muted">Pods have not been drawn yet.</p>}
    </>
  );
}

export function Bracket({ b }: { b: Board }) {
  const ko = b.matches.filter((m) => m.stage === 'ko');
  if (!ko.length) return <p className="muted">The knockout draw is not locked yet.</p>;
  const third = ko.find((m) => m.is_third_place);
  return (
    <>
      {b.t.champion_id && <p className="champion">{b.t.status === 'completed' ? 'Champion' : 'Winner of the final'}: <strong>{nameOf(b, b.t.champion_id)}</strong></p>}
      <div className="bracket">
        {Array.from({ length: b.rounds }, (_, i) => i + 1).map((r) => (
          <div className="round" key={r}>
            <h3>{E.roundName(r, b.rounds)}</h3>
            <MatchList b={b} matches={ko.filter((m) => m.round === r && !m.is_third_place)} />
          </div>
        ))}
      </div>
      {third && (<><h3>Third place</h3><MatchList b={b} matches={[third]} /></>)}
    </>
  );
}
