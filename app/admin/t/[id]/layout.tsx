import Link from 'next/link';
import { notFound } from 'next/navigation';
import { one } from '@/lib/db';

export default async function TournamentLayout({ children, params }: { children: React.ReactNode; params: Promise<{ id: string }> }) {
  const { id } = await params;
  const t = /^\d+$/.test(id) ? await one('select name, status from tournaments where id=$1', [id]) : undefined;
  if (!t) notFound();
  const tabs = [['', 'Overview'], ['/players', 'Players'], ['/checkin', 'Check-in'], ['/pods', 'Pods'], ['/matches', 'Matches'], ['/verify', 'Verify'], ['/draw', 'Knockout']];
  return (
    <>
      <h1>{t.name} <span className="badge">{t.status}</span></h1>
      <nav className="tabs">{tabs.map(([path, label]) => <Link key={label} href={`/admin/t/${id}${path}`}>{label}</Link>)}</nav>
      {children}
    </>
  );
}
