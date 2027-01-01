import Link from 'next/link';
import { requireStaff } from '@/lib/auth';
import { logout } from '@/app/actions';

export const dynamic = 'force-dynamic';

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const a = await requireStaff();
  return (
    <>
      <header className="top">
        <nav className="tabs">
          <Link href="/admin">Tournaments</Link>
          <Link href="/admin/archived">Archived</Link>
          {a.role === 'admin' && <Link href="/admin/courses">Courses</Link>}
          {a.role === 'admin' && <Link href="/admin/staff">Staff</Link>}
        </nav>
        <form action={logout} className="row">
          <input type="hidden" name="back" value="/login" />
          <span className="muted">{a.name} · {a.role === 'admin' ? 'Super Admin' : 'Staff'}</span>
          <button className="ghost small">Sign out</button>
        </form>
      </header>
      {children}
    </>
  );
}
