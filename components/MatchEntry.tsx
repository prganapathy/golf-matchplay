'use client';
import { useState } from 'react';
import { allowedTees, defaultTeeId, type Defaults, type Tee } from '@/lib/tees';
import { confirmEntry } from '@/app/actions';

type Props = {
  matchId: number;
  playerId: number;
  startDate: string;
  tees: Tee[];
  who: { dob: string | null; gender: string; handicap_index: number | null; default_tee_id?: string | null };
  current?: string;
  defaults?: Defaults;
  admin: boolean;
};

export function MatchEntry({ matchId, playerId, startDate, tees, who, current, defaults, admin }: Props) {
  const [index, setIndex] = useState(who.handicap_index == null ? '' : String(who.handicap_index));
  const [picked, setPicked] = useState(current ?? '');
  // The list of tees follows the index being typed.
  const allowed = allowedTees(startDate, { ...who, handicap_index: index === '' ? null : Number(index) }, tees, defaults);
  const standard = defaultTeeId(defaults, who.gender, who.default_tee_id);
  const shown = admin ? tees : allowed;
  const tee = shown.some((t) => t.id === picked) ? picked : (allowed.find((t) => t.id === standard)?.id ?? '');
  const override = admin && !!tee && !allowed.some((t) => t.id === tee);
  return (
    <form action={confirmEntry} className="stack">
      <input type="hidden" name="back" value={`/m/${matchId}`} />
      <input type="hidden" name="match" value={matchId} />
      <input type="hidden" name="player" value={playerId} />
      <label>Latest handicap index
        <input className="short" name="handicap" type="number" step="0.1" min={-10} max={54} value={index} onChange={(e) => setIndex(e.target.value)} />
      </label>
      {!shown.length && <p className="flash bad">No tee is allowed for this index. Please ask the organiser.</p>}
      {shown.map((t) => (
        <label className="check" key={t.id}>
          <input type="radio" name="tee" value={t.id} checked={tee === t.id} onChange={() => setPicked(t.id)} required />
          {t.name} {t.color && `(${t.color})`} · rating {t.rating} · slope {t.slope}
          {t.distance ? ` · ${t.distance} yds` : ''}
          {t.id === standard ? ' · default' : ''}
          {admin && !allowed.some((a) => a.id === t.id) ? ' · outside restrictions' : ''}
        </label>
      ))}
      {override && <label>Reason for allowing this tee<input name="note" required /></label>}
      <button disabled={!tee}>Confirm for this match</button>
    </form>
  );
}
