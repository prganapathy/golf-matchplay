import { staffLogin } from '@/app/actions';

export default function Login() {
  return (
    <>
      <h1>Staff and admin sign in</h1>
      <form action={staffLogin} className="stack panel">
        <input type="hidden" name="back" value="/login" />
        <label>Username<input name="username" required autoCapitalize="none" /></label>
        <label>Password<input name="password" type="password" required /></label>
        <button>Sign in</button>
      </form>
    </>
  );
}
