import type { Tournament } from '@/lib/data';
import { saveTeeRules, refreshTees } from '@/app/actions';
import { ConfirmButton } from '@/components/client';

export function TeeRules({ t, back }: { t: Tournament; back: string }) {
  const hidden = (<><input type="hidden" name="back" value={back} /><input type="hidden" name="t" value={t.id} /></>);
  return (
    <>
      <h2>Tees for this tournament</h2>
      <p className="muted">Leave a box empty for no limit. ALL means a player must meet the age and the index limits; ANY means meeting either is enough. Gender always applies. A player can always use the default tee for their gender; the restrictions apply to the other tees.</p>
      <form action={saveTeeRules} className="stack panel">
        {hidden}
        <div className="row">
          {([['M', 'Default men’s tee'], ['F', 'Default women’s tee']] as const).map(([g, label]) => (
            <label key={g}>{label}
              <select name={`default${g}`} defaultValue={t.course.defaultTee?.[g] ?? ''}>
                <option value="">Not set</option>
                {t.course.tees.map((tee) => <option key={tee.id} value={tee.id}>{tee.name}</option>)}
              </select>
            </label>
          ))}
        </div>
        {t.course.tees.map((tee) => (
          <div className="row" key={tee.id}>
            <strong style={{ width: '10em' }}>{tee.name} <span className="muted tiny">rating {tee.rating}</span></strong>
            <label>Gender<select name={`allowGender:${tee.id}`} defaultValue={tee.allowGender ?? tee.gender}><option value="">Any</option><option value="M">M only</option><option value="F">F only</option></select></label>
            <label>Age and index<select name={`match:${tee.id}`} defaultValue={tee.match ?? 'all'}><option value="all">ALL must be met</option><option value="any">ANY is enough</option></select></label>
            <label>Min age<input className="short" type="number" name={`minAge:${tee.id}`} defaultValue={tee.minAge ?? ''} /></label>
            <label>Max age<input className="short" type="number" name={`maxAge:${tee.id}`} defaultValue={tee.maxAge ?? ''} /></label>
            <label>Min index<input className="short" type="number" step="0.1" name={`minHcp:${tee.id}`} defaultValue={tee.minHcp ?? ''} /></label>
            <label>Max index<input className="short" type="number" step="0.1" name={`maxHcp:${tee.id}`} defaultValue={tee.maxHcp ?? ''} /></label>
          </div>
        ))}
        <button>Save tee settings</button>
      </form>
        <form action={refreshTees}>
          {hidden}
          <p><ConfirmButton className="ghost small" ask="Replace this tournament's tee details with the course library's?">Reload tees from course</ConfirmButton></p>
        </form>
    </>
  );
}
