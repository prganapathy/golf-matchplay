import { q } from '@/lib/db';
import { requireAdmin } from '@/lib/auth';
import { addCourse, addTee, removeTee } from '@/app/actions';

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
            <form action={removeTee} className="row" key={t.id}>
              {back}<input type="hidden" name="course" value={c.id} /><input type="hidden" name="tee" value={t.id} />
              <span><strong>{t.name}</strong> {t.color} · rating {t.rating} · slope {t.slope}</span>
              <button className="ghost small">Remove</button>
            </form>
          ))}
          <details open={!c.tees.length}>
            <summary>Add a tee set</summary>
            <form action={addTee} className="row">
              {back}<input type="hidden" name="course" value={c.id} />
              <label>Tee name<input name="name" required /></label>
              <label>Colour<input className="short" name="color" /></label>
              <label>Course rating<input className="short" name="rating" type="number" step="0.1" required /></label>
              <label>Slope<input className="short" name="slope" type="number" required /></label>
              <label>Min age<input className="short" name="minAge" type="number" /></label>
              <label>Max age<input className="short" name="maxAge" type="number" /></label>
              <label>Min index<input className="short" name="minHcp" type="number" step="0.1" /></label>
              <label>Max index<input className="short" name="maxHcp" type="number" step="0.1" /></label>
              <label>Gender<select name="gender"><option value="">Any</option><option>M</option><option>F</option></select></label>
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
