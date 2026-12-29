import type { Tournament } from '@/lib/data';
import { saveTeeRules, refreshTees } from '@/app/actions';
import { ConfirmButton } from '@/components/client';

export function TeeRules({ t, back, scored }: { t: Tournament; back: string; scored: boolean }) {
  const hidden = (<><input type="hidden" name="back" value={back} /><input type="hidden" name="t" value={t.id} /></>);
  return (
    <>
      <h2>Tee restrictions for this tournament</h2>
      <p className="muted">Leave a box empty for no limit. Each player&apos;s default is the lowest-rated tee they are eligible for.</p>
      <form action={saveTeeRules} className="stack panel">
        {hidden}
        {t.course.tees.map((tee) => (
          <div className="row" key={tee.id}>
            <strong style={{ width: '10em' }}>{tee.name} <span className="muted tiny">rating {tee.rating}</span></strong>
            <label>Gender<select name={`allowGender:${tee.id}`} defaultValue={tee.allowGender ?? tee.gender}><option value="">Any</option><option value="M">M only</option><option value="F">F only</option></select></label>
            <label>Min age<input className="short" type="number" name={`minAge:${tee.id}`} defaultValue={tee.minAge ?? ''} /></label>
            <label>Max age<input className="short" type="number" name={`maxAge:${tee.id}`} defaultValue={tee.maxAge ?? ''} /></label>
            <label>Min index<input className="short" type="number" step="0.1" name={`minHcp:${tee.id}`} defaultValue={tee.minHcp ?? ''} /></label>
            <label>Max index<input className="short" type="number" step="0.1" name={`maxHcp:${tee.id}`} defaultValue={tee.maxHcp ?? ''} /></label>
          </div>
        ))}
        <button>Save tee restrictions</button>
      </form>
      {!scored && (
        <form action={refreshTees}>
          {hidden}
          <p><ConfirmButton className="ghost small" ask="Replace this tournament's tee details with the course library's?">Reload tees from course</ConfirmButton></p>
        </form>
      )}
    </>
  );
}
