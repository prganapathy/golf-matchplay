import { q } from '@/lib/db';
import { requireAdmin } from '@/lib/auth';
import { saveStaff } from '@/app/actions';

export default async function Staff() {
  await requireAdmin();
  const staff = await q(`select * from users where role='staff' order by name`);
  const perms = (u?: any) => (
    <>
      <label className="check"><input type="checkbox" name="can_edit_scores" defaultChecked={u?.can_edit_scores} /> Edit and verify scores</label>
      <label className="check"><input type="checkbox" name="can_allocate" defaultChecked={u?.can_allocate} /> Change pods, fixtures and schedule</label>
    </>
  );
  return (
    <>
      <h1>Tournament staff</h1>
      <p className="muted">Every staff account can check players in, issue passwords and mark cards received. Staff sign in at /login.</p>
      {staff.map((u) => (
        <form action={saveStaff} className="row panel" key={u.id}>
          <input type="hidden" name="back" value="/admin/staff" /><input type="hidden" name="id" value={u.id} />
          <strong>{u.name} ({u.username})</strong>
          {perms(u)}
          <label className="check"><input type="checkbox" name="active" defaultChecked={u.active} /> Active</label>
          <label>Reset password<input name="password" type="password" autoComplete="new-password" /></label>
          <button className="ghost">Save</button>
        </form>
      ))}
      <h2>New staff account</h2>
      <form action={saveStaff} className="stack panel">
        <input type="hidden" name="back" value="/admin/staff" />
        <label>Name<input name="name" required /></label>
        <label>Username<input name="username" required autoCapitalize="none" /></label>
        <label>Password (8+ characters)<input name="password" type="password" minLength={8} required autoComplete="new-password" /></label>
        {perms()}
        <button>Create account</button>
      </form>
    </>
  );
}
