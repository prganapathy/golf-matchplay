import Link from 'next/link';
import { q } from '@/lib/db';
import { requireStaff } from '@/lib/auth';
import { createTournament } from '@/app/actions';
import { SettingsFields } from '@/components/SettingsFields';

export default async function Admin() {
  const a = await requireStaff();
  const list = await q(`select id, name, start_date, status from tournaments where status <> 'archived' order by start_date desc`);
  const courses = await q('select id, name from courses order by name');
  return (
    <>
      <h1>Tournaments</h1>
      <ul className="cards">
        {list.map((t) => (
          <li key={t.id}><Link href={`/admin/t/${t.id}`}><strong>{t.name}</strong><div className="muted">{t.start_date} · {t.status}</div></Link></li>
        ))}
      </ul>
      {!list.length && <p className="muted">No active tournaments.</p>}
      {a.role === 'admin' && (
        <>
          <h2>New tournament</h2>
          {courses.length ? (
            <form action={createTournament} className="stack panel">
              <input type="hidden" name="back" value="/admin" />
              <div className="row">
                <label>Name<input name="name" required /></label>
                <label>Start date<input name="date" type="date" required /></label>
                <label>Course<select name="course">{courses.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
              </div>
              <SettingsFields />
              <button>Create tournament</button>
            </form>
          ) : (
            <p><Link href="/admin/courses">Add a course first.</Link></p>
          )}
        </>
      )}
    </>
  );
}
