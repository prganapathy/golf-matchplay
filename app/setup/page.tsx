import { redirect } from 'next/navigation';
import { one } from '@/lib/db';
import { setupAdmin } from '@/app/actions';

export const dynamic = 'force-dynamic';

export default async function Setup() {
  if (await one('select 1 from users limit 1')) redirect('/login');
  return (
    <>
      <h1>Create the Super Admin</h1>
      <form action={setupAdmin} className="stack panel">
        <input type="hidden" name="back" value="/setup" />
        <label>Setup key (from the server settings)<input name="key" type="password" required /></label>
        <label>Your name<input name="name" required /></label>
        <label>Username<input name="username" required autoCapitalize="none" /></label>
        <label>Password (10+ characters)<input name="password" type="password" minLength={10} required /></label>
        <button>Create account</button>
      </form>
    </>
  );
}
