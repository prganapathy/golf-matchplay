'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { holeAt, holeResult, matchState, type Hole, type HoleEntry, type Side } from '@/lib/engine';
import { applyPatch, EMPTY, type Field, type Patch } from '@/lib/merge';

export type CardRow = { seq: number; s1: number; s2: number; entry?: HoleEntry & { by: string; at: string } };
type Props = {
  matchId: number;
  names: [string, string];
  rows: CardRow[];
  holes: Hole[];
  startHole: number;
  knockout: boolean;
  editable: boolean;
  submit?: React.ReactNode;
};
type Change = Patch & {
  seq: number;
  sent?: boolean;
  confirm?: string; // set once the scorer has confirmed overwriting another entry
  conflict?: { message: string; token: string };
};
type Pending = Record<string, Change>; // one per hole and field

export function Scorecard(p: Props) {
  const router = useRouter();
  const key = `changes:${p.matchId}`;
  const [pending, setPending] = useState<Pending>({});
  const [error, setError] = useState('');
  const [offline, setOffline] = useState(false);
  const queue = useRef<Pending>({});
  const busy = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const publish = useCallback(() => {
    setPending({ ...queue.current });
    const unsent = Object.fromEntries(Object.entries(queue.current).filter(([, v]) => !v.sent));
    try { localStorage.setItem(key, JSON.stringify(unsent)); } catch {}
  }, [key]);

  const flush = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    let changed = false;
    try {
      for (;;) {
        const next = Object.entries(queue.current).find(([, v]) => !v.sent && !v.conflict);
        if (!next) break;
        const [id, change] = next;
        const res = await fetch(`/api/m/${p.matchId}/score`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ seq: change.seq, field: change.field, value: change.value, confirm: change.confirm }),
        });
        if (res.status >= 500) throw new Error('server');
        const body = await res.json();
        if (queue.current[id] !== change) continue; // edited again while sending
        if (res.ok) {
          queue.current[id] = { ...change, sent: true };
          setError('');
        } else if (body.token) {
          queue.current[id] = { ...change, confirm: undefined, conflict: { message: body.error, token: body.token } };
        } else {
          delete queue.current[id];
          setError(body.error);
        }
        changed = true;
        setOffline(false);
        publish();
      }
    } catch {
      setOffline(true);
    } finally {
      busy.current = false;
      if (changed) router.refresh();
    }
  }, [p.matchId, publish, router]);

  useEffect(() => {
    try { Object.assign(queue.current, JSON.parse(localStorage.getItem(key) ?? '{}')); } catch {}
    publish();
    flush();
    const id = setInterval(flush, 5000);
    window.addEventListener('online', flush);
    return () => { clearInterval(id); window.removeEventListener('online', flush); };
  }, [key, flush, publish]);

  // Fresh server data replaces anything already saved.
  useEffect(() => {
    for (const [id, v] of Object.entries(queue.current)) if (v.sent) delete queue.current[id];
    publish();
  }, [p.rows, publish]);

  function send() {
    publish();
    clearTimeout(timer.current);
    timer.current = setTimeout(flush, 600);
  }

  function change(seq: number, field: Field, value: Patch['value']) {
    const id = `${seq}:${field}`;
    delete queue.current[id]; // keep changes in the order they were made
    queue.current[id] = { seq, field, value };
    send();
  }

  function resolve(id: string, useMine: boolean) {
    const c = queue.current[id];
    if (!c?.conflict) return;
    if (useMine) queue.current[id] = { seq: c.seq, field: c.field, value: c.value, confirm: c.conflict.token };
    else delete queue.current[id];
    send();
  }

  const total = p.holes.length;
  const view = p.rows.map((r) => {
    // A disputed change is not shown on the card until it is confirmed.
    const e = Object.values(pending)
      .filter((c) => c.seq === r.seq && !c.conflict)
      .reduce<HoleEntry>(applyPatch, r.entry ?? EMPTY);
    const hole = p.holes.find((h) => h.n === holeAt(r.seq, total, p.startHole))!;
    return { ...r, e, hole, result: holeResult(e, r.s1, r.s2) };
  });
  const state = matchState(view.map((r) => r.result), total, p.knockout);
  const unsaved = Object.values(pending).filter((v) => !v.sent && !v.conflict).length;
  const disputes = Object.entries(pending).filter(([, v]) => v.conflict);
  const leader = state.diff > 0 ? p.names[0] : p.names[1];
  const headline = state.thru === 0 ? 'Not started' : state.diff === 0 ? (state.decided ? 'Halved' : 'All square') : `${leader} ${state.text}`;

  return (
    <div>
      <div className="status-bar">
        <strong>{headline}</strong>
        <span className="muted">
          {state.decided ? 'Match decided' : `Thru ${state.thru}`} ·{' '}
          {disputes.length ? `${disputes.length} to confirm` : offline ? `Offline: ${unsaved} waiting to send` : unsaved ? 'Saving…' : 'All saved'}
        </span>
      </div>
      {error && <p className="flash bad">{error}</p>}
      {disputes.map(([id, c]) => (
        <div className="flash bad stack" role="alert" key={id}>
          <strong>Scores don’t match on hole {holeAt(c.seq, total, p.startHole)}</strong>
          <span>{c.conflict!.message}</span>
          <div className="row">
            <button type="button" onClick={() => resolve(id, true)}>Use my entry</button>
            <button type="button" className="ghost" onClick={() => resolve(id, false)}>Keep the existing one</button>
          </div>
        </div>
      ))}
      <ol className="holes">
        {view.map((r) => {
          const sudden = r.seq > total;
          if (sudden && !(state.thru >= r.seq - 1 && (!state.decided || state.thru >= r.seq))) return null;
          const after = state.decided && r.seq > state.thru;
          return (
            <li key={r.seq} className={after ? 'after' : ''}>
              <div className="hole-head">
                <strong>{sudden ? `Sudden death · hole ${r.hole.n}` : `Hole ${r.hole.n}`}</strong>
                <span className="muted">Par {r.hole.par} · SI {r.hole.si}</span>
                <span className={`chip ${r.result ?? ''}`}>
                  {r.result === 'p1' ? `${p.names[0]} wins` : r.result === 'p2' ? `${p.names[1]} wins` : r.result === 'halve' ? 'Halved' : '—'}
                </span>
              </div>
              {(['p1', 'p2'] as const).map((side, i) => {
                const shots = i === 0 ? r.s1 : r.s2;
                const value = r.e[side];
                const set = (v: number | null) => change(r.seq, side, v);
                return (
                  <div className="player-row" key={side}>
                    <span className="name">
                      {p.names[i]}
                      {shots > 0 && <span className="dots" title={`Receives ${shots}`}> {'●'.repeat(shots)}</span>}
                    </span>
                    {p.editable ? (
                      <span className="stepper">
                        <button type="button" aria-label={`Lower score for ${p.names[i]}, hole ${r.hole.n}`}
                          onClick={() => set(value == null ? r.hole.par - 1 : value > 1 ? value - 1 : null)}>−</button>
                        <output>{value ?? '·'}</output>
                        <button type="button" aria-label={`Raise score for ${p.names[i]}, hole ${r.hole.n}`}
                          onClick={() => set(value == null ? r.hole.par : Math.min(30, value + 1))}>+</button>
                      </span>
                    ) : (
                      <output>{value ?? '·'}</output>
                    )}
                  </div>
                );
              })}
              {p.editable && (
                <div className="concede">
                  <span className="muted">Without scores:</span>
                  {([['p1', p.names[0]], ['halve', 'Halve'], ['p2', p.names[1]]] as [Side, string][]).map(([side, label]) => (
                    <button type="button" key={side} className={r.e.conceded === side ? 'on' : ''} aria-pressed={r.e.conceded === side}
                      onClick={() => change(r.seq, 'conceded', r.e.conceded === side ? null : side)}>
                      {label}
                    </button>
                  ))}
                </div>
              )}
              {r.entry && <div className="muted tiny">Last updated by {r.entry.by} at {r.entry.at}</div>}
            </li>
          );
        })}
      </ol>
      {p.submit && (unsaved || disputes.length
        ? <p className="muted">You can submit once every score is saved and confirmed.</p>
        : p.submit)}
    </div>
  );
}
