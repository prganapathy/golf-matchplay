'use client';
import { useActionState, useEffect } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { importPlayers, resetPin, type PinState } from '@/app/actions';

export function Flash() {
  const p = useSearchParams();
  const err = p.get('err');
  const msg = p.get('msg');
  if (!err && !msg) return null;
  return <p role="status" className={err ? 'flash bad' : 'flash good'}>{err ?? msg}</p>;
}

export function AutoRefresh({ seconds = 20 }: { seconds?: number }) {
  const router = useRouter();
  useEffect(() => {
    const id = setInterval(() => {
      const typing = ['INPUT', 'SELECT', 'TEXTAREA'].includes(document.activeElement?.tagName ?? '');
      if (!document.hidden && navigator.onLine && !typing) router.refresh();
    }, seconds * 1000);
    return () => clearInterval(id);
  }, [router, seconds]);
  return <button type="button" className="ghost small" onClick={() => router.refresh()}>Refresh</button>;
}

export function ConfirmButton({ ask, children, className }: { ask: string; children: React.ReactNode; className?: string }) {
  return (
    <button className={className} onClick={(e) => { if (!confirm(ask)) e.preventDefault(); }}>
      {children}
    </button>
  );
}

function Pins({ state }: { state: PinState }) {
  return (
    <>
      {state.error && <p className="flash bad">{state.error}</p>}
      {state.note && <p className="flash good">{state.note}</p>}
      {!!state.pins?.length && (
        <div className="pins">
          <strong>Copy these now. Passwords are not shown again.</strong>
          <pre>{state.pins.map((p) => `${p.name}, ${p.password}`).join('\n')}</pre>
        </div>
      )}
    </>
  );
}

export function ImportForm({ t }: { t: number }) {
  const [state, action, busy] = useActionState(importPlayers, {});
  return (
    <form action={action} className="stack">
      <input type="hidden" name="t" value={t} />
      <label>
        One player per line: Name, Handicap, Gender, Date of birth, Password
        <textarea name="lines" rows={6} required placeholder={'Asha Rao, 12.4, F, 1988-03-21\nVikram Shah'} />
      </label>
      <button disabled={busy}>{busy ? 'Adding…' : 'Add players'}</button>
      <Pins state={state} />
    </form>
  );
}

export function ResetPin({ player }: { player: number }) {
  const [state, action, busy] = useActionState(resetPin, {});
  return (
    <form action={action}>
      <input type="hidden" name="player" value={player} />
      <button className="ghost small" disabled={busy}>New password</button>
      <Pins state={state} />
    </form>
  );
}
