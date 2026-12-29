import type { Settings } from '@/lib/data';

export function SettingsFields({ s }: { s?: Settings }) {
  return (
    <>
      <div className="row">
        <label>Scoring<select name="net" defaultValue={s && !s.net ? 'gross' : 'net'}><option value="net">Net match play</option><option value="gross">Gross match play</option></select></label>
        <label>Handicap allowance %<input className="short" name="allowance" type="number" min={0} max={100} defaultValue={s?.allowance ?? 100} /></label>
        <label>Min index<input className="short" name="hcpMin" type="number" step="0.1" defaultValue={s?.hcpMin ?? ''} /></label>
        <label>Max index<input className="short" name="hcpMax" type="number" step="0.1" defaultValue={s?.hcpMax ?? ''} /></label>
      </div>
      <div className="row">
        <label>Points: win<input className="short" name="win" type="number" defaultValue={s?.points.win ?? 2} /></label>
        <label>halve<input className="short" name="halve" type="number" defaultValue={s?.points.halve ?? 1} /></label>
        <label>loss<input className="short" name="loss" type="number" defaultValue={s?.points.loss ?? 0} /></label>
        <label>Advance per pod<select name="advance" defaultValue={s?.advance ?? 2}><option value="1">Top 1</option><option value="2">Top 2</option><option value="3">Top 3</option></select></label>
        <label>Round robin<select name="legs" defaultValue={s?.legs ?? 1}><option value="1">Single</option><option value="2">Double</option></select></label>
      </div>
      <label className="check"><input type="checkbox" name="thirdPlace" defaultChecked={s?.thirdPlace ?? false} /> Play off for third place</label>
      <label className="check"><input type="checkbox" name="collaborative" defaultChecked={s?.collaborative ?? true} /> Both players may enter scores (otherwise only the primary scorer, if one is set)</label>
    </>
  );
}
