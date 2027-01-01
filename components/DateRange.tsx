'use client';
import { useState } from 'react';

export function DateRange({ stage, start = '', end = '' }: { stage: string; start?: string; end?: string }) {
  const [from, setFrom] = useState(start);
  const [to, setTo] = useState(end);
  return (
    <>
      <label>From
        <input type="date" name={`start:${stage}`} value={from}
          onChange={(e) => {
            const next = e.target.value;
            // The end date follows the start date until a later one is chosen.
            if (!to || to === from || to < next) setTo(next);
            setFrom(next);
          }} />
      </label>
      <label>To<input type="date" name={`end:${stage}`} value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} /></label>
    </>
  );
}
