import Link from 'next/link';
import { q } from '@/lib/db';
import { requireStaff } from '@/lib/auth';

export default async function Archived() {
  await requireStaff();
  const list = await q(`select id, name, start_date from tournaments where status='archived' order by start_date desc`);
  return (
    <>
      <h1>Archived tournaments</h1>
      <ul className="cards">
        {list.map((t) => (
          <li key={t.id}><Link href={`/admin/t/${t.id}`}><strong>{t.name}</strong><div className="muted">{t.start_date}</div></Link></li>
        ))}
      </ul>
      {!list.length && <p className="muted">Nothing has been archived.</p>}
    </>
  );
}
