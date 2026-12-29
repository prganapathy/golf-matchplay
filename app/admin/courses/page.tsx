import { q } from '@/lib/db';
import { requireAdmin } from '@/lib/auth';
import { addCourse, addTee, editTee, removeTee } from '@/app/actions';
import { TeeFields } from '@/components/TeeFields';
import { ConfirmButton } from '@/components/client';

export default async function Courses() {
  await requireAdmin();
  const courses = await q('select * from courses order by name');
  const back = <input type="hidden" name="back" value="/admin/courses" />;
  return (
    <>
      <h1>Course library</h1>
      {courses.map((c) => (
        <section className="panel" key={c.id}>
          <h3>{c.name} <span className="muted">{c.location}</span></h3>
          <p className="tiny muted">
            {c.holes.length} holes · par {c.holes.reduce((s: number, h: any) => s + h.par, 0)}
          </p>
          {c.tees.map((t: any) => (
            <div key={t.id}>
              <p><strong>{t.name}</strong> <span className="muted">{[t.color, t.gender || 'Any gender', `rating ${t.rating}`, `slope ${t.slope}`, t.distance && `${t.distance} yds`].filter(Boolean).join(' · ')}</span></p>
              <details>
                <summary>Edit {t.name}</summary>
                <form action={editTee} className="row">
                  {back}<input type="hidden" name="course" value={c.id} /><input type="hidden" name="tee" value={t.id} />
                  <TeeFields tee={t} />
                  <button>Save tee</button>
                </form>
                <form action={removeTee}>
                  {back}<input type="hidden" name="course" value={c.id} /><input type="hidden" name="tee" value={t.id} />
                  <p><ConfirmButton className="danger small" ask={`Remove the ${t.name} tee?`}>Remove tee</ConfirmButton></p>
                </form>
              </details>
            </div>
          ))}
          <details open={!c.tees.length}>
            <summary>Add a tee set</summary>
            <form action={addTee} className="row">
              {back}<input type="hidden" name="course" value={c.id} />
              <TeeFields />
              <button>Add tee</button>
            </form>
          </details>
        </section>
      ))}
      <h2>New course</h2>
      <form action={addCourse} className="stack panel">
        {back}
        <label>Name<input name="name" required /></label>
        <label>Location<input name="location" /></label>
        <label>Par for each hole, in order<input name="pars" required placeholder="4 4 3 5 4 4 3 4 5 4 4 3 5 4 4 3 4 5" /></label>
        <label>Stroke index for each hole, in order<input name="si" required placeholder="7 3 15 1 11 5 17 9 13 8 2 16 4 12 6 18 10 14" /></label>
        <button>Save course</button>
      </form>
    </>
  );
}
